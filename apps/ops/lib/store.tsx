'use client';

/**
 * The operations mock server, held in a client context.
 *
 * Same role as the pharmacy's `api/mock/store` and the clinic's `lib/store`:
 * one place holds whole records and hands out what a screen may see. When the
 * real API arrives this becomes a fetch layer and the components above it do
 * not change, because they only ever call the functions on this context.
 *
 * Two things happen here and nowhere else:
 *
 *  1. **The state machine is obeyed.** Every status change goes through
 *     `assertTransitionFor`, per the order's fulfilment. A screen cannot invent
 *     a path an order may not take (no courier on a pickup order),
 *     because the store refuses it rather than trusting the button that was
 *     rendered.
 *  2. **The refund cap is enforced.** `canRefund` is checked on the write, not
 *     only when deciding whether to disable a control. A disabled button is a
 *     courtesy; this is the rule.
 */

import { createContext, useCallback, useContext, useMemo, useState } from 'react';

import { USE_BACKEND } from '@/lib/backend/client';
import { BackendStoreProvider } from '@/lib/backend/store';

import { addGnf, gnf, type Gnf } from '@doctoli/domain/money';
import {
  assertTransitionFor,
  canTransitionFor,
  OrderStatus,
  type OrderStatus as OrderStatusType,
} from '@doctoli/domain/order';
import {
  CourierState,
  IncidentSeverity,
  IncidentStatus,
  OrderKind,
  canAssign,
  type AdminOrderView,
  type Courier,
  type Incident,
  type OrderEvent,
} from '@/lib/domain/ops';
import { canCancel, canRefund } from '@/lib/domain/permissions';
import { useSession } from '@/lib/session';
import { AGENTS } from '@/lib/directory';

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

/**
 * The result of every write.
 *
 * Actions return a reason instead of throwing, because most of the refusals
 * here are ordinary — an agent over their cap, a courier already carrying three
 * bags — and the screen's job is to say why, not to crash.
 */
export type ActionResult = { ok: true } | { ok: false; message: string };

const OK: ActionResult = { ok: true };

/* -------------------------------------------------------------- seed data */

const SEED_COURIERS: Courier[] = [
  {
    id: 'crs-bah',
    name: 'Mamadou Bah',
    phone: '620114477',
    state: CourierState.EN_COURSE,
    zone: 'Kaloum',
    activeOrderIds: ['DOC-4418'],
  },
  {
    id: 'crs-camara',
    name: 'Sékou Camara',
    phone: '622336688',
    state: CourierState.DISPONIBLE,
    zone: 'Dixinn',
    activeOrderIds: [],
  },
  {
    id: 'crs-barry',
    name: 'Alpha Barry',
    phone: '664778811',
    state: CourierState.DISPONIBLE,
    zone: 'Ratoma',
    activeOrderIds: [],
  },
  {
    id: 'crs-toure',
    name: 'Ousmane Touré',
    phone: '628990033',
    state: CourierState.HORS_LIGNE,
    zone: 'Matoto',
    activeOrderIds: [],
  },
];

