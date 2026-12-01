import { RadioTower } from 'lucide-react';

/**
 * Shown while the stored session is read back.
 *
 * Same wordmark as the rest of the platform, in the ops cyan rather than the
 * clinic's blue — an agent who has three consoles open should know which one
 * just reloaded before the content arrives. The window it covers is short —
 * one localStorage read — but without it every reload flashes the sign-in
 * screen at someone who is already signed in.
 */
export function BrandSplash({ subtitle = 'Salle de contrôle' }: { subtitle?: string }) {
  return (
    <div className="bg-primary fixed inset-0 z-50 flex flex-col items-center justify-center gap-4">
      <div className="flex size-16 items-center justify-center rounded-xl bg-white/15">
        <RadioTower className="size-8 text-white" />
      </div>
      <span className="text-display-lg tracking-[2px] text-white">DÔCTÔLI</span>
      <div className="h-0.5 w-12 rounded-full bg-white/70" />
      <p className="text-label-md text-white/90 uppercase">{subtitle}</p>
    </div>
  );
}
