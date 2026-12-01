'use client';

/**
 * Who is signed in.
 *
 * The account is an **ops agent**, authenticated by phone and a one-time code —
 * the same credential the patient, pharmacy and clinic apps use. The role
 * (agent or supervisor) comes attached to the account and is never chosen in
 * the UI, for the same reason the clinic console does not let a doctor pick
 * their clinic: it is a property of who you are, not a preference.
 *
 * The stored session is read through `useSyncExternalStore` rather than an
 * effect that calls `setState`. `localStorage` genuinely is an external store,
 * and modelling it as one buys two things: no cascading render on every mount,
 * and a `storage` subscription — so signing out at a shared ops desk signs out
 * every tab of it, not just the one that was clicked.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { recordSignIn, useIdleSignOut } from '@doctoli/console-session';
import { DEMO_OTP_CODE } from '@doctoli/domain/session-policy';
import { formatPhone, isValidGuineanMobile, normalisePhone } from '@doctoli/domain/session';

import { findAgentById, findAgentByPhone, type OpsAgent } from '@/lib/directory';
import { backend, USE_BACKEND } from '@/lib/backend/client';
import { OpsRole } from '@/lib/domain/permissions';
import type { ServerSession } from '@doctoli/api-client';


const STORAGE_KEY = 'doctoli.ops.session';

export type OpsSession = {
  token: string;
  agent: OpsAgent;
};

/**
 * `loading` is its own state rather than `session === null`, because the two
 * mean different things to the UI: one shows the splash, the other shows the
 * sign-in screen. Collapsing them is how a returning user gets a login form
 * flashed at them on every reload.
 */
type Status = 'loading' | 'signed-out' | 'signed-in';

/** Why the last sign-out happened; the sign-in screen explains an idle one. */
export type SignOutReason = 'idle' | 'manual' | null;

type SessionState = {
  status: Status;
  session: OpsSession | null;
  signOutReason: SignOutReason;
};

const LOADING: SessionState = { status: 'loading', session: null, signOutReason: null };
const SIGNED_OUT: SessionState = { status: 'signed-out', session: null, signOutReason: null };

/* ------------------------------------------------ the external store itself */

const listeners = new Set<() => void>();
let snapshot: SessionState | null = null;

/** The server's session as the console's: the agent and the role that gates refunds. */
function toOpsSession(server: ServerSession, token: string): OpsSession {
  return {
    token,
    agent: {
      id: server.accountId,
      phone: server.phone,
      name: server.fullName ?? '',
      role: server.role.toLowerCase() === OpsRole.SUPERVISEUR ? OpsRole.SUPERVISEUR : OpsRole.AGENT,
      team: '',
    },
  };
}

let restoring = false;

/** Against the backend: the refresh token in sessionStorage is the session; ask the server who it is. */
function restoreFromServer() {
  if (restoring) return;
  restoring = true;
  void backend.restore().then(async (server) => {
    const token = (await backend.http.tokens.load())?.accessToken ?? '';
    publish(server ? { status: 'signed-in', session: toOpsSession(server, token), signOutReason: null } : SIGNED_OUT);
  });
}

function readStorage(): SessionState {
  if (USE_BACKEND) {
    restoreFromServer();
    return LOADING;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      // Only the agent's id is persisted; the account and its role are
      // re-resolved on every launch. Somebody demoted from supervisor yesterday
      // must not carry yesterday's role around in a stale copy of their own
      // record — that role is what gates refunds.
      const { agentId } = JSON.parse(raw) as { agentId?: string };
      const agent = agentId ? findAgentById(agentId) : undefined;
      if (agent) {
        return { status: 'signed-in', session: { token: `tok-${agent.id}`, agent }, signOutReason: null };
      }
    }
  } catch {
    // A console with storage disabled still works for this shift; it just signs
    // out when the tab closes.
  }
  return SIGNED_OUT;
}

