import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Plus, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/BackButton';
import { getReversedEntryIdSet } from '@/db/calculations';
import { db } from '@/db/database';
import type { LedgerEntry } from '@/db/schemas';
import { formatPaiseToINR } from '@/lib/money';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

type FilterKind = 'all' | 'credit_sale' | 'payment' | 'reversal';

function formatDateGroupLabel(
  iso: string,
  todayLabel: string,
  yesterdayLabel: string,
): { key: string; label: string } {
  const date = new Date(iso);
  const now = new Date();
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);

  const dayKey = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yestKey = `${yest.getFullYear()}-${yest.getMonth()}-${yest.getDate()}`;

  const shortDate = date.toLocaleDateString([], { day: '2-digit', month: 'short' });
  if (dayKey === todayKey) return { key: dayKey, label: `${todayLabel}, ${shortDate}` };
  if (dayKey === yestKey) return { key: dayKey, label: `${yesterdayLabel}, ${shortDate}` };
  return { key: dayKey, label: shortDate };
}

export function LedgerActivityScreen() {
  const { t } = useTranslation();
  const openCustomer = useAppStore((s) => s.openCustomer);
  const openAddTransaction = useAppStore((s) => s.openAddTransaction);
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

  const groupedEntries = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: LedgerEntry[] }> = [];
    const byKey = new Map<string, { key: string; label: string; items: LedgerEntry[] }>();

    for (const entry of filteredEntries) {
      const { key, label } = formatDateGroupLabel(
        entry.created_at,
        t('ledger.today'),
        t('ledger.yesterday'),
      );
      let group = byKey.get(key);
      if (!group) {
        group = { key, label, items: [] };
        byKey.set(key, group);
        groups.push(group);
      }
      group.items.push(entry);
    }

    return groups;
  }, [filteredEntries, t]);

  const filterChips: Array<{ id: FilterKind; label: string }> = [
    { id: 'all', label: t('ledger.filterAll') },
    { id: 'credit_sale', label: t('ledger.filterSales') },
    { id: 'payment', label: t('ledger.filterPayments') },
    { id: 'reversal', label: t('ledger.filterReversals') },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="-mb-1">
        <BackButton />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-headline text-2xl font-bold text-light-on-surface">
            {t('ledger.title')}
          </h1>
          <p className="font-body text-xs text-light-on-surface-variant">{t('ledger.subtitle')}</p>
        </div>

        <button
          type="button"
          onClick={() => openAddTransaction()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-light-primary px-3 py-2 font-label text-xs font-semibold text-light-on-primary transition-colors duration-120 hover:bg-light-primary-container"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t('ledger.newEntry')}</span>
        </button>
      </div>

      {/* Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter transactions">
        {filterChips.map((chip) => {
          const active = filter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className={cn(
                'shrink-0 rounded-full px-3 py-1 font-label text-xs font-semibold transition-colors duration-120',
                active
                  ? 'bg-light-primary text-light-on-primary'
                  : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low',
              )}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {filteredEntries.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-light-outline-variant bg-light-surface-container-lowest py-10 text-center font-body text-xs text-light-on-surface-variant">
          {t('ledger.empty')}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {groupedEntries.map((group) => (
            <section key={group.key} className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="font-label text-xs font-semibold text-light-on-surface-variant">
                  {group.label}
                </h2>
                <span className="font-mono text-[11px] font-medium text-light-on-surface-variant tabular-nums">
                  {t('ledger.entriesCount', { count: group.items.length })}
                </span>
              </div>

              <div className="divide-y divide-light-outline-variant rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest">
                {group.items.map((entry) => {
                  const customer = customerMap.get(entry.customer_id);
                  const isReversed = reversedIds.has(entry.id);
                  const isDebit = entry.direction === 'debit';
                  const isReversal = entry.entry_type === 'reversal';
                  const timeLabel = new Date(entry.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  const modeOrType = entry.payment_method
                    ? t(`paymentMethods.${entry.payment_method}`)
                    : t(`entryTypes.${entry.entry_type}`);

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => openCustomer(entry.customer_id)}
                      className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-light-surface-container-low"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                            isReversal
                              ? 'bg-light-surface-container text-light-on-surface-variant'
                              : isDebit
                                ? 'bg-light-error-container text-light-on-error-container'
                                : 'bg-success-container text-on-success-container',
                          )}
                        >
                          {isReversal ? (
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          ) : isDebit ? (
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-title text-sm font-semibold text-light-on-surface">
                            {customer?.name ?? entry.customer_id}
                          </p>
                          <p className="truncate font-body text-xs text-light-on-surface-variant">
                            {modeOrType} · {timeLabel}
                            {entry.note ? ` · ${entry.note}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                        <span
                          className={cn(
                            'font-headline text-base font-semibold tabular-nums',
                            isDebit ? 'text-light-error' : 'text-success',
                            isReversed && 'line-through opacity-60',
                          )}
                        >
                          {isDebit ? '-' : '+'}
                          {formatPaiseToINR(entry.amount_paise, { alwaysShowPaise: true })}
                        </span>

                        {isReversed ? (
                          <span className="inline-flex items-center rounded-full bg-light-error-container px-2 py-0.5 font-label text-[11px] font-semibold text-light-on-error-container">
                            {t('customer.reversedBadge')}
                          </span>
                        ) : (
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2 py-0.5 font-label text-[11px] font-semibold',
                              entry.synced
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-warning-container text-on-warning-container',
                            )}
                          >
                            {entry.synced ? t('ledger.syncedBadge') : t('ledger.pendingBadge')}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
