import { useEffect } from 'react';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { BottomNav } from '@/components/BottomNav';
import { LoadingScreen } from '@/components/LoadingScreen';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { Sidebar } from '@/components/Sidebar';
import { StatusHeader } from '@/components/StatusHeader';
import { AddTransactionScreen } from '@/screens/AddTransactionScreen';
import { BarcodeScannerScreen } from '@/screens/BarcodeScannerScreen';
import { BillingScreen } from '@/screens/BillingScreen';
import { CustomerDetailScreen } from '@/screens/CustomerDetailScreen';
import { CustomersScreen } from '@/screens/CustomersScreen';
import { ForgotPasswordScreen } from '@/screens/ForgotPasswordScreen';
import { HomeScreen } from '@/screens/HomeScreen';
import { IntroScreen } from '@/screens/IntroScreen';
import { InventoryScreen } from '@/screens/InventoryScreen';
import { LedgerActivityScreen } from '@/screens/LedgerActivityScreen';
import { LoginScreen } from '@/screens/LoginScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { SignUpScreen } from '@/screens/SignUpScreen';
import { SyncStatusScreen } from '@/screens/SyncStatusScreen';
import { WelcomeScreen } from '@/screens/WelcomeScreen';
import { useAppStore } from '@/store/appStore';

export function App() {
  const { t, i18n } = useTranslation();
  const authStatus = useAppStore((s) => s.authStatus);
  const authView = useAppStore((s) => s.authView);
  const authSession = useAppStore((s) => s.authSession);
  const restoreAuth = useAppStore((s) => s.restoreAuth);
  const setBrowserOnline = useAppStore((s) => s.setBrowserOnline);
  const runSync = useAppStore((s) => s.runSync);

  useEffect(() => {
    document.title = `${t('app.name')} — ${t('app.tagline')}`;
    document.documentElement.lang = i18n.language;
  }, [t, i18n.language]);

  useEffect(() => {
    if (authStatus === 'checking') {
      void restoreAuth();
    }
  }, [authStatus, restoreAuth]);

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      if (useAppStore.getState().authStatus === 'authenticated') {
        void runSync();
      }
    };
    const handleOffline = () => {
      setBrowserOnline(false);
    };
    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        useAppStore.getState().authStatus === 'authenticated'
      ) {
        void runSync();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    if (navigator.onLine && authStatus === 'authenticated') {
      void runSync();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authStatus, setBrowserOnline, runSync]);

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <AnimatePresence mode="wait" initial={false}>
          {authStatus === 'checking' ? (
            <PageTransition key="auth-checking">
              <LoadingScreen onComplete={() => {}} />
            </PageTransition>
          ) : authStatus === 'unauthenticated' ? (
            <PageTransition key={`auth-${authView}`}>
              {authView === 'signup' ? (
                <SignUpScreen />
              ) : authView === 'login' ? (
                <LoginScreen />
              ) : authView === 'forgot' ? (
                <ForgotPasswordScreen />
              ) : (
                <WelcomeScreen />
              )}
            </PageTransition>
          ) : (
            <AuthenticatedWorkspace key={authSession?.merchantId ?? 'merchant'} />
          )}
        </AnimatePresence>
      </MotionConfig>
    </LazyMotion>
  );
}

function AuthenticatedWorkspace() {
  const unlocked = useAppStore((s) => s.unlocked);
  const enteringMain = useAppStore((s) => s.enteringMain);
  const finishEnterMain = useAppStore((s) => s.finishEnterMain);
  const activeTab = useAppStore((s) => s.activeTab);
  const selectedCustomerId = useAppStore((s) => s.selectedCustomerId);

  if (enteringMain) {
    return (
      <PageTransition key="entering-main">
        <LoadingScreen onComplete={finishEnterMain} />
      </PageTransition>
    );
  }

  if (!unlocked) {
    return (
      <PageTransition key="intro-gate">
        <IntroScreen />
      </PageTransition>
    );
  }

  if (
    activeTab === 'add_transaction' ||
    activeTab === 'barcode_scanner' ||
    activeTab === 'billing' ||
    activeTab === 'sync' ||
    activeTab === 'login'
  ) {
    return (
      <div className="flex min-h-dvh w-full bg-[#0B1020]">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <AnimatePresence mode="wait" initial={false}>
            <PageTransition key={`full-${activeTab}`} className="mx-auto w-full max-w-4xl flex-1">
              {activeTab === 'add_transaction' ? (
                <AddTransactionScreen />
              ) : activeTab === 'barcode_scanner' ? (
                <BarcodeScannerScreen />
              ) : activeTab === 'billing' ? (
                <BillingScreen />
              ) : activeTab === 'sync' ? (
                <SyncStatusScreen />
              ) : (
                <LoginScreen />
              )}
            </PageTransition>
          </AnimatePresence>
        </div>
      </div>
    );
  }

  const viewKey =
    activeTab === 'customers' && selectedCustomerId
      ? `customer-${selectedCustomerId}`
      : activeTab;

  return (
    <div className="flex min-h-dvh w-full bg-[#0B1020]">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <StatusHeader />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-10 lg:px-8">
          <AnimatePresence mode="wait" initial={false}>
            <PageTransition key={viewKey}>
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
            </PageTransition>
          </AnimatePresence>
        </main>

        <BottomNav />
      </div>
    </div>
  );
}

export default App;
