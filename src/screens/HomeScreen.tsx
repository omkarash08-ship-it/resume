import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  Package,
  Plus,
  QrCode,
  RotateCcw,
  ScanBarcode,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/BackButton';
import { CustomerFormDialog } from '@/components/dialogs/CustomerFormDialog';
import { ReminderDialog } from '@/components/dialogs/ReminderDialog';
import {
  AnimatedNumber,
  FINTECH_EASE,
  StaggerItem,
  StaggerSection,
} from '@/components/motion/MotionPrimitives';
import { calculateCustomerBalancesMap, calculateProductStockMap } from '@/db/calculations';
import { db } from '@/db/database';
import type { Customer } from '@/db/schemas';
import { formatPaiseToINR, multiplyPaiseByMilliQuantity } from '@/lib/money';
import { formatMilliQuantity } from '@/lib/quantity';
import { useAppStore } from '@/store/appStore';

export function HomeScreen() {
  const { t } = useTranslation();
  const authSession = useAppStore((s) => s.authSession);
  const openCustomer = useAppStore((s) => s.openCustomer);
  const openCustomersWithFilter = useAppStore((s) => s.openCustomersWithFilter);
  const openProduct = useAppStore((s) => s.openProduct);
  const openAddTransaction = useAppStore((s) => s.openAddTransaction);
  const openBilling = useAppStore((s) => s.openBilling);
  const openBarcodeScanner = useAppStore((s) => s.openBarcodeScanner);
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

  const { totalReceivablePaise, totalGavePaise, totalGotPaise, totalStockValuePaise } = useMemo(() => {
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

    let stockVal = 0;
    for (const prod of products) {
      const qty = stockMap.get(prod.id) ?? 0;
      if (qty > 0) {
        stockVal += multiplyPaiseByMilliQuantity(prod.unit_price_paise, qty);
      }
    }

    return {
      totalReceivablePaise: receivable,
      totalGavePaise: gave,
      totalGotPaise: got,
      totalStockValuePaise: stockVal,
    };
  }, [customers, balanceMap, entries, products, stockMap]);

  // Real 7-day cashflow bars grouped directly from local LedgerEntry records
  const sevenDaySeries = useMemo(() => {
    const days: Array<{ key: string; label: string; debitPaise: number; creditPaise: number }> = [];
    const byKey = new Map<string, { debitPaise: number; creditPaise: number }>();
    const now = new Date();
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - offset);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const label = d.toLocaleDateString([], { weekday: 'short' });
      const bucket = { debitPaise: 0, creditPaise: 0 };
      byKey.set(key, bucket);
      days.push({ key, label, ...bucket });
    }

    for (const entry of entries) {
      const dt = new Date(entry.created_at);
      const key = `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`;
      const target = days.find((day) => day.key === key);
      if (!target) continue;
      if (entry.direction === 'debit') target.debitPaise += entry.amount_paise;
      else target.creditPaise += entry.amount_paise;
    }

    const maxPaise = Math.max(
      1,
      ...days.map((d) => Math.max(d.debitPaise, d.creditPaise)),
    );
    return { days, maxPaise };
  }, [entries]);

  const dueCustomers = useMemo(() => {
    return customers
      .map((customer) => ({
        customer,
        balancePaise: balanceMap.get(customer.id) ?? 0,
      }))
      .filter((item) => item.balancePaise > 0)
      .sort((a, b) => b.balancePaise - a.balancePaise)
      .slice(0, 4);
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

  const recentEntries = useMemo(() => entries.slice(0, 5), [entries]);
  const totalVolumePaise = totalGavePaise + totalGotPaise;
  const collectedRatioPct =
    totalVolumePaise > 0 ? Math.min(100, Math.round((totalGotPaise / totalVolumePaise) * 100)) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-3">
        <BackButton />
      </div>

      {/* Welcome & Quick Action Header */}
      <StaggerSection delay={0}>
        <section className="relative overflow-hidden rounded-[18px] border border-[#293548] bg-gradient-to-br from-[#182338] via-[#151F34] to-[#111827] p-5 shadow-md shadow-black/25">
          <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-[#6366F1]/15 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 left-1/3 h-32 w-32 rounded-full bg-[#8B5CF6]/10 blur-2xl" />

          <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#6366F1]/30 bg-[#6366F1]/15 px-2.5 py-0.5 font-label text-[11px] font-semibold text-[#C4B5FD]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#06B6D4]" />
                <span>{authSession?.shopName || t('app.name')}</span>
              </div>
              <h1 className="font-headline text-xl font-bold tracking-tight text-[#F8FAFC] sm:text-2xl">
                {authSession?.fullName ? `Welcome, ${authSession.fullName}` : t('app.name')}
              </h1>
              <p className="font-body text-xs text-[#94A3B8] sm:text-sm">
                {t('app.tagline')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <m.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => openAddTransaction()}
                className="inline-flex items-center justify-center gap-1.5 rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-3.5 py-2.5 font-label text-xs font-semibold text-white shadow-sm shadow-[#6366F1]/30 transition-all duration-150 hover:from-[#5558E6] hover:to-[#7C4DEF] hover:shadow-md"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('home.quickCreditSale')}</span>
              </m.button>

              <m.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => openBilling()}
                className="inline-flex items-center justify-center gap-1.5 rounded-[12px] border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-3.5 py-2.5 font-label text-xs font-semibold text-[#A5F3FC] transition-all duration-150 hover:bg-[#06B6D4]/25"
              >
                <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('home.quickBilling')}</span>
              </m.button>

              <m.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => openBarcodeScanner('inventory')}
                className="inline-flex items-center justify-center gap-1.5 rounded-[12px] border border-[#293548] bg-[#131C31] px-3 py-2.5 font-label text-xs font-semibold text-[#F8FAFC] transition-all duration-150 hover:border-[#6366F1]/50 hover:bg-[#1E293B]"
              >
                <ScanBarcode className="h-4 w-4 shrink-0 text-[#A78BFA]" aria-hidden="true" />
                <span className="truncate">{t('inventory.scanBarcode')}</span>
              </m.button>

              <m.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => openCustomersWithFilter('due')}
                className="inline-flex items-center justify-center gap-1.5 rounded-[12px] border border-[#293548] bg-[#131C31] px-3 py-2.5 font-label text-xs font-semibold text-[#F8FAFC] transition-all duration-150 hover:border-[#6366F1]/50 hover:bg-[#1E293B]"
              >
                <Bell className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                <span className="truncate">{t('home.remindersAction')}</span>
              </m.button>
            </div>
          </div>
        </section>
      </StaggerSection>

      {/* 4 Premium KPI Stat Cards */}
      <StaggerSection delay={0.04}>
        <section aria-label="Ledger summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          {/* Card 1: Pending Credit */}
          <div className="group flex flex-col justify-between gap-3 rounded-[16px] border border-[#293548] bg-gradient-to-br from-[#6366F1]/18 via-[#182338] to-[#182338] p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#6366F1]/60 hover:shadow-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-xs font-semibold text-[#94A3B8]">
                {t('home.toCollect')}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#6366F1]/20 text-[#A5B4FC]">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="font-headline text-xl font-bold text-[#F8FAFC] tabular-nums sm:text-2xl">
              <AnimatedNumber
                value={totalReceivablePaise}
                format={(val) => formatPaiseToINR(val, { alwaysShowPaise: true })}
              />
            </p>
            <p className="font-body text-[11px] text-[#A5B4FC]">
              {t('home.customerCount', { count: customers.length })}
            </p>
          </div>

          {/* Card 2: Total Credit Sales */}
          <div className="group flex flex-col justify-between gap-3 rounded-[16px] border border-[#293548] bg-gradient-to-br from-[#EF4444]/15 via-[#182338] to-[#182338] p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#EF4444]/50 hover:shadow-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-xs font-semibold text-[#94A3B8]">
                {t('customer.totalCreditSales')}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#EF4444]/20 text-[#FCA5A5]">
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="font-headline text-xl font-bold text-[#F8FAFC] tabular-nums sm:text-2xl">
              <AnimatedNumber
                value={totalGavePaise}
                format={(val) => formatPaiseToINR(val, { alwaysShowPaise: true })}
              />
            </p>
            <p className="font-body text-[11px] text-[#94A3B8]">Cumulative Udhar issued</p>
          </div>

          {/* Card 3: Total Payments */}
          <div className="group flex flex-col justify-between gap-3 rounded-[16px] border border-[#293548] bg-gradient-to-br from-[#22C55E]/15 via-[#182338] to-[#182338] p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#22C55E]/50 hover:shadow-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-xs font-semibold text-[#94A3B8]">
                {t('customer.totalPayments')}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#22C55E]/20 text-[#86EFAC]">
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="font-headline text-xl font-bold text-[#F8FAFC] tabular-nums sm:text-2xl">
              <AnimatedNumber
                value={totalGotPaise}
                format={(val) => formatPaiseToINR(val, { alwaysShowPaise: true })}
              />
            </p>
            <p className="font-body text-[11px] text-[#86EFAC]">{collectedRatioPct}% collection rate</p>
          </div>

          {/* Card 4: Inventory Stock Value */}
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className="group flex flex-col justify-between gap-3 rounded-[16px] border border-[#293548] bg-gradient-to-br from-[#06B6D4]/15 via-[#182338] to-[#182338] p-4 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#06B6D4]/50 hover:shadow-md"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-xs font-semibold text-[#94A3B8]">
                {t('nav.inventory')}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#06B6D4]/20 text-[#A5F3FC]">
                <Package className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="font-headline text-xl font-bold text-[#F8FAFC] tabular-nums sm:text-2xl">
              <AnimatedNumber
                value={totalStockValuePaise}
                format={(val) => formatPaiseToINR(val, { alwaysShowPaise: true })}
              />
            </p>
            <p className="font-body text-[11px] text-[#A5F3FC]">
              {products.length} products · {lowStockProducts.length} low stock
            </p>
          </button>
        </section>
      </StaggerSection>

      {/* Cashflow Charts Row */}
      <StaggerSection delay={0.08}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* 7-Day Activity Chart */}
          <section className="flex flex-col justify-between gap-4 rounded-[16px] border border-[#293548] bg-[#182338] p-4 shadow-sm lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#8B5CF6]/20 text-[#C4B5FD]">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-headline text-sm font-bold text-[#F8FAFC]">
                    7-Day Credit & Collection Pulse
                  </h2>
                  <p className="font-body text-[11px] text-[#94A3B8]">
                    Live daily credit issued vs. payments received
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-medium">
                <span className="flex items-center gap-1.5 text-[#C4B5FD]">
                  <span className="h-2 w-2 rounded-full bg-gradient-to-r from-[#6366F1] to-[#8B5CF6]" />
                  Credit
                </span>
                <span className="flex items-center gap-1.5 text-[#86EFAC]">
                  <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
                  Collected
                </span>
              </div>
            </div>

            <div className="grid h-32 grid-cols-7 items-end gap-2 border-b border-[#293548] pb-2 pt-2">
              {sevenDaySeries.days.map((day, i) => {
                const debitH =
                  day.debitPaise > 0
                    ? Math.max(10, Math.round((day.debitPaise / sevenDaySeries.maxPaise) * 100))
                    : 4;
                const creditH =
                  day.creditPaise > 0
                    ? Math.max(10, Math.round((day.creditPaise / sevenDaySeries.maxPaise) * 100))
                    : 4;
                return (
                  <div key={day.key} className="flex h-full flex-col items-center justify-end gap-1.5">
                    <div className="flex h-full w-full items-end justify-center gap-1">
                      <m.div
                        initial={{ height: 0 }}
                        animate={{ height: `${debitH}%` }}
                        transition={{ duration: 0.45, delay: i * 0.04, ease: FINTECH_EASE }}
                        title={`Credit: ${formatPaiseToINR(day.debitPaise)}`}
                        className="w-2.5 rounded-t-[4px] bg-gradient-to-t from-[#6366F1] to-[#8B5CF6] opacity-90 sm:w-3.5"
                      />
                      <m.div
                        initial={{ height: 0 }}
                        animate={{ height: `${creditH}%` }}
                        transition={{ duration: 0.45, delay: i * 0.04 + 0.05, ease: FINTECH_EASE }}
                        title={`Collected: ${formatPaiseToINR(day.creditPaise)}`}
                        className="w-2.5 rounded-t-[4px] bg-[#22C55E]/85 sm:w-3.5"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-7 text-center font-mono text-[10px] font-medium text-[#94A3B8]">
              {sevenDaySeries.days.map((day) => (
                <span key={day.key}>{day.label}</span>
              ))}
            </div>
          </section>

          {/* Collection Ratio Card */}
          <section className="flex flex-col justify-between gap-4 rounded-[16px] border border-[#293548] bg-[#182338] p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#06B6D4]/20 text-[#A5F3FC]">
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 className="font-headline text-sm font-bold text-[#F8FAFC]">
                  Collection Health
                </h2>
              </div>
              <span className="rounded-full bg-success-container px-2.5 py-0.5 font-mono text-xs font-bold text-on-success-container">
                {collectedRatioPct}%
              </span>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5" aria-label="Collection progress bar">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#131C31]">
                  <m.div
                    initial={{ width: 0 }}
                    animate={{ width: `${collectedRatioPct}%` }}
                    transition={{ duration: 0.55, delay: 0.12, ease: FINTECH_EASE }}
                    className="h-full rounded-full bg-gradient-to-r from-[#6366F1] via-[#06B6D4] to-[#22C55E]"
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-[11px] font-semibold">
                  <span className="text-[#94A3B8]">{entries.length} entries</span>
                  <span className="text-[#22C55E]">{collectedRatioPct}% collected</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('ledger')}
                className="w-full rounded-[12px] border border-[#293548] bg-[#131C31] py-2 font-label text-xs font-semibold text-[#A5B4FC] transition-colors hover:border-[#6366F1]/50 hover:text-[#F8FAFC]"
              >
                {t('home.fullHistory')} →
              </button>
            </div>
          </section>
        </div>
      </StaggerSection>

      {/* Bottom Data Grid: Due Customers + Low Stock + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Due Reminders */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-lg font-semibold text-[#F8FAFC]">
              {t('home.dueReminders')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('customers')}
              className="font-label text-xs font-semibold text-[#A78BFA] hover:underline"
            >
              {t('home.viewAll')}
            </button>
          </div>

          {customers.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-[#293548] bg-[#182338] px-4 py-8 text-center">
              <div className="mb-3 rounded-full bg-[#6366F1]/20 p-3 text-[#A5B4FC]">
                <Users className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="font-title text-sm font-semibold text-[#F8FAFC]">
                {t('home.emptyTitle')}
              </p>
              <p className="mt-1 max-w-xs font-body text-xs text-[#94A3B8]">
                {t('home.emptySubtitle')}
              </p>
              <button
                type="button"
                onClick={() => setCustomerDialogOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-4 py-2 font-label text-xs font-semibold text-white shadow-sm transition-all hover:opacity-95"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>{t('home.addCustomer')}</span>
              </button>
            </div>
          ) : dueCustomers.length === 0 ? (
            <div className="rounded-[16px] border border-[#293548] bg-[#182338] p-5 text-center font-body text-xs text-[#94A3B8]">
              {t('home.settledLabel')}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {dueCustomers.map(({ customer, balancePaise }, index) => (
                <StaggerItem key={customer.id} index={index}>
                  <article className="flex items-center justify-between gap-3 rounded-[14px] border border-[#293548] bg-[#182338] p-4 shadow-xs transition-all duration-150 hover:-translate-y-[1px] hover:border-[#6366F1]/50 hover:shadow-md">
                    <button
                      type="button"
                      onClick={() => openCustomer(customer.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <h3 className="truncate font-title text-base font-semibold text-[#F8FAFC]">
                        {customer.name}
                      </h3>
                      <p className="truncate font-body text-xs text-[#94A3B8]">
                        {customer.phone || t('customer.noPhone')}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="font-headline text-base font-semibold text-[#FCA5A5] tabular-nums">
                        {formatPaiseToINR(balancePaise, { alwaysShowPaise: true })}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReminderTarget({ customer, balancePaise })}
                        className="inline-flex items-center justify-center rounded-[10px] border border-[#6366F1]/35 bg-[#6366F1]/18 px-3 py-1.5 font-label text-xs font-semibold text-[#C4B5FD] transition-all duration-150 hover:bg-[#6366F1]/30 active:scale-95"
                      >
                        {t('customer.sendReminder')}
                      </button>
                    </div>
                  </article>
                </StaggerItem>
              ))}
            </div>
          )}
        </section>

        {/* Right Column: Low Stock Alerts + Recent Activity */}
        <div className="flex flex-col gap-6">
          {lowStockProducts.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-lg font-semibold text-[#F8FAFC]">
                  {t('home.lowStockAlerts')}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className="font-label text-xs font-semibold text-[#A78BFA] hover:underline"
                >
                  {t('home.manageStock')}
                </button>
              </div>

              <div className="grid grid-cols-2 items-stretch gap-2.5">
                {lowStockProducts.map(({ product, stockMilli }, index) => {
                  const isOut = stockMilli <= 0;
                  return (
                    <StaggerItem key={product.id} index={index}>
                      <button
                        type="button"
                        onClick={() => openProduct(product.id)}
                        className="flex h-full w-full flex-col justify-between gap-2 rounded-[14px] border border-[#293548] bg-[#182338] p-3.5 text-left transition-all duration-150 hover:-translate-y-[1px] hover:border-[#F59E0B]/50 hover:bg-[#1E293B] active:scale-[0.98]"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="line-clamp-2 font-title text-sm font-semibold text-[#F8FAFC]">
                            {product.name}
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 font-label text-[11px] font-semibold tabular-nums ${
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
                        <span className="font-mono text-[11px] font-medium text-[#94A3B8]">
                          {product.sku || t(`units.${product.unit}`)}
                        </span>
                      </button>
                    </StaggerItem>
                  );
                })}
              </div>
            </section>
          )}

          {recentEntries.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-lg font-semibold text-[#F8FAFC]">
                  {t('home.recentActivity')}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('ledger')}
                  className="font-label text-xs font-semibold text-[#A78BFA] hover:underline"
                >
                  {t('home.fullHistory')}
                </button>
              </div>

              <div className="divide-y divide-[#293548] overflow-hidden rounded-[16px] border border-[#293548] bg-[#182338] shadow-xs">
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
                      className="flex w-full items-center justify-between gap-3 p-3.5 text-left transition-colors hover:bg-[#1E293B]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                            isReversal
                              ? 'bg-[#131C31] text-[#94A3B8]'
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
                          <p className="truncate font-title text-sm font-semibold text-[#F8FAFC]">
                            {customer?.name ?? entry.customer_id}
                          </p>
                          <p className="truncate font-body text-xs text-[#94A3B8]">{subtitle}</p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-headline text-base font-semibold tabular-nums ${
                          isDebit ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'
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
        </div>
      </div>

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
