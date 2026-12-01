/**
 * What an operations agent may see, and what they may do about it.
 *
 * This mirrors the pharmacy's `domain/dto.ts` and the patient app's: there is
 * deliberately no whole `Order` type here, only ops' projection of one. The
 * projection is the privacy rule — not a habit of the UI, which can be
 * forgotten on the next screen someone adds.
 *
 * Ops is the mirror image of the pharmacy counter, and it is worth being
 * explicit about why:
 *
 *   - The **counter** knows what is in the bag and not where it goes.
 *     `PharmacistOrderView.deliveryAddress` is typed `never`.
 *   - **Ops** knows where it goes and not what is in it. An agent chasing a
 *     courier needs the address and the patient's phone; they have no business
 *     reading a diagnosis to do it, so the clinical fields below are `never`.
 *
 * Between them the two roles can run a delivery, and neither one holds the
 * whole record. That is the shape the real API must keep when it replaces the
 * mock: a screen that tries to render a diagnosis here does not compile.
 */

import type { Gnf } from '@doctoli/domain/money';
import { OrderStatus, canTransitionFor, isTerminal, type Fulfilment } from '@doctoli/domain/order';

/* ------------------------------------------------------------------ orders */

export const OrderKind = {
  /** Photographed prescription. The only path where insurance applies. */
  ORDONNANCE: 'ordonnance',
  /** Patient picked from the catalogue themselves. Always paid in full. */
  DIRECT: 'direct',
} as const;

export type OrderKind = (typeof OrderKind)[keyof typeof OrderKind];

export function kindLabel(kind: OrderKind): string {
  return kind === OrderKind.ORDONNANCE ? 'Ordonnance' : 'Commande directe';
}

/**
 * One entry in an order's history.
 *
 * Ops' primary question is never "what is this order?" but "why has it been
 * sitting there since 11h?", and that is answered by the sequence, not by the
 * current status. The timeline is therefore part of the view rather than
 * something a detail screen fetches separately.
 */
export type OrderEvent = {
  at: Date;
  /** Human-readable, already in French — this is a log, not a status enum. */
  label: string;
  /** Who or what caused it. `systeme` covers timers and webhooks. */
  actor: 'patient' | 'pharmacie' | 'clinique' | 'coursier' | 'ops' | 'systeme';
  /** Set when the event was a status change, for the stepper. */
  status?: OrderStatus;
};

export type AdminOrderView = {
  /** The reference everyone quotes on the phone, e.g. `DOC-4417`. */
  id: string;
  kind: OrderKind;
  /**
   * Collected at the counter, or delivered. Decides which moves exist: a
   * pickup order never meets a courier, a delivery order never leaves across
   * the counter.
   */
  fulfilment: Fulfilment;
  status: OrderStatus;
  createdAt: Date;
  /** When the status last moved. What the SLA is measured from. */
  statusSince: Date;

  /* Who and where. Ops holds this precisely because the pharmacy does not. */
  patientName: string;
  patientPhone: string;
  deliveryAddress: string;
  deliveryNote?: string;

  pharmacyId: string;
  pharmacyName: string;
  /** Named on the prescription; absent on a direct basket. */
  clinicName?: string;

  /* Money. Integer GNF throughout — see `domain/money`. */
  total: Gnf;
  patientShare: Gnf;
  insurerShare: Gnf;
  insurerName?: string;

  courierId?: string;
  courierName?: string;

  timeline: OrderEvent[];
  /** Set once ops has refunded, so the action cannot be taken twice. */
  refund?: { amount: Gnf; reason: string; at: Date; by: string };

  /**
   * Absent by design. Ops runs the logistics of an order; it does not read the
   * medicine. Typing these `never` is what makes that a compile error rather
   * than a code-review note.
   */
  prescriptionImageUri?: never;
  diagnosis?: never;
  prescriptionLines?: never;
  consultationNotes?: never;
  patientAllergies?: never;
};

export function fulfilmentLabel(fulfilment: Fulfilment): string {
  return fulfilment === 'retrait' ? 'Retrait en pharmacie' : 'Livraison';
}

/** Whether the state machine allows this move for this order's fulfilment. */
export function canMoveTo(
  order: Pick<AdminOrderView, 'fulfilment' | 'status'>,
  to: OrderStatus,
): boolean {
  return canTransitionFor(order.fulfilment, order.status, to);
}

/** Dispatching a courier exists only for a delivery order. */
export function canDispatch(order: Pick<AdminOrderView, 'fulfilment' | 'status'>): boolean {
  return canMoveTo(order, OrderStatus.EN_COURS_DE_LIVRAISON);
}

