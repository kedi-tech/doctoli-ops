'use client';

import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { OrderTable } from '@/components/order-table';
import { Page, PageHeader } from '@doctoli/console-ui/page-header';
import { Input } from '@doctoli/console-ui/input';
import { Tabs, TabsList, TabsTrigger } from '@doctoli/console-ui/tabs';
import { isTerminal } from '@doctoli/domain/order';
import { attentionReason, compareByAttention, type AdminOrderView } from '@/lib/domain/ops';
import { useStore } from '@/lib/store';

type Filter = 'a-traiter' | 'en-cours' | 'livrees' | 'toutes';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'a-traiter', label: 'À traiter' },
  { value: 'en-cours', label: 'En cours' },
  { value: 'livrees', label: 'Terminées' },
  { value: 'toutes', label: 'Toutes' },
];

function matchesFilter(order: AdminOrderView, filter: Filter): boolean {
  switch (filter) {
    case 'a-traiter':
      return attentionReason(order) !== undefined;
    case 'en-cours':
      return !isTerminal(order.status);
    case 'livrees':
      return isTerminal(order.status);
    case 'toutes':
      return true;
  }
}

export default function OrdersPage() {
  const { orders } = useStore();
  const [filter, setFilter] = useState<Filter>('en-cours');
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return orders
      .filter((order) => matchesFilter(order, filter))
      .filter((order) => {
        if (!needle) return true;
        // Searched by the three things an agent has in front of them when the
        // phone rings: the reference the patient reads out, their name, or the
        // officine they are standing in.
        return (
          order.id.toLowerCase().includes(needle) ||
          order.patientName.toLowerCase().includes(needle) ||
          order.patientPhone.includes(needle) ||
          order.pharmacyName.toLowerCase().includes(needle)
        );
      })
      .sort((a, b) => compareByAttention(a, b));
  }, [orders, filter, query]);

  const counts = useMemo(
    () => ({
      'a-traiter': orders.filter((o) => attentionReason(o)).length,
      'en-cours': orders.filter((o) => !isTerminal(o.status)).length,
      livrees: orders.filter((o) => isTerminal(o.status)).length,
      toutes: orders.length,
    }),
    [orders],
  ) as Record<Filter, number>;

  return (
    <Page>
      <PageHeader
        title="Commandes"
        description="Toutes les officines confondues. Le contenu médical d’une ordonnance n’est pas consultable ici."
      />

      <div className="mb-stack-md gap-stack-md flex flex-wrap items-center justify-between">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
          <TabsList>
            {FILTERS.map((item) => (
              <TabsTrigger key={item.value} value={item.value}>
                {item.label}
                <span className="tabular text-label-xs text-muted-foreground ml-1.5 font-normal">
                  {counts[item.value]}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="relative w-full sm:w-72">
          <Search className="text-outline pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            className="pl-9"
            placeholder="Référence, patient, pharmacie…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Rechercher une commande"
          />
        </div>
      </div>

      <OrderTable
        orders={visible}
        emptyLabel={
          query
            ? `Aucune commande ne correspond à « ${query} ».`
            : filter === 'a-traiter'
              ? 'Rien à traiter dans ce filtre.'
              : 'Aucune commande dans ce filtre.'
        }
      />

      {/* Stated once, on the list, rather than as a tooltip on every hidden
          field: an agent should know the boundary of their own access without
          discovering it by its absence. */}
      <p className="text-label-md text-muted-foreground mt-stack-md font-normal">
        Les opérations voient la logistique et les montants d’une commande — jamais le diagnostic,
        l’ordonnance photographiée ni les lignes prescrites. Ces champs n’existent pas dans la vue
        transmise à cette console.
      </p>
    </Page>
  );
}