/**
 * Cached deliberately: `useSyncExternalStore` compares snapshots by identity,
 * so returning a fresh object on every call is an infinite render loop.
 */
function getSnapshot(): SessionState {
  snapshot ??= readStorage();
  return snapshot;
}

/** The server has no storage, so it always renders the splash. */
function getServerSnapshot(): SessionState {
  return LOADING;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    snapshot = readStorage();
    listener();
  };
  window.addEventListener('storage', onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function publish(next: SessionState) {
  snapshot = next;
  for (const listener of listeners) listener();
}

/* ------------------------------------------------------------------ context */

type SessionValue = SessionState & {
  signIn: (session: OpsSession) => void;
  signOut: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const signIn = useCallback((next: OpsSession) => {
    // A fresh sign-in is activity: the idle clock starts now, not from a stale stored time.
    recordSignIn('ops');
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ agentId: next.agent.id }));
    } catch {
      /* see readStorage */
    }
    publish({ status: 'signed-in', session: next, signOutReason: null });
  }, []);

  const endSession = useCallback((reason: Exclude<SignOutReason, null>) => {
    if (USE_BACKEND) void backend.signOut();
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* see readStorage */
    }
    publish({ ...SIGNED_OUT, signOutReason: reason });
  }, []);

  const signOut = useCallback(() => endSession('manual'), [endSession]);
  const signOutIdle = useCallback(() => endSession('idle'), [endSession]);
  useIdleSignOut('ops', signOutIdle, { enabled: state.status === 'signed-in' });
  // The server ended the session (15-minute idle, revoked refresh token).
  useEffect(() => (USE_BACKEND ? backend.onSessionLost(signOutIdle) : undefined), [signOutIdle]);

  const value = useMemo(() => ({ ...state, signIn, signOut }), [state, signIn, signOut]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside a SessionProvider');
  return value;
}

/**
 * The signed-in agent, for code below the auth gate that can rely on there
 * being one. Throws rather than returning a placeholder: a refund attributed to
 * "Utilisateur" is worse than a crash.
 */
export function useAgent(): OpsAgent {
  const { session } = useSession();
  if (!session) throw new Error('useAgent used outside an authenticated tree');
  return session.agent;
}

/* --------------------------------------------------------------- mock auth */

export type OtpChallenge = { challengeId: string; canResendAt: Date };

export { formatPhone, isValidGuineanMobile, normalisePhone };


export async function requestOtp(phone: string): Promise<OtpChallenge> {
  if (USE_BACKEND) {
    await backend.requestOtp(normalisePhone(phone));
    return { challengeId: normalisePhone(phone), canResendAt: new Date(Date.now() + 60_000) };
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  return {
    challengeId: `ch-${normalisePhone(phone)}-${Date.now()}`,
    canResendAt: new Date(Date.now() + 30_000),
  };
}

export type SignInResult =
  | { ok: true; session: OpsSession }
  | { ok: false; reason: 'invalid_code' | 'unknown_account'; message?: string };

/**
 * Verifies the code and resolves the account in one step, because they fail for
 * different reasons the user must be told apart: a mistyped code is something
 * they can fix, an unregistered number is not.
 */
export async function verifyOtp(phone: string, code: string): Promise<SignInResult> {
  if (USE_BACKEND) {
    const result = await backend.verifyOtp(normalisePhone(phone), code);
    if (!result.ok) {
      return {
        ok: false,
        reason: result.reason === 'unknown_account' ? 'unknown_account' : 'invalid_code',
        message: result.message,
      };
    }
    const token = (await backend.http.tokens.load())?.accessToken ?? '';
    return { ok: true, session: toOpsSession(result.session, token) };
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  if (code !== DEMO_OTP_CODE) return { ok: false, reason: 'invalid_code' };

  const agent = findAgentByPhone(normalisePhone(phone));
  if (!agent) return { ok: false, reason: 'unknown_account' };

  return { ok: true, session: { token: `tok-${agent.id}-${Date.now()}`, agent } };
}