/** Status labels as ops says them — blunter than the patient's wording. */
const OPS_LABELS: Record<OrderStatus, string> = {
  EN_ATTENTE: 'En attente pharmacie',
  EN_ATTENTE_ACCORD: 'Attente accord assureur',
  PREPARE: 'Préparée, à enlever',
  EN_COURS_DE_LIVRAISON: 'En livraison',
  LIVRE: 'Livrée',
  REJETEE_PHARMACIE: 'Refusée par la pharmacie',
  ANNULEE_PATIENT: 'Annulée par le patient',
  EXPIREE: 'Expirée',
  ECHEC_PAIEMENT: 'Paiement échoué',
  LIVRAISON_ECHOUEE: 'Livraison non aboutie',
  RETOURNEE: 'Retournée',
};

export function opsLabel(status: OrderStatus): string {
  return OPS_LABELS[status];
}

/** How a status should read as a chip: tint plus, always, a word. */
export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const STATUS_TONES: Record<OrderStatus, Tone> = {
  EN_ATTENTE: 'warning',
  EN_ATTENTE_ACCORD: 'warning',
  PREPARE: 'info',
  EN_COURS_DE_LIVRAISON: 'info',
  LIVRE: 'success',
  REJETEE_PHARMACIE: 'danger',
  ANNULEE_PATIENT: 'neutral',
  EXPIREE: 'neutral',
  ECHEC_PAIEMENT: 'danger',
  LIVRAISON_ECHOUEE: 'danger',
  RETOURNEE: 'neutral',
};

export function statusTone(status: OrderStatus): Tone {
  return STATUS_TONES[status];
}

/* --------------------------------------------------------------------- SLA */

/**
 * How long an order may sit in a status before ops is expected to touch it.
 *
 * These are minutes, and they are deliberately per-status rather than one
 * global "old order" threshold: a quote that has not come back in 20 minutes is
 * a problem, while a courier who has been on the road 20 minutes is simply
 * doing the job. A single threshold produces a queue that is either full of
 * false alarms or silent when it matters.
 *
 * Terminal statuses have no target — nothing is owed on an order that is
 * finished, refused or refunded.
 */
const SLA_MINUTES: Partial<Record<OrderStatus, number>> = {
  EN_ATTENTE: 20,
  EN_ATTENTE_ACCORD: 120,
  PREPARE: 30,
  EN_COURS_DE_LIVRAISON: 90,
  LIVRAISON_ECHOUEE: 60,
};

export type SlaState = {
  /** Undefined when the status carries no target at all. */
  targetMinutes?: number;
  ageMinutes: number;
  /** True once the target is passed. */
  breached: boolean;
  /** 0–1, for the meter. Clamped, so a very old order does not overflow it. */
  ratio: number;
};

export function slaState(order: AdminOrderView, now: Date = new Date()): SlaState {
  const ageMinutes = Math.max(0, Math.floor((now.getTime() - order.statusSince.getTime()) / 60_000));
  const targetMinutes = isTerminal(order.status) ? undefined : SLA_MINUTES[order.status];

  if (targetMinutes === undefined) {
    return { ageMinutes, breached: false, ratio: 0 };
  }
  return {
    targetMinutes,
    ageMinutes,
    breached: ageMinutes > targetMinutes,
    ratio: Math.min(1, ageMinutes / targetMinutes),
  };
}

/**
 * Why an order is on the "à traiter" list.
 *
 * Returned as a reason rather than a boolean because the queue is sorted by
 * what is wrong, and because an agent picking up a row should be told what they
 * are being asked to do before they open it.
 */
export type AttentionReason =
  | { kind: 'sla'; label: string }
  | { kind: 'payment'; label: string }
  | { kind: 'delivery'; label: string }
  | { kind: 'refusal'; label: string };

export function attentionReason(
  order: AdminOrderView,
  now: Date = new Date(),
): AttentionReason | undefined {
  if (order.status === OrderStatus.ECHEC_PAIEMENT) {
    return { kind: 'payment', label: 'Paiement échoué — relancer ou annuler' };
  }
  if (order.status === OrderStatus.LIVRAISON_ECHOUEE) {
    return { kind: 'delivery', label: 'Livraison non aboutie — replanifier ou retourner' };
  }
  if (order.status === OrderStatus.REJETEE_PHARMACIE && !order.refund) {
    return { kind: 'refusal', label: 'Refusée — rembourser le patient' };
  }
  const sla = slaState(order, now);
  if (sla.breached) {
    return { kind: 'sla', label: `${opsLabel(order.status)} depuis ${sla.ageMinutes} min` };
  }
  return undefined;
}

