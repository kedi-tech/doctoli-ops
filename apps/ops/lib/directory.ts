/**
 * Who may sign into the operations console.
 *
 * Same credential model as the rest of the platform: the account is a person,
 * authenticated by their own number and a one-time code, so there is one SMS
 * gateway and no password store anywhere. There is deliberately no shared
 * "ops@doctoli" login — every refund and every cancellation is signed with a
 * name, and a shared account is a name nobody has to answer for.
 *
 * Stands in for the staff registry the real API will own. Adding an agent is an
 * administrative act performed in the governance console, not something this
 * app can do to itself.
 */

import { OpsRole } from '@/lib/domain/permissions';

export type OpsAgent = {
  id: string;
  /** The credential: possession of this SIM is what proves identity. */
  phone: string;
  name: string;
  role: OpsRole;
  /** Shown in the rail so a shared desk always says who is signed in. */
  team: string;
};

export const AGENTS: OpsAgent[] = [
  {
    id: 'ops-diallo',
    phone: '621004455',
    name: 'Fatoumata Diallo',
    role: OpsRole.AGENT,
    team: 'Support patients',
  },
  {
    id: 'ops-keita',
    phone: '622889900',
    name: 'Ibrahima Keïta',
    role: OpsRole.AGENT,
    team: 'Dispatch',
  },
  {
    id: 'ops-sow',
    phone: '664551122',
    name: 'Aïssatou Sow',
    role: OpsRole.SUPERVISEUR,
    team: 'Supervision',
  },
];

/**
 * Resolves a number to an account. Returns undefined for a number nobody has
 * registered — the console says so plainly rather than inventing an account.
 */
export function findAgentByPhone(phone: string): OpsAgent | undefined {
  return AGENTS.find((agent) => agent.phone === phone);
}

export function findAgentById(id: string): OpsAgent | undefined {
  return AGENTS.find((agent) => agent.id === id);
}
