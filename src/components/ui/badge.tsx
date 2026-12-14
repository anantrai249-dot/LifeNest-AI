import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium',
  {
    variants: {
      variant: {
        mint: 'border-[#c6e5d2] bg-[var(--color-secondary)] text-[var(--color-success-text)]',
        peach: 'border-[#f1d1b7] bg-[var(--color-accent)] text-[var(--color-accent-foreground)]',
        neutral: 'border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-text-secondary)]',
        danger: 'border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] text-[var(--color-danger)]',
      },
    },
    defaultVariants: {
      variant: 'mint',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
