import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm leading-relaxed',
  {
    variants: {
      variant: {
        info: 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)]',
        success:
          'border-[#c6e5d2] bg-[var(--color-secondary)] text-[var(--color-success-text)]',
        warning:
          'border-[#f1d1b7] bg-[var(--color-accent)] text-[var(--color-accent-foreground)]',
        danger:
          'border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] text-[var(--color-danger)]',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  }
);

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {}

export function Alert({ className, variant, ...props }: AlertProps) {
  return <div role="status" className={cn(alertVariants({ variant }), className)} {...props} />;
}
