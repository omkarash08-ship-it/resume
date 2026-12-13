import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      className={cn(
        'flex h-11 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 text-sm text-light-on-surface transition-all duration-150 placeholder:text-light-on-surface-variant focus-visible:border-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/25 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Input.displayName = 'Input';
