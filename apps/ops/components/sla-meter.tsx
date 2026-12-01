'use client';

import { useEffect, useState } from 'react';

import { slaState, type AdminOrderView } from '@/lib/domain/ops';
import { cn } from '@doctoli/console-ui/utils';

/**
 * How long this order has been sitting, against what it is allowed.
 *
 * Rendered client-side after mount for the same reason `RelativeTime` is: a
 * duration computed during render disagrees with itself between the server pass
 * and hydration, and React throws the subtree away. It re-ticks too, because
 * this console is left open on a wall.
 *
 * The bar is never the only signal — the minutes are written next to it and a
 * breach also changes the word — because a thin coloured line is exactly the
 * kind of status-by-colour the design system forbids.
 */
export function SlaMeter({ order, className }: { order: AdminOrderView; className?: string }) {
  const [state, setState] = useState<ReturnType<typeof slaState> | null>(null);

  useEffect(() => {
    const tick = () => setState(slaState(order));
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [order]);

  if (!state) return <span className={cn('text-label-md text-muted-foreground', className)} />;

  if (state.targetMinutes === undefined) {
    return <span className={cn('text-label-md text-muted-foreground', className)}>—</span>;
  }

  return (
    <div className={cn('flex min-w-[110px] flex-col gap-1', className)} suppressHydrationWarning>
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={cn(
            'tabular text-label-md',
            state.breached ? 'text-destructive font-semibold' : 'text-muted-foreground',
          )}
        >
          {state.ageMinutes} min
        </span>
        <span className="tabular text-label-xs text-muted-foreground font-normal">
          / {state.targetMinutes}
        </span>
      </div>
      <div
        className="bg-surface-container-high h-1 overflow-hidden rounded-full"
        role="img"
        aria-label={
          state.breached
            ? `Délai dépassé : ${state.ageMinutes} minutes pour un objectif de ${state.targetMinutes}`
            : `${state.ageMinutes} minutes sur un objectif de ${state.targetMinutes}`
        }
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-500',
            state.breached ? 'bg-destructive' : state.ratio > 0.7 ? 'bg-warning' : 'bg-primary',
          )}
          style={{ width: `${Math.round(state.ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}
