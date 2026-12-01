// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { idleSignOutNotice, recordSignIn, useIdleSignOut } from '../src/use-idle-sign-out';

const MINUTE = 60_000;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe('useIdleSignOut', () => {
  it('signs out once after 15 minutes without activity', () => {
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('clinic', signOut));

    advance(14 * MINUTE);
    expect(signOut).not.toHaveBeenCalled();
    advance(MINUTE);
    expect(signOut).toHaveBeenCalledTimes(1);
    advance(10 * MINUTE);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('resets the idle timer on activity', () => {
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('clinic', signOut));

    advance(14 * MINUTE);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    });
    advance(MINUTE);
    expect(signOut).not.toHaveBeenCalled();
    advance(14 * MINUTE);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('treats pointerdown as activity', () => {
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('ops', signOut));
    advance(14 * MINUTE);
    act(() => {
      document.dispatchEvent(new Event('pointerdown'));
    });
    advance(5 * MINUTE);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('treats wheel and scroll as activity', () => {
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('clinic', signOut));
    advance(14 * MINUTE);
    act(() => {
      document.dispatchEvent(new Event('wheel'));
    });
    advance(10 * MINUTE);
    expect(signOut).not.toHaveBeenCalled();
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    advance(10 * MINUTE);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('clears the interval on unmount', () => {
    const signOut = vi.fn();
    const { unmount } = renderHook(() => useIdleSignOut('clinic', signOut));
    const clear = vi.spyOn(globalThis, 'clearInterval');
    unmount();
    expect(clear).toHaveBeenCalled();
    advance(60 * MINUTE);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('does nothing while disabled', () => {
    const signOut = vi.fn();
    const set = vi.spyOn(globalThis, 'setInterval');
    renderHook(() => useIdleSignOut('clinic', signOut, { enabled: false }));
    expect(set).not.toHaveBeenCalled();
    advance(60 * MINUTE);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('never signs out an app with no idle limit', () => {
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('patient', signOut));
    advance(600 * MINUTE);
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('shared last activity across tabs', () => {
  it("does not sign out when another tab recorded activity at minute 14", () => {
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('clinic', signOut));
    advance(14 * MINUTE);
    window.localStorage.setItem('doctoli.clinic.lastActivity', String(Date.now()));
    advance(MINUTE);
    expect(signOut).not.toHaveBeenCalled();
    advance(14 * MINUTE);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('signs out at once when the stored activity is older than the limit (reload after a long absence)', () => {
    window.localStorage.setItem('doctoli.clinic.lastActivity', String(Date.now() - 20 * MINUTE));
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('clinic', signOut));
    expect(signOut).toHaveBeenCalledTimes(1);
    advance(30 * MINUTE);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('a fresh sign-in starts a fresh idle period despite a stale stored timestamp', () => {
    window.localStorage.setItem('doctoli.clinic.lastActivity', String(Date.now() - 20 * MINUTE));
    recordSignIn('clinic');
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('clinic', signOut));
    advance(30_000);
    expect(signOut).not.toHaveBeenCalled();
    advance(15 * MINUTE);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('keeps a session restored within the limit', () => {
    window.localStorage.setItem('doctoli.clinic.lastActivity', String(Date.now() - 10 * MINUTE));
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('clinic', signOut));
    expect(signOut).not.toHaveBeenCalled();
  });

  it('writes a fresh timestamp when enabled flips true', () => {
    const signOut = vi.fn();
    const { rerender } = renderHook(
      ({ enabled }) => useIdleSignOut('ops', signOut, { enabled }),
      { initialProps: { enabled: false } },
    );
    expect(window.localStorage.getItem('doctoli.ops.lastActivity')).toBeNull();
    rerender({ enabled: true });
    expect(window.localStorage.getItem('doctoli.ops.lastActivity')).toBe(String(Date.now()));
  });

  it('throttles activity writes to once per 5 s', () => {
    renderHook(() => useIdleSignOut('clinic', vi.fn()));
    const before = window.localStorage.getItem('doctoli.clinic.lastActivity');
    advance(1_000);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown'));
    });
    expect(window.localStorage.getItem('doctoli.clinic.lastActivity')).toBe(before);
    advance(5_000);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown'));
    });
    expect(window.localStorage.getItem('doctoli.clinic.lastActivity')).toBe(String(Date.now()));
  });

  it('falls back to per-tab behaviour when storage throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const signOut = vi.fn();
    renderHook(() => useIdleSignOut('clinic', signOut));
    advance(15 * MINUTE);
    expect(signOut).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    set.mockRestore();
  });

  it('a remount (reload) within the window keeps counting from shared activity', () => {
    const signOut = vi.fn();
    const first = renderHook(() => useIdleSignOut('clinic', signOut));
    advance(10 * MINUTE);
    first.unmount();
    renderHook(() => useIdleSignOut('clinic', signOut));
    advance(14 * MINUTE);
    expect(signOut).not.toHaveBeenCalled();
    advance(MINUTE);
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});

describe('idleSignOutNotice', () => {
  it('matches the French notice for the 15-minute apps', () => {
    expect(idleSignOutNotice('clinic')).toBe("Session fermée après 15 minutes d'inactivité.");
  });
});
