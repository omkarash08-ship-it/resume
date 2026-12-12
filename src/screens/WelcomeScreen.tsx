import { Cloud, Globe, ShieldCheck, Smartphone, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SupportedLocale } from '@/db/schemas';
import { changeAppLanguage } from '@/i18n';
import { useAppStore } from '@/store/appStore';
import { isSupabaseConfigured } from '@/sync/config';

export function WelcomeScreen() {
  const { t, i18n } = useTranslation();
  const setAuthView = useAppStore((s) => s.setAuthView);
  const cloudReady = isSupabaseConfigured();

  const currentLocale = (
    i18n.language === 'hi' || i18n.language === 'kn' ? i18n.language : 'en'
  ) as SupportedLocale;

  function cycleLanguage() {
    const order: SupportedLocale[] = ['en', 'hi', 'kn'];
    const next = order[(order.indexOf(currentLocale) + 1) % order.length] ?? 'en';
    changeAppLanguage(next);
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-between gap-6 bg-light-surface px-4 py-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <img
            src="/icons/khatastock-logo.png"
            alt={t('app.name')}
            className="h-10 w-10 rounded-[12px] object-cover shadow-sm"
          />
          <div>
            <p className="font-headline text-lg font-semibold text-light-on-surface">
              {t('app.name')}
            </p>
            <p className="font-body text-xs text-light-on-surface-variant">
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
        <section className="flex flex-col gap-2">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-light-primary-container px-3 py-1 font-label text-xs font-semibold text-light-on-primary-container">
            <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
            {t('intro.badge')}
          </span>
          <h1 className="font-headline text-[26px] font-bold leading-[32px] text-light-on-surface">
            {t('auth.welcomeTitle')}
          </h1>
          <p className="font-body text-sm text-light-on-surface-variant">
            {t('auth.welcomeSubtitle')}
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

        <section className="flex flex-col gap-2.5">
          <div className="flex items-start gap-3 rounded-[14px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-light-primary-container text-light-primary">
              <Users className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-body text-sm font-semibold text-light-on-surface">
                {t('intro.feature1Title')}
              </p>
              <p className="font-body text-xs text-light-on-surface-variant">
                {t('intro.feature1Desc')}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-[14px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-light-secondary-container text-light-on-secondary-container">
              <Smartphone className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-body text-sm font-semibold text-light-on-surface">
                {t('intro.feature2Title')}
              </p>
              <p className="font-body text-xs text-light-on-surface-variant">
                {t('intro.feature2Desc')}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-[14px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-light-success-container text-light-success">
              <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-body text-sm font-semibold text-light-on-surface">
                {t('intro.feature3Title')}
              </p>
              <p className="font-body text-xs text-light-on-surface-variant">
                {t('intro.feature3Desc')}
              </p>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => setAuthView('login')}
            className="h-12 w-full rounded-[12px] bg-light-primary font-body text-sm font-semibold text-light-on-primary shadow-sm transition-colors duration-120 hover:opacity-95"
          >
            {t('auth.signInCta')}
          </button>

          <button
            type="button"
            onClick={() => setAuthView('signup')}
            className="h-12 w-full rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest font-body text-sm font-semibold text-light-on-surface transition-colors duration-120 hover:bg-light-surface-container-low"
          >
            {t('auth.createAccountCta')}
          </button>
        </section>
      </main>

      <footer className="text-center font-body text-xs text-light-on-surface-variant">
        {t('loginScreen.footer')}
      </footer>
    </div>
  );
}
