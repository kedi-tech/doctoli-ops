'use client';

import { AlertTriangle, CheckCircle2, LifeBuoy, Package, Truck, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';

import { OrderTable } from '@/components/order-table';
import { Page, PageHeader } from '@doctoli/console-ui/page-header';
import { StatCard } from '@doctoli/console-ui/stat-card';
import { Button } from '@doctoli/console-ui/button';
import { formatGnf } from '@doctoli/domain/money';
import { OrderStatus, isTerminal } from '@doctoli/domain/order';
import { attentionReason, compareByAttention, isIncidentOpen } from '@/lib/domain/ops';
import { useStore, useTodayTotals } from '@/lib/store';

/**
 * The salle de contrôle.
 *
 * One question, answered above the fold: what is broken right now. Everything
 * that is merely in progress is a click away on /commandes — putting it here
 * too would bury the four rows that actually need somebody, which is the
 * failure mode of every ops dashboard that lists "all orders" first.
 */
export default function ControlRoomPage() {
  const { orders, incidents, couriers } = useStore();
  const totals = useTodayTotals();

  const attention = useMemo(
    () => orders.filter((order) => attentionReason(order)).sort((a, b) => compareByAttention(a, b)),
    [orders],
  );

  const inFlight = orders.filter((order) => !isTerminal(order.status)).length;
  const awaitingDispatch = orders.filter((order) => order.status === OrderStatus.PREPARE).length;
  const openIncidents = incidents.filter((incident) => isIncidentOpen(incident.status)).length;
  const available = couriers.filter((courier) => courier.state === 'disponible').length;

  return (
    <Page>
      <PageHeader
        title="Salle de contrôle"
        description="Ce qui est bloqué maintenant. Les commandes qui avancent normalement ne figurent pas ici."
        actions={
          <Button variant="outline" render={<Link href="/commandes" />}>
            Toutes les commandes
          </Button>
        }
      />

      <div className="gap-gutter mb-stack-lg grid grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="À traiter"
          value={attention.length}
          icon={AlertTriangle}
          tone={attention.length > 0 ? 'alert' : 'neutral'}
          hint={attention.length > 0 ? 'Paiement, refus, livraison ou délai' : 'Rien en souffrance'}
        />
        <StatCard
          label="Commandes en cours"
          value={inFlight}
          icon={Package}
          hint={`${awaitingDispatch} en attente de coursier`}
        />
        <StatCard
          label="Coursiers disponibles"
          value={available}
          icon={Truck}
          hint={`${couriers.length} inscrits`}
        />
        <StatCard
          label="Incidents ouverts"
          value={openIncidents}
          icon={LifeBuoy}
          tone={openIncidents > 0 ? 'alert' : 'neutral'}
        />
      </div>

      <div className="mb-stack-lg gap-gutter grid md:grid-cols-2">
        <div className="surface-card gap-stack-md flex items-center p-5">
          <div className="bg-success-container text-on-success-container flex size-10 shrink-0 items-center justify-center rounded-full">
            <CheckCircle2 className="size-5" />
          </div>
          <div>
            <p className="text-label-md text-muted-foreground">Livrées aujourd’hui</p>
            <p className="tabular text-headline-md text-on-surface">{totals.delivered}</p>
          </div>
        </div>
        <div className="surface-card gap-stack-md flex items-center p-5">
          <div className="bg-primary-fixed text-on-primary-fixed flex size-10 shrink-0 items-center justify-center rounded-full">
            <Wallet className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-label-md text-muted-foreground">Volume livré</p>
            {/* Tabular figures: this number sits above a column of order totals
                and is compared against them. */}
            <p className="tabular text-headline-md text-on-surface truncate">
              {formatGnf(totals.revenue)}
            </p>
          </div>
        </div>
      </div>

      <h2 className="text-title-md text-on-surface mb-stack-md flex items-center gap-2">
        File d’intervention
        {attention.length > 0 && (
          <span className="tabular text-label-md bg-error-container text-on-error-container rounded-full px-2 py-0.5">
            {attention.length}
          </span>
        )}
      </h2>
      {/* Sorted by what is wrong rather than by age: money first, then people
          waiting at a door, then clocks. See `compareByAttention`. */}
      <OrderTable
        orders={attention}
        emptyLabel="Rien à traiter. Toutes les commandes sont dans les délais."
      />
    </Page>
  );
}