/** Severity order for the queue: money first, then people, then clocks. */
const ATTENTION_RANK: Record<AttentionReason['kind'], number> = {
  payment: 0,
  refusal: 1,
  delivery: 2,
  sla: 3,
};

export function compareByAttention(
  a: AdminOrderView,
  b: AdminOrderView,
  now: Date = new Date(),
): number {
  const ra = attentionReason(a, now);
  const rb = attentionReason(b, now);
  if (ra && rb) {
    const byKind = ATTENTION_RANK[ra.kind] - ATTENTION_RANK[rb.kind];
    if (byKind !== 0) return byKind;
    return a.statusSince.getTime() - b.statusSince.getTime();
  }
  if (ra) return -1;
  if (rb) return 1;
  return b.createdAt.getTime() - a.createdAt.getTime();
}

/* --------------------------------------------------------------- couriers */

export const CourierState = {
  DISPONIBLE: 'disponible',
  EN_COURSE: 'en_course',
  HORS_LIGNE: 'hors_ligne',
} as const;

export type CourierState = (typeof CourierState)[keyof typeof CourierState];

export type Courier = {
  id: string;
  name: string;
  phone: string;
  state: CourierState;
  /** Which commune they are working today; dispatch reads this first. */
  zone: string;
  /** Orders currently on this courier. Ops caps a run at three bags. */
  activeOrderIds: string[];
};

export const MAX_ACTIVE_RUNS = 3;

export function courierStateLabel(state: CourierState): string {
  switch (state) {
    case CourierState.DISPONIBLE:
      return 'Disponible';
    case CourierState.EN_COURSE:
      return 'En course';
    case CourierState.HORS_LIGNE:
      return 'Hors ligne';
  }
}

/**
 * Whether this courier can take another bag.
 *
 * A courier who is offline is not "busy", they are not working — the two are
 * different refusals and dispatch must say which, or an agent will keep
 * retrying an assignment that can never succeed.
 */
export type AssignmentCheck = { ok: true } | { ok: false; reason: string };

export function canAssign(courier: Courier): AssignmentCheck {
  if (courier.state === CourierState.HORS_LIGNE) {
    return { ok: false, reason: 'Coursier hors ligne' };
  }
  if (courier.activeOrderIds.length >= MAX_ACTIVE_RUNS) {
    return { ok: false, reason: `Déjà ${MAX_ACTIVE_RUNS} courses en cours` };
  }
  return { ok: true };
}

/* -------------------------------------------------------------- incidents */

export const IncidentStatus = {
  OUVERT: 'ouvert',
  EN_COURS: 'en_cours',
  RESOLU: 'resolu',
} as const;

export type IncidentStatus = (typeof IncidentStatus)[keyof typeof IncidentStatus];

export const IncidentSeverity = {
  BASSE: 'basse',
  NORMALE: 'normale',
  HAUTE: 'haute',
} as const;

export type IncidentSeverity = (typeof IncidentSeverity)[keyof typeof IncidentSeverity];

export type IncidentSource = 'patient' | 'pharmacie' | 'coursier' | 'clinique';

export type Incident = {
  id: string;
  openedAt: Date;
  source: IncidentSource;
  /** Who reported it — a patient's name, or an officine's. */
  reporter: string;
  reporterPhone?: string;
  /** The order it concerns, when it concerns one. */
  orderId?: string;
  subject: string;
  body: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  assignedTo?: string;
  notes: { at: Date; author: string; body: string }[];
  resolution?: { at: Date; by: string; body: string };
};

export function severityTone(severity: IncidentSeverity): Tone {
  switch (severity) {
    case IncidentSeverity.HAUTE:
      return 'danger';
    case IncidentSeverity.NORMALE:
      return 'warning';
    case IncidentSeverity.BASSE:
      return 'neutral';
  }
}

export function incidentStatusLabel(status: IncidentStatus): string {
  switch (status) {
    case IncidentStatus.OUVERT:
      return 'Ouvert';
    case IncidentStatus.EN_COURS:
      return 'En cours';
    case IncidentStatus.RESOLU:
      return 'Résolu';
  }
}

export function isIncidentOpen(status: IncidentStatus): boolean {
  return status !== IncidentStatus.RESOLU;
}

/* ------------------------------------------------------------- formatting */

/** `DOC-4417` → the short form used in dense columns. */
export function shortRef(orderId: string): string {
  return orderId.replace(/^DOC-/, '#');
}

export function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(date);
}
