import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', hasError = false, ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        aria-invalid={hasError || undefined}
        className={cn(
          'flex h-10 w-full rounded-xl border bg-[var(--color-surface)] px-3.5 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] transition-colors disabled:cursor-not-allowed disabled:opacity-60',
          hasError
            ? 'border-[var(--color-danger)] bg-[var(--color-danger-bg)]'
            : 'border-[var(--color-border)] hover:border-[var(--color-primary)]',
          className
        )}
        {...props}
      />
    );
  }
);

Input.displayName = 'Input';
