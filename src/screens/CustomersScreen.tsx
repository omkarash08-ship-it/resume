import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Search, UserPlus, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/BackButton';
import { CustomerFormDialog } from '@/components/dialogs/CustomerFormDialog';
import { calculateCustomerBalancesMap } from '@/db/calculations';
import { db } from '@/db/database';
import { formatPaiseToINR } from '@/lib/money';
import { cn, getInitials } from '@/lib/utils';
import { useAppStore, type CustomerFilter } from '@/store/appStore';

export function CustomersScreen() {
  const { t } = useTranslation();
  const openCustomer = useAppStore((s) => s.openCustomer);
  const filter = useAppStore((s) => s.customerFilter);
  const setFilter = useAppStore((s) => s.setCustomerFilter);

  const [search, setSearch] = useState('');
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);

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

  const balanceMap = useMemo(() => calculateCustomerBalancesMap(entries), [entries]);

  const { totalReceivablePaise, dueCount, settledCount } = useMemo(() => {
    let receivable = 0;
    let due = 0;
    let settled = 0;
    for (const c of customers) {
      const bal = balanceMap.get(c.id) ?? 0;
      if (bal > 0) {
        receivable += bal;
        due += 1;
      } else {
        settled += 1;
      }
    }
    return { totalReceivablePaise: receivable, dueCount: due, settledCount: settled };
  }, [customers, balanceMap]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => {
        const matchesQuery =
          !q || c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q);
        if (!matchesQuery) return false;
        const bal = balanceMap.get(c.id) ?? 0;
        if (filter === 'due') return bal > 0;
        if (filter === 'settled') return bal <= 0;
        return true;
      })
      .sort((a, b) => {
        const balA = balanceMap.get(a.id) ?? 0;
        const balB = balanceMap.get(b.id) ?? 0;
        if (balB !== balA) return balB - balA;
        return a.name.localeCompare(b.name);
      });
  }, [customers, search, filter, balanceMap]);

  const filterChips: Array<{ id: CustomerFilter; label: string }> = [
    { id: 'all', label: t('customers.filterAll', { count: customers.length }) },
    { id: 'due', label: t('customers.filterDue', { count: dueCount }) },
    { id: 'settled', label: t('customers.filterSettled', { count: settledCount }) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="-mb-1">
        <BackButton />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-headline text-2xl font-bold text-light-on-surface">
            {t('customers.title')}
          </h1>
          <p className="font-body text-xs text-light-on-surface-variant tabular-nums">
            {t('customers.subtitle', {
              count: customers.length,
              amount: formatPaiseToINR(totalReceivablePaise, { alwaysShowPaise: true }),
            })}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCustomerDialogOpen(true)}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-light-primary px-3 py-2 font-label text-xs font-semibold text-light-on-primary transition-colors duration-120 hover:bg-light-primary-container"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>{t('home.addCustomer')}</span>
        </button>
      </div>

      {/* Search & Filter Chips */}
      <div className="flex flex-col gap-3">
        <label className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3 h-4 w-4 text-light-on-surface-variant"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('home.searchCustomers')}
            aria-label={t('home.searchCustomers')}
            className="w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-10 pr-3 font-body text-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
          />
        </label>

        <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter customers">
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
      </div>

      {customers.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-light-outline-variant bg-light-surface-container-lowest px-4 py-10 text-center">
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
            className="mt-4 inline-flex items-center gap-1.5 rounded-[10px] bg-light-primary px-3.5 py-2 font-label text-xs font-semibold text-light-on-primary"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{t('home.addCustomer')}</span>
          </button>
        </div>
      ) : filteredCustomers.length === 0 ? (
        <p className="py-8 text-center font-body text-sm text-light-on-surface-variant">
          {t('home.noSearchMatch')}
        </p>
      ) : (
        <section aria-label="Customer list" className="flex flex-col gap-2">
          {filteredCustomers.map((customer) => {
            const balance = balanceMap.get(customer.id) ?? 0;
            const avatarStyle =
              balance > 0
                ? 'bg-light-secondary-container text-light-on-secondary-container'
                : balance < 0
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-surface-container text-light-on-surface-variant';

            return (
              <button
                key={customer.id}
                type="button"
                onClick={() => openCustomer(customer.id)}
                className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3 text-left transition-colors duration-120 hover:bg-light-surface-container-low"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-headline text-sm font-semibold',
                      avatarStyle,
                    )}
                  >
                    {getInitials(customer.name)}
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-title text-base font-semibold text-light-on-surface">
                      {customer.name}
                    </h2>
                    <p className="truncate font-mono text-[11px] font-medium text-light-on-surface-variant">
                      {customer.phone || t('customer.noPhone')}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <p
                    className={cn(
                      'font-headline text-base font-semibold tabular-nums',
                      balance > 0
                        ? 'text-light-error'
                        : balance < 0
                          ? 'text-success'
                          : 'text-light-on-surface-variant',
                    )}
                  >
                    {formatPaiseToINR(Math.abs(balance), { alwaysShowPaise: true })}
                  </p>
                  <p
                    className={cn(
                      'font-label text-[11px] font-semibold',
                      balance < 0 ? 'text-success' : 'text-light-on-surface-variant',
                    )}
                  >
                    {balance > 0
                      ? t('home.dueLabel')
                      : balance < 0
                        ? t('home.advanceLabel')
                        : t('home.settledLabel')}
                  </p>
                </div>
              </button>
            );
          })}
        </section>
      )}

      <CustomerFormDialog
        open={customerDialogOpen}
        onOpenChange={setCustomerDialogOpen}
        onSaved={(c) => openCustomer(c.id)}
      />
    </div>
  );
}
