import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, RefreshCw, Settings, Wifi, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { db } from '@/db/database';
import { DEFAULT_SETTINGS_ID } from '@/db/repository';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

export function StatusHeader() {
  const { t } = useTranslation();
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
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-light-outline-variant bg-light-surface-container-lowest px-4 py-3">
      <button
        type="button"
        onClick={() => setActiveTab('home')}
        className="flex min-w-0 items-center gap-2 text-left"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px]">
          <img
            src="/icons/khatastock-logo.png"
            alt={shopTitle}
            className="h-9 w-9 object-cover"
          />
        </div>
        <div className="min-w-0">
          <p className="truncate font-headline text-base font-bold leading-snug text-light-on-surface">
            {shopTitle}
          </p>
          <p className="truncate font-body text-xs text-light-on-surface-variant">
            {t('app.tagline')}
          </p>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('sync')}
          aria-label={t('syncScreen.title')}
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-label text-[11px] font-semibold transition-opacity duration-120 hover:opacity-90',
            !effectiveOnline || pendingCount > 0 || syncStatus === 'error'
              ? 'bg-warning-container text-on-warning-container'
              : 'bg-success-container text-on-success-container',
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
            <Wifi className="h-3 w-3" aria-hidden="true" />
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
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 font-label text-[11px] font-semibold transition-colors duration-120',
            activeTab === 'settings'
              ? 'border-light-primary bg-light-surface-variant text-light-primary'
              : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container',
          )}
        >
          <Settings className="h-3 w-3" aria-hidden="true" />
          <span>{t('nav.settings')}</span>
        </button>
      </div>
    </header>
  );
}