/** A morning's traffic, including every way an order falls out of the path. */
const SEED_ORDERS: AdminOrderView[] = [
  {
    id: 'DOC-4421',
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.EN_ATTENTE,
    createdAt: minutesAgo(42),
    statusSince: minutesAgo(42),
    patientName: 'Mariama Condé',
    patientPhone: '622110044',
    deliveryAddress: 'Camayenne, Dixinn — immeuble Kaloum Plaza, 3e étage',
    deliveryNote: 'Appeler en arrivant, le portail est fermé',
    pharmacyId: 'est-pha-kaloum',
    pharmacyName: 'Pharmacie Démo du Port',
    clinicName: 'Clinique Ambroise Paré',
    total: gnf(185_000),
    patientShare: gnf(37_000),
    insurerShare: gnf(148_000),
    insurerName: 'NSIA Assurances',
    timeline: [
      { at: minutesAgo(42), label: 'Ordonnance envoyée par la patiente', actor: 'patient', status: OrderStatus.EN_ATTENTE },
    ],
  },
  {
    id: 'DOC-4420',
    kind: OrderKind.DIRECT,
    fulfilment: 'livraison',
    status: OrderStatus.ECHEC_PAIEMENT,
    createdAt: hoursAgo(2),
    statusSince: minutesAgo(35),
    patientName: 'Ousmane Baldé',
    patientPhone: '628774411',
    deliveryAddress: 'Madina, Matam — rue KA 021, près du marché',
    pharmacyId: 'ph-madina',
    pharmacyName: 'Pharmacie Madina Centre',
    total: gnf(64_000),
    patientShare: gnf(64_000),
    insurerShare: gnf(0),
    timeline: [
      { at: hoursAgo(2), label: 'Panier direct soumis', actor: 'patient', status: OrderStatus.EN_ATTENTE },
      { at: minutesAgo(52), label: 'Devis confirmé par la pharmacie', actor: 'pharmacie' },
      { at: minutesAgo(35), label: 'Paiement Mobile Money refusé (solde insuffisant)', actor: 'systeme', status: OrderStatus.ECHEC_PAIEMENT },
    ],
  },
  {
    id: 'DOC-4419',
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.REJETEE_PHARMACIE,
    createdAt: hoursAgo(3),
    statusSince: hoursAgo(1),
    patientName: 'Kadiatou Sow',
    patientPhone: '664220099',
    deliveryAddress: 'Ratoma, Kipé — cité de l’Air, villa 12',
    pharmacyId: 'ph-ratoma',
    pharmacyName: 'Pharmacie Ratoma',
    clinicName: 'Polyclinique Pasteur',
    total: gnf(240_000),
    patientShare: gnf(72_000),
    insurerShare: gnf(168_000),
    insurerName: 'Activa Assurances',
    timeline: [
      { at: hoursAgo(3), label: 'Ordonnance envoyée par la patiente', actor: 'patient', status: OrderStatus.EN_ATTENTE },
      { at: hoursAgo(1), label: 'Refusée : ordonnance illisible', actor: 'pharmacie', status: OrderStatus.REJETEE_PHARMACIE },
    ],
  },
  {
    id: 'DOC-4418',
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.EN_COURS_DE_LIVRAISON,
    createdAt: hoursAgo(4),
    statusSince: minutesAgo(25),
    patientName: 'Sékou Touré',
    patientPhone: '621993377',
    deliveryAddress: 'Kaloum, Almamya — avenue de la République, imm. Bellevue',
    pharmacyId: 'est-pha-kaloum',
    pharmacyName: 'Pharmacie Démo du Port',
    clinicName: 'Clinique Ambroise Paré',
    total: gnf(96_000),
    patientShare: gnf(19_200),
    insurerShare: gnf(76_800),
    insurerName: 'NSIA Assurances',
    courierId: 'crs-bah',
    courierName: 'Mamadou Bah',
    timeline: [
      { at: hoursAgo(4), label: 'Ordonnance envoyée par le patient', actor: 'patient', status: OrderStatus.EN_ATTENTE },
      { at: hoursAgo(3), label: 'Devis accepté et payé', actor: 'patient' },
      { at: minutesAgo(70), label: 'Préparation terminée', actor: 'pharmacie', status: OrderStatus.PREPARE },
      { at: minutesAgo(25), label: 'Colis scanné par Mamadou Bah', actor: 'coursier', status: OrderStatus.EN_COURS_DE_LIVRAISON },
    ],
  },
  {
    id: 'DOC-4417',
    kind: OrderKind.DIRECT,
    fulfilment: 'livraison',
    status: OrderStatus.PREPARE,
    createdAt: hoursAgo(2),
    statusSince: minutesAgo(48),
    patientName: 'Aïssatou Barry',
    patientPhone: '620887744',
    deliveryAddress: 'Dixinn, Belle-Vue — face à l’école Sainte-Marie',
    pharmacyId: 'ph-camayenne',
    pharmacyName: 'Pharmacie Camayenne',
    total: gnf(43_000),
    patientShare: gnf(43_000),
    insurerShare: gnf(0),
    timeline: [
      { at: hoursAgo(2), label: 'Panier direct soumis', actor: 'patient', status: OrderStatus.EN_ATTENTE },
      { at: minutesAgo(75), label: 'Stock et prix confirmés', actor: 'pharmacie' },
      { at: minutesAgo(48), label: 'Préparation terminée', actor: 'pharmacie', status: OrderStatus.PREPARE },
    ],
  },
  {
    id: 'DOC-4415',
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.LIVRAISON_ECHOUEE,
    createdAt: hoursAgo(6),
    statusSince: hoursAgo(2),
    patientName: 'Thierno Diallo',
    patientPhone: '621334455',
    deliveryAddress: 'Matoto, Gbessia — cité Chemin de Fer, bloc C',
    deliveryNote: 'Deuxième portail bleu après la mosquée',
    pharmacyId: 'ph-madina',
    pharmacyName: 'Pharmacie Madina Centre',
    clinicName: 'Clinique Ambroise Paré',
    total: gnf(128_000),
    patientShare: gnf(128_000),
    insurerShare: gnf(0),
    courierId: 'crs-toure',
    courierName: 'Ousmane Touré',
    timeline: [
      { at: hoursAgo(6), label: 'Ordonnance envoyée par le patient', actor: 'patient', status: OrderStatus.EN_ATTENTE },
      { at: hoursAgo(5), label: 'Devis accepté et payé', actor: 'patient' },
      { at: hoursAgo(4), label: 'Préparation terminée', actor: 'pharmacie', status: OrderStatus.PREPARE },
      { at: hoursAgo(3), label: 'Colis scanné par Ousmane Touré', actor: 'coursier', status: OrderStatus.EN_COURS_DE_LIVRAISON },
      { at: hoursAgo(2), label: 'Patient injoignable au domicile', actor: 'coursier', status: OrderStatus.LIVRAISON_ECHOUEE },
    ],
  },
  {
    id: 'DOC-4414',
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.EN_ATTENTE_ACCORD,
    createdAt: hoursAgo(5),
    statusSince: hoursAgo(4),
    patientName: 'Hadja Kadiatou Camara',
    patientPhone: '664112233',
    deliveryAddress: 'Ratoma, Nongo — résidence Les Palmiers',
    pharmacyId: 'ph-ratoma',
    pharmacyName: 'Pharmacie Ratoma',
    clinicName: 'Polyclinique Pasteur',
    total: gnf(760_000),
    patientShare: gnf(152_000),
    insurerShare: gnf(608_000),
    insurerName: 'NSIA Assurances',
    timeline: [
      { at: hoursAgo(5), label: 'Ordonnance envoyée par la patiente', actor: 'patient', status: OrderStatus.EN_ATTENTE },
      { at: hoursAgo(4), label: 'Accord préalable demandé à NSIA Assurances', actor: 'pharmacie', status: OrderStatus.EN_ATTENTE_ACCORD },
    ],
  },
  {
    id: 'DOC-4412',
    kind: OrderKind.DIRECT,
    fulfilment: 'livraison',
    status: OrderStatus.LIVRE,
    createdAt: hoursAgo(8),
    statusSince: hoursAgo(5),
    patientName: 'Alpha Oumar Barry',
    patientPhone: '622447788',
    deliveryAddress: 'Kaloum, Boulbinet — rue du Port',
    pharmacyId: 'est-pha-kaloum',
    pharmacyName: 'Pharmacie Démo du Port',
    total: gnf(27_000),
    patientShare: gnf(27_000),
    insurerShare: gnf(0),
    courierId: 'crs-camara',
    courierName: 'Sékou Camara',
    timeline: [
      { at: hoursAgo(8), label: 'Panier direct soumis', actor: 'patient', status: OrderStatus.EN_ATTENTE },
      { at: hoursAgo(7), label: 'Stock et prix confirmés, payé', actor: 'pharmacie' },
      { at: hoursAgo(6), label: 'Préparation terminée', actor: 'pharmacie', status: OrderStatus.PREPARE },
      { at: hoursAgo(6), label: 'Colis scanné par Sékou Camara', actor: 'coursier', status: OrderStatus.EN_COURS_DE_LIVRAISON },
      { at: hoursAgo(5), label: 'QR patient scanné à la porte', actor: 'coursier', status: OrderStatus.LIVRE },
    ],
  },
  {
    id: 'DOC-4409',
    kind: OrderKind.ORDONNANCE,
    fulfilment: 'livraison',
    status: OrderStatus.LIVRE,
    createdAt: hoursAgo(26),
    statusSince: hoursAgo(23),
    patientName: 'Mariama Condé',
    patientPhone: '622110044',
    deliveryAddress: 'Camayenne, Dixinn — immeuble Kaloum Plaza, 3e étage',
    pharmacyId: 'ph-camayenne',
    pharmacyName: 'Pharmacie Camayenne',
    clinicName: 'Clinique Ambroise Paré',
    total: gnf(312_000),
    patientShare: gnf(62_400),
    insurerShare: gnf(249_600),
    insurerName: 'NSIA Assurances',
    courierId: 'crs-barry',
    courierName: 'Alpha Barry',
    timeline: [
      { at: hoursAgo(26), label: 'Ordonnance envoyée par la patiente', actor: 'patient', status: OrderStatus.EN_ATTENTE },
      { at: hoursAgo(25), label: 'Attestation confirmée par la clinique', actor: 'clinique' },
      { at: hoursAgo(24), label: 'Préparation terminée', actor: 'pharmacie', status: OrderStatus.PREPARE },
      { at: hoursAgo(24), label: 'Colis scanné par Alpha Barry', actor: 'coursier', status: OrderStatus.EN_COURS_DE_LIVRAISON },
      { at: hoursAgo(23), label: 'QR patient scanné à la porte', actor: 'coursier', status: OrderStatus.LIVRE },
    ],
  },
];

