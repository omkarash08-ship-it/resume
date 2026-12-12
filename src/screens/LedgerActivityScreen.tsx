import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getReversedEntryIdSet } from '@/db/calculations';
import { db } from '@/db/database';
import { formatPaiseToINR } from '@/lib/money';
import { useAppStore } from '@/store/appStore';

type FilterKind = 'all' | 'credit_sale' | 'payment' | 'reversal';

export function LedgerActivityScreen() {
  const { t } = useTranslation();
  const openCustomer = useAppStore((s) => s.openCustomer);
  const [filter, setFilter] = useState<FilterKind>('all');

  const customers = useLiveQuery(() => db.customers.toArray(), [], []);
  const entries = useLiveQuery(
    () =>
      db.ledger_entries
        .filter((e) => e.deleted_at === null)
        .reverse()
        .sortBy('created_at'),
    [],
    [],
  );

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const reversedIds = useMemo(() => getReversedEntryIdSet(entries), [entries]);

  const filteredEntries = useMemo(() => {
    if (filter === 'all') return entries;
    return entries.filter((e) => e.entry_type === filter);
  }, [entries, filter]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">{t('ledger.title')}</h2>
        <p className="text-xs text-slate-500">{t('ledger.subtitle')}</p>
      </div>

      <Tabs value={filter} onValueChange={(v) => setFilter(v as FilterKind)}>
        <TabsList>
          <TabsTrigger value="all">{t('ledger.filterAll')}</TabsTrigger>
          <TabsTrigger value="credit_sale">{t('ledger.filterSales')}</TabsTrigger>
          <TabsTrigger value="payment">{t('ledger.filterPayments')}</TabsTrigger>
          <TabsTrigger value="reversal">{t('ledger.filterReversals')}</TabsTrigger>
        </TabsList>
      </Tabs>

      {filteredEntries.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-xs text-slate-500">
            {t('ledger.empty')}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filteredEntries.map((entry) => {
            const customer = customerMap.get(entry.customer_id);
            const isReversed = reversedIds.has(entry.id);
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => openCustomer(entry.customer_id)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-xs transition-colors hover:border-teal-300"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-slate-900">
                      {customer?.name ?? entry.customer_id}
                    </span>
                    <Badge
                      variant={
                        entry.entry_type === 'credit_sale'
                          ? 'amber'
                          : entry.entry_type === 'payment'
                            ? 'emerald'
                            : 'secondary'
                      }
                    >
                      {t(`entryTypes.${entry.entry_type}`)}
                    </Badge>
                    {isReversed && (
                      <Badge variant="destructive">{t('customer.reversedBadge')}</Badge>
                    )}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-slate-500">
                    {new Date(entry.created_at).toLocaleString()}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </p>
                </div>

                <p
                  className={`shrink-0 text-sm font-bold tabular-nums ${
                    entry.direction === 'debit' ? 'text-rose-700' : 'text-emerald-700'
                  } ${isReversed ? 'line-through opacity-60' : ''}`}
                >
                  {entry.direction === 'debit' ? '+' : '-'}
                  {formatPaiseToINR(entry.amount_paise, { alwaysShowPaise: true })}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
