/**
 * What an ops account may do, as distinct from what it may see.
 *
 * Everyone who signs into this console sees the same queues — an agent cannot
 * help with an order they are not allowed to look at, and hiding rows from the
 * person answering the phone only produces "I can't see anything on my side".
 * The role gates *writes*, and only the ones that move money or close an order
 * against the patient's wishes.
 *
 * The refund cap is the reason this module exists at all. It is expressed in
 * whole GNF like every other amount on the platform, and it is checked in the
 * store rather than in a screen, so a button added later cannot route around
 * it.
 */

import { gnf, type Gnf } from '@doctoli/domain/money';

export const OpsRole = {
  /** Answers the phone, chases pharmacies, dispatches couriers. */
  AGENT: 'agent',
  /** Everything an agent can do, plus the irreversible money decisions. */
  SUPERVISEUR: 'superviseur',
} as const;

export type OpsRole = (typeof OpsRole)[keyof typeof OpsRole];

export function roleLabel(role: OpsRole): string {
  return role === OpsRole.SUPERVISEUR ? 'Superviseur' : 'Agent';
}

/**
 * The most an agent may refund without a supervisor.
 *
 * 500 000 GNF is roughly a large single order: high enough that the common
 * case — a refused prescription, a failed delivery — is settled by whoever the
 * patient is already talking to, and low enough that nothing unusual is settled
 * alone.
 */
export const AGENT_REFUND_CAP: Gnf = gnf(500_000);

export type Capability =
  | 'order.cancel'
  | 'order.refund'
  | 'order.reassign'
  | 'courier.assign'
  | 'incident.resolve';

const AGENT_CAPABILITIES: readonly Capability[] = [
  'order.reassign',
  'courier.assign',
  'incident.resolve',
  'order.refund',
];

export function hasCapability(role: OpsRole, capability: Capability): boolean {
  if (role === OpsRole.SUPERVISEUR) return true;
  return AGENT_CAPABILITIES.includes(capability);
}

export type Permission = { allowed: true } | { allowed: false; reason: string };

export const ALLOWED: Permission = { allowed: true };

/**
 * Whether this account may refund this amount.
 *
 * Returns the reason on refusal rather than a bare `false`: "vous ne pouvez pas"
 * makes an agent try again, "au-dessus de votre plafond, demandez à un
 * superviseur" tells them who to ask.
 */
export function canRefund(role: OpsRole, amount: Gnf): Permission {
  if (role === OpsRole.SUPERVISEUR) return ALLOWED;
  if (!hasCapability(role, 'order.refund')) {
    return { allowed: false, reason: 'Votre rôle ne permet pas les remboursements' };
  }
  if (amount > AGENT_REFUND_CAP) {
    return {
      allowed: false,
      reason: 'Montant au-dessus de votre plafond — un superviseur doit valider',
    };
  }
  return ALLOWED;
}

/**
 * Cancelling an order the patient has already paid for is a supervisor act,
 * because it is the one action here that a patient can neither undo nor appeal
 * inside the app.
 */
export function canCancel(role: OpsRole): Permission {
  return hasCapability(role, 'order.cancel')
    ? ALLOWED
    : { allowed: false, reason: 'Seul un superviseur peut annuler une commande payée' };
}
