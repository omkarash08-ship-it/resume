import { useEffect } from 'react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';

interface LoadingScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

export function LoadingScreen({ onComplete, durationMs = 600 }: LoadingScreenProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onComplete();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [onComplete, durationMs]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-dvh w-full flex-col items-center justify-center gap-6 bg-[#0B1020] bg-[radial-gradient(ellipse_at_center,_rgba(99,102,241,0.18),_transparent_60%)] px-6 text-center"
    >
      <m.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="flex flex-col items-center gap-4"
      >
        <div className="relative flex items-center justify-center">
          <img
            src="/icons/khatastock-logo.png"
            alt={t('app.name')}
            className="h-24 w-24 rounded-[22px] shadow-md"
          />
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-2xl font-bold text-light-on-surface">
            {t('app.name')}
          </h1>
          <p className="font-body text-xs text-light-on-surface-variant">
            {t('intro.loadingLedger')}
          </p>
        </div>

        <div className="mt-1 h-1.5 w-44 overflow-hidden rounded-full bg-light-surface-container-high">
          <m.div
            initial={{ x: '-100%' }}
            animate={{ x: '0%' }}
            transition={{ duration: durationMs / 1000, ease: 'easeInOut' }}
            className="h-full w-full rounded-full bg-light-primary"
          />
        </div>
      </m.div>
    </div>
  );
}
