'use client';

import { AlertTriangle, MapPin, Phone, Truck } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { toast } from 'sonner';

import { OrderTable } from '@/components/order-table';
import { Page, PageHeader } from '@doctoli/console-ui/page-header';
import { RelativeTime } from '@doctoli/console-ui/relative-time';
import { Badge } from '@doctoli/console-ui/badge';
import { Button } from '@doctoli/console-ui/button';
import { OrderStatus } from '@doctoli/domain/order';
import {
  CourierState,
  MAX_ACTIVE_RUNS,
  canAssign,
  courierStateLabel,
  type Courier,
} from '@/lib/domain/ops';
import { useStore } from '@/lib/store';
import { cn } from '@doctoli/console-ui/utils';

/**
 * Dispatch.
 *
 * Two lists that answer each other: bags waiting for somebody to carry them,
 * and people free to carry one. They sit side by side rather than on separate
 * pages because the decision needs both halves visible at once.
 */
export default function DeliveriesPage() {
  const { orders, couriers } = useStore();

  const awaiting = useMemo(
    () =>
      orders
        .filter((order) => order.status === OrderStatus.PREPARE)
        .sort((a, b) => a.statusSince.getTime() - b.statusSince.getTime()),
    [orders],
  );

  const onRoad = useMemo(
    () => orders.filter((order) => order.status === OrderStatus.EN_COURS_DE_LIVRAISON),
    [orders],
  );

  const failed = useMemo(
    () => orders.filter((order) => order.status === OrderStatus.LIVRAISON_ECHOUEE),
    [orders],
  );

  return (
    <Page>
      <PageHeader
        title="Livraisons"
        description="Les colis préparés attendent un coursier. Une course ne part jamais avant que le paiement soit confirmé — la règle est dans la machine à états, pas dans cet écran."
      />

      <div className="gap-gutter grid lg:grid-cols-[1fr_320px]">
        <div className="gap-gutter flex flex-col">
          <section>
            <h2 className="text-title-md text-on-surface mb-stack-md flex items-center gap-2">
              En attente de coursier
              {awaiting.length > 0 && (
                <span className="tabular text-label-md bg-warning-container text-on-warning-container rounded-full px-2 py-0.5">
                  {awaiting.length}
                </span>
              )}
            </h2>
            <OrderTable orders={awaiting} emptyLabel="Aucun colis en attente d’enlèvement." />
          </section>

          {failed.length > 0 && (
            <section>
              <h2 className="text-title-md text-on-surface mb-stack-md flex items-center gap-2">
                <AlertTriangle className="text-destructive size-4" />
                Livraisons non abouties
              </h2>
              <OrderTable orders={failed} />
            </section>
          )}

          <section>
            <h2 className="text-title-md text-on-surface mb-stack-md">En route</h2>
            <OrderTable orders={onRoad} emptyLabel="Aucune course en cours." />
          </section>
        </div>

        <aside>
          <h2 className="text-title-md text-on-surface mb-stack-md">Coursiers</h2>
          <div className="gap-stack-md flex flex-col">
            {couriers.map((courier) => (
              <CourierCard key={courier.id} courier={courier} />
            ))}
          </div>
        </aside>
      </div>
    </Page>
  );
}

const STATE_STYLE: Record<CourierState, { badge: 'success' | 'info' | 'secondary' }> = {
  disponible: { badge: 'success' },
  en_course: { badge: 'info' },
  hors_ligne: { badge: 'secondary' },
};

function CourierCard({ courier }: { courier: Courier }) {
  const { orders, assignCourier } = useStore();
  const check = canAssign(courier);

  // The first bag that has been waiting longest — the one dispatch would pick
  // anyway, offered as a single click from the courier's own card.
  const nextOrder = orders
    .filter((order) => order.status === OrderStatus.PREPARE)
    .sort((a, b) => a.statusSince.getTime() - b.statusSince.getTime())[0];

  return (
    <div className={cn('surface-card p-4', !check.ok && 'opacity-75')}>
      <div className="mb-stack-sm flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-body-md text-on-surface font-semibold">{courier.name}</p>
          <p className="text-label-xs text-muted-foreground mt-0.5 flex items-center gap-1 font-normal">
            <MapPin className="size-3" />
            Zone {courier.zone}
          </p>
        </div>
        <Badge variant={STATE_STYLE[courier.state].badge}>
          <Truck aria-hidden />
          {courierStateLabel(courier.state)}
        </Badge>
      </div>

      <p className="text-label-md text-muted-foreground mb-stack-sm flex items-center gap-1.5 font-normal">
        <Phone className="size-3.5" />
        <span className="tabular font-mono">{courier.phone}</span>
      </p>

      <p className="tabular text-label-md text-on-surface-variant mb-stack-sm">
        {courier.activeOrderIds.length} / {MAX_ACTIVE_RUNS} courses
      </p>

      {courier.activeOrderIds.length > 0 && (
        <ul className="mb-stack-sm flex flex-col gap-1">
          {courier.activeOrderIds.map((orderId) => {
            const order = orders.find((o) => o.id === orderId);
            return (
              <li key={orderId} className="text-label-md">
                <Link href={`/commandes/${orderId}`} className="hover:text-primary tabular">
                  {orderId}
                </Link>
                {order && (
                  <span className="text-muted-foreground ml-1.5 font-normal">
                    <RelativeTime date={order.statusSince} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {check.ok ? (
        <Button
          size="sm"
          variant="outline"
          className="w-full"
          disabled={!nextOrder}
          onClick={async () => {
            if (!nextOrder) return;
            const result = await assignCourier(nextOrder.id, courier.id);
            if (result.ok) toast.success(`${nextOrder.id} affectée à ${courier.name}`);
            else toast.error(result.message);
          }}
        >
          {nextOrder ? `Affecter ${nextOrder.id}` : 'Aucun colis en attente'}
        </Button>
      ) : (
        <p className="text-label-md text-muted-foreground text-center font-normal">{check.reason}</p>
      )}
    </div>
  );
}