const SEED_INCIDENTS: Incident[] = [
  {
    id: 'INC-318',
    openedAt: minutesAgo(18),
    source: 'patient',
    reporter: 'Thierno Diallo',
    reporterPhone: '621334455',
    orderId: 'DOC-4415',
    subject: 'Coursier jamais arrivé',
    body: 'J’ai attendu toute la matinée, personne n’est venu et personne ne m’a appelé. J’ai payé 128 000 GNF.',
    severity: IncidentSeverity.HAUTE,
    status: IncidentStatus.OUVERT,
    notes: [],
  },
  {
    id: 'INC-317',
    openedAt: hoursAgo(2),
    source: 'pharmacie',
    reporter: 'Pharmacie Ratoma',
    reporterPhone: '664220011',
    orderId: 'DOC-4414',
    subject: 'Accord assureur sans réponse depuis 4 h',
    body: 'NSIA ne répond pas sur l’accord préalable. Le patient rappelle toutes les heures.',
    severity: IncidentSeverity.NORMALE,
    status: IncidentStatus.EN_COURS,
    assignedTo: 'Ibrahima Keïta',
    notes: [
      {
        at: hoursAgo(1),
        author: 'Ibrahima Keïta',
        body: 'Relance envoyée au gestionnaire NSIA. Rappel prévu à 15h.',
      },
    ],
  },
  {
    id: 'INC-315',
    openedAt: hoursAgo(5),
    source: 'patient',
    reporter: 'Kadiatou Sow',
    reporterPhone: '664220099',
    orderId: 'DOC-4419',
    subject: 'Ordonnance refusée, pas de remboursement',
    body: 'La pharmacie a refusé mon ordonnance parce qu’elle était illisible mais je n’ai rien reçu en retour.',
    severity: IncidentSeverity.HAUTE,
    status: IncidentStatus.OUVERT,
    notes: [],
  },
  {
    id: 'INC-311',
    openedAt: hoursAgo(9),
    source: 'coursier',
    reporter: 'Sékou Camara',
    orderId: 'DOC-4412',
    subject: 'Adresse incomplète',
    body: 'Le numéro de rue n’existe pas à Boulbinet, j’ai dû appeler le patient.',
    severity: IncidentSeverity.BASSE,
    status: IncidentStatus.RESOLU,
    assignedTo: 'Fatoumata Diallo',
    notes: [],
    resolution: {
      at: hoursAgo(7),
      by: 'Fatoumata Diallo',
      body: 'Adresse corrigée dans le profil patient. Livraison effectuée.',
    },
  },
];

