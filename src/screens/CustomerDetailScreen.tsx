import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CreditSaleDialog } from '@/components/dialogs/CreditSaleDialog';
import { CustomerFormDialog } from '@/components/dialogs/CustomerFormDialog';
import { PaymentDialog } from '@/components/dialogs/PaymentDialog';
import { ReminderDialog } from '@/components/dialogs/ReminderDialog';
import { ReverseEntryDialog } from '@/components/dialogs/ReverseEntryDialog';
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
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

  const [editOpen, setEditOpen] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [entryToReverse, setEntryToReverse] = useState<LedgerEntry | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);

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
        <Button type="button" variant="ghost" size="sm" onClick={() => openCustomer(null)}>
          <ArrowLeft className="h-4 w-4" />
          <span>{t('customer.back')}</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => openCustomer(null)}>
          <ArrowLeft className="h-4 w-4" />
          <span>{t('customer.back')}</span>
        </Button>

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
            <Archive className="h-4 w-4 text-slate-500" />
          </Button>
        </div>
      </div>

      {archiveError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
          {archiveError}
        </div>
      )}

      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-slate-900">{customer.name}</h2>
              <p className="text-xs text-slate-500">
                {customer.phone || t('customer.noPhone')}
              </p>
              {customer.notes && <p className="mt-1 text-xs text-slate-600">{customer.notes}</p>}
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

          <div className="rounded-2xl bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500">{t('customer.balanceDue')}</p>
            <p
              className={`mt-0.5 text-2xl font-bold tabular-nums ${
                summary.balancePaise > 0
                  ? 'text-rose-700'
                  : summary.balancePaise < 0
                    ? 'text-emerald-700'
                    : 'text-slate-900'
              }`}
            >
              {formatPaiseToINR(Math.abs(summary.balancePaise), { alwaysShowPaise: true })}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-200/80 pt-2 text-xs">
              <div>
                <span className="text-slate-500">{t('customer.totalCreditSales')}: </span>
                <span className="font-semibold tabular-nums text-slate-800">
                  {formatPaiseToINR(summary.totalCreditSalesPaise)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500">{t('customer.totalPayments')}: </span>
                <span className="font-semibold tabular-nums text-emerald-700">
                  {formatPaiseToINR(summary.totalPaymentsPaise)}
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
              onClick={() => setSaleOpen(true)}
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span className="truncate">{t('customer.newSale')}</span>
            </Button>
            <Button
              type="button"
              variant="emerald"
              size="sm"
              className="h-10"
              onClick={() => setPaymentOpen(true)}
            >
              <ArrowDownLeft className="h-3.5 w-3.5" />
              <span className="truncate">{t('customer.newPayment')}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10"
              onClick={() => setReminderOpen(true)}
            >
              <Bell className="h-3.5 w-3.5 text-teal-700" />
              <span className="truncate">{t('customer.sendReminder')}</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          {t('customer.ledgerTimeline')}
        </h3>

        {entries.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-8 text-center text-xs text-slate-500">
              {t('customer.noEntries')}
            </CardContent>
          </Card>
        ) : (
          entries.map((entry) => {
            const isReversed = summary.reversedEntryIds.has(entry.id);
            const isReversal = entry.entry_type === 'reversal';
            const linkedItems = itemsByEntry.get(entry.id) ?? [];

            return (
              <Card key={entry.id} className={isReversed ? 'opacity-70' : ''}>
                <CardContent className="space-y-2 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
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
                        {entry.payment_method && (
                          <Badge variant="outline">
                            {t(`paymentMethods.${entry.payment_method}`)}
                          </Badge>
                        )}
                        {isReversed && (
                          <Badge variant="destructive">{t('customer.reversedBadge')}</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {new Date(entry.created_at).toLocaleString()}
                      </p>
                    </div>

                    <div className="text-right">
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          entry.direction === 'debit' ? 'text-rose-700' : 'text-emerald-700'
                        } ${isReversed ? 'line-through' : ''}`}
                      >
                        {entry.direction === 'debit' ? '+' : '-'}
                        {formatPaiseToINR(entry.amount_paise, { alwaysShowPaise: true })}
                      </p>
                      {!isReversal && !isReversed && (
                        <button
                          type="button"
                          onClick={() => setEntryToReverse(entry)}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-700"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{t('customer.reverseAction')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {linkedItems.length > 0 && (
                    <div className="space-y-1 rounded-xl bg-slate-50 p-2 text-xs text-slate-600">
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
                  )}

                  {entry.note && <p className="text-xs text-slate-600">{entry.note}</p>}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      <CustomerFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        existingCustomer={customer}
      />
      <CreditSaleDialog
        open={saleOpen}
        onOpenChange={setSaleOpen}
        defaultCustomerId={customer.id}
      />
      <PaymentDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        defaultCustomerId={customer.id}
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
