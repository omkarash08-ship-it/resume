import { History, Home, Package, Users } from 'lucide-react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { FAST_SPRING } from '@/components/motion/MotionPrimitives';
import { useIsDesktop } from '@/components/Sidebar';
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
  const isDesktop = useIsDesktop();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  if (
    isDesktop ||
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
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-[#293548] bg-[#111827]/95 backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4">
        {NAV_ITEMS.map(({ id, labelKey, Icon }) => {
          const isActive = activeTab === id;
          return (
            <m.button
              key={id}
              type="button"
              whileTap={{ scale: 0.94 }}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => setActiveTab(id)}
              className={cn(
                'relative flex flex-col items-center justify-center gap-1 py-2.5 font-label text-[11px] font-semibold transition-colors duration-150',
                isActive
                  ? 'text-[#A78BFA]'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]',
              )}
            >
              {isActive && (
                <m.span
                  layoutId="bottom-nav-active-pill"
                  transition={FAST_SPRING}
                  className="absolute top-0 h-[2.5px] w-10 rounded-full bg-gradient-to-r from-[#6366F1] to-[#8B5CF6]"
                />
              )}
              <m.span
                animate={{ scale: isActive ? 1.08 : 1, y: isActive ? -1 : 0 }}
                transition={FAST_SPRING}
                className="flex items-center justify-center"
              >
                <Icon className={cn('h-5 w-5', isActive && 'stroke-[2.4]')} aria-hidden="true" />
              </m.span>
              <span className="truncate">{t(labelKey)}</span>
            </m.button>
          );
        })}
      </div>
    </nav>
  );
}
