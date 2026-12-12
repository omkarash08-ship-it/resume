import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Plus,
  QrCode,
  RotateCcw,
  UserPlus,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/BackButton';
import { CustomerFormDialog } from '@/components/dialogs/CustomerFormDialog';
import { ReminderDialog } from '@/components/dialogs/ReminderDialog';
import { calculateCustomerBalancesMap, calculateProductStockMap } from '@/db/calculations';
import { db } from '@/db/database';
import type { Customer } from '@/db/schemas';
import { formatPaiseToINR } from '@/lib/money';
import { formatMilliQuantity } from '@/lib/quantity';
import { useAppStore } from '@/store/appStore';

export function HomeScreen() {
  const { t } = useTranslation();
  const openCustomer = useAppStore((s) => s.openCustomer);
  const openCustomersWithFilter = useAppStore((s) => s.openCustomersWithFilter);
  const openProduct = useAppStore((s) => s.openProduct);
  const openAddTransaction = useAppStore((s) => s.openAddTransaction);
  const openBilling = useAppStore((s) => s.openBilling);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [reminderTarget, setReminderTarget] = useState<{
    customer: Customer;
    balancePaise: number;
  } | null>(null);

  const customers = useLiveQuery(
    () => db.customers.filter((c) => c.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const entries = useLiveQuery(
    () =>
      db.ledger_entries
        .filter((e) => e.deleted_at === null)
        .reverse()
        .sortBy('created_at'),
    [],
    [],
  );
  const products = useLiveQuery(
    () => db.products.filter((p) => p.deleted_at === null).toArray(),
    [],
    [],
  );
  const stockMovements = useLiveQuery(
    () => db.stock_movements.filter((m) => m.deleted_at === null).toArray(),
    [],
    [],
  );

  const balanceMap = useMemo(() => calculateCustomerBalancesMap(entries), [entries]);
  const stockMap = useMemo(() => calculateProductStockMap(stockMovements), [stockMovements]);
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const { totalReceivablePaise, totalGavePaise, totalGotPaise } = useMemo(() => {
    let receivable = 0;
    for (const c of customers) {
      const bal = balanceMap.get(c.id) ?? 0;
      if (bal > 0) receivable += bal;
    }

    let gave = 0;
    let got = 0;
    for (const entry of entries) {
      if (entry.direction === 'debit') gave += entry.amount_paise;
      else got += entry.amount_paise;
    }

    return {
      totalReceivablePaise: receivable,
      totalGavePaise: gave,
      totalGotPaise: got,
    };
  }, [customers, balanceMap, entries]);

  const dueCustomers = useMemo(() => {
    return customers
      .map((customer) => ({
        customer,
        balancePaise: balanceMap.get(customer.id) ?? 0,
      }))
      .filter((item) => item.balancePaise > 0)
      .sort((a, b) => b.balancePaise - a.balancePaise)
      .slice(0, 3);
  }, [customers, balanceMap]);

  const lowStockProducts = useMemo(() => {
    return products
      .map((product) => ({
        product,
        stockMilli: stockMap.get(product.id) ?? 0,
      }))
      .filter((item) => item.stockMilli <= item.product.low_stock_threshold_milli)
      .sort((a, b) => a.stockMilli - b.stockMilli)
      .slice(0, 4);
  }, [products, stockMap]);

  const recentEntries = useMemo(() => entries.slice(0, 4), [entries]);

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-3">
        <BackButton />
      </div>

      {/* Net Balance Hero Card */}
      <section
        aria-label="Ledger summary"
        className="flex flex-col gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-xs font-semibold text-light-on-surface-variant">
            {t('home.toCollect')}
          </span>
          <span className="font-body text-xs text-light-on-surface-variant">
            {t('home.customerCount', { count: customers.length })}
          </span>
        </div>

        <p className="font-headline text-[28px] font-bold leading-[34px] tracking-[-0.25px] text-light-primary tabular-nums">
          {formatPaiseToINR(totalReceivablePaise, { alwaysShowPaise: true })}
        </p>

        <div className="grid grid-cols-2 gap-3 border-t border-light-outline-variant pt-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1 text-light-error">
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
              <span className="font-label text-xs font-semibold">
                {t('customer.totalCreditSales')}
              </span>
            </div>
            <p className="font-headline text-lg font-semibold text-light-on-surface tabular-nums">
              {formatPaiseToINR(totalGavePaise, { alwaysShowPaise: true })}
            </p>
          </div>
          <div className="flex flex-col gap-1 border-l border-light-outline-variant pl-3">
            <div className="flex items-center gap-1 text-success">
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
              <span className="font-label text-xs font-semibold">
                {t('customer.totalPayments')}
              </span>
            </div>
            <p className="font-headline text-lg font-semibold text-light-on-surface tabular-nums">
              {formatPaiseToINR(totalGotPaise, { alwaysShowPaise: true })}
            </p>
          </div>
        </div>
      </section>

      {/* Primary Quick Actions */}
      <section aria-label="Quick actions" className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => openAddTransaction()}
          className="inline-flex items-center justify-center gap-1 rounded-[10px] bg-light-primary px-2.5 py-3 font-label text-xs font-semibold text-light-on-primary transition-colors duration-120 hover:bg-light-primary-container"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('home.quickCreditSale')}</span>
        </button>

        <button
          type="button"
          onClick={() => openBilling()}
          className="inline-flex items-center justify-center gap-1 rounded-[10px] border border-light-primary bg-light-surface-variant px-2.5 py-3 font-label text-xs font-semibold text-light-primary transition-colors duration-120 hover:opacity-90"
        >
          <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('home.quickBilling')}</span>
        </button>

        <button
          type="button"
          onClick={() => openCustomersWithFilter('due')}
          className="inline-flex items-center justify-center gap-1 rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-3 font-label text-xs font-semibold text-light-primary transition-colors duration-120 hover:bg-light-surface-container-low"
        >
          <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('home.remindersAction')}</span>
        </button>
      </section>

      {/* Due Reminders */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-lg font-semibold text-light-on-surface">
            {t('home.dueReminders')}
          </h2>
          <button
            type="button"
            onClick={() => setActiveTab('customers')}
            className="font-label text-xs font-semibold text-light-primary hover:underline"
          >
            {t('home.viewAll')}
          </button>
        </div>

        {customers.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-light-outline-variant bg-light-surface-container-lowest px-4 py-8 text-center">
            <div className="mb-3 rounded-full bg-light-surface-variant p-3 text-light-primary">
              <Users className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="font-title text-sm font-semibold text-light-on-surface">
              {t('home.emptyTitle')}
            </p>
            <p className="mt-1 max-w-xs font-body text-xs text-light-on-surface-variant">
              {t('home.emptySubtitle')}
            </p>
            <button
              type="button"
              onClick={() => setCustomerDialogOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-[10px] bg-light-primary px-3.5 py-2 font-label text-xs font-semibold text-light-on-primary transition-colors hover:bg-light-primary-container"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>{t('home.addCustomer')}</span>
            </button>
          </div>
        ) : dueCustomers.length === 0 ? (
          <div className="rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4 text-center font-body text-xs text-light-on-surface-variant">
            {t('home.settledLabel')}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {dueCustomers.map(({ customer, balancePaise }) => (
              <article
                key={customer.id}
                className="flex items-center justify-between gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4"
              >
                <button
                  type="button"
                  onClick={() => openCustomer(customer.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <h3 className="truncate font-title text-base font-semibold text-light-on-surface">
                    {customer.name}
                  </h3>
                  <p className="truncate font-body text-xs text-light-on-surface-variant">
                    {customer.phone || t('customer.noPhone')}
                  </p>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-headline text-base font-semibold text-light-error tabular-nums">
                    {formatPaiseToINR(balancePaise, { alwaysShowPaise: true })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReminderTarget({ customer, balancePaise })}
                    className="inline-flex items-center justify-center rounded-[10px] bg-light-surface-container-low px-3 py-1.5 font-label text-xs font-semibold text-light-primary transition-colors duration-120 hover:bg-light-surface-variant"
                  >
                    {t('customer.sendReminder')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Low Stock Alerts */}
      {lowStockProducts.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-lg font-semibold text-light-on-surface">
              {t('home.lowStockAlerts')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className="font-label text-xs font-semibold text-light-primary hover:underline"
            >
              {t('home.manageStock')}
            </button>
          </div>

          <div className="grid grid-cols-2 items-stretch gap-2">
            {lowStockProducts.map(({ product, stockMilli }) => {
              const isOut = stockMilli <= 0;
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => openProduct(product.id)}
                  className="flex h-full flex-col justify-between gap-2 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3 text-left transition-colors duration-120 hover:bg-light-surface-container-low"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="line-clamp-2 font-title text-sm font-semibold text-light-on-surface">
                      {product.name}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 font-label text-[11px] font-semibold tabular-nums ${
                        isOut
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-warning-container text-on-warning-container'
                      }`}
                    >
                      {t('home.leftLabel', {
                        qty: formatMilliQuantity(stockMilli),
                      })}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-light-on-surface-variant">
                    {product.sku || t(`units.${product.unit}`)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Activity */}
      {recentEntries.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-lg font-semibold text-light-on-surface">
              {t('home.recentActivity')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className="font-label text-xs font-semibold text-light-primary hover:underline"
            >
              {t('home.fullHistory')}
            </button>
          </div>

          <div className="divide-y divide-light-outline-variant rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest">
            {recentEntries.map((entry) => {
              const customer = customerMap.get(entry.customer_id);
              const isDebit = entry.direction === 'debit';
              const isReversal = entry.entry_type === 'reversal';
              const timeLabel = new Date(entry.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              const subtitle = entry.payment_method
                ? `${t(`paymentMethods.${entry.payment_method}`)} · ${timeLabel}`
                : `${t(`entryTypes.${entry.entry_type}`)} · ${timeLabel}`;

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => openCustomer(entry.customer_id)}
                  className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-light-surface-container-low"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                        isReversal
                          ? 'bg-light-surface-container text-light-on-surface-variant'
                          : isDebit
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-success-container text-on-success-container'
                      }`}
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
                        {subtitle}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-headline text-base font-semibold tabular-nums ${
                      isDebit ? 'text-light-error' : 'text-success'
                    }`}
                  >
                    {isDebit ? '-' : '+'}
                    {formatPaiseToINR(entry.amount_paise, { alwaysShowPaise: true })}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <CustomerFormDialog
        open={customerDialogOpen}
        onOpenChange={setCustomerDialogOpen}
        onSaved={(c) => openCustomer(c.id)}
      />

      <ReminderDialog
        open={reminderTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReminderTarget(null);
        }}
        customer={reminderTarget?.customer ?? null}
        balancePaise={reminderTarget?.balancePaise ?? 0}
      />
    </div>
  );
}
