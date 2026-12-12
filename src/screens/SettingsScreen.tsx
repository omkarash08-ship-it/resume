import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Download, LogIn, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { db } from '@/db/database';
import {
  DEFAULT_SETTINGS_ID,
  DEFAULT_SYNC_STATE_KEY,
  exportAllDataJson,
  saveMerchantSettings,
} from '@/db/repository';
import type { SupportedLocale } from '@/db/schemas';
import { changeAppLanguage } from '@/i18n';
import { useAppStore } from '@/store/appStore';
import { isSupabaseConfigured } from '@/sync/config';

export function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const browserOnline = useAppStore((s) => s.browserOnline);
  const simulatedOffline = useAppStore((s) => s.simulatedOffline);
  const setSimulatedOffline = useAppStore((s) => s.setSimulatedOffline);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const lastSyncSummary = useAppStore((s) => s.lastSyncSummary);
  const runSync = useAppStore((s) => s.runSync);

  const settings = useLiveQuery(() => db.merchant_settings.get(DEFAULT_SETTINGS_ID), []);
  const syncState = useLiveQuery(
    () => db.sync_state.where('key').equals(DEFAULT_SYNC_STATE_KEY).first(),
    [],
  );
  const pendingOpsCount = useLiveQuery(
    () =>
      db.sync_outbox
        .filter((o) => o.deleted_at === null && o.status !== 'acked')
        .count(),
    [],
    0,
  );
  const ackedOpsCount = useLiveQuery(
    () =>
      db.sync_outbox
        .filter((o) => o.deleted_at === null && o.status === 'acked')
        .count(),
    [],
    0,
  );

  const [shopName, setShopName] = useState('');
  const [merchantPhone, setMerchantPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [profileSavedMsg, setProfileSavedMsg] = useState(false);
  const [backupMsg, setBackupMsg] = useState(false);

  useEffect(() => {
    if (settings) {
      setShopName(settings.shop_name);
      setMerchantPhone(settings.merchant_phone);
      setUpiId(settings.upi_id);
    }
  }, [settings]);

  const currentLocale = (
    i18n.language === 'hi' || i18n.language === 'kn' ? i18n.language : 'en'
  ) as SupportedLocale;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    await saveMerchantSettings(
      db,
      {
        shopName: shopName.trim(),
        merchantPhone: merchantPhone.trim(),
        upiId: upiId.trim(),
        defaultLocale: currentLocale,
      },
      deviceId,
    );
    setProfileSavedMsg(true);
    setTimeout(() => setProfileSavedMsg(false), 2500);
    void runSync();
  }

  async function handleLanguageSelect(locale: SupportedLocale) {
    changeAppLanguage(locale);
    if (settings) {
      await saveMerchantSettings(
        db,
        {
          shopName: settings.shop_name,
          merchantPhone: settings.merchant_phone,
          upiId: settings.upi_id,
          defaultLocale: locale,
        },
        deviceId,
      );
      void runSync();
    }
  }

  async function handleExportBackup() {
    const json = await exportAllDataJson(db);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `khatastock-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg(true);
    setTimeout(() => setBackupMsg(false), 2500);
  }

  const effectiveOnline = browserOnline && !simulatedOffline;

  return (
    <div className="space-y-4">
      <h2 className="font-headline text-2xl font-bold text-light-on-surface">
        {t('settings.title')}
      </h2>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.language')}</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-3 gap-2">
          {(['en', 'hi', 'kn'] as const).map((lang) => (
            <Button
              key={lang}
              type="button"
              variant={currentLocale === lang ? 'default' : 'outline'}
              size="sm"
              onClick={() => void handleLanguageSelect(lang)}
            >
              {t(`languages.${lang}`)}
            </Button>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.shopProfile')}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="shop-name">{t('settings.shopName')}</Label>
              <Input
                id="shop-name"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder={t('settings.shopNamePlaceholder')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="shop-phone">{t('settings.merchantPhone')}</Label>
              <Input
                id="shop-phone"
                type="tel"
                value={merchantPhone}
                onChange={(e) => setMerchantPhone(e.target.value)}
                placeholder={t('settings.merchantPhonePlaceholder')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="shop-upi">{t('settings.upiId')}</Label>
              <Input
                id="shop-upi"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder={t('settings.upiIdPlaceholder')}
              />
            </div>

            {profileSavedMsg && (
              <p className="flex items-center gap-1 text-xs font-semibold text-success">
                <Check className="h-3.5 w-3.5" />
                <span>{t('settings.profileSaved')}</span>
              </p>
            )}

            <Button type="submit" className="w-full">
              {t('settings.saveProfile')}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.syncEngine')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-3 rounded-[10px] bg-light-surface-container-low p-3">
            <div className="space-y-0.5">
              <p className="font-semibold text-light-on-surface">{t('settings.simulateOffline')}</p>
              <p className="text-[11px] text-light-on-surface-variant">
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
          </div>

          <div className="space-y-2 rounded-[10px] border border-light-outline-variant p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-light-on-surface-variant">{t('settings.backendMode')}</span>
              <Badge variant="outline">
                {isSupabaseConfigured() ? t('settings.modeSupabase') : t('settings.modeReplica')}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-light-on-surface-variant">{t('settings.pendingQueue')}</span>
              <span className="font-bold tabular-nums text-light-on-surface">
                {pendingOpsCount}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-light-on-surface-variant">{t('settings.ackedQueue')}</span>
              <span className="font-bold tabular-nums text-success">{ackedOpsCount}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-light-on-surface-variant">{t('settings.lastCursor')}</span>
              <span className="font-mono font-semibold text-light-on-surface">
                #{syncState?.last_pulled_seq ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-light-on-surface-variant">{t('settings.deviceId')}</span>
              <span className="font-mono text-[11px] text-light-on-surface-variant">
                {deviceId.slice(0, 8)}...
              </span>
            </div>
            <p className="text-[11px] text-light-on-surface-variant">
              {syncState?.last_synced_at
                ? t('status.lastSynced', {
                    time: new Date(syncState.last_synced_at).toLocaleTimeString(),
                  })
                : t('status.neverSynced')}
            </p>
          </div>

          {lastSyncSummary && (
            <div className="rounded-[10px] border border-success bg-success-container px-3 py-2 text-xs font-medium text-on-success-container">
              {t('settings.syncResult', {
                pushed: lastSyncSummary.pushedCount,
                pulled: lastSyncSummary.pulledCount,
                deduped: lastSyncSummary.dedupedOrIgnoredCount,
              })}
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={!effectiveOnline || syncStatus === 'syncing'}
            onClick={() => void runSync()}
          >
            <RefreshCw className={`h-4 w-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span>{t('status.syncNow')}</span>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.dataSafety')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => void handleExportBackup()}
          >
            <Download className="h-4 w-4" />
            <span>{t('settings.exportJson')}</span>
          </Button>
          {backupMsg && (
            <p className="text-center text-xs font-semibold text-success">
              {t('settings.backupDownloaded')}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setActiveTab('login')}
          >
            <LogIn className="h-4 w-4" />
            <span>{t('settings.accountScreen')}</span>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
