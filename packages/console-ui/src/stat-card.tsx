import type { LucideIcon } from 'lucide-react';

import { cn } from './utils';

/**
 * The bento tile from the design system's dashboard: an icon medallion, a
 * label, and one number set in tabular figures.
 *
 * `tone` is not decoration. A tile turns red only when the number behind it is
 * a queue of people waiting on somebody here, which is the one thing on the
 * page that should pull the eye across a room.
 */
export function StatCard({
  label,
  value,
  icon: Icon,
  tone = 'neutral',
  hint,
  className,
}: {
  label: string;
  value: number | string;
  icon: LucideIcon;
  tone?: 'neutral' | 'alert';
  hint?: string;
  className?: string;
}) {
  const alert = tone === 'alert';

  return (
    <div
      className={cn(
        'surface-card group gap-stack-md relative flex flex-col overflow-hidden p-5',
        alert && 'border-error-container',
        className,
      )}
    >
      <div
        className={cn(
          'flex size-10 items-center justify-center rounded-full transition-colors',
          alert
            ? 'bg-error-container text-on-error-container'
            : 'bg-surface-container-low text-primary group-hover:bg-primary group-hover:text-primary-foreground',
        )}
      >
        <Icon className="size-5" />
      </div>
      <div>
        <p className="text-label-md text-muted-foreground mb-1">{label}</p>
        <p className={cn('tabular text-headline-lg', alert ? 'text-destructive' : 'text-on-surface')}>
          {value}
        </p>
        {hint && <p className="text-label-xs text-muted-foreground mt-1 font-normal">{hint}</p>}
      </div>
      {/* The oversized watermark from the template: it fills the tile without
          adding anything the eye has to read. */}
      <Icon
        aria-hidden
        className="text-on-surface pointer-events-none absolute -right-5 -bottom-5 size-24 opacity-[0.04]"
      />
    </div>
  );
}
