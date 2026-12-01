'use client';

import { CheckCircle2, MessageSquarePlus, Package, Phone, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Page, PageHeader } from '@doctoli/console-ui/page-header';
import { RelativeTime } from '@doctoli/console-ui/relative-time';
import { IncidentStatusBadge, SeverityBadge } from '@/components/status-badge';
import { Button } from '@doctoli/console-ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@doctoli/console-ui/dialog';
import { Label } from '@doctoli/console-ui/label';
import { Separator } from '@doctoli/console-ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@doctoli/console-ui/tabs';
import { Textarea } from '@doctoli/console-ui/textarea';
import {
  IncidentSeverity,
  IncidentStatus,
  formatDateTime,
  isIncidentOpen,
  type Incident,
  type IncidentSource,
} from '@/lib/domain/ops';
import { useStore } from '@/lib/store';

const SOURCE_LABEL: Record<IncidentSource, string> = {
  patient: 'Patient',
  pharmacie: 'Pharmacie',
  coursier: 'Coursier',
  clinique: 'Clinique',
};

/** High severity first, then oldest — the order somebody should work them in. */
const SEVERITY_RANK: Record<IncidentSeverity, number> = { haute: 0, normale: 1, basse: 2 };

export default function IncidentsPage() {
  const { incidents } = useStore();
  const [filter, setFilter] = useState<'ouverts' | 'tous'>('ouverts');

  const visible = useMemo(
    () =>
      incidents
        .filter((incident) => (filter === 'ouverts' ? isIncidentOpen(incident.status) : true))
        .sort((a, b) => {
          const bySeverity = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
          if (bySeverity !== 0) return bySeverity;
          return a.openedAt.getTime() - b.openedAt.getTime();
        }),
    [incidents, filter],
  );

  const openCount = incidents.filter((incident) => isIncidentOpen(incident.status)).length;

  return (
    <Page>
      <PageHeader
        title="Incidents"
        description="Ce que patients, officines et coursiers signalent. Un incident lié à une commande garde le lien vers elle."
      />

      <Tabs
        value={filter}
        onValueChange={(value) => setFilter(value as 'ouverts' | 'tous')}
        className="mb-stack-md"
      >
        <TabsList>
          <TabsTrigger value="ouverts">
            Ouverts
            <span className="tabular text-label-xs text-muted-foreground ml-1.5 font-normal">
              {openCount}
            </span>
          </TabsTrigger>
          <TabsTrigger value="tous">
            Tous
            <span className="tabular text-label-xs text-muted-foreground ml-1.5 font-normal">
              {incidents.length}
            </span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {visible.length === 0 ? (
        <div className="surface-card text-body-md text-muted-foreground p-10 text-center">
          Aucun incident ouvert.
        </div>
      ) : (
        <div className="gap-gutter flex flex-col">
          {visible.map((incident) => (
            <IncidentCard key={incident.id} incident={incident} />
          ))}
        </div>
      )}
    </Page>
  );
}

