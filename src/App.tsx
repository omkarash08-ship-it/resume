import { useEffect } from 'react';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { BottomNav } from '@/components/BottomNav';
import { StatusHeader } from '@/components/StatusHeader';
import { CustomerDetailScreen } from '@/screens/CustomerDetailScreen';
import { HomeScreen } from '@/screens/HomeScreen';
import { InventoryScreen } from '@/screens/InventoryScreen';
import { LedgerActivityScreen } from '@/screens/LedgerActivityScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { useAppStore } from '@/store/appStore';

export function App() {
  const { t, i18n } = useTranslation();
  const activeTab = useAppStore((s) => s.activeTab);
  const selectedCustomerId = useAppStore((s) => s.selectedCustomerId);
  const setBrowserOnline = useAppStore((s) => s.setBrowserOnline);
  const runSync = useAppStore((s) => s.runSync);

  useEffect(() => {
    document.title = `${t('app.name')} — ${t('app.tagline')}`;
    document.documentElement.lang = i18n.language;
  }, [t, i18n.language]);

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      void runSync();
    };
    const handleOffline = () => {
      setBrowserOnline(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void runSync();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    if (navigator.onLine) {
      void runSync();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [setBrowserOnline, runSync]);

  const viewKey =
    activeTab === 'home' && selectedCustomerId
      ? `customer-${selectedCustomerId}`
      : activeTab;

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-slate-50 shadow-sm">
          <StatusHeader />

          <main className="flex-1 px-4 pb-24 pt-4">
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={viewKey}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
              >
                {activeTab === 'home' ? (
                  selectedCustomerId ? (
                    <CustomerDetailScreen customerId={selectedCustomerId} />
                  ) : (
                    <HomeScreen />
                  )
                ) : activeTab === 'ledger' ? (
                  <LedgerActivityScreen />
                ) : activeTab === 'inventory' ? (
                  <InventoryScreen />
                ) : (
                  <SettingsScreen />
                )}
              </m.div>
            </AnimatePresence>
          </main>

          <BottomNav />
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}

export default App;
