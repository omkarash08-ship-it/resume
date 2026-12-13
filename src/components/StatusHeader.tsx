import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, RefreshCw, Settings, Wifi, WifiOff } from 'lucide-react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { useIsDesktop } from '@/components/Sidebar';
import { db } from '@/db/database';
import { DEFAULT_SETTINGS_ID } from '@/db/repository';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

export function StatusHeader() {
  const { t } = useTranslation();
  const isDesktop = useIsDesktop();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const browserOnline = useAppStore((s) => s.browserOnline);
  const simulatedOffline = useAppStore((s) => s.simulatedOffline);
  const syncStatus = useAppStore((s) => s.syncStatus);

  const effectiveOnline = browserOnline && !simulatedOffline;

  const pendingCount = useLiveQuery(
    () =>
      db.sync_outbox
        .filter((item) => item.deleted_at === null && item.status !== 'acked')
        .count(),
    [],
    0,
  );

  const settings = useLiveQuery(() => db.merchant_settings.get(DEFAULT_SETTINGS_ID), []);
  const shopTitle = settings?.shop_name?.trim() || t('app.name');

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[#293548] bg-[#111827]/95 px-4 py-3 backdrop-blur-md sm:px-6">
      <button
        type="button"
        onClick={() => setActiveTab('home')}
        className="group flex min-w-0 items-center gap-2.5 text-left transition-transform duration-150 active:scale-[0.98]"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-[#6366F1]/40 shadow-xs transition-transform duration-200 group-hover:scale-105 md:hidden">
          <img
            src="/icons/khatastock-logo.png"
            alt={shopTitle}
            className="h-9 w-9 object-cover"
          />
        </div>
        <div className="min-w-0">
          <p className="truncate font-headline text-base font-bold leading-snug text-[#F8FAFC]">
            {shopTitle}
          </p>
          <p className="truncate font-body text-xs text-[#94A3B8]">
            {t('app.tagline')}
          </p>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-2">
        <m.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={() => setActiveTab('sync')}
          aria-label={t('syncScreen.title')}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-label text-[11px] font-semibold transition-colors duration-200 hover:opacity-90',
            !effectiveOnline || pendingCount > 0 || syncStatus === 'error'
              ? 'border-[#F59E0B]/30 bg-warning-container text-on-warning-container'
              : 'border-[#22C55E]/30 bg-success-container text-on-success-container',
          )}
        >
          {syncStatus === 'syncing' ? (
            <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : !effectiveOnline ? (
            simulatedOffline ? (
              <CloudOff className="h-3 w-3" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3 w-3" aria-hidden="true" />
            )
          ) : (
            <span className="relative flex items-center justify-center">
              {pendingCount === 0 && (
                <m.span
                  animate={{ scale: [1, 1.8, 1], opacity: [0.6, 0, 0.6] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute h-2 w-2 rounded-full bg-[#22C55E]/60"
                />
              )}
              <Wifi className="relative h-3 w-3" aria-hidden="true" />
            </span>
          )}
          <span className="tabular-nums">
            {syncStatus === 'syncing'
              ? t('status.syncing')
              : !effectiveOnline
                ? t('status.offline')
                : pendingCount > 0
                  ? t('status.pendingCount', { count: pendingCount })
                  : t('status.allSynced')}
          </span>
        </m.button>

        {!isDesktop && (
          <m.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => setActiveTab('settings')}
            className={cn(
              'group inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-label text-[11px] font-semibold transition-all duration-150',
              activeTab === 'settings'
                ? 'border-[#8B5CF6]/60 bg-[#6366F1]/20 text-[#F8FAFC]'
                : 'border-[#293548] bg-[#182338] text-[#94A3B8] hover:border-[#6366F1]/50 hover:text-[#F8FAFC]',
            )}
          >
            <Settings
              className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-45"
              aria-hidden="true"
            />
            <span>{t('nav.settings')}</span>
          </m.button>
        )}
      </div>
    </header>
  );
}
