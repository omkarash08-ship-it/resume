import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { db } from '@/db/database';
import { DEFAULT_SETTINGS_ID } from '@/db/repository';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

export function StatusHeader() {
  const { t } = useTranslation();
  const browserOnline = useAppStore((s) => s.browserOnline);
  const simulatedOffline = useAppStore((s) => s.simulatedOffline);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const runSync = useAppStore((s) => s.runSync);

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
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-base font-bold text-slate-900">{shopTitle}</h1>
          <p className="truncate text-[11px] font-medium text-slate-500">{t('app.tagline')}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold',
              effectiveOnline
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-100 text-amber-800',
            )}
          >
            {effectiveOnline ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : simulatedOffline ? (
              <CloudOff className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span>
              {simulatedOffline
                ? t('status.simulatedOffline')
                : effectiveOnline
                  ? t('status.online')
                  : t('status.offline')}
            </span>
          </span>

          <button
            type="button"
            onClick={() => void runSync()}
            disabled={!effectiveOnline || syncStatus === 'syncing'}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60',
              pendingCount > 0
                ? 'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100',
            )}
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', syncStatus === 'syncing' && 'animate-spin')}
            />
            <span>
              {syncStatus === 'syncing'
                ? t('status.syncing')
                : pendingCount > 0
                  ? t('status.pendingCount', { count: pendingCount })
                  : t('status.allSynced')}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
