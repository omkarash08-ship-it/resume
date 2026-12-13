import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-[11px] font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-[#6366F1]/18 text-[#A5B4FC] border border-[#6366F1]/30',
        secondary: 'bg-[#131C31] text-[#94A3B8] border border-[#293548]',
        destructive: 'bg-light-error-container text-light-on-error-container border border-[#EF4444]/30',
        amber: 'bg-warning-container text-on-warning-container border border-[#F59E0B]/30',
        emerald: 'bg-success-container text-on-success-container border border-[#22C55E]/30',
        outline: 'border border-[#293548] text-[#94A3B8]',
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
