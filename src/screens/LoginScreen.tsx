import { useState } from 'react';
import { ArrowLeft, BookOpen, CheckCircle2, Globe, Lock, Mail, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SupportedLocale } from '@/db/schemas';
import { changeAppLanguage } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

type LoginMethod = 'otp' | 'pin' | 'email';

export function LoginScreen() {
  const { t, i18n } = useTranslation();
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const goBack = useAppStore((s) => s.goBack);

  const [method, setMethod] = useState<LoginMethod>('otp');
  const [phone, setPhone] = useState('+91 98201 44510');
  const [email, setEmail] = useState('merchant@khatastock.local');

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
          <button
            type="button"
            onClick={goBack}
            aria-label={t('customer.back')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-120 hover:bg-light-surface-container"
          >
            <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-light-primary text-light-on-primary">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </div>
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

      <main className="flex flex-col gap-6">
        <section className="flex flex-col gap-1.5">
          <h1 className="font-headline text-[28px] font-bold leading-[34px] text-light-on-surface">
            {t('loginScreen.headline')}
          </h1>
          <p className="font-body text-sm text-light-on-surface-variant">
            {t('loginScreen.subtitle')}
          </p>
        </section>

        <section className="flex flex-col gap-4 rounded-[16px] border border-light-outline-variant bg-light-surface-container-lowest p-4">
          <div
            role="tablist"
            aria-label="Sign-in methods"
            className="grid grid-cols-3 gap-1 rounded-[10px] border border-light-outline-variant bg-light-surface-container p-1"
          >
            {(
              [
                { id: 'otp', label: t('loginScreen.tabOtp') },
                { id: 'pin', label: t('loginScreen.tabPin') },
                { id: 'email', label: t('loginScreen.tabEmail') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={method === tab.id}
                onClick={() => setMethod(tab.id)}
                className={cn(
                  'rounded-[6px] px-2 py-2 font-label text-xs font-semibold transition-colors duration-120',
                  method === tab.id
                    ? 'bg-light-surface-container-lowest text-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {method === 'otp' && (
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  {t('loginScreen.mobileLabel')}
                </span>
                <div className="relative flex items-center">
                  <Phone
                    className="pointer-events-none absolute left-3 h-4 w-4 text-light-on-surface-variant"
                    aria-hidden="true"
                  />
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-10 pr-3 font-mono text-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
                  />
                </div>
                <span className="font-body text-xs text-light-on-surface-variant">
                  {t('loginScreen.otpHint')}
                </span>
              </label>
            </div>
          )}

          {method === 'pin' && (
            <div className="flex flex-col gap-3">
              <span className="font-label text-xs font-semibold text-light-on-surface">
                {t('loginScreen.pinLabel')}
              </span>
              <div className="grid grid-cols-4 gap-3">
                {['1', '2', '3', '4'].map((digit, i) => (
                  <input
                    key={i}
                    type="password"
                    inputMode="numeric"
                    maxLength={1}
                    defaultValue={digit}
                    aria-label={`PIN digit ${i + 1}`}
                    className="h-12 rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest text-center font-mono text-xl font-bold text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
                  />
                ))}
              </div>
            </div>
          )}

          {method === 'email' && (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  {t('loginScreen.emailLabel')}
                </span>
                <div className="relative flex items-center">
                  <Mail
                    className="pointer-events-none absolute left-3 h-4 w-4 text-light-on-surface-variant"
                    aria-hidden="true"
                  />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-10 pr-3 text-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
                  />
                </div>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  {t('loginScreen.passwordLabel')}
                </span>
                <div className="relative flex items-center">
                  <Lock
                    className="pointer-events-none absolute left-3 h-4 w-4 text-light-on-surface-variant"
                    aria-hidden="true"
                  />
                  <input
                    type="password"
                    defaultValue="••••••••"
                    className="w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-10 pr-3 text-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
                  />
                </div>
              </label>
            </div>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="inline-flex w-full items-center justify-center rounded-[10px] bg-light-primary px-4 py-3 font-label text-sm font-semibold text-light-on-primary transition-colors duration-120 hover:bg-light-primary-container"
          >
            {t('loginScreen.unlockCta')}
          </button>
        </section>
      </main>

      <footer className="flex items-center justify-center gap-1.5 border-t border-light-outline-variant pt-3 text-light-on-surface-variant">
        <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
        <span className="font-body text-xs">{t('loginScreen.footer')}</span>
      </footer>
    </div>
  );
}
