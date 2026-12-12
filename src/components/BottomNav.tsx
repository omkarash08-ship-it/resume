import { BookOpen, History, Package, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useAppStore, type AppTab } from '@/store/appStore';

const NAV_ITEMS: Array<{ id: AppTab; labelKey: string; Icon: typeof BookOpen }> = [
  { id: 'home', labelKey: 'nav.home', Icon: BookOpen },
  { id: 'ledger', labelKey: 'nav.ledger', Icon: History },
  { id: 'inventory', labelKey: 'nav.inventory', Icon: Package },
  { id: 'settings', labelKey: 'nav.settings', Icon: Settings },
];

export function BottomNav() {
  const { t } = useTranslation();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-slate-200 bg-white">
      <div className="grid grid-cols-4">
        {NAV_ITEMS.map(({ id, labelKey, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={cn(
                'flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold transition-colors',
                isActive ? 'text-teal-700' : 'text-slate-500 hover:text-slate-800',
              )}
            >
              <Icon className={cn('h-5 w-5', isActive && 'stroke-[2.4]')} />
              <span className="truncate">{t(labelKey)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
