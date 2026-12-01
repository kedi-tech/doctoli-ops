'use client';

import {
  AlertTriangle,
  LifeBuoy,
  LogOut,
  Package,
  RadioTower,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Avatar, AvatarFallback } from '@doctoli/console-ui/avatar';
import { Button } from '@doctoli/console-ui/button';
import { OrderStatus, isTerminal } from '@doctoli/domain/order';
import { attentionReason, isIncidentOpen } from '@/lib/domain/ops';
import { OpsRole, roleLabel } from '@/lib/domain/permissions';
import { useSession } from '@/lib/session';
import { useStore } from '@/lib/store';
import { cn } from '@doctoli/console-ui/utils';

/**
 * The console frame: a fixed 240px rail on the left, a docked header, content
 * on the right — the structure the platform's design systems specify.
 *
 * The counts in the rail are the point of it. This app lives on a wall screen
 * in a room where nobody is looking directly at it, and what it has to
 * broadcast is "six orders are stuck", not which page happens to be open.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { orders, incidents, couriers } = useStore();
  const { session, signOut } = useSession();
  const agent = session?.agent;

  const needsAttention = orders.filter((order) => attentionReason(order)).length;
  const inFlight = orders.filter((order) => !isTerminal(order.status)).length;
  const awaitingDispatch = orders.filter((order) => order.status === OrderStatus.PREPARE).length;
  const openIncidents = incidents.filter((incident) => isIncidentOpen(incident.status)).length;
  const onDuty = couriers.filter((courier) => courier.state !== 'hors_ligne').length;

  const items = [
    { href: '/', label: 'Salle de contrôle', icon: RadioTower, count: needsAttention },
    { href: '/commandes', label: 'Commandes', icon: Package, count: inFlight },
    { href: '/livraisons', label: 'Livraisons', icon: Truck, count: awaitingDispatch },
    { href: '/incidents', label: 'Incidents', icon: LifeBuoy, count: openIncidents },
  ];

  return (
    <div className="flex min-h-screen">
      <aside className="bg-card border-border p-gutter gap-stack-md fixed inset-y-0 left-0 z-50 hidden w-[240px] shrink-0 flex-col border-r md:flex">
        <div className="mb-stack-sm flex items-center gap-3 px-3 py-4">
          <div className="bg-primary text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
            <RadioTower className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-headline-md text-primary leading-none font-bold">DÔCTÔLI</p>
            <p className="text-label-xs text-muted-foreground mt-1 truncate">Opérations</p>
          </div>
        </div>

        <nav className="flex flex-col gap-1">
          {items.map((item) => {
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'text-label-md flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors duration-200',
                  active
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'text-muted-foreground hover:bg-surface-container-high hover:text-foreground',
                )}
              >
                <item.icon className="size-[18px] shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.count > 0 && (
                  <span
                    className={cn(
                      'tabular text-label-xs flex h-5 min-w-5 items-center justify-center rounded-full px-1.5',
                      active
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-surface-container-high text-on-surface-variant',
                    )}
                  >
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-border mt-auto flex flex-col gap-2 rounded-lg border p-3">
          <div className="flex items-center gap-3">
            <Avatar className="size-9">
              <AvatarFallback className="bg-primary-fixed text-on-primary-fixed text-label-md font-bold">
                {initials(agent?.name ?? '')}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="text-body-sm truncate font-semibold">{agent?.name}</p>
              <p className="text-label-xs text-muted-foreground truncate font-normal">
                {agent ? roleLabel(agent.role) : ''} · {agent?.team}
              </p>
            </div>
          </div>
          {/* The ops desk is shared across shifts, so signing out has to be
              reachable in one click — every write here is signed by name, and a
              handover that leaves the previous agent logged in signs the next
              shift's refunds with the wrong person. */}
          <Button variant="ghost" size="sm" className="justify-start" onClick={signOut}>
            <LogOut className="size-4" />
            Quitter la session
          </Button>
        </div>
      </aside>

      <nav className="bg-card border-border fixed inset-x-0 bottom-0 z-20 flex border-t md:hidden">
        {items.map((item) => {
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'text-label-xs relative flex flex-1 flex-col items-center gap-1 py-2.5 text-center',
                active ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              <span className="relative">
                <item.icon className="size-5" />
                {item.count > 0 && (
                  <span className="bg-primary border-card absolute -top-1 -right-1.5 size-2.5 rounded-full border-2" />
                )}
              </span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col md:ml-[240px]">
        <header className="bg-surface/85 border-border px-container-margin sticky top-0 z-40 flex h-16 items-center justify-between gap-4 border-b backdrop-blur-md">
          <p className="text-body-md text-muted-foreground flex min-w-0 items-center gap-2">
            <Truck className="size-4 shrink-0" />
            <span className="truncate">
              {onDuty} coursier{onDuty > 1 ? 's' : ''} en service
            </span>
          </p>
          <div className="gap-stack-md flex items-center">
            {needsAttention > 0 && (
              <Link
                href="/"
                className="bg-error-container text-on-error-container text-label-md hover:bg-error-container/70 hidden items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors sm:flex"
              >
                <AlertTriangle className="size-3.5" />
                {needsAttention} commande{needsAttention > 1 ? 's' : ''} à traiter
              </Link>
            )}
            {/* A supervisor holds powers an agent does not, and the console says
                so permanently rather than only at the moment a control is
                greyed out. */}
            {agent?.role === OpsRole.SUPERVISEUR && (
              <span className="bg-primary-fixed text-on-primary-fixed text-label-md hidden items-center gap-1.5 rounded-full px-3 py-1.5 sm:flex">
                <ShieldCheck className="size-3.5" />
                Superviseur
              </span>
            )}
            <div className="bg-border hidden h-8 w-px md:block" />
            <Avatar className="size-9">
              <AvatarFallback className="bg-primary-fixed text-on-primary-fixed text-label-md font-bold">
                {initials(agent?.name ?? '')}
              </AvatarFallback>
            </Avatar>
            <Button
              variant="ghost"
              size="icon"
              onClick={signOut}
              aria-label="Quitter la session"
              className="md:hidden"
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </header>

        <main className="min-w-0 flex-1 pb-16 md:pb-0">{children}</main>
      </div>
    </div>
  );
}

/**
 * "Fatoumata Diallo" -> "FD". Falls back to the first two letters for a single
 * word, so an account entered under one name still gets a sensible avatar
 * rather than a blank circle.
 */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
