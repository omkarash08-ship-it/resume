import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  Lock,
  Package,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { AnimatedBanner, FINTECH_EASE } from '@/components/motion/MotionPrimitives';
import type { SupportedLocale } from '@/db/schemas';
import { changeAppLanguage } from '@/i18n';
import {
  authenticateBiometricCredential,
  hasConfiguredBiometric,
  isSecureBiometricContext,
  registerBiometricCredential,
} from '@/lib/biometrics';
import {
  hasConfiguredPin,
  isValidSixDigitPin,
  setStoredPin,
  verifyStoredPin,
} from '@/lib/pin';
import { useAppStore } from '@/store/appStore';

const EMPTY_DIGITS = ['', '', '', '', '', ''];

export function IntroScreen() {
  const { t, i18n } = useTranslation();
  const beginEnterMain = useAppStore((s) => s.beginEnterMain);

  const [step, setStep] = useState<'intro' | 'pin'>('intro');
  const [pinConfigured, setPinConfigured] = useState<boolean>(() => hasConfiguredPin());
  const [biometricConfigured, setBiometricConfigured] = useState<boolean>(() =>
    hasConfiguredBiometric(),
  );
  const [enableBiometricOnPin, setEnableBiometricOnPin] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [digits, setDigits] = useState<string[]>(EMPTY_DIGITS);
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const secureBiometricContext = isSecureBiometricContext();

  useEffect(() => {
    if (step === 'pin') {
      setPinConfigured(hasConfiguredPin());
      setBiometricConfigured(hasConfiguredBiometric());
      setEnableBiometricOnPin(false);
      setDigits(EMPTY_DIGITS);
      setError(null);
      setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 40);
    }
  }, [step]);

  const currentLocale = (
    i18n.language === 'hi' || i18n.language === 'kn' ? i18n.language : 'en'
  ) as SupportedLocale;

  function cycleLanguage() {
    const order: SupportedLocale[] = ['en', 'hi', 'kn'];
    const next = order[(order.indexOf(currentLocale) + 1) % order.length] ?? 'en';
    changeAppLanguage(next);
  }

  function handleDigitChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setDigits((prev) => prev.map((d, idx) => (idx === index ? '' : d)));
      setError(null);
      return;
    }

    if (cleaned.length > 1) {
      const nextDigits = [...EMPTY_DIGITS];
      for (let i = 0; i < 6; i += 1) {
        nextDigits[i] = cleaned.charAt(i);
      }
      setDigits(nextDigits);
      setError(null);
      const focusIdx = Math.min(cleaned.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => prev.map((d, idx) => (idx === index ? cleaned : d)));
    setError(null);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  async function tryRegisterBiometric() {
    if (!secureBiometricContext) return;
    setBiometricBusy(true);
    try {
      await registerBiometricCredential();
      setBiometricConfigured(true);
    } catch {
      // PIN already verified/saved; user can retry in Settings anytime
    } finally {
      setBiometricBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const pin = digits.join('');
    if (!isValidSixDigitPin(pin)) {
      setError(t('intro.incompletePin'));
      return;
    }

    if (!pinConfigured) {
      setStoredPin(pin);
      if (enableBiometricOnPin) {
        await tryRegisterBiometric();
      }
      beginEnterMain();
      return;
    }

    if (verifyStoredPin(pin)) {
      if (enableBiometricOnPin && !biometricConfigured) {
        await tryRegisterBiometric();
      }
      beginEnterMain();
      return;
    }

    setError(t('intro.wrongPin'));
    setDigits(EMPTY_DIGITS);
    inputRefs.current[0]?.focus();
  }

  async function handleFingerprintUnlock() {
    if (!secureBiometricContext) {
      setError(t('intro.fingerprintInsecureHint'));
      return;
    }
    if (!biometricConfigured) {
      setError(t('intro.fingerprintNotSetHint'));
      return;
    }

    setError(null);
    setBiometricBusy(true);
    try {
      const ok = await authenticateBiometricCredential();
      if (ok) {
        beginEnterMain();
        return;
      }
      setError(t('intro.fingerprintFailed'));
    } catch {
      setError(t('intro.fingerprintFailed'));
    } finally {
      setBiometricBusy(false);
    }
  }

  return (
    <div className="min-h-dvh w-full bg-[#0B1020] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_55%),_radial-gradient(ellipse_at_bottom_right,_rgba(139,92,246,0.12),_transparent_50%)] px-4 py-6">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-md flex-col justify-between gap-6">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <img
            src="/icons/khatastock-logo.png"
            alt={t('app.name')}
            className="h-10 w-10 rounded-[10px]"
          />
          <div>
            <p className="font-headline text-lg font-bold text-light-on-surface">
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
          className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1 font-label text-xs font-semibold text-light-on-surface transition-colors hover:bg-light-surface-container-low"
        >
          <Globe className="h-3.5 w-3.5 text-light-primary" aria-hidden="true" />
          <span>{t(`languages.${currentLocale}`)}</span>
        </button>
      </header>

      {step === 'intro' ? (
        <main className="flex flex-1 flex-col justify-center gap-6">
          <section className="flex flex-col gap-2">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-light-secondary-container px-3 py-1 font-label text-[11px] font-semibold text-light-on-secondary-container">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('intro.badge')}</span>
            </span>
            <h1 className="font-headline text-[28px] font-bold leading-[34px] tracking-[-0.25px] text-light-on-surface">
              {t('intro.title')}
            </h1>
            <p className="font-body text-sm leading-relaxed text-light-on-surface-variant">
              {t('intro.subtitle')}
            </p>
          </section>

          <section className="flex flex-col gap-3 rounded-[16px] border border-light-outline-variant bg-light-surface-container-lowest p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-light-surface-variant text-light-primary">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-title text-sm font-semibold text-light-on-surface">
                  {t('intro.feature1Title')}
                </h2>
                <p className="font-body text-xs text-light-on-surface-variant">
                  {t('intro.feature1Desc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 border-t border-light-outline-variant pt-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-warning-container text-on-warning-container">
                <Package className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-title text-sm font-semibold text-light-on-surface">
                  {t('intro.feature2Title')}
                </h2>
                <p className="font-body text-xs text-light-on-surface-variant">
                  {t('intro.feature2Desc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 border-t border-light-outline-variant pt-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-success-container text-on-success-container">
                <Lock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-title text-sm font-semibold text-light-on-surface">
                  {t('intro.feature3Title')}
                </h2>
                <p className="font-body text-xs text-light-on-surface-variant">
                  {t('intro.feature3Desc')}
                </p>
              </div>
            </div>
          </section>

          <m.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => setStep('pin')}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-4 py-3.5 font-label text-sm font-semibold text-white shadow-md shadow-[#6366F1]/25 transition-all duration-150 hover:from-[#5558E6] hover:to-[#7C4DEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:ring-offset-2"
          >
            <span>{t('intro.next')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </m.button>
        </main>
      ) : (
        <m.main
          key="intro-pin-step"
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.2, ease: FINTECH_EASE }}
          className="flex flex-1 flex-col justify-center gap-6"
        >
          <div>
            <button
              type="button"
              onClick={() => setStep('intro')}
              className="inline-flex items-center gap-1.5 rounded-[10px] px-2 py-1 font-label text-xs font-semibold text-light-on-surface-variant transition-colors hover:bg-light-surface-container-low hover:text-light-on-surface"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t('intro.back')}</span>
            </button>
          </div>

          <section className="flex flex-col gap-5 rounded-[16px] border border-light-outline-variant bg-light-surface-container-lowest p-5">
            <div className="flex flex-col gap-1.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-light-surface-variant text-light-primary">
                <Fingerprint className="h-5 w-5" aria-hidden="true" />
              </div>
              <h1 className="mt-1 font-headline text-2xl font-bold text-light-on-surface">
                {pinConfigured ? t('intro.unlockTitle') : t('intro.setupTitle')}
              </h1>
              <p className="font-body text-xs leading-relaxed text-light-on-surface-variant">
                {pinConfigured ? t('intro.unlockSubtitle') : t('intro.setupSubtitle')}
              </p>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-label text-xs font-semibold text-light-primary hover:underline"
                >
                  {showPin ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('intro.hidePin')}</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('intro.showPin')}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-6 gap-2">
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      inputRefs.current[index] = el;
                    }}
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={digit}
                    aria-label={`PIN digit ${index + 1}`}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(index, e)}
                    className="h-12 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest text-center font-mono text-lg font-bold text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
                  />
                ))}
              </div>

              {(!pinConfigured || !biometricConfigured) && (
                <label className="flex items-center gap-2.5 rounded-[10px] border border-light-outline-variant bg-light-surface-container-low px-3 py-2.5 text-xs font-medium text-light-on-surface">
                  <input
                    type="checkbox"
                    disabled={!secureBiometricContext}
                    checked={enableBiometricOnPin}
                    onChange={(e) => setEnableBiometricOnPin(e.target.checked)}
                    className="h-4 w-4 rounded border-light-outline-variant text-light-primary focus:ring-light-primary disabled:opacity-50"
                  />
                  <Fingerprint className="h-4 w-4 shrink-0 text-light-primary" aria-hidden="true" />
                  <span className={!secureBiometricContext ? 'opacity-60' : undefined}>
                    {pinConfigured
                      ? t('intro.enableFingerprintAfterPin')
                      : t('intro.enableFingerprintOnSetup')}
                  </span>
                </label>
              )}

              <AnimatePresence>
                {error && (
                  <AnimatedBanner
                    key="intro-pin-error"
                    role="alert"
                    className="rounded-[10px] bg-light-error-container px-3 py-2 font-label text-xs font-semibold text-light-on-error-container"
                  >
                    {error}
                  </AnimatedBanner>
                )}
              </AnimatePresence>

              <button
                type="submit"
                disabled={biometricBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-4 py-3 font-label text-sm font-semibold text-white shadow-md shadow-[#6366F1]/25 transition-all duration-150 hover:from-[#5558E6] hover:to-[#7C4DEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:ring-offset-2 disabled:opacity-50"
              >
                <span>{pinConfigured ? t('intro.unlockCta') : t('intro.setupCta')}</span>
              </button>
            </form>

            {pinConfigured && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-light-outline-variant" />
                  <span className="font-label text-[11px] font-semibold uppercase text-light-on-surface-variant">
                    {t('intro.orDivider')}
                  </span>
                  <div className="h-px flex-1 bg-light-outline-variant" />
                </div>

                <button
                  type="button"
                  disabled={biometricBusy}
                  onClick={() => void handleFingerprintUnlock()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] border border-light-primary bg-light-surface-variant px-4 py-3 font-label text-sm font-semibold text-light-primary transition-colors duration-120 hover:opacity-90 disabled:opacity-50"
                >
                  <Fingerprint className="h-5 w-5" aria-hidden="true" />
                  <span>
                    {biometricBusy
                      ? t('intro.verifyingFingerprint')
                      : t('intro.unlockFingerprint')}
                  </span>
                </button>

                {!secureBiometricContext ? (
                  <p className="text-center font-body text-[11px] text-light-on-surface-variant">
                    {t('intro.fingerprintInsecureHint')}
                  </p>
                ) : !biometricConfigured ? (
                  <p className="text-center font-body text-[11px] text-light-on-surface-variant">
                    {t('intro.fingerprintNotSetHint')}
                  </p>
                ) : null}
              </div>
            )}
          </section>
        </m.main>
      )}

      <footer className="flex items-center justify-center gap-1.5 border-t border-light-outline-variant pt-3 text-light-on-surface-variant">
        <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
        <span className="font-body text-xs">{t('loginScreen.footer')}</span>
      </footer>
      </div>
    </div>
  );
}
