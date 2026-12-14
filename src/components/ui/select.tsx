import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, hasError = false, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          'flex h-10 w-full rounded-xl border bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text-primary)] transition-colors disabled:cursor-not-allowed disabled:opacity-60',
          hasError
            ? 'border-[var(--color-danger)] bg-[var(--color-danger-bg)]'
            : 'border-[var(--color-border)] hover:border-[var(--color-primary)]',
          className
        )}
        {...props}
      >
        {children}
      </select>
    );
  }
);

Select.displayName = 'Select';
