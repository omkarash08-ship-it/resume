import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[12px] font-label text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1020] disabled:pointer-events-none disabled:opacity-50 hover:-translate-y-[0.5px] active:translate-y-0 active:scale-[0.97]',
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-sm shadow-[#6366F1]/25 hover:from-[#5558E6] hover:to-[#7C4DEF] hover:shadow-md hover:shadow-[#6366F1]/30',
        destructive: 'bg-[#EF4444] text-white hover:bg-[#DC2626] shadow-xs',
        outline:
          'border border-[#293548] bg-[#182338] text-[#F8FAFC] hover:border-[#6366F1]/60 hover:bg-[#1E293B]',
        secondary:
          'bg-[#131C31] border border-[#293548] text-[#F8FAFC] hover:bg-[#1E293B]',
        ghost: 'text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F8FAFC]',
        amber: 'bg-light-error-container border border-[#EF4444]/30 text-light-on-error-container hover:bg-[#EF4444]/25',
        emerald: 'bg-success-container border border-[#22C55E]/30 text-on-success-container hover:bg-[#22C55E]/25',
      },
      size: {
        default: 'h-11 px-4 py-2',
        sm: 'h-9 rounded-[10px] px-3 text-xs',
        lg: 'h-12 rounded-[12px] px-5 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
