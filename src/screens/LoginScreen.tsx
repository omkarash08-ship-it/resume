import { type FormEvent, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Globe, Loader2, Lock, UserCheck } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { signInMerchant } from '@/auth/authService';
import { AnimatedBanner } from '@/components/motion/MotionPrimitives';
import type { SupportedLocale } from '@/db/schemas';
import { changeAppLanguage } from '@/i18n';
import { useAppStore } from '@/store/appStore';
import { isSupabaseConfigured } from '@/sync/config';

export function LoginScreen() {
  const { t, i18n } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const authStatus = useAppStore((s) => s.authStatus);
  const setAuthView = useAppStore((s) => s.setAuthView);
  const goBack = useAppStore((s) => s.goBack);
  const completeAuthSignIn = useAppStore((s) => s.completeAuthSignIn);
  const runSync = useAppStore((s) => s.runSync);
  const cloudReady = isSupabaseConfigured();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentLocale = (
    i18n.language === 'hi' || i18n.language === 'kn' ? i18n.language : 'en'
  ) as SupportedLocale;

  function cycleLanguage() {
    const order: SupportedLocale[] = ['en', 'hi', 'kn'];
    const next = order[(order.indexOf(currentLocale) + 1) % order.length] ?? 'en';
    changeAppLanguage(next);
  }

  function handleBack() {
    if (authStatus === 'authenticated') {
      goBack();
    } else {
      setAuthView('welcome');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!identifier.trim()) {
      setErrorMsg(t('auth.errIdentifierRequired'));
      return;
    }
    if (password.length < 6) {
      setErrorMsg(t('auth.errPasswordLength'));
      return;
    }

    setSubmitting(true);
    try {
      const session = await signInMerchant(identifier.trim(), password, rememberMe, deviceId);
      completeAuthSignIn(session);
      void runSync();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message === 'ERR_ACCOUNT_NOT_FOUND' || message === 'ACCOUNT_NOT_FOUND') {
        setErrorMsg(t('auth.errAccountNotFound'));
      } else if (message === 'SUPABASE_NOT_CONFIGURED') {
        setErrorMsg(t('auth.cloudNotConfiguredBody'));
      } else {
        setErrorMsg(message || t('errors.generic'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh w-full bg-[#0B1020] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_55%),_radial-gradient(ellipse_at_bottom_right,_rgba(139,92,246,0.12),_transparent_50%)] px-4 py-6">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-md flex-col justify-between gap-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleBack}
            aria-label={t('intro.back')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-120 hover:bg-light-surface-container"
          >
            <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <img
            src="/icons/khatastock-logo.png"
            alt={t('app.name')}
            className="h-9 w-9 rounded-[10px] object-cover"
          />
          <div>
            <p className="font-headline text-base font-semibold text-light-on-surface">
              {t('app.name')}
            </p>
            <p className="font-body text-[11px] text-light-on-surface-variant">
              {t('app.tagline')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={cycleLanguage}
          className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1 font-label text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
        >
          <Globe className="h-3.5 w-3.5 text-light-primary" aria-hidden="true" />
          <span>{t(`languages.${currentLocale}`)}</span>
        </button>
      </header>

      <main className="flex flex-col gap-5">
        <section className="flex flex-col gap-1.5">
          <h1 className="font-headline text-[26px] font-bold leading-[32px] text-light-on-surface">
            {t('auth.loginTitle')}
          </h1>
          <p className="font-body text-sm text-light-on-surface-variant">
            {t('auth.loginSubtitle')}
          </p>
        </section>

        {!cloudReady ? (
          <div
            role="status"
            className="rounded-[12px] border border-light-warning/40 bg-light-warning-container p-3 text-xs text-light-on-surface"
          >
            <p className="font-semibold">{t('auth.cloudNotConfiguredTitle')}</p>
            <p className="mt-1 text-light-on-surface-variant">{t('auth.cloudNotConfiguredBody')}</p>
          </div>
        ) : null}

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 rounded-[16px] border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-xs"
          noValidate
        >
          <AnimatePresence>
            {errorMsg ? (
              <AnimatedBanner
                key="login-error"
                role="alert"
                className="rounded-[10px] border border-light-error/40 bg-light-error-container px-3 py-2 text-xs font-medium text-light-error"
              >
                {errorMsg}
              </AnimatedBanner>
            ) : null}
          </AnimatePresence>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="login-identifier"
              className="font-body text-xs font-medium text-light-on-surface-variant"
            >
              {t('auth.identifierLabel')}
            </label>
            <div className="relative">
              <UserCheck
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                aria-hidden="true"
              />
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={t('auth.identifierPlaceholder')}
                className="h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-low pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="login-password"
                className="font-body text-xs font-medium text-light-on-surface-variant"
              >
                {t('auth.password')}
              </label>
              <button
                type="button"
                onClick={() => setAuthView('forgot')}
                className="font-body text-xs font-semibold text-light-primary hover:underline"
              >
                {t('auth.forgotPasswordLink')}
              </button>
            </div>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                aria-hidden="true"
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-low pl-9 pr-10 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? t('intro.hidePin') : t('intro.showPin')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-light-on-surface-variant hover:text-light-on-surface"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 font-body text-xs text-light-on-surface-variant">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-light-outline-variant accent-light-primary"
            />
            <span>{t('auth.rememberMe')}</span>
          </label>

          <m.button
            type="submit"
            whileTap={{ scale: 0.98 }}
            disabled={submitting}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] font-body text-sm font-semibold text-white shadow-md shadow-[#6366F1]/25 transition-all duration-150 hover:from-[#5558E6] hover:to-[#7C4DEF] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{submitting ? t('auth.signingIn') : t('auth.signInCta')}</span>
          </m.button>
        </form>

        <p className="text-center font-body text-xs text-light-on-surface-variant">
          {t('auth.newToApp')}{' '}
          <button
            type="button"
            onClick={() => setAuthView('signup')}
            className="font-semibold text-light-primary underline-offset-2 hover:underline"
          >
            {t('auth.createAccountCta')}
          </button>
        </p>
      </main>

      <footer className="text-center font-body text-xs text-light-on-surface-variant">
        {t('loginScreen.footer')}
      </footer>
      </div>
    </div>
  );
}