function IncidentCard({ incident }: { incident: Incident }) {
  const { assignIncident, addIncidentNote, resolveIncident } = useStore();
  const [noteOpen, setNoteOpen] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [note, setNote] = useState('');
  const [resolution, setResolution] = useState('');

  const open = isIncidentOpen(incident.status);

  return (
    <article className="surface-card p-5">
      <div className="mb-stack-md gap-stack-sm flex flex-wrap items-start justify-between">
        <div className="min-w-0">
          <div className="gap-stack-sm mb-1 flex flex-wrap items-center">
            <span className="tabular text-label-md text-muted-foreground font-semibold">
              {incident.id}
            </span>
            <SeverityBadge severity={incident.severity} />
            <IncidentStatusBadge status={incident.status} />
          </div>
          <h2 className="text-title-md text-on-surface">{incident.subject}</h2>
          <p className="text-label-xs text-muted-foreground mt-1 font-normal">
            {SOURCE_LABEL[incident.source]} · {incident.reporter} ·{' '}
            <RelativeTime date={incident.openedAt} />
            {incident.assignedTo && <> · pris par {incident.assignedTo}</>}
          </p>
        </div>

        <div className="gap-stack-sm flex flex-wrap">
          {incident.orderId && (
            <Button variant="outline" size="sm" render={<Link href={`/commandes/${incident.orderId}`} />}>
              <Package className="size-3.5" />
              {incident.orderId}
            </Button>
          )}
          {incident.reporterPhone && (
            <Button variant="outline" size="sm" render={<a href={`tel:${incident.reporterPhone}`} />}>
              <Phone className="size-3.5" />
              Appeler
            </Button>
          )}
        </div>
      </div>

      <p className="text-body-md text-on-surface-variant bg-surface-container-low rounded-md p-3">
        {incident.body}
      </p>

      {incident.notes.length > 0 && (
        <>
          <Separator className="my-stack-md" />
          <ul className="gap-stack-sm flex flex-col">
            {incident.notes.map((entry, index) => (
              <li key={index} className="text-body-sm">
                <span className="text-on-surface">{entry.body}</span>
                <span className="text-label-xs text-muted-foreground ml-2 font-normal">
                  {entry.author} · {formatDateTime(entry.at)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {incident.resolution && (
        <>
          <Separator className="my-stack-md" />
          <p className="text-label-md text-on-success-container bg-success-container rounded-md p-3 font-normal">
            Résolu par {incident.resolution.by} le {formatDateTime(incident.resolution.at)} —{' '}
            {incident.resolution.body}
          </p>
        </>
      )}

      {open && (
        <>
          <Separator className="my-stack-md" />
          <div className="gap-stack-sm flex flex-wrap">
            {incident.status === IncidentStatus.OUVERT && (
              <Button
                size="sm"
                onClick={() => {
                  assignIncident(incident.id);
                  toast.success('Incident pris en charge');
                }}
              >
                <UserPlus className="size-3.5" />
                Prendre en charge
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setNoteOpen(true)}>
              <MessageSquarePlus className="size-3.5" />
              Ajouter une note
            </Button>
            <Button size="sm" variant="outline" onClick={() => setResolveOpen(true)}>
              <CheckCircle2 className="size-3.5" />
              Clôturer
            </Button>
          </div>
        </>
      )}

      <Dialog open={noteOpen} onOpenChange={setNoteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajouter une note</DialogTitle>
            <DialogDescription>{incident.subject}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`note-${incident.id}`}>Note</Label>
            <Textarea
              id={`note-${incident.id}`}
              rows={4}
              autoFocus
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ce que vous avez fait, et ce qu’il reste à faire."
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNoteOpen(false)}>
              Annuler
            </Button>
            <Button
              disabled={!note.trim()}
              onClick={async () => {
                const result = await addIncidentNote(incident.id, note);
                if (result.ok) {
                  toast.success('Note ajoutée');
                  setNote('');
                  setNoteOpen(false);
                } else {
                  toast.error(result.message);
                }
              }}
            >
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resolveOpen} onOpenChange={setResolveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clôturer l’incident</DialogTitle>
            <DialogDescription>
              Expliquez ce qui a été fait. C’est ce qu’un collègue lira si le patient rappelle.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`resolution-${incident.id}`}>Résolution</Label>
            <Textarea
              id={`resolution-${incident.id}`}
              rows={4}
              autoFocus
              value={resolution}
              onChange={(event) => setResolution(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setResolveOpen(false)}>
              Annuler
            </Button>
            <Button
              disabled={!resolution.trim()}
              onClick={async () => {
                const result = await resolveIncident(incident.id, resolution);
                if (result.ok) {
                  toast.success('Incident clôturé');
                  setResolution('');
                  setResolveOpen(false);
                } else {
                  toast.error(result.message);
                }
              }}
            >
              Clôturer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  );
}
