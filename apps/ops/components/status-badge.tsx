import {
  AlertTriangle,
  Check,
  CircleDot,
  Clock,
  CreditCard,
  PackageX,
  Truck,
  Undo2,
  X,
} from 'lucide-react';

import { Badge } from '@doctoli/console-ui/badge';
import { OrderStatus } from '@doctoli/domain/order';
import {
  IncidentSeverity,
  IncidentStatus,
  incidentStatusLabel,
  opsLabel,
  type Tone,
} from '@/lib/domain/ops';
import { cn } from '@doctoli/console-ui/utils';

/**
 * Status is carried by a tinted chip and an icon, never by colour alone — the
 * design system's accessibility rule, and the reason every row below names a
 * glyph as well as a variant.
 */
type Variant = 'info' | 'success' | 'warning' | 'danger' | 'secondary';

const TONE_VARIANT: Record<Tone, Variant> = {
  neutral: 'secondary',
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
};

const ORDER_STYLE: Record<OrderStatus, { variant: Variant; icon: typeof Check }> = {
  EN_ATTENTE: { variant: 'warning', icon: Clock },
  EN_ATTENTE_ACCORD: { variant: 'warning', icon: CircleDot },
  PREPARE: { variant: 'info', icon: PackageX },
  EN_COURS_DE_LIVRAISON: { variant: 'info', icon: Truck },
  LIVRE: { variant: 'success', icon: Check },
  REJETEE_PHARMACIE: { variant: 'danger', icon: X },
  ANNULEE_PATIENT: { variant: 'secondary', icon: X },
  EXPIREE: { variant: 'secondary', icon: Clock },
  ECHEC_PAIEMENT: { variant: 'danger', icon: CreditCard },
  LIVRAISON_ECHOUEE: { variant: 'danger', icon: AlertTriangle },
  RETOURNEE: { variant: 'secondary', icon: Undo2 },
};

export function OrderStatusBadge({
  status,
  className,
}: {
  status: OrderStatus;
  className?: string;
}) {
  const { variant, icon: Icon } = ORDER_STYLE[status];
  return (
    <Badge variant={variant} className={cn(className)}>
      <Icon aria-hidden />
      {opsLabel(status)}
    </Badge>
  );
}

const SEVERITY_ICON: Record<IncidentSeverity, typeof Check> = {
  haute: AlertTriangle,
  normale: CircleDot,
  basse: CircleDot,
};

const SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  haute: 'Haute',
  normale: 'Normale',
  basse: 'Basse',
};

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  const Icon = SEVERITY_ICON[severity];
  const tone: Tone =
    severity === IncidentSeverity.HAUTE
      ? 'danger'
      : severity === IncidentSeverity.NORMALE
        ? 'warning'
        : 'neutral';
  return (
    <Badge variant={TONE_VARIANT[tone]}>
      <Icon aria-hidden />
      {SEVERITY_LABEL[severity]}
    </Badge>
  );
}

const INCIDENT_STYLE: Record<IncidentStatus, { variant: Variant; icon: typeof Check }> = {
  ouvert: { variant: 'danger', icon: CircleDot },
  en_cours: { variant: 'warning', icon: Clock },
  resolu: { variant: 'success', icon: Check },
};

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const { variant, icon: Icon } = INCIDENT_STYLE[status];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden />
      {incidentStatusLabel(status)}
    </Badge>
  );
}
