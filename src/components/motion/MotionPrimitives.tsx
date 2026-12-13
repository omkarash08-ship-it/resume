import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import { cn } from '@/lib/utils';

export const FINTECH_EASE = [0.22, 1, 0.36, 1] as const;

export const PAGE_TRANSITION = {
  duration: 0.2,
  ease: FINTECH_EASE,
} as const;

export const FAST_SPRING = {
  type: 'spring',
  stiffness: 460,
  damping: 32,
  mass: 0.8,
} as const;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface PageTransitionProps {
  children: ReactNode;
  className?: string;
}

export function PageTransition({ children, className }: PageTransitionProps) {
  return (
    <m.div
      initial={{ opacity: 0, y: 8, scale: 0.994 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.994 }}
      transition={PAGE_TRANSITION}
      className={className}
    >
      {children}
    </m.div>
  );
}

interface StaggerSectionProps {
  children: ReactNode;
  className?: string;
  delay?: number;
}

export function StaggerSection({ children, className, delay = 0 }: StaggerSectionProps) {
  return (
    <m.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay, ease: FINTECH_EASE }}
      className={className}
    >
      {children}
    </m.div>
  );
}

interface StaggerItemProps {
  children: ReactNode;
  index?: number;
  className?: string;
}

export function StaggerItem({ children, index = 0, className }: StaggerItemProps) {
  const cappedDelay = Math.min(index, 10) * 0.03;
  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4, scale: 0.98 }}
      transition={{ duration: 0.18, delay: cappedDelay, ease: FINTECH_EASE }}
      className={className}
    >
      {children}
    </m.div>
  );
}

interface AnimatedBannerProps {
  children: ReactNode;
  className?: string;
  role?: 'alert' | 'status';
}

export function AnimatedBanner({ children, className, role }: AnimatedBannerProps) {
  return (
    <m.div
      role={role}
      initial={{ opacity: 0, y: -6, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.985 }}
      transition={{ duration: 0.18, ease: FINTECH_EASE }}
      className={className}
    >
      {children}
    </m.div>
  );
}

interface AnimatedNumberProps {
  value: number;
  format: (val: number) => string;
  durationMs?: number;
  className?: string;
}

export function AnimatedNumber({
  value,
  format,
  durationMs = 280,
  className,
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState<number>(() =>
    prefersReducedMotion() ? value : 0,
  );
  const currentRef = useRef<number>(prefersReducedMotion() ? value : 0);

  useEffect(() => {
    if (prefersReducedMotion() || durationMs <= 0) {
      currentRef.current = value;
      setDisplayValue(value);
      return;
    }

    const from = currentRef.current;
    if (from === value) {
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (value - from) * eased);
      currentRef.current = next;
      setDisplayValue(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        currentRef.current = value;
        setDisplayValue(value);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return <span className={cn('tabular-nums', className)}>{format(displayValue)}</span>;
}

interface PulsePopProps {
  triggerKey: string | number;
  children: ReactNode;
  className?: string;
}

export function PulsePop({ triggerKey, children, className }: PulsePopProps) {
  return (
    <m.div
      key={triggerKey}
      initial={{ scale: 0.96, opacity: 0.85 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.2, ease: FINTECH_EASE }}
      className={className}
    >
      {children}
    </m.div>
  );
}
