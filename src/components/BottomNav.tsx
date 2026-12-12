import { History, Home, Package, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useAppStore, type AppTab } from '@/store/appStore';

const NAV_ITEMS: Array<{ id: AppTab; labelKey: string; Icon: typeof Home }> = [
  { id: 'home', labelKey: 'nav.home', Icon: Home },
  { id: 'customers', labelKey: 'nav.customers', Icon: Users },
  { id: 'inventory', labelKey: 'nav.inventory', Icon: Package },
  { id: 'ledger', labelKey: 'nav.ledger', Icon: History },
];

export function BottomNav() {
  const { t } = useTranslation();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  if (
    activeTab === 'add_transaction' ||
    activeTab === 'barcode_scanner' ||
    activeTab === 'billing' ||
    activeTab === 'sync' ||
    activeTab === 'login'
  ) {
    return null;
  }

  return (
    <nav
      aria-label="Primary navigation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-light-outline-variant bg-light-surface-container-lowest"
    >
      <div className="grid grid-cols-4">
        {NAV_ITEMS.map(({ id, labelKey, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => setActiveTab(id)}
              className={cn(
                'flex flex-col items-center justify-center gap-1 py-2 font-label text-[11px] font-semibold transition-colors duration-120',
                isActive
                  ? 'text-light-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface',
              )}
            >
              <Icon className={cn('h-5 w-5', isActive && 'stroke-[2.4]')} aria-hidden="true" />
              <span className="truncate">{t(labelKey)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
