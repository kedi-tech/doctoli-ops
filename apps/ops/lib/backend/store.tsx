'use client';

/**
 * The ops console's store against the backend (FRONTEND-API §4.7).
 *
 * Same `StoreValue` as the mock, so no screen changes. Orders, couriers and
 * incidents are read from the server and reloaded every 15 seconds and after
 * each action; every rule (refund ceiling, state machine, supervisor-only
 * cancellation of a paid order) is the server's, and its French message is
 * what the agent sees.
 *
 * The ops endpoints were not observable when this was written (no ops login),
 * so rows are read defensively from FRONTEND-API and the patient order shape
 * observed live.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { IntentKeys, isApiError } from '@doctoli/api-client';
import { gnf } from '@doctoli/domain/money';
import { OrderStatus } from '@doctoli/domain/order';

import {
  CourierState,
  IncidentSeverity,
  IncidentStatus,
  OrderKind,
  type AdminOrderView,
  type Courier,
  type Incident,
  type IncidentSource,
  type OrderEvent,
} from '@/lib/domain/ops';
import { StoreContext, type ActionResult, type StoreValue } from '@/lib/store';

import { backend } from './client';

type Loose = Record<string, unknown>;

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown): Loose | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : ((obj(v)?.items as unknown[] | undefined) ?? []));
const money = (v: unknown) => gnf(Math.max(0, Math.round(num(v) ?? 0)));
const date = (v: unknown) => {
  const d = typeof v === 'string' ? new Date(v) : undefined;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
};

const STATUSES = new Set<string>(Object.values(OrderStatus));

const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente pharmacie',
  EN_ATTENTE_ACCORD: 'Attente accord assureur',
  PREPARE: 'Préparée',
  EN_COURS_DE_LIVRAISON: 'En livraison',
  LIVRE: 'Livrée',
  REJETEE_PHARMACIE: 'Refusée par la pharmacie',
  ANNULEE_PATIENT: 'Annulée',
  EXPIREE: 'Expirée',
  ECHEC_PAIEMENT: 'Paiement échoué',
  LIVRAISON_ECHOUEE: 'Livraison non aboutie',
  RETOURNEE: 'Retournée',
};

function actorOf(raw: unknown): OrderEvent['actor'] {
  const a = str(raw);
  return a === 'patient' || a === 'pharmacie' || a === 'clinique' || a === 'coursier' || a === 'ops' ? a : 'systeme';
}

export function toAdminOrder(raw: unknown): AdminOrderView | null {
  const o = obj(raw);
  const id = o && str(o.id);
  if (!o || !id) return null;
  const status = (STATUSES.has(str(o.status) ?? '') ? str(o.status) : OrderStatus.EN_ATTENTE) as OrderStatus;
  const patient = obj(o.patient) ?? obj(o.beneficiary) ?? {};
  const pharmacy = obj(o.pharmacy) ?? {};
  const address = obj(o.deliveryAddress);
  const quote = obj(o.quote) ?? {};
  const courier = obj(o.courier);
  const refund = obj(o.refund);
  const timeline = arr(o.timeline).flatMap((e): OrderEvent[] => {
    const t = obj(e);
    if (!t) return [];
    const to = str(t.to) ?? str(t.status);
    return [
      {
        at: date(t.at) ?? new Date(),
        label: str(t.label) ?? (to ? (STATUS_LABELS[to] ?? to) : ''),
        actor: actorOf(t.actor),
        status: to && STATUSES.has(to) ? (to as OrderStatus) : undefined,
      },
    ];
  });
  const createdAt = date(o.createdAt) ?? new Date();
  return {
    id,
    kind: str(o.kind) === 'DIRECT' ? OrderKind.DIRECT : OrderKind.ORDONNANCE,
    fulfilment: str(o.fulfilment) === 'retrait' ? 'retrait' : 'livraison',
    status,
    createdAt,
    statusSince: timeline.at(-1)?.at ?? date(o.updatedAt) ?? createdAt,
    patientName: str(patient.fullName) ?? str(o.patientName) ?? '',
    patientPhone: str(patient.phone) ?? str(o.patientPhone) ?? '',
    deliveryAddress: address ? [str(address.label), str(address.commune)].filter(Boolean).join(', ') : '',
    deliveryNote: str(address?.instructions),
    pharmacyId: str(pharmacy.id) ?? '',
    pharmacyName: str(pharmacy.name) ?? '',
    clinicName: str(obj(o.prescription)?.prescriberEstablishmentName),
    total: money(quote.totalAmount),
    patientShare: money(quote.patientShare),
    insurerShare: money(quote.insurerShare),
    insurerName: str(obj(o.insurer)?.name),
    courierId: str(courier?.id),
    courierName: str(courier?.fullName) ?? str(courier?.firstName),
    timeline,
    refund: refund
      ? {
          amount: money(refund.amount),
          reason: str(refund.reason) ?? '',
          at: date(refund.at) ?? date(refund.createdAt) ?? new Date(),
          by: str(refund.by) ?? '',
        }
      : undefined,
  };
}

const COURIER_STATES = new Set<string>(Object.values(CourierState));

export function toCourier(raw: unknown): Courier | null {
  const c = obj(raw);
  const id = c && str(c.id);
  if (!c || !id) return null;
  const state = str(c.state) ?? (c.online === true ? (arr(c.activeOrderIds).length ? 'en_course' : 'disponible') : 'hors_ligne');
  return {
    id,
    name: str(c.fullName) ?? str(c.name) ?? id,
    phone: str(c.phone) ?? '',
    state: (COURIER_STATES.has(state) ? state : CourierState.HORS_LIGNE) as Courier['state'],
    zone: str(c.zone) ?? str(c.commune) ?? '',
    activeOrderIds: arr(c.activeOrderIds).filter((s): s is string => typeof s === 'string'),
  };
}

const SOURCES = new Set(['patient', 'pharmacie', 'coursier', 'clinique']);
const SEVERITIES = new Set<string>(Object.values(IncidentSeverity));
const INCIDENT_STATUSES = new Set<string>(Object.values(IncidentStatus));

export function toIncident(raw: unknown): Incident | null {
  const i = obj(raw);
  const id = i && str(i.id);
  if (!i || !id) return null;
  const resolvedAt = date(i.resolvedAt);
  const status = str(i.status) ?? (resolvedAt ? 'resolu' : 'ouvert');
  const source = str(i.source) ?? 'patient';
  const severity = str(i.severity) ?? 'normale';
  return {
    id,
    openedAt: date(i.openedAt) ?? date(i.createdAt) ?? new Date(),
    source: (SOURCES.has(source) ? source : 'patient') as IncidentSource,
    reporter: str(i.reporter) ?? str(i.createdBy) ?? '',
    reporterPhone: str(i.reporterPhone),
    orderId: str(i.orderId),
    subject: str(i.subject) ?? str(i.kind) ?? 'Incident',
    body: str(i.body) ?? str(i.description) ?? '',
    severity: (SEVERITIES.has(severity) ? severity : 'normale') as Incident['severity'],
    status: (INCIDENT_STATUSES.has(status) ? status : 'ouvert') as Incident['status'],
    assignedTo: str(i.assignedTo),
    notes: arr(i.notes).flatMap((n) => {
      const o = obj(n);
      return o ? [{ at: date(o.at) ?? new Date(), author: str(o.author) ?? '', body: str(o.body) ?? '' }] : [];
    }),
    resolution: resolvedAt
      ? { at: resolvedAt, by: str(i.resolvedBy) ?? '', body: str(i.resolution) ?? '' }
      : undefined,
  };
}

const RELOAD_MS = 15_000;
const intents = new IntentKeys();

const NOT_ON_SERVER =
  'Action indisponible sur le serveur : elle se fait depuis l’application concernée.';

export function BackendStoreProvider({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState<AdminOrderView[]>([]);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  const reload = useCallback(async () => {
    const { http } = backend;
    const [o, c, i] = await Promise.all([
      http.get<unknown>('/ops/orders', { query: { limit: 500, offset: 0 } }).catch(() => undefined),
      http.get<unknown>('/ops/couriers').catch(() => undefined),
      http.get<unknown>('/ops/incidents').catch(() => undefined),
    ]);
    if (o !== undefined) setOrders(arr(o).flatMap((r) => toAdminOrder(r) ?? []));
    if (c !== undefined) setCouriers(arr(c).flatMap((r) => toCourier(r) ?? []));
    if (i !== undefined) setIncidents(arr(i).flatMap((r) => toIncident(r) ?? []));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an external load: state is set once the server answers
    void reload();
    const timer = setInterval(() => void reload(), RELOAD_MS);
    return () => clearInterval(timer);
  }, [reload]);

  /** A write, then a reload; the server's refusal becomes the toast. */
  const act = useCallback(
    async (fn: () => Promise<unknown>): Promise<ActionResult> => {
      try {
        await fn();
      } catch (error) {
        if (isApiError(error)) return { ok: false, message: error.message };
        throw error;
      }
      await reload();
      return { ok: true };
    },
    [reload],
  );

  const value = useMemo<StoreValue>(() => {
    const order = (id: string) => `/ops/orders/${encodeURIComponent(id)}`;
    const { http } = backend;
    return {
      orders,
      couriers,
      incidents,
      orderById: (id) => orders.find((o) => o.id === id),
      chasePharmacy: (id) => act(() => http.post(`${order(id)}/relaunch-pharmacy`)),
      assignCourier: (id, courierId) => act(() => http.post(`${order(id)}/assign-courier`, { courierId })),
      retryDelivery: (id) => act(() => http.post(`${order(id)}/relaunch-delivery`)),
      markReturned: (id) => act(() => http.post(`${order(id)}/return`, { reason: 'Colis retourné à la pharmacie' })),
      // Delivery is proven by the courier's reception scan, never by ops.
      markDelivered: async () => ({ ok: false, message: NOT_ON_SERVER }),
      cancelOrder: (id, reason) => act(() => http.post(`${order(id)}/cancel`, { reason })),
      refundOrder: (id, amount, reason) =>
        act(() =>
          intents.run(`refund:${id}:${amount}`, (key) =>
            http.post(`${order(id)}/refund`, { amount, reason }, { idempotencyKey: key }),
          ),
        ),
      assignIncident: async () => ({ ok: false, message: NOT_ON_SERVER }),
      addIncidentNote: async () => ({ ok: false, message: NOT_ON_SERVER }),
      resolveIncident: (id, body) =>
        act(() => http.post(`/ops/incidents/${encodeURIComponent(id)}/resolve`, { resolution: body })),
    };
  }, [orders, couriers, incidents, act]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
