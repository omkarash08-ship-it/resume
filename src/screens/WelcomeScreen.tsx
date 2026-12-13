import { Cloud, Globe, ShieldCheck, Smartphone, Users } from 'lucide-react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { StaggerSection } from '@/components/motion/MotionPrimitives';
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
    <div className="min-h-dvh w-full bg-[#0B1020] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_55%),_radial-gradient(ellipse_at_bottom_right,_rgba(139,92,246,0.12),_transparent_50%)] px-4 py-6">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-md flex-col justify-between gap-6">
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
        <StaggerSection delay={0}>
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
        </StaggerSection>

        {!cloudReady ? (
          <div
            role="status"
            className="rounded-[12px] border border-light-warning/40 bg-light-warning-container p-3 text-xs text-light-on-surface"
          >
            <p className="font-semibold">{t('auth.cloudNotConfiguredTitle')}</p>
            <p className="mt-1 text-light-on-surface-variant">{t('auth.cloudNotConfiguredBody')}</p>
          </div>
        ) : null}

        <StaggerSection delay={0.05}>
          <section className="flex flex-col gap-2.5">
            <div className="flex items-start gap-3 rounded-[14px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5 transition-all duration-150 hover:-translate-y-[1px] hover:shadow-sm">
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

            <div className="flex items-start gap-3 rounded-[14px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5 transition-all duration-150 hover:-translate-y-[1px] hover:shadow-sm">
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

            <div className="flex items-start gap-3 rounded-[14px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5 transition-all duration-150 hover:-translate-y-[1px] hover:shadow-sm">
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
        </StaggerSection>

        <StaggerSection delay={0.1}>
          <section className="flex flex-col gap-3">
            <m.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setAuthView('login')}
              className="h-12 w-full rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] font-body text-sm font-semibold text-white shadow-md shadow-[#6366F1]/25 transition-all duration-150 hover:from-[#5558E6] hover:to-[#7C4DEF]"
            >
              {t('auth.signInCta')}
            </m.button>

            <m.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setAuthView('signup')}
              className="h-12 w-full rounded-[12px] border border-[#293548] bg-[#182338] font-body text-sm font-semibold text-[#F8FAFC] transition-all duration-150 hover:border-[#6366F1]/50 hover:bg-[#1E293B]"
            >
              {t('auth.createAccountCta')}
            </m.button>
          </section>
        </StaggerSection>
      </main>

      <footer className="text-center font-body text-xs text-light-on-surface-variant">
        {t('loginScreen.footer')}
      </footer>
      </div>
    </div>
  );
}