/* ------------------------------------------------------------------ store */

export type StoreValue = {
  orders: AdminOrderView[];
  couriers: Courier[];
  incidents: Incident[];

  orderById: (id: string) => AdminOrderView | undefined;

  /** Nudge the pharmacy. Logs, does not move the order. */
  chasePharmacy: (orderId: string) => Promise<ActionResult>;
  assignCourier: (orderId: string, courierId: string) => Promise<ActionResult>;
  retryDelivery: (orderId: string) => Promise<ActionResult>;
  markReturned: (orderId: string) => Promise<ActionResult>;
  markDelivered: (orderId: string) => Promise<ActionResult>;
  cancelOrder: (orderId: string, reason: string) => Promise<ActionResult>;
  refundOrder: (orderId: string, amount: Gnf, reason: string) => Promise<ActionResult>;

  assignIncident: (incidentId: string) => Promise<ActionResult>;
  addIncidentNote: (incidentId: string, body: string) => Promise<ActionResult>;
  resolveIncident: (incidentId: string, body: string) => Promise<ActionResult>;
};

export const StoreContext = createContext<StoreValue | null>(null);

/** The mock decides on the spot; the context exposes every action as async, like the server. */
type Sync<F> = F extends (...args: infer A) => Promise<infer R> ? (...args: A) => R : never;

