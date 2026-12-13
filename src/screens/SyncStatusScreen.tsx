import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CloudUpload, RefreshCw, Settings } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { FINTECH_EASE, StaggerItem } from '@/components/motion/MotionPrimitives';
import { Switch } from '@/components/ui/switch';
import { db } from '@/db/database';
import { DEFAULT_SYNC_STATE_KEY } from '@/db/repository';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

export function SyncStatusScreen() {
  const { t } = useTranslation();
  const goBack = useAppStore((s) => s.goBack);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const browserOnline = useAppStore((s) => s.browserOnline);
  const simulatedOffline = useAppStore((s) => s.simulatedOffline);
  const setSimulatedOffline = useAppStore((s) => s.setSimulatedOffline);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const runSync = useAppStore((s) => s.runSync);

  const effectiveOnline = browserOnline && !simulatedOffline;

  const syncState = useLiveQuery(
    () => db.sync_state.where('key').equals(DEFAULT_SYNC_STATE_KEY).first(),
    [],
  );

  const pendingOps = useLiveQuery(
    () =>
      db.sync_outbox
        .filter((o) => o.deleted_at === null && o.status !== 'acked')
        .toArray(),
    [],
    [],
  );

  const ackedCount = useLiveQuery(
    () =>
      db.sync_outbox
        .filter((o) => o.deleted_at === null && o.status === 'acked')
        .count(),
    [],
    0,
  );

  const totalLocalRecords = useLiveQuery(async () => {
    const [c, p, l, m] = await Promise.all([
      db.customers.count(),
      db.products.count(),
      db.ledger_entries.count(),
      db.stock_movements.count(),
    ]);
    return c + p + l + m;
  }, [], 0);

  return (
    <div className="flex min-h-dvh flex-col bg-light-surface">
      {/* Contextual Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-light-outline-variant bg-light-surface-container-lowest px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={goBack}
            aria-label={t('customer.back')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-120 hover:bg-light-surface-container"
          >
            <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <h1 className="font-headline text-xl font-bold text-light-on-surface">
            {t('syncScreen.title')}
          </h1>
        </div>

        <span
          className={cn(
            'inline-flex items-center rounded-full px-2.5 py-1 font-label text-[11px] font-semibold transition-colors duration-200',
            effectiveOnline
              ? 'bg-success-container text-on-success-container'
              : 'bg-warning-container text-on-warning-container',
          )}
        >
          {effectiveOnline ? t('status.online') : t('status.offline')}
        </span>
      </header>

      <main className="flex flex-1 flex-col gap-6 px-4 pb-8 pt-4">
        {/* Sync Overview Hero Card */}
        <section className="flex flex-col gap-4 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <m.div
              animate={syncStatus === 'syncing' ? { scale: [1, 1.07, 1] } : { scale: 1 }}
              transition={{ duration: 1.2, repeat: syncStatus === 'syncing' ? Infinity : 0 }}
              className={cn(
                'flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors duration-200',
                pendingOps.length > 0
                  ? 'bg-warning-container text-on-warning-container'
                  : 'bg-success-container text-on-success-container',
              )}
            >
              <CloudUpload className="h-6 w-6" aria-hidden="true" />
            </m.div>
            <div>
              <h2 className="font-headline text-lg font-semibold text-light-on-surface">
                {pendingOps.length > 0
                  ? t('syncScreen.itemsPending', { count: pendingOps.length })
                  : t('syncScreen.allSyncedTitle')}
              </h2>
              <p className="font-body text-xs text-light-on-surface-variant">
                {syncState?.last_synced_at
                  ? t('status.lastSynced', {
                      time: new Date(syncState.last_synced_at).toLocaleString([], {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      }),
                    })
                  : t('status.neverSynced')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-light-outline-variant pt-3">
            <div>
              <p className="font-label text-[11px] font-semibold text-light-on-surface-variant">
                {t('syncScreen.localDb')}
              </p>
              <p className="font-headline text-base font-semibold text-light-on-surface tabular-nums">
                {t('syncScreen.recordsCount', { count: totalLocalRecords })}
              </p>
            </div>
            <div className="border-l border-light-outline-variant pl-3">
              <p className="font-label text-[11px] font-semibold text-light-on-surface-variant">
                {t('syncScreen.syncedTotal')}
              </p>
              <p className="font-headline text-base font-semibold text-success tabular-nums">
                {t('syncScreen.verifiedCount', { count: ackedCount })}
              </p>
            </div>
          </div>

          <AnimatePresence>
            {syncStatus === 'syncing' && (
              <m.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.16, ease: FINTECH_EASE }}
                className="overflow-hidden"
              >
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-light-surface-container">
                  <div className="animate-progress-sweep h-full w-1/2 rounded-full bg-light-primary" />
                </div>
              </m.div>
            )}
          </AnimatePresence>

          <m.button
            type="button"
            whileTap={{ scale: 0.98 }}
            disabled={!effectiveOnline || syncStatus === 'syncing'}
            onClick={() => void runSync()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-light-primary px-4 py-3 font-label text-sm font-semibold text-light-on-primary transition-all duration-150 hover:bg-light-primary-container disabled:opacity-50"
          >
            <RefreshCw
              className={cn('h-4 w-4', syncStatus === 'syncing' && 'animate-spin')}
              aria-hidden="true"
            />
            <span>
              {syncStatus === 'syncing'
                ? t('status.syncing')
                : pendingOps.length > 0
                  ? t('syncScreen.syncNowCount', { count: pendingOps.length })
                  : t('status.syncNow')}
            </span>
          </m.button>
        </section>

        {/* Simulate Offline Mode Toggle */}
        <section className="flex items-center justify-between gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4">
          <div>
            <h3 className="font-title text-base font-semibold text-light-on-surface">
              {t('settings.simulateOffline')}
            </h3>
            <p className="font-body text-xs text-light-on-surface-variant">
              {t('settings.simulateOfflineHint')}
            </p>
          </div>
          <Switch
            checked={simulatedOffline}
            onCheckedChange={(checked) => {
              setSimulatedOffline(checked);
              if (!checked && browserOnline) {
                setTimeout(() => void runSync(), 50);
              }
            }}
          />
        </section>

        {/* Pending Queue */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-lg font-semibold text-light-on-surface">
              {t('syncScreen.pendingQueueTitle')}
            </h2>
            <span className="font-mono text-[11px] font-medium text-light-on-surface-variant tabular-nums">
              {t('syncScreen.queuedCount', { count: pendingOps.length })}
            </span>
          </div>

          {pendingOps.length === 0 ? (
            <div className="rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4 text-center font-body text-xs text-light-on-surface-variant">
              {t('syncScreen.emptyQueue')}
            </div>
          ) : (
            <div className="divide-y divide-light-outline-variant rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest">
              {pendingOps.map((op, index) => (
                <StaggerItem key={op.id} index={index}>
                  <div className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="truncate font-title text-sm font-semibold text-light-on-surface">
                        {op.entity_table} · {op.operation}
                      </p>
                      <p className="font-mono text-[11px] font-medium text-light-on-surface-variant">
                        #{op.client_seq} ·{' '}
                        {new Date(op.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-full bg-warning-container px-2 py-0.5 font-label text-[11px] font-semibold text-on-warning-container">
                      {t('syncScreen.queuedBadge')}
                    </span>
                  </div>
                </StaggerItem>
              ))}
            </div>
          )}
        </section>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5 font-label text-xs font-semibold text-light-primary hover:bg-light-surface-container-low"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
          <span>{t('syncScreen.openSettings')}</span>
        </button>
      </main>
    </div>
  );
}
