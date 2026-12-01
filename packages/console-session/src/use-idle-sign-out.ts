import { useEffect, useRef } from 'react';
import { IDLE_TIMEOUT_MS, isIdleExpired, type AppKind } from '@doctoli/domain/session-policy';

/** How often the idle check runs. Coarse on purpose: the limit is minutes. */
const CHECK_INTERVAL_MS = 30_000;

/** Shared-timestamp writes are throttled to this interval. */
const WRITE_THROTTLE_MS = 5_000;

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'scroll'] as const;

/** Captured on the document (scroll does not bubble) and passive, so scrolling never waits on us. */
const LISTENER_OPTIONS: AddEventListenerOptions = { capture: true, passive: true };

function storageKey(app: AppKind): string {
  return `doctoli.${app}.lastActivity`;
}

/**
 * Signs the console out after the app's idle limit (see `IDLE_TIMEOUT_MS`).
 *
 * Pointer and key presses reset the clock; `visibilitychange` re-checks at
 * once, because a laptop that slept through the limit must not show records
 * for up to 30 s after waking. `signOut` is called at most once per mount.
 *
 * Last activity is also published to `localStorage` (`doctoli.<app>.lastActivity`,
 * throttled) so tabs that share a session share one idle clock: an idle old tab
 * cannot sign out a tab somebody is working in. Without storage it is per-tab.
 *
 * `options.enabled` (default true) lets a provider mount the hook
 * unconditionally and arm it only while somebody is signed in. On enable the
 * stored last activity is compared first: a session restored after a long
 * absence (a reload the next morning) whose stored activity is already past
 * the limit is signed out at once. Otherwise a fresh idle period starts. A
 * fresh sign-in calls `recordSignIn` first, so yesterday's stale timestamp
 * never signs out somebody who has just typed their code.
 */
function readShared(key: string): number {
  try {
    const n = Number(window.localStorage.getItem(key));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function writeShared(key: string, at: number): void {
  try {
    window.localStorage.setItem(key, String(at));
  } catch {
    /* storage unavailable: this tab falls back to its own clock */
  }
}

export function useIdleSignOut(
  app: AppKind,
  signOut: () => void,
  options?: { enabled?: boolean },
): void {
  const enabled = options?.enabled ?? true;

  // Always call the latest callback without restarting the timer.
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;

  useEffect(() => {
    if (!enabled || IDLE_TIMEOUT_MS[app] === null) return;

    const key = storageKey(app);
    let lastActivityAt = Date.now();
    let lastWrite = lastActivityAt;
    let fired = false;

    const stored = readShared(key);
    if (stored > 0 && isIdleExpired(app, stored, lastActivityAt)) {
      signOutRef.current();
      return;
    }
    writeShared(key, lastActivityAt);

    const check = () => {
      if (fired || !isIdleExpired(app, Math.max(lastActivityAt, readShared(key)), Date.now())) return;
      fired = true;
      signOutRef.current();
    };
    const onActivity = () => {
      const now = Date.now();
      lastActivityAt = now;
      if (now - lastWrite >= WRITE_THROTTLE_MS) {
        lastWrite = now;
        writeShared(key, now);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check();
    };

    for (const name of ACTIVITY_EVENTS) document.addEventListener(name, onActivity, LISTENER_OPTIONS);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(check, CHECK_INTERVAL_MS);

    return () => {
      clearInterval(interval);
      for (const name of ACTIVITY_EVENTS) document.removeEventListener(name, onActivity, LISTENER_OPTIONS);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [app, enabled]);
}

/**
 * Marks a fresh sign-in as activity, before the session flips to signed-in:
 * the idle check that arms next then starts from now rather than from a
 * timestamp left by an earlier session.
 */
export function recordSignIn(app: AppKind): void {
  if (typeof window === 'undefined') return;
  writeShared(storageKey(app), Date.now());
}

/** The notice shown on the sign-in screen after an idle sign-out. */
export function idleSignOutNotice(app: AppKind): string {
  const limit = IDLE_TIMEOUT_MS[app] ?? 0;
  return `Session fermée après ${Math.round(limit / 60_000)} minutes d'inactivité.`;
}
