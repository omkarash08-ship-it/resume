import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-[11px] font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-light-surface-variant text-light-primary',
        secondary: 'bg-light-surface-container text-light-on-surface-variant',
        destructive: 'bg-light-error-container text-light-on-error-container',
        amber: 'bg-warning-container text-on-warning-container',
        emerald: 'bg-success-container text-on-success-container',
        outline: 'border border-light-outline-variant text-light-on-surface-variant',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
