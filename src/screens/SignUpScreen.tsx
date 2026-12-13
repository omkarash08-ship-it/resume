import { type FormEvent, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Globe, Loader2, Lock, Mail, Phone, Store, User } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { signUpMerchant } from '@/auth/authService';
import { AnimatedBanner } from '@/components/motion/MotionPrimitives';
import type { SupportedLocale } from '@/db/schemas';
import { changeAppLanguage } from '@/i18n';
import { useAppStore } from '@/store/appStore';
import { isSupabaseConfigured } from '@/sync/config';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignUpScreen() {
  const { t, i18n } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const setAuthView = useAppStore((s) => s.setAuthView);
  const completeAuthSignIn = useAppStore((s) => s.completeAuthSignIn);
  const runSync = useAppStore((s) => s.runSync);
  const cloudReady = isSupabaseConfigured();

  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);

  const currentLocale = (
    i18n.language === 'hi' || i18n.language === 'kn' ? i18n.language : 'en'
  ) as SupportedLocale;

  function cycleLanguage() {
    const order: SupportedLocale[] = ['en', 'hi', 'kn'];
    const next = order[(order.indexOf(currentLocale) + 1) % order.length] ?? 'en';
    changeAppLanguage(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg(t('auth.errFullNameRequired'));
      return;
    }
    if (shopName.trim().length < 2) {
      setErrorMsg(t('auth.errShopNameRequired'));
      return;
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      setErrorMsg(t('auth.errEmailInvalid'));
      return;
    }
    if (password.length < 6) {
      setErrorMsg(t('auth.errPasswordLength'));
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(t('auth.errPasswordMismatch'));
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUpMerchant(
        {
          fullName: fullName.trim(),
          shopName: shopName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password,
        },
        deviceId,
      );

      if (result.status === 'confirmation_required') {
        setConfirmationEmail(result.email);
        return;
      }

      completeAuthSignIn(result.session);
      void runSync();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message === 'SUPABASE_NOT_CONFIGURED') {
        setErrorMsg(t('auth.cloudNotConfiguredBody'));
      } else {
        setErrorMsg(message || t('errors.generic'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh w-full bg-[#0B1020] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_55%),_radial-gradient(ellipse_at_bottom_right,_rgba(139,92,246,0.12),_transparent_50%)] px-4 py-5">
      <div className="mx-auto flex min-h-[calc(100dvh-2.5rem)] max-w-md flex-col justify-between gap-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setAuthView('welcome')}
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

      <main className="flex flex-col gap-4">
        <section className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] font-bold leading-[30px] text-light-on-surface">
            {t('auth.signUpTitle')}
          </h1>
          <p className="font-body text-sm text-light-on-surface-variant">
            {t('auth.signUpSubtitle')}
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

        {confirmationEmail ? (
          <div className="flex flex-col gap-3 rounded-[16px] border border-light-success/40 bg-light-success-container p-4 text-sm text-light-on-surface">
            <p className="font-semibold">
              {t('auth.confirmationPending', { email: confirmationEmail })}
            </p>
            <button
              type="button"
              onClick={() => setAuthView('login')}
              className="h-11 w-full rounded-[10px] bg-light-primary font-body text-sm font-semibold text-light-on-primary"
            >
              {t('auth.signInCta')}
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-3.5 rounded-[16px] border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-xs"
            noValidate
          >
            <AnimatePresence>
              {errorMsg ? (
                <AnimatedBanner
                  key="signup-error"
                  role="alert"
                  className="rounded-[10px] border border-light-error/40 bg-light-error-container px-3 py-2 text-xs font-medium text-light-error"
                >
                  {errorMsg}
                </AnimatedBanner>
              ) : null}
            </AnimatePresence>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="signup-fullname"
                className="font-body text-xs font-medium text-light-on-surface-variant"
              >
                {t('auth.fullName')}
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  id="signup-fullname"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t('auth.fullNamePlaceholder')}
                  className="h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-low pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="signup-shopname"
                className="font-body text-xs font-medium text-light-on-surface-variant"
              >
                {t('auth.shopName')}
              </label>
              <div className="relative">
                <Store
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  id="signup-shopname"
                  type="text"
                  autoComplete="organization"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder={t('auth.shopNamePlaceholder')}
                  className="h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-low pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="signup-phone"
                className="font-body text-xs font-medium text-light-on-surface-variant"
              >
                {t('auth.mobileNumber')}
              </label>
              <div className="relative">
                <Phone
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  id="signup-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t('auth.mobilePlaceholder')}
                  className="h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-low pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="signup-email"
                className="font-body text-xs font-medium text-light-on-surface-variant"
              >
                {t('auth.emailAddress')}
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  className="h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-low pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="signup-password"
                className="font-body text-xs font-medium text-light-on-surface-variant"
              >
                {t('auth.password')}
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('auth.passwordHint')}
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

            <div className="flex flex-col gap-1">
              <label
                htmlFor="signup-confirm-password"
                className="font-body text-xs font-medium text-light-on-surface-variant"
              >
                {t('auth.confirmPassword')}
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  id="signup-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t('auth.confirmPassword')}
                  className="h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-low pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </div>
            </div>

            <m.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              disabled={submitting}
              className="mt-1 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] font-body text-sm font-semibold text-white shadow-md shadow-[#6366F1]/25 transition-all duration-150 hover:from-[#5558E6] hover:to-[#7C4DEF] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{submitting ? t('auth.creatingAccount') : t('auth.createAccountCta')}</span>
            </m.button>
          </form>
        )}

        <p className="text-center font-body text-xs text-light-on-surface-variant">
          {t('auth.alreadyHaveAccount')}{' '}
          <button
            type="button"
            onClick={() => setAuthView('login')}
            className="font-semibold text-light-primary underline-offset-2 hover:underline"
          >
            {t('auth.signInCta')}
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
