import { useEffect } from 'react';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { BottomNav } from '@/components/BottomNav';
import { LoadingScreen } from '@/components/LoadingScreen';
import { StatusHeader } from '@/components/StatusHeader';
import { AddTransactionScreen } from '@/screens/AddTransactionScreen';
import { BarcodeScannerScreen } from '@/screens/BarcodeScannerScreen';
import { CustomerDetailScreen } from '@/screens/CustomerDetailScreen';
import { CustomersScreen } from '@/screens/CustomersScreen';
import { HomeScreen } from '@/screens/HomeScreen';
import { IntroScreen } from '@/screens/IntroScreen';
import { InventoryScreen } from '@/screens/InventoryScreen';
import { LedgerActivityScreen } from '@/screens/LedgerActivityScreen';
import { LoginScreen } from '@/screens/LoginScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { SyncStatusScreen } from '@/screens/SyncStatusScreen';
import { useAppStore } from '@/store/appStore';

export function App() {
  const { t, i18n } = useTranslation();
  const unlocked = useAppStore((s) => s.unlocked);
  const enteringMain = useAppStore((s) => s.enteringMain);
  const finishEnterMain = useAppStore((s) => s.finishEnterMain);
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

  if (enteringMain) {
    return (
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <LoadingScreen onComplete={finishEnterMain} />
        </MotionConfig>
      </LazyMotion>
    );
  }

  if (!unlocked) {
    return (
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <IntroScreen />
        </MotionConfig>
      </LazyMotion>
    );
  }

  if (activeTab === 'add_transaction') {
    return (
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <div className="mx-auto min-h-dvh max-w-md bg-light-surface">
            <AddTransactionScreen />
          </div>
        </MotionConfig>
      </LazyMotion>
    );
  }

  if (activeTab === 'barcode_scanner') {
    return (
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <div className="mx-auto min-h-dvh max-w-md bg-light-surface">
            <BarcodeScannerScreen />
          </div>
        </MotionConfig>
      </LazyMotion>
    );
  }

  if (activeTab === 'sync') {
    return (
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <div className="mx-auto min-h-dvh max-w-md bg-light-surface">
            <SyncStatusScreen />
          </div>
        </MotionConfig>
      </LazyMotion>
    );
  }

  if (activeTab === 'login') {
    return (
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <LoginScreen />
        </MotionConfig>
      </LazyMotion>
    );
  }

  const viewKey =
    activeTab === 'customers' && selectedCustomerId
      ? `customer-${selectedCustomerId}`
      : activeTab;

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-light-surface">
          <StatusHeader />

          <main className="flex-1 px-4 pb-24 pt-4">
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={viewKey}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.12, ease: 'easeOut' }}
              >
                {activeTab === 'home' ? (
                  <HomeScreen />
                ) : activeTab === 'customers' ? (
                  selectedCustomerId ? (
                    <CustomerDetailScreen customerId={selectedCustomerId} />
                  ) : (
                    <CustomersScreen />
                  )
                ) : activeTab === 'inventory' ? (
                  <InventoryScreen />
                ) : activeTab === 'ledger' ? (
                  <LedgerActivityScreen />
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
