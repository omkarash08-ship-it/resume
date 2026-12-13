import { type FormEvent, useState } from 'react';
import { ArrowLeft, CheckCircle2, Globe, Loader2, Mail } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { sendPasswordReset } from '@/auth/authService';
import { AnimatedBanner, FAST_SPRING } from '@/components/motion/MotionPrimitives';
import type { SupportedLocale } from '@/db/schemas';
import { changeAppLanguage } from '@/i18n';
import { useAppStore } from '@/store/appStore';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordScreen() {
  const { t, i18n } = useTranslation();
  const setAuthView = useAppStore((s) => s.setAuthView);

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    if (!EMAIL_REGEX.test(email.trim())) {
      setErrorMsg(t('auth.errEmailInvalid'));
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordReset(email.trim());
      setSent(true);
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
    <div className="min-h-dvh w-full bg-[#0B1020] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_55%),_radial-gradient(ellipse_at_bottom_right,_rgba(139,92,246,0.12),_transparent_50%)] px-4 py-6">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-md flex-col justify-between gap-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setAuthView('login')}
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
            {t('auth.forgotTitle')}
          </h1>
          <p className="font-body text-sm text-light-on-surface-variant">
            {t('auth.forgotSubtitle')}
          </p>
        </section>

        {sent ? (
          <m.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={FAST_SPRING}
            className="flex flex-col gap-4 rounded-[16px] border border-light-success/40 bg-light-success-container p-4 text-sm text-light-on-surface"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-light-success" aria-hidden="true" />
              <p className="font-medium">{t('auth.resetSentMsg')}</p>
            </div>
            <m.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => setAuthView('login')}
              className="h-11 w-full rounded-[10px] bg-light-primary font-body text-sm font-semibold text-light-on-primary"
            >
              {t('auth.signInCta')}
            </m.button>
          </m.div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-4 rounded-[16px] border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-xs"
            noValidate
          >
            <AnimatePresence>
              {errorMsg ? (
                <AnimatedBanner
                  key="forgot-error"
                  role="alert"
                  className="rounded-[10px] border border-light-error/40 bg-light-error-container px-3 py-2 text-xs font-medium text-light-error"
                >
                  {errorMsg}
                </AnimatedBanner>
              ) : null}
            </AnimatePresence>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="forgot-email"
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
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  className="h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-low pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </div>
            </div>

            <m.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              disabled={submitting}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] font-body text-sm font-semibold text-white shadow-md shadow-[#6366F1]/25 transition-all duration-150 hover:from-[#5558E6] hover:to-[#7C4DEF] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{submitting ? t('auth.sendingReset') : t('auth.sendResetBtn')}</span>
            </m.button>
          </form>
        )}
      </main>

      <footer className="text-center font-body text-xs text-light-on-surface-variant">
        {t('loginScreen.footer')}
      </footer>
      </div>
    </div>
  );
}