/** The in-browser mock: seeded data, rules applied here. */
function MockStoreProvider({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState(SEED_ORDERS);
  const [couriers, setCouriers] = useState(SEED_COURIERS);
  const [incidents, setIncidents] = useState(SEED_INCIDENTS);

  // This provider only ever mounts inside the auth gate, so there is always an
  // agent; the fallback exists to satisfy the type, not to be used.
  const { session } = useSession();
  const agent = session?.agent ?? AGENTS[0];

  const patchOrder = useCallback(
    (id: string, fn: (order: AdminOrderView) => AdminOrderView) => {
      setOrders((current) => current.map((order) => (order.id === id ? fn(order) : order)));
    },
    [],
  );

  /**
   * Moves an order and records why, in one step.
   *
   * Status changes and the timeline are written together on purpose: an order
   * whose status moved without an entry saying who moved it is exactly the
   * record ops cannot reconstruct three days later when the patient calls back.
   */
  const transition = useCallback(
    (id: string, to: OrderStatusType, event: Omit<OrderEvent, 'at' | 'status'>): ActionResult => {
      const order = orders.find((o) => o.id === id);
      if (!order) return { ok: false, message: 'Commande introuvable' };
      if (!canTransitionFor(order.fulfilment, order.status, to)) {
        return {
          ok: false,
          message: `Transition refusée : ${order.status} → ${to}`,
        };
      }

      const at = new Date();
      patchOrder(id, (current) => {
        // Belt and braces: the guard above already checked, and the machine
        // checks again on the write regardless of what the screen believed.
        assertTransitionFor(current.fulfilment, current.status, to);
        return {
          ...current,
          status: to,
          statusSince: at,
          timeline: [...current.timeline, { ...event, at, status: to }],
        };
      });
      return OK;
    },
    [orders, patchOrder],
  );

  const log = useCallback(
    (id: string, event: Omit<OrderEvent, 'at'>) => {
      patchOrder(id, (current) => ({
        ...current,
        timeline: [...current.timeline, { ...event, at: new Date() }],
      }));
    },
    [patchOrder],
  );

  const orderById = useCallback(
    (id: string) => orders.find((order) => order.id === id),
    [orders],
  );

  const chasePharmacy = useCallback<Sync<StoreValue['chasePharmacy']>>(
    (orderId) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, message: 'Commande introuvable' };
      log(orderId, { label: `Relance envoyée à ${order.pharmacyName}`, actor: 'ops' });
      return OK;
    },
    [orders, log],
  );

  const assignCourier = useCallback<Sync<StoreValue['assignCourier']>>(
    (orderId, courierId) => {
      const order = orders.find((o) => o.id === orderId);
      const courier = couriers.find((c) => c.id === courierId);
      if (!order) return { ok: false, message: 'Commande introuvable' };
      if (!courier) return { ok: false, message: 'Coursier introuvable' };

      const check = canAssign(courier);
      if (!check.ok) return { ok: false, message: check.reason };

      // A bag only leaves once it is prepared and paid — the escrow rule. The
      // state machine is what says so; dispatch does not get an exception.
      const result = transition(orderId, OrderStatus.EN_COURS_DE_LIVRAISON, {
        label: `Course affectée à ${courier.name} par ${agent.name}`,
        actor: 'ops',
      });
      if (!result.ok) return result;

      patchOrder(orderId, (current) => ({
        ...current,
        courierId: courier.id,
        courierName: courier.name,
      }));
      setCouriers((current) =>
        current.map((c) =>
          c.id === courierId
            ? {
                ...c,
                state: CourierState.EN_COURSE,
                activeOrderIds: [...c.activeOrderIds, orderId],
              }
            : c,
        ),
      );
      return OK;
    },
    [orders, couriers, transition, patchOrder, agent],
  );

  const retryDelivery = useCallback<Sync<StoreValue['retryDelivery']>>(
    (orderId) =>
      transition(orderId, OrderStatus.EN_COURS_DE_LIVRAISON, {
        label: `Nouvelle tentative planifiée par ${agent.name}`,
        actor: 'ops',
      }),
    [transition, agent],
  );

  const releaseCourier = useCallback((orderId: string) => {
    setCouriers((current) =>
      current.map((c) => {
        if (!c.activeOrderIds.includes(orderId)) return c;
        const activeOrderIds = c.activeOrderIds.filter((id) => id !== orderId);
        return {
          ...c,
          activeOrderIds,
          // Coming off the last run makes a courier available again — but never
          // drags someone who has gone offline back on shift.
          state:
            c.state === CourierState.HORS_LIGNE
              ? c.state
              : activeOrderIds.length === 0
                ? CourierState.DISPONIBLE
                : CourierState.EN_COURSE,
        };
      }),
    );
  }, []);

  const markReturned = useCallback<Sync<StoreValue['markReturned']>>(
    (orderId) => {
      const result = transition(orderId, OrderStatus.RETOURNEE, {
        label: `Colis retourné à la pharmacie, clôturé par ${agent.name}`,
        actor: 'ops',
      });
      if (result.ok) releaseCourier(orderId);
      return result;
    },
    [transition, agent, releaseCourier],
  );

  const markDelivered = useCallback<Sync<StoreValue['markDelivered']>>(
    (orderId) => {
      const result = transition(orderId, OrderStatus.LIVRE, {
        label: `Livraison confirmée manuellement par ${agent.name}`,
        actor: 'ops',
      });
      if (result.ok) releaseCourier(orderId);
      return result;
    },
    [transition, agent, releaseCourier],
  );

  const cancelOrder = useCallback<Sync<StoreValue['cancelOrder']>>(
    (orderId, reason) => {
      // Checked here, not only in the screen that hides the button.
      const permission = canCancel(agent.role);
      if (!permission.allowed) return { ok: false, message: permission.reason };

      const result = transition(orderId, OrderStatus.ANNULEE_PATIENT, {
        label: `Annulée par ${agent.name} — ${reason}`,
        actor: 'ops',
      });
      if (result.ok) releaseCourier(orderId);
      return result;
    },
    [transition, agent, releaseCourier],
  );

  const refundOrder = useCallback<Sync<StoreValue['refundOrder']>>(
    (orderId, amount, reason) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, message: 'Commande introuvable' };
      if (order.refund) return { ok: false, message: 'Cette commande a déjà été remboursée' };

      // The patient is only ever refunded what the patient paid. The insurer's
      // share goes back on the claim, not into somebody's Mobile Money wallet.
      if (amount > order.patientShare) {
        return {
          ok: false,
          message: 'Le remboursement ne peut pas dépasser la part patient',
        };
      }

      const permission = canRefund(agent.role, amount);
      if (!permission.allowed) return { ok: false, message: permission.reason };

      patchOrder(orderId, (current) => ({
        ...current,
        refund: { amount, reason, at: new Date(), by: agent.name },
        timeline: [
          ...current.timeline,
          {
            at: new Date(),
            label: `Remboursement de ${amount.toLocaleString('fr-FR')} GNF émis par ${agent.name} — ${reason}`,
            actor: 'ops' as const,
          },
        ],
      }));
      return OK;
    },
    [orders, patchOrder, agent],
  );

  const patchIncident = useCallback((id: string, fn: (incident: Incident) => Incident) => {
    setIncidents((current) => current.map((i) => (i.id === id ? fn(i) : i)));
  }, []);

  const assignIncident = useCallback<Sync<StoreValue['assignIncident']>>(
    (incidentId) => {
      patchIncident(incidentId, (incident) =>
        incident.status === IncidentStatus.OUVERT
          ? { ...incident, status: IncidentStatus.EN_COURS, assignedTo: agent.name }
          : incident,
      );
      return OK;
    },
    [patchIncident, agent],
  );

  const addIncidentNote = useCallback<Sync<StoreValue['addIncidentNote']>>(
    (incidentId, body) => {
      if (!body.trim()) return { ok: false, message: 'La note est vide' };
      patchIncident(incidentId, (incident) => ({
        ...incident,
        notes: [...incident.notes, { at: new Date(), author: agent.name, body: body.trim() }],
      }));
      return OK;
    },
    [patchIncident, agent],
  );

  const resolveIncident = useCallback<Sync<StoreValue['resolveIncident']>>(
    (incidentId, body) => {
      if (!body.trim()) return { ok: false, message: 'Expliquez la résolution' };
      patchIncident(incidentId, (incident) => ({
        ...incident,
        status: IncidentStatus.RESOLU,
        resolution: { at: new Date(), by: agent.name, body: body.trim() },
      }));
      return OK;
    },
    [patchIncident, agent],
  );

  const value = useMemo(
    () => ({
      orders,
      couriers,
      incidents,
      orderById,
      chasePharmacy: async (...args: Parameters<typeof chasePharmacy>) => chasePharmacy(...args),
      assignCourier: async (...args: Parameters<typeof assignCourier>) => assignCourier(...args),
      retryDelivery: async (...args: Parameters<typeof retryDelivery>) => retryDelivery(...args),
      markReturned: async (...args: Parameters<typeof markReturned>) => markReturned(...args),
      markDelivered: async (...args: Parameters<typeof markDelivered>) => markDelivered(...args),
      cancelOrder: async (...args: Parameters<typeof cancelOrder>) => cancelOrder(...args),
      refundOrder: async (...args: Parameters<typeof refundOrder>) => refundOrder(...args),
      assignIncident: async (...args: Parameters<typeof assignIncident>) => assignIncident(...args),
      addIncidentNote: async (...args: Parameters<typeof addIncidentNote>) => addIncidentNote(...args),
      resolveIncident: async (...args: Parameters<typeof resolveIncident>) => resolveIncident(...args),
    }),
    [
      orders,
      couriers,
      incidents,
      orderById,
      chasePharmacy,
      assignCourier,
      retryDelivery,
      markReturned,
      markDelivered,
      cancelOrder,
      refundOrder,
      assignIncident,
      addIncidentNote,
      resolveIncident,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

/** Mock unless `NEXT_PUBLIC_API_URL` is set; then the backend (FRONTEND-API §4.7). */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  return USE_BACKEND ? <BackendStoreProvider>{children}</BackendStoreProvider> : <MockStoreProvider>{children}</MockStoreProvider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside a StoreProvider');
  return value;
}

/** Platform totals for the dashboard, computed once. */
export function useTodayTotals() {
  const { orders } = useStore();
  return useMemo(() => {
    const delivered = orders.filter((o) => o.status === OrderStatus.LIVRE);
    const revenue = addGnf(...delivered.map((o) => o.total));
    return { delivered: delivered.length, revenue, total: orders.length };
  }, [orders]);
}
