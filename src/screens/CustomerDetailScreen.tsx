import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Bell,
  ChevronDown,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/BackButton';
import { CustomerFormDialog } from '@/components/dialogs/CustomerFormDialog';
import { ReminderDialog } from '@/components/dialogs/ReminderDialog';
import { ReverseEntryDialog } from '@/components/dialogs/ReverseEntryDialog';
import { AnimatedNumber, FINTECH_EASE, StaggerItem } from '@/components/motion/MotionPrimitives';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { calculateCustomerLedgerSummary } from '@/db/calculations';
import { db } from '@/db/database';
import { softDeleteCustomer } from '@/db/repository';
import type { LedgerEntry } from '@/db/schemas';
import { formatPaiseToINR } from '@/lib/money';
import { formatMilliQuantity } from '@/lib/quantity';
import { useAppStore } from '@/store/appStore';

interface CustomerDetailScreenProps {
  customerId: string;
}

export function CustomerDetailScreen({ customerId }: CustomerDetailScreenProps) {
  const { t } = useTranslation();
  const openCustomer = useAppStore((s) => s.openCustomer);
  const openAddTransaction = useAppStore((s) => s.openAddTransaction);
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

  const [editOpen, setEditOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [entryToReverse, setEntryToReverse] = useState<LedgerEntry | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [collapsedEntries, setCollapsedEntries] = useState<Record<string, boolean>>({});

  const customer = useLiveQuery(() => db.customers.get(customerId), [customerId]);

  const entries = useLiveQuery(
    () =>
      db.ledger_entries
        .where('customer_id')
        .equals(customerId)
        .filter((e) => e.deleted_at === null)
        .reverse()
        .sortBy('created_at'),
    [customerId],
    [],
  );

  const saleItems = useLiveQuery(
    () => db.sale_items.filter((i) => i.deleted_at === null).toArray(),
    [],
    [],
  );
  const products = useLiveQuery(() => db.products.toArray(), [], []);

  const summary = useMemo(() => calculateCustomerLedgerSummary(entries), [entries]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const itemsByEntry = useMemo(() => {
    const map = new Map<string, typeof saleItems>();
    for (const item of saleItems) {
      const list = map.get(item.ledger_entry_id) ?? [];
      list.push(item);
      map.set(item.ledger_entry_id, list);
    }
    return map;
  }, [saleItems]);

  async function handleArchiveCustomer() {
    setArchiveError(null);
    try {
      await softDeleteCustomer(db, customerId, deviceId);
      openCustomer(null);
      void runSync();
    } catch (err) {
      if (err instanceof Error && err.message === 'CUSTOMER_HAS_LEDGER_ENTRIES') {
        setArchiveError(t('customer.deleteBlockedHasEntries'));
      } else {
        setArchiveError(t('errors.generic'));
      }
    }
  }

  if (!customer || customer.deleted_at !== null) {
    return (
      <div className="space-y-3">
        <BackButton onClick={() => openCustomer(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BackButton onClick={() => openCustomer(null)} />

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('customer.editCustomer')}
            onClick={() => setEditOpen(true)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('customer.deleteCustomer')}
            onClick={() => void handleArchiveCustomer()}
          >
            <Archive className="h-4 w-4 text-light-on-surface-variant" />
          </Button>
        </div>
      </div>

      {archiveError && (
        <div className="rounded-[10px] border border-warning bg-warning-container px-3 py-2 text-xs font-medium text-on-warning-container">
          {archiveError}
        </div>
      )}

      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate font-headline text-lg font-bold text-light-on-surface">
                {customer.name}
              </h2>
              <p className="font-mono text-xs text-light-on-surface-variant">
                {customer.phone || t('customer.noPhone')}
              </p>
              {customer.notes && (
                <p className="mt-1 text-xs text-light-on-surface-variant">{customer.notes}</p>
              )}
            </div>
            <Badge
              variant={
                summary.balancePaise > 0
                  ? 'destructive'
                  : summary.balancePaise < 0
                    ? 'emerald'
                    : 'secondary'
              }
            >
              {summary.balancePaise > 0
                ? t('home.dueLabel')
                : summary.balancePaise < 0
                  ? t('home.advanceLabel')
                  : t('home.settledLabel')}
            </Badge>
          </div>

          <div className="rounded-[10px] bg-light-surface-container-low p-3">
            <p className="font-label text-xs font-semibold text-light-on-surface-variant">
              {t('customer.balanceDue')}
            </p>
            <p
              className={`mt-0.5 font-headline text-2xl font-bold tabular-nums ${
                summary.balancePaise > 0
                  ? 'text-light-error'
                  : summary.balancePaise < 0
                    ? 'text-success'
                    : 'text-light-on-surface'
              }`}
            >
              <AnimatedNumber
                value={Math.abs(summary.balancePaise)}
                format={(val) => formatPaiseToINR(val, { alwaysShowPaise: true })}
              />
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-light-outline-variant pt-2 text-xs">
              <div>
                <span className="text-light-on-surface-variant">
                  {t('customer.totalCreditSales')}:{' '}
                </span>
                <span className="font-semibold tabular-nums text-light-on-surface">
                  <AnimatedNumber
                    value={summary.totalCreditSalesPaise}
                    format={(val) => formatPaiseToINR(val)}
                  />
                </span>
              </div>
              <div className="text-right">
                <span className="text-light-on-surface-variant">
                  {t('customer.totalPayments')}:{' '}
                </span>
                <span className="font-semibold tabular-nums text-success">
                  <AnimatedNumber
                    value={summary.totalPaymentsPaise}
                    format={(val) => formatPaiseToINR(val)}
                  />
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Button
              type="button"
              variant="amber"
              size="sm"
              className="h-10"
              onClick={() =>
                openAddTransaction({ direction: 'credit_sale', customerId: customer.id })
              }
            >
              <ArrowUp className="h-3.5 w-3.5" />
              <span className="truncate">{t('customer.newSale')}</span>
            </Button>
            <Button
              type="button"
              variant="emerald"
              size="sm"
              className="h-10"
              onClick={() => openAddTransaction({ direction: 'payment', customerId: customer.id })}
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span className="truncate">{t('customer.newPayment')}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10"
              onClick={() => setReminderOpen(true)}
            >
              <Bell className="h-3.5 w-3.5 text-light-primary" />
              <span className="truncate">{t('customer.sendReminder')}</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <h3 className="font-label text-xs font-bold uppercase tracking-wider text-light-on-surface-variant">
          {t('customer.ledgerTimeline')}
        </h3>

        {entries.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-8 text-center text-xs text-light-on-surface-variant">
              {t('customer.noEntries')}
            </CardContent>
          </Card>
        ) : (
          entries.map((entry, index) => {
            const isReversed = summary.reversedEntryIds.has(entry.id);
            const isReversal = entry.entry_type === 'reversal';
            const linkedItems = itemsByEntry.get(entry.id) ?? [];
            const isExpanded = !collapsedEntries[entry.id];

            return (
              <StaggerItem key={entry.id} index={index}>
                <Card className={isReversed ? 'opacity-70' : ''}>
                  <CardContent className="space-y-2 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              entry.entry_type === 'credit_sale'
                                ? 'destructive'
                                : entry.entry_type === 'payment'
                                  ? 'emerald'
                                  : 'secondary'
                            }
                          >
                            {t(`entryTypes.${entry.entry_type}`)}
                          </Badge>
                          {entry.payment_method && (
                            <Badge variant="outline">
                              {t(`paymentMethods.${entry.payment_method}`)}
                            </Badge>
                          )}
                          {isReversed && (
                            <Badge variant="destructive">{t('customer.reversedBadge')}</Badge>
                          )}
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-light-on-surface-variant">
                          {new Date(entry.created_at).toLocaleString()}
                        </p>
                      </div>

                      <div className="text-right">
                        <p
                          className={`font-headline text-sm font-bold tabular-nums ${
                            entry.direction === 'debit' ? 'text-light-error' : 'text-success'
                          } ${isReversed ? 'line-through' : ''}`}
                        >
                          {entry.direction === 'debit' ? '-' : '+'}
                          {formatPaiseToINR(entry.amount_paise, { alwaysShowPaise: true })}
                        </p>
                        {!isReversal && !isReversed && (
                          <button
                            type="button"
                            onClick={() => setEntryToReverse(entry)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-light-on-surface-variant transition-colors hover:text-light-error"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>{t('customer.reverseAction')}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {linkedItems.length > 0 && (
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedEntries((prev) => ({ ...prev, [entry.id]: isExpanded }))
                          }
                          className="flex items-center gap-1 text-[11px] font-semibold text-light-primary"
                        >
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform duration-150 ${
                              isExpanded ? 'rotate-0' : '-rotate-90'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{linkedItems.length} item(s)</span>
                        </button>
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <m.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.18, ease: FINTECH_EASE }}
                              className="overflow-hidden"
                            >
                              <div className="space-y-1 rounded-[10px] bg-light-surface-container-low p-2 text-xs text-light-on-surface-variant">
                                {linkedItems.map((item) => {
                                  const prod = productMap.get(item.product_id);
                                  return (
                                    <div key={item.id} className="flex items-center justify-between gap-2">
                                      <span className="truncate">
                                        {prod?.name ?? item.product_id} ×{' '}
                                        {formatMilliQuantity(item.quantity_milli)}{' '}
                                        {prod ? t(`units.${prod.unit}`) : ''}
                                      </span>
                                      <span className="shrink-0 font-medium tabular-nums">
                                        {formatPaiseToINR(item.line_total_paise, { alwaysShowPaise: true })}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </m.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    {entry.note && (
                      <p className="text-xs text-light-on-surface-variant">{entry.note}</p>
                    )}
                  </CardContent>
                </Card>
              </StaggerItem>
            );
          })
        )}
      </div>

      <CustomerFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        existingCustomer={customer}
      />
      <ReminderDialog
        open={reminderOpen}
        onOpenChange={setReminderOpen}
        customer={customer}
        balancePaise={summary.balancePaise}
      />
      <ReverseEntryDialog
        entry={entryToReverse}
        onOpenChange={(open) => {
          if (!open) setEntryToReverse(null);
        }}
      />
    </div>
  );
}
