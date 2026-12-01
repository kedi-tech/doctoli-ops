'use client';

import {
  ArrowLeft,
  Ban,
  Bell,
  Building2,
  CheckCircle2,
  Lock,
  MapPin,
  Phone,
  Truck,
  Undo2,
  User,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { Page } from '@doctoli/console-ui/page-header';
import { OrderStatusBadge } from '@/components/status-badge';
import { SlaMeter } from '@/components/sla-meter';
import { Badge } from '@doctoli/console-ui/badge';
import { Button } from '@doctoli/console-ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@doctoli/console-ui/dialog';
import { Input } from '@doctoli/console-ui/input';
import { Label } from '@doctoli/console-ui/label';
import { Separator } from '@doctoli/console-ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@doctoli/console-ui/select';
import { Textarea } from '@doctoli/console-ui/textarea';
import { formatGnf, gnf } from '@doctoli/domain/money';
import { OrderStatus } from '@doctoli/domain/order';
import {
  canAssign,
  formatDateTime,
  canDispatch as canDispatchOrder,
  canMoveTo,
  fulfilmentLabel,
  kindLabel,
  type AdminOrderView,
  type OrderEvent,
} from '@/lib/domain/ops';
import { AGENT_REFUND_CAP, OpsRole, canRefund } from '@/lib/domain/permissions';
import { useAgent } from '@/lib/session';
import { useStore, type ActionResult } from '@/lib/store';
import { cn } from '@doctoli/console-ui/utils';

export function OrderDetail({ id }: { id: string }) {
  const { orderById } = useStore();
  const order = orderById(id);

  if (!order) {
    return (
      <Page>
        <div className="surface-card gap-stack-md flex flex-col items-center p-12 text-center">
          <p className="text-headline-md text-on-surface">Commande introuvable</p>
          <p className="text-body-md text-muted-foreground">
            La référence {id} ne correspond à aucune commande.
          </p>
          <Button variant="outline" render={<Link href="/commandes" />}>
            <ArrowLeft className="size-4" />
            Retour aux commandes
          </Button>
        </div>
      </Page>
    );
  }

  return <OrderDetailBody order={order} />;
}

function OrderDetailBody({ order }: { order: AdminOrderView }) {
  const agent = useAgent();
  const { couriers, chasePharmacy, assignCourier, retryDelivery, markReturned, markDelivered } =
    useStore();

  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  /** Every action reports back the same way, so no screen invents its own. */
  async function run(pending: Promise<ActionResult>, success: string) {
    const result = await pending;
    if (result.ok) toast.success(success);
    else toast.error(result.message);
  }

  // Per fulfilment: a pickup order is never dispatched to a courier.
  const canDispatch = canDispatchOrder(order);
  const canRetry = canMoveTo(order, OrderStatus.EN_COURS_DE_LIVRAISON) && order.status === OrderStatus.LIVRAISON_ECHOUEE;
  const canReturn = canMoveTo(order, OrderStatus.RETOURNEE) && order.status === OrderStatus.LIVRAISON_ECHOUEE;
  const canConfirmDelivery =
    canMoveTo(order, OrderStatus.LIVRE) && order.status === OrderStatus.EN_COURS_DE_LIVRAISON;
  const canChase =
    order.status === OrderStatus.EN_ATTENTE || order.status === OrderStatus.EN_ATTENTE_ACCORD;
  const cancellable = canMoveTo(order, OrderStatus.ANNULEE_PATIENT);

  return (
    <Page>
      <Link
        href="/commandes"
        className="text-label-md text-muted-foreground hover:text-foreground mb-stack-md inline-flex items-center gap-1.5"
      >
        <ArrowLeft className="size-4" />
        Commandes
      </Link>

      <div className="mb-stack-lg gap-stack-md flex flex-wrap items-start justify-between">
        <div>
          <div className="gap-stack-sm flex flex-wrap items-center">
            <h1 className="text-headline-lg text-on-surface tabular">{order.id}</h1>
            <OrderStatusBadge status={order.status} />
            <Badge variant="outline">{kindLabel(order.kind)}</Badge>
            <Badge variant="outline">{fulfilmentLabel(order.fulfilment)}</Badge>
          </div>
          <p className="text-body-md text-muted-foreground mt-1">
            Créée le {formatDateTime(order.createdAt)}
          </p>
        </div>
        <SlaMeter order={order} className="min-w-[160px]" />
      </div>

      <div className="gap-gutter grid lg:grid-cols-[1fr_360px]">
        <div className="gap-gutter flex flex-col">
          {/* ------------------------------------------------------ actions */}
          <section className="surface-card p-5">
            <h2 className="text-title-md text-on-surface mb-stack-md">Actions</h2>
            <div className="gap-stack-sm flex flex-wrap">
              {canChase && (
                <Button
                  variant="outline"
                  onClick={() =>
                    run(chasePharmacy(order.id), `Relance envoyée à ${order.pharmacyName}`)
                  }
                >
                  <Bell className="size-4" />
                  Relancer la pharmacie
                </Button>
              )}
              {canDispatch && (
                <Button onClick={() => setDispatchOpen(true)}>
                  <Truck className="size-4" />
                  Affecter un coursier
                </Button>
              )}
              {canConfirmDelivery && (
                <Button
                  variant="outline"
                  onClick={() => run(markDelivered(order.id), 'Livraison confirmée')}
                >
                  <CheckCircle2 className="size-4" />
                  Confirmer la livraison
                </Button>
              )}
              {canRetry && (
                <Button onClick={() => run(retryDelivery(order.id), 'Nouvelle tentative planifiée')}>
                  <Truck className="size-4" />
                  Replanifier la livraison
                </Button>
              )}
              {canReturn && (
                <Button
                  variant="outline"
                  onClick={() => run(markReturned(order.id), 'Colis marqué retourné')}
                >
                  <Undo2 className="size-4" />
                  Retour pharmacie
                </Button>
              )}
              <Button
                variant="outline"
                disabled={!!order.refund || order.patientShare === 0}
                onClick={() => setRefundOpen(true)}
              >
                <Wallet className="size-4" />
                {order.refund ? 'Déjà remboursée' : 'Rembourser'}
              </Button>
              {cancellable && (
                <Button variant="destructive" onClick={() => setCancelOpen(true)}>
                  <Ban className="size-4" />
                  Annuler la commande
                </Button>
              )}
            </div>

            {/* The console states the boundary rather than only greying a
                control out: an agent who knows why can go and find a
                supervisor, one who does not just clicks again. */}
            {agent.role === OpsRole.AGENT && (
              <p className="text-label-md text-muted-foreground mt-stack-md flex items-start gap-1.5 font-normal">
                <Lock className="mt-0.5 size-3.5 shrink-0" />
                Votre plafond de remboursement est de {formatGnf(AGENT_REFUND_CAP)}. L’annulation
                d’une commande payée est réservée aux superviseurs.
              </p>
            )}
          </section>

          {/* ----------------------------------------------------- timeline */}
          <section className="surface-card p-5">
            <h2 className="text-title-md text-on-surface mb-stack-md">Historique</h2>
            <Timeline events={order.timeline} />
          </section>
        </div>

        {/* --------------------------------------------------------- aside */}
        <aside className="gap-gutter flex flex-col">
          <section className="surface-card p-5">
            <h2 className="text-title-md text-on-surface mb-stack-md">Livraison</h2>
            <dl className="gap-stack-md flex flex-col">
              <Field icon={User} label="Patient" value={order.patientName} />
              <Field icon={Phone} label="Téléphone" value={order.patientPhone} mono />
              <Field icon={MapPin} label="Adresse" value={order.deliveryAddress} />
              {order.deliveryNote && (
                <Field icon={MapPin} label="Consigne" value={order.deliveryNote} />
              )}
              <Field
                icon={Truck}
                label="Coursier"
                value={order.courierName ?? 'Non affecté'}
                muted={!order.courierName}
              />
            </dl>
          </section>

          <section className="surface-card p-5">
            <h2 className="text-title-md text-on-surface mb-stack-md">Officine et clinique</h2>
            <dl className="gap-stack-md flex flex-col">
              <Field icon={Building2} label="Pharmacie" value={order.pharmacyName} />
              {order.clinicName && (
                <Field icon={Building2} label="Clinique prescriptrice" value={order.clinicName} />
              )}
            </dl>
          </section>

          <section className="surface-card p-5">
            <h2 className="text-title-md text-on-surface mb-stack-md">Montants</h2>
            <dl className="gap-stack-sm flex flex-col">
              <Amount label="Total" value={formatGnf(order.total)} strong />
              <Amount label="Part patient" value={formatGnf(order.patientShare)} />
              <Amount label="Part assureur" value={formatGnf(order.insurerShare)} />
              {order.insurerName && (
                <div className="pt-stack-sm">
                  <Badge variant="secondary">{order.insurerName}</Badge>
                </div>
              )}
            </dl>
            {order.refund && (
              <>
                <Separator className="my-stack-md" />
                <p className="text-label-md text-on-success-container bg-success-container rounded-md p-3 font-normal">
                  Remboursement de <span className="tabular">{formatGnf(order.refund.amount)}</span>{' '}
                  émis par {order.refund.by} le {formatDateTime(order.refund.at)}.
                  <br />
                  {order.refund.reason}
                </p>
              </>
            )}
          </section>

          {/* Named rather than silently absent, because "the console does not
              show it" and "this role is not given it" are different facts and
              only the second one is true. */}
          <section className="border-border text-label-md text-muted-foreground rounded-lg border border-dashed p-4 font-normal">
            <p className="text-on-surface-variant mb-1 flex items-center gap-1.5 font-semibold">
              <Lock className="size-3.5" />
              Contenu médical non transmis
            </p>
            Le diagnostic, l’ordonnance photographiée et les lignes prescrites ne font pas partie de
            la vue opérations. Pour une question clinique, passez par la clinique prescriptrice.
          </section>
        </aside>
      </div>

      <DispatchDialog
        open={dispatchOpen}
        onOpenChange={setDispatchOpen}
        order={order}
        couriers={couriers}
        onAssign={(courierId) => {
          const courier = couriers.find((c) => c.id === courierId);
          run(assignCourier(order.id, courierId), `Course affectée à ${courier?.name ?? 'coursier'}`);
          setDispatchOpen(false);
        }}
      />
      <RefundDialog open={refundOpen} onOpenChange={setRefundOpen} order={order} />
      <CancelDialog open={cancelOpen} onOpenChange={setCancelOpen} order={order} />
    </Page>
  );
}

/* ------------------------------------------------------------ sub-blocks */

function Field({
  icon: Icon,
  label,
  value,
  mono,
  muted,
}: {
  icon: typeof User;
  label: string;
  value: string;
  mono?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex gap-3">
      <Icon className="text-outline mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        <dt className="text-label-xs text-muted-foreground font-normal">{label}</dt>
        <dd
          className={cn(
            'text-body-md',
            mono && 'tabular font-mono',
            muted ? 'text-muted-foreground' : 'text-on-surface',
          )}
        >
          {value}
        </dd>
      </div>
    </div>
  );
}

function Amount({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-body-sm text-muted-foreground">{label}</dt>
      <dd className={cn('tabular text-body-md', strong ? 'font-semibold' : 'text-on-surface-variant')}>
        {value}
      </dd>
    </div>
  );
}

const ACTOR_LABEL: Record<OrderEvent['actor'], string> = {
  patient: 'Patient',
  pharmacie: 'Pharmacie',
  clinique: 'Clinique',
  coursier: 'Coursier',
  ops: 'Opérations',
  systeme: 'Système',
};

function Timeline({ events }: { events: OrderEvent[] }) {
  return (
    <ol className="flex flex-col">
      {events.map((event, index) => {
        const last = index === events.length - 1;
        return (
          <li key={`${event.at.getTime()}-${index}`} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  'mt-1.5 size-2.5 shrink-0 rounded-full',
                  last ? 'bg-primary' : 'bg-outline-variant',
                )}
              />
              {!last && <span className="bg-outline-variant w-px flex-1" />}
            </div>
            <div className={cn('min-w-0', last ? 'pb-0' : 'pb-stack-md')}>
              <p className="text-body-md text-on-surface">{event.label}</p>
              <p className="text-label-xs text-muted-foreground mt-0.5 font-normal">
                {ACTOR_LABEL[event.actor]} · {formatDateTime(event.at)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* --------------------------------------------------------------- dialogs */

function DispatchDialog({
  open,
  onOpenChange,
  order,
  couriers,
  onAssign,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: AdminOrderView;
  couriers: ReturnType<typeof useStore>['couriers'];
  onAssign: (courierId: string) => void;
}) {
  const [selected, setSelected] = useState<string>('');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Affecter un coursier</DialogTitle>
          <DialogDescription>
            {order.id} · {order.deliveryAddress}
          </DialogDescription>
        </DialogHeader>

        <div className="gap-stack-sm flex flex-col">
          {couriers.map((courier) => {
            const check = canAssign(courier);
            return (
              <button
                key={courier.id}
                type="button"
                disabled={!check.ok}
                onClick={() => setSelected(courier.id)}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-md border p-3 text-left transition-colors',
                  selected === courier.id
                    ? 'border-primary bg-primary-fixed/40'
                    : 'border-border hover:bg-surface-container-low',
                  !check.ok && 'cursor-not-allowed opacity-55 hover:bg-transparent',
                )}
              >
                <div className="min-w-0">
                  <p className="text-body-md text-on-surface font-semibold">{courier.name}</p>
                  <p className="text-label-xs text-muted-foreground font-normal">
                    Zone {courier.zone} · {courier.activeOrderIds.length} course
                    {courier.activeOrderIds.length > 1 ? 's' : ''}
                  </p>
                </div>
                {/* An unavailable courier says why. "Hors ligne" and "déjà trois
                    courses" are different problems with different answers. */}
                {!check.ok && (
                  <span className="text-label-xs text-muted-foreground shrink-0 font-normal">
                    {check.reason}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button disabled={!selected} onClick={() => selected && onAssign(selected)}>
            Affecter
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RefundDialog({
  open,
  onOpenChange,
  order,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: AdminOrderView;
}) {
  const agent = useAgent();
  const { refundOrder } = useStore();
  const [amount, setAmount] = useState(String(order.patientShare));
  const [reason, setReason] = useState('');

  const parsed = Number(amount.replace(/\s/g, ''));
  const valid = Number.isInteger(parsed) && parsed > 0 && parsed <= order.patientShare;
  // Previewed before the click, using the same function the store calls on the
  // write — so the dialog cannot promise something the store will refuse.
  const permission = valid ? canRefund(agent.role, gnf(parsed)) : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rembourser le patient</DialogTitle>
          <DialogDescription>
            {order.id} · part patient {formatGnf(order.patientShare)}
          </DialogDescription>
        </DialogHeader>

        <div className="gap-stack-md flex flex-col">
          <div className="flex flex-col gap-2">
            <Label htmlFor="refund-amount">Montant en GNF</Label>
            <Input
              id="refund-amount"
              inputMode="numeric"
              className="tabular"
              value={amount}
              onChange={(event) => setAmount(event.target.value.replace(/[^\d]/g, ''))}
              aria-invalid={!valid}
            />
            <p className="text-label-xs text-muted-foreground font-normal">
              Le remboursement ne peut pas dépasser la part patient. La part assureur repart sur le
              bordereau, pas sur un compte Mobile Money.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="refund-reason">Motif</Label>
            <Textarea
              id="refund-reason"
              rows={3}
              placeholder="Ordonnance refusée par la pharmacie, patient non livré…"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>

          {permission && !permission.allowed && (
            <p className="text-label-md text-on-error-container bg-error-container rounded-md p-3 font-normal">
              {permission.reason}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button
            disabled={!valid || !reason.trim() || (permission ? !permission.allowed : true)}
            onClick={async () => {
              const result = await refundOrder(order.id, gnf(parsed), reason.trim());
              if (result.ok) {
                toast.success(`Remboursement de ${formatGnf(gnf(parsed))} émis`);
                onOpenChange(false);
              } else {
                toast.error(result.message);
              }
            }}
          >
            Émettre le remboursement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const CANCEL_REASONS = [
  'Demande du patient',
  'Rupture de stock confirmée',
  'Adresse hors zone de livraison',
  'Suspicion de fraude',
];

function CancelDialog({
  open,
  onOpenChange,
  order,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: AdminOrderView;
}) {
  const agent = useAgent();
  const { cancelOrder } = useStore();
  const [reason, setReason] = useState(CANCEL_REASONS[0]);

  const isSupervisor = agent.role === OpsRole.SUPERVISEUR;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Annuler la commande {order.id}</DialogTitle>
          <DialogDescription>
            Le patient est prévenu par SMS. Cette action ne peut pas être reprise depuis
            l’application.
          </DialogDescription>
        </DialogHeader>

        {isSupervisor ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="cancel-reason">Motif</Label>
            <Select value={reason} onValueChange={(value) => setReason(value ?? CANCEL_REASONS[0])}>
              <SelectTrigger id="cancel-reason">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CANCEL_REASONS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <p className="text-label-md text-on-error-container bg-error-container rounded-md p-3 font-normal">
            Seul un superviseur peut annuler une commande payée. Transférez le dossier à la
            supervision.
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          <Button
            variant="destructive"
            disabled={!isSupervisor}
            onClick={async () => {
              const result = await cancelOrder(order.id, reason);
              if (result.ok) {
                toast.success('Commande annulée');
                onOpenChange(false);
              } else {
                toast.error(result.message);
              }
            }}
          >
            Annuler la commande
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
