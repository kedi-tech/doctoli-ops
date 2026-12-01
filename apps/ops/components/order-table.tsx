'use client';

import { AlertTriangle, ArrowRight, MapPin } from 'lucide-react';
import Link from 'next/link';

import { SlaMeter } from '@/components/sla-meter';
import { OrderStatusBadge } from '@/components/status-badge';
import { RelativeTime } from '@doctoli/console-ui/relative-time';
import { Badge } from '@doctoli/console-ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@doctoli/console-ui/table';
import { formatGnf } from '@doctoli/domain/money';
import { attentionReason, kindLabel, OrderKind, type AdminOrderView } from '@/lib/domain/ops';
import { cn } from '@doctoli/console-ui/utils';

/**
 * The order list, as one table used by three screens.
 *
 * Money and ages are set in tabular figures and right-aligned so a column of
 * them can be compared down the page rather than only read across — the
 * platform's second shared accessibility rule.
 */
export function OrderTable({
  orders,
  emptyLabel = 'Aucune commande.',
}: {
  orders: AdminOrderView[];
  emptyLabel?: string;
}) {
  if (orders.length === 0) {
    return (
      <div className="surface-card text-body-md text-muted-foreground p-10 text-center">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="surface-card overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Référence</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Patient</TableHead>
              <TableHead>Pharmacie</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Délai</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => {
              const reason = attentionReason(order);
              return (
                <TableRow
                  key={order.id}
                  className={cn('group', reason && 'bg-error-container/25 hover:bg-error-container/40')}
                >
                  <TableCell>
                    <Link
                      href={`/commandes/${order.id}`}
                      className="text-body-md hover:text-primary font-semibold"
                    >
                      <span className="tabular">{order.id}</span>
                    </Link>
                    <p className="text-label-xs text-muted-foreground mt-0.5 font-normal">
                      {kindLabel(order.kind)} ·{' '}
                      <RelativeTime date={order.createdAt} />
                    </p>
                  </TableCell>

                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <OrderStatusBadge status={order.status} />
                      {/* The reason a row is highlighted is written on the row.
                          A red band with no explanation makes an agent open
                          every one of them to find out which is which. */}
                      {reason && (
                        <span className="text-label-xs text-on-error-container flex items-center gap-1 font-normal">
                          <AlertTriangle className="size-3" />
                          {reason.label}
                        </span>
                      )}
                    </div>
                  </TableCell>

                  <TableCell>
                    <p className="text-body-md">{order.patientName}</p>
                    <p className="text-label-xs text-muted-foreground mt-0.5 flex items-center gap-1 font-normal">
                      <MapPin className="size-3 shrink-0" />
                      <span className="line-clamp-1 max-w-[220px]">{order.deliveryAddress}</span>
                    </p>
                  </TableCell>

                  <TableCell>
                    <p className="text-body-md">{order.pharmacyName}</p>
                    {order.kind === OrderKind.ORDONNANCE && order.insurerName && (
                      <Badge variant="secondary" className="mt-1">
                        {order.insurerName}
                      </Badge>
                    )}
                  </TableCell>

                  <TableCell className="text-right">
                    <p className="tabular text-body-md font-semibold">{formatGnf(order.total)}</p>
                    {order.insurerShare > 0 && (
                      <p className="tabular text-label-xs text-muted-foreground mt-0.5 font-normal">
                        dont {formatGnf(order.insurerShare)} assureur
                      </p>
                    )}
                  </TableCell>

                  <TableCell>
                    <SlaMeter order={order} />
                  </TableCell>

                  <TableCell>
                    <Link
                      href={`/commandes/${order.id}`}
                      aria-label={`Ouvrir la commande ${order.id}`}
                      className="text-muted-foreground group-hover:text-primary inline-flex"
                    >
                      <ArrowRight className="size-4" />
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
