import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

interface BackButtonProps {
  onClick?: () => void;
  className?: string;
}

export function BackButton({ onClick, className }: BackButtonProps) {
  const { t } = useTranslation();
  const goBack = useAppStore((s) => s.goBack);

  return (
    <button
      type="button"
      onClick={onClick ?? goBack}
      className={cn(
        'group inline-flex w-fit items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 font-label text-xs font-semibold text-light-on-surface-variant transition-all duration-150 hover:bg-light-surface-container-low hover:text-light-on-surface active:scale-[0.96]',
        className,
      )}
    >
      <ArrowLeft
        className="h-4 w-4 transition-transform duration-150 group-hover:-translate-x-0.5"
        aria-hidden="true"
      />
      <span>{t('customer.back')}</span>
    </button>
  );
}
