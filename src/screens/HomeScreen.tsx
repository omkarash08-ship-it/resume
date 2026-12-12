import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownLeft, ArrowUpRight, Search, UserPlus, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CreditSaleDialog } from '@/components/dialogs/CreditSaleDialog';
import { CustomerFormDialog } from '@/components/dialogs/CustomerFormDialog';
import { PaymentDialog } from '@/components/dialogs/PaymentDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { calculateCustomerBalancesMap, calculateProductStockMap } from '@/db/calculations';
import { db } from '@/db/database';
import { formatPaiseToINR } from '@/lib/money';
import { useAppStore } from '@/store/appStore';

export function HomeScreen() {
  const { t } = useTranslation();
  const openCustomer = useAppStore((s) => s.openCustomer);

  const [search, setSearch] = useState('');
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [saleDialogOpen, setSaleDialogOpen] = useState(false);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);

  const customers = useLiveQuery(
    () => db.customers.filter((c) => c.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const entries = useLiveQuery(
    () => db.ledger_entries.filter((e) => e.deleted_at === null).toArray(),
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

  const { totalReceivablePaise, totalAdvancePaise } = useMemo(() => {
    let receivable = 0;
    let advance = 0;
    for (const c of customers) {
      const bal = balanceMap.get(c.id) ?? 0;
      if (bal > 0) receivable += bal;
      else if (bal < 0) advance += Math.abs(bal);
    }
    return { totalReceivablePaise: receivable, totalAdvancePaise: advance };
  }, [customers, balanceMap]);

  const lowStockCount = useMemo(() => {
    let count = 0;
    for (const p of products) {
      const current = stockMap.get(p.id) ?? 0;
      if (current <= p.low_stock_threshold_milli) count += 1;
    }
    return count;
  }, [products, stockMap]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? customers.filter(
          (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q),
        )
      : customers;

    return [...list].sort((a, b) => {
      const balA = balanceMap.get(a.id) ?? 0;
      const balB = balanceMap.get(b.id) ?? 0;
      if (balB !== balA) return balB - balA;
      return a.name.localeCompare(b.name);
    });
  }, [customers, search, balanceMap]);

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-0 bg-gradient-to-br from-teal-700 to-teal-900 text-white shadow-md">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-teal-100">{t('home.toCollect')}</p>
              <p className="mt-0.5 text-3xl font-bold tracking-tight tabular-nums">
                {formatPaiseToINR(totalReceivablePaise, { alwaysShowPaise: true })}
              </p>
            </div>
            {totalAdvancePaise > 0 && (
              <div className="rounded-xl bg-white/15 px-2.5 py-1.5 text-right">
                <p className="text-[10px] font-medium text-teal-100">{t('home.advanceCredit')}</p>
                <p className="text-xs font-bold tabular-nums">
                  {formatPaiseToINR(totalAdvancePaise, { alwaysShowPaise: true })}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-teal-100">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-medium">
              {t('home.customerCount', { count: customers.length })}
            </span>
            {lowStockCount > 0 && (
              <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 font-semibold text-amber-100">
                {t('home.lowStockCount', { count: lowStockCount })}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-3 gap-2">
        <Button
          type="button"
          variant="amber"
          size="default"
          className="h-auto flex-col gap-1 py-2.5 text-xs"
          onClick={() => setSaleDialogOpen(true)}
          disabled={customers.length === 0}
        >
          <ArrowUpRight className="h-4 w-4" />
          <span className="truncate">{t('home.quickCreditSale')}</span>
        </Button>

        <Button
          type="button"
          variant="emerald"
          size="default"
          className="h-auto flex-col gap-1 py-2.5 text-xs"
          onClick={() => setPaymentDialogOpen(true)}
          disabled={customers.length === 0}
        >
          <ArrowDownLeft className="h-4 w-4" />
          <span className="truncate">{t('home.quickPayment')}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="default"
          className="h-auto flex-col gap-1 py-2.5 text-xs"
          onClick={() => setCustomerDialogOpen(true)}
        >
          <UserPlus className="h-4 w-4 text-teal-700" />
          <span className="truncate">{t('home.addCustomer')}</span>
        </Button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('home.searchCustomers')}
          className="pl-10"
        />
      </div>

      {customers.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-10 text-center">
            <div className="mb-3 rounded-full bg-teal-50 p-3 text-teal-700">
              <Users className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">{t('home.emptyTitle')}</p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">{t('home.emptySubtitle')}</p>
            <Button
              type="button"
              className="mt-4"
              size="sm"
              onClick={() => setCustomerDialogOpen(true)}
            >
              <UserPlus className="h-4 w-4" />
              <span>{t('home.addCustomer')}</span>
            </Button>
          </CardContent>
        </Card>
      ) : filteredCustomers.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">{t('home.noSearchMatch')}</p>
      ) : (
        <div className="space-y-2">
          {filteredCustomers.map((customer) => {
            const balance = balanceMap.get(customer.id) ?? 0;
            return (
              <button
                key={customer.id}
                type="button"
                onClick={() => openCustomer(customer.id)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-xs transition-colors hover:border-teal-300 active:bg-slate-50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{customer.name}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {customer.phone || t('customer.noPhone')}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p
                    className={`text-sm font-bold tabular-nums ${
                      balance > 0
                        ? 'text-rose-700'
                        : balance < 0
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {formatPaiseToINR(Math.abs(balance), { alwaysShowPaise: true })}
                  </p>
                  <Badge
                    variant={balance > 0 ? 'destructive' : balance < 0 ? 'emerald' : 'secondary'}
                    className="mt-1"
                  >
                    {balance > 0
                      ? t('home.dueLabel')
                      : balance < 0
                        ? t('home.advanceLabel')
                        : t('home.settledLabel')}
                  </Badge>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <CustomerFormDialog
        open={customerDialogOpen}
        onOpenChange={setCustomerDialogOpen}
        onSaved={(c) => openCustomer(c.id)}
      />
      <CreditSaleDialog open={saleDialogOpen} onOpenChange={setSaleDialogOpen} />
      <PaymentDialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen} />
    </div>
  );
}
