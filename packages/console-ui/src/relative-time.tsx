'use client';

import { useEffect, useState } from 'react';

/**
 * "il y a 8 min", rendered only after mount.
 *
 * A relative timestamp computed during render is a hydration mismatch waiting
 * to happen: the server says 8 minutes, the client hydrates a second later and
 * says 9, and React throws the whole subtree away and re-renders it. So the
 * label is empty for the server pass and for the first client render — the two
 * agree — and the effect fills it in afterwards.
 *
 * It also re-ticks, which is what an inbox left open on a second monitor needs.
 */
export function RelativeTime({ date, className }: { date: Date; className?: string }) {
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => setLabel(formatAge(date));
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [date]);

  return (
    <span className={className} suppressHydrationWarning>
      {label ?? ''}
    </span>
  );
}

export function formatAge(date: Date): string {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return `il y a ${days} j`;
}
