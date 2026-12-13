import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Download, Fingerprint, KeyRound, Lock, LogOut, RefreshCw, UserCheck } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { updateRemoteMerchantProfile } from '@/auth/authService';
import { BackButton } from '@/components/BackButton';
import { AnimatedBanner, StaggerSection } from '@/components/motion/MotionPrimitives';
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
import {
  clearBiometricCredential,
  hasConfiguredBiometric,
  isSecureBiometricContext,
  registerBiometricCredential,
} from '@/lib/biometrics';
import { hasConfiguredPin, isValidSixDigitPin, setStoredPin } from '@/lib/pin';
import { useAppStore } from '@/store/appStore';
import { isSupabaseConfigured } from '@/sync/config';

export function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const authSession = useAppStore((s) => s.authSession);
  const updateAuthSession = useAppStore((s) => s.updateAuthSession);
  const logout = useAppStore((s) => s.logout);
  const lockApp = useAppStore((s) => s.lockApp);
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

  const [fullName, setFullName] = useState(() => authSession?.fullName ?? '');
  const [shopName, setShopName] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [merchantPhone, setMerchantPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [profileSavedMsg, setProfileSavedMsg] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [backupMsg, setBackupMsg] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinUpdatedMsg, setPinUpdatedMsg] = useState(false);
  const [pinActive, setPinActive] = useState(() => hasConfiguredPin());
  const [biometricEnabled, setBiometricEnabled] = useState(() => hasConfiguredBiometric());
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [biometricMsg, setBiometricMsg] = useState<string | null>(null);
  const [biometricError, setBiometricError] = useState<string | null>(null);

  useEffect(() => {
    if (authSession) {
      setFullName(authSession.fullName);
    }
  }, [authSession]);

  useEffect(() => {
    if (settings) {
      setShopName(settings.shop_name);
      setShopAddress(settings.shop_address);
      setMerchantPhone(settings.merchant_phone);
      setUpiId(settings.upi_id);
    }
  }, [settings]);

  const currentLocale = (
    i18n.language === 'hi' || i18n.language === 'kn' ? i18n.language : 'en'
  ) as SupportedLocale;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const nextShopName = shopName.trim();
    const nextPhone = merchantPhone.trim();
    const nextFullName = fullName.trim() || authSession?.fullName || '';

    await saveMerchantSettings(
      db,
      {
        shopName: nextShopName,
        shopAddress: shopAddress.trim(),
        merchantPhone: nextPhone,
        upiId: upiId.trim(),
        defaultLocale: currentLocale,
      },
      deviceId,
    );

    if (authSession) {
      const locallyUpdated = {
        ...authSession,
        fullName: nextFullName,
        shopName: nextShopName || authSession.shopName,
        phone: nextPhone || authSession.phone,
      };
      updateAuthSession(locallyUpdated);

      if (browserOnline && !simulatedOffline && isSupabaseConfigured()) {
        try {
          const remoteUpdated = await updateRemoteMerchantProfile(locallyUpdated, {
            fullName: locallyUpdated.fullName,
            shopName: locallyUpdated.shopName,
            phone: locallyUpdated.phone,
          });
          updateAuthSession(remoteUpdated);
        } catch {
          // Offline or transient remote error; local cache and settings already saved.
        }
      }
    }

    setProfileSavedMsg(true);
    setTimeout(() => setProfileSavedMsg(false), 2500);
    void runSync();
  }

  async function handleLogoutRequest() {
    if (pendingOpsCount > 0) {
      setConfirmingLogout(true);
      return;
    }
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  }

  async function handleSyncAndLogout() {
    setLoggingOut(true);
    try {
      await runSync();
      await logout();
    } finally {
      setLoggingOut(false);
      setConfirmingLogout(false);
    }
  }

  async function handleForceLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
      setConfirmingLogout(false);
    }
  }

  async function handleLanguageSelect(locale: SupportedLocale) {
    changeAppLanguage(locale);
    if (settings) {
      await saveMerchantSettings(
        db,
        {
          shopName: settings.shop_name,
          shopAddress: settings.shop_address,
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

  function handleResetPin(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newPinInput.replace(/\D/g, '');
    if (!isValidSixDigitPin(cleaned)) {
      setPinError(t('settings.invalidPinError'));
      return;
    }
    setStoredPin(cleaned);
    setPinActive(true);
    setNewPinInput('');
    setPinError(null);
    setPinUpdatedMsg(true);
    setTimeout(() => setPinUpdatedMsg(false), 2500);
  }

  async function handleEnableBiometric() {
    setBiometricError(null);
    setBiometricMsg(null);
    setBiometricBusy(true);
    try {
      await registerBiometricCredential(shopName || t('app.name'));
      setBiometricEnabled(true);
      setBiometricMsg(t('settings.biometricEnabledSuccess'));
      setTimeout(() => setBiometricMsg(null), 2500);
    } catch {
      setBiometricError(t('settings.biometricError'));
    } finally {
      setBiometricBusy(false);
    }
  }

  function handleDisableBiometric() {
    clearBiometricCredential();
    setBiometricEnabled(false);
    setBiometricMsg(null);
    setBiometricError(null);
  }

  const effectiveOnline = browserOnline && !simulatedOffline;

  return (
    <div className="space-y-4">
      <BackButton />

      <h2 className="font-headline text-2xl font-bold text-light-on-surface">
        {t('settings.title')}
      </h2>

      {authSession ? (
        <StaggerSection delay={0}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-light-primary" aria-hidden="true" />
                <span>{t('settings.merchantProfileTitle')}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="space-y-2 rounded-[10px] border border-light-outline-variant bg-light-surface-container-low p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-light-on-surface-variant">{t('settings.fullNameLabel')}</span>
                  <span className="font-semibold text-light-on-surface">
                    {authSession.fullName || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-light-on-surface-variant">{t('settings.emailLabel')}</span>
                  <span className="font-medium text-light-on-surface">{authSession.email}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-light-on-surface-variant">{t('settings.merchantIdLabel')}</span>
                  <span className="font-mono text-[11px] text-light-on-surface">
                    {authSession.merchantId.slice(0, 8)}…{authSession.merchantId.slice(-4)}
                  </span>
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {confirmingLogout ? (
                  <AnimatedBanner
                    key="logout-confirm"
                    className="space-y-2.5 rounded-[10px] border border-light-warning/40 bg-light-warning-container p-3"
                  >
                    <p className="font-medium text-light-on-surface">
                      {t('settings.logoutPendingWarning', { count: pendingOpsCount })}
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button
                        type="button"
                        size="sm"
                        className="flex-1"
                        disabled={loggingOut || !effectiveOnline}
                        onClick={() => void handleSyncAndLogout()}
                      >
                        <RefreshCw className={loggingOut ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
                        <span>{t('settings.syncAndLogoutBtn')}</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        className="flex-1"
                        disabled={loggingOut}
                        onClick={() => void handleForceLogout()}
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>{t('settings.logoutAnywayBtn')}</span>
                      </Button>
                    </div>
                  </AnimatedBanner>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-light-error/40 text-light-error hover:bg-light-error-container"
                    disabled={loggingOut}
                    onClick={() => void handleLogoutRequest()}
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t('settings.logoutBtn')}</span>
                  </Button>
                )}
              </AnimatePresence>
            </CardContent>
          </Card>
        </StaggerSection>
      ) : null}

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
            {authSession ? (
              <div className="space-y-1.5">
                <Label htmlFor="merchant-full-name">{t('settings.fullNameLabel')}</Label>
                <Input
                  id="merchant-full-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t('settings.fullNamePlaceholder')}
                />
              </div>
            ) : null}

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
              <Label htmlFor="shop-address">{t('settings.shopAddress')}</Label>
              <Input
                id="shop-address"
                value={shopAddress}
                onChange={(e) => setShopAddress(e.target.value)}
                placeholder={t('settings.shopAddressPlaceholder')}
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
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle>{t('settings.pinSecurityTitle')}</CardTitle>
          <Badge variant={pinActive ? 'emerald' : 'secondary'}>
            {pinActive ? t('settings.pinStatusActive') : t('settings.pinStatusUnset')}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={handleResetPin} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="reset-pin-input">{t('settings.newPinLabel')}</Label>
              <Input
                id="reset-pin-input"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPinInput}
                onChange={(e) => {
                  setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setPinError(null);
                }}
                placeholder={t('settings.newPinPlaceholder')}
                className="font-mono tracking-widest"
              />
            </div>

            {pinError && (
              <p className="text-xs font-semibold text-light-error">{pinError}</p>
            )}
            {pinUpdatedMsg && (
              <p className="flex items-center gap-1 text-xs font-semibold text-success">
                <Check className="h-3.5 w-3.5" />
                <span>{t('settings.pinUpdatedMsg')}</span>
              </p>
            )}

            <Button type="submit" className="w-full">
              <KeyRound className="h-4 w-4" />
              <span>{t('settings.resetPinBtn')}</span>
            </Button>
          </form>

          <Button type="button" variant="outline" className="w-full" onClick={lockApp}>
            <Lock className="h-4 w-4" />
            <span>{t('settings.lockNowBtn')}</span>
          </Button>

          <div className="space-y-2.5 border-t border-light-outline-variant pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Fingerprint className="h-4 w-4 text-light-primary" aria-hidden="true" />
                <span className="text-sm font-semibold text-light-on-surface">
                  {t('settings.biometricTitle')}
                </span>
              </div>
              <Badge variant={biometricEnabled ? 'emerald' : 'secondary'}>
                {biometricEnabled ? t('settings.biometricEnabled') : t('settings.biometricDisabled')}
              </Badge>
            </div>
            <p className="text-xs text-light-on-surface-variant">{t('settings.biometricHint')}</p>

            {!isSecureBiometricContext() ? (
              <p className="rounded-[10px] bg-warning-container px-3 py-2 text-xs font-medium text-on-warning-container">
                {t('settings.biometricInsecureHint')}
              </p>
            ) : !pinActive ? (
              <p className="text-xs text-light-on-surface-variant">
                {t('settings.biometricRequirePin')}
              </p>
            ) : biometricEnabled ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={handleDisableBiometric}
              >
                <Fingerprint className="h-4 w-4" />
                <span>{t('settings.biometricDisableBtn')}</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={biometricBusy}
                onClick={() => void handleEnableBiometric()}
              >
                <Fingerprint className="h-4 w-4" />
                <span>{t('settings.biometricSetupBtn')}</span>
              </Button>
            )}

            {biometricError && (
              <p className="text-xs font-semibold text-light-error">{biometricError}</p>
            )}
            {biometricMsg && (
              <p className="flex items-center gap-1 text-xs font-semibold text-success">
                <Check className="h-3.5 w-3.5" />
                <span>{biometricMsg}</span>
              </p>
            )}
          </div>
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
        </CardContent>
      </Card>
    </div>
  );
}
