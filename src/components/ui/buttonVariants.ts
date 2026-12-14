import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer no-underline',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--color-primary-strong)] text-white hover:bg-[var(--color-primary-hover)] shadow-[var(--shadow-soft)]',
        secondary:
          'bg-[var(--color-secondary)] text-[var(--color-text-primary)] hover:bg-[#d3ebdd] border border-[var(--color-border)]',
        outline:
          'border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:bg-[var(--color-secondary)]',
        ghost: 'text-[var(--color-text-primary)] hover:bg-[var(--color-secondary)]',
        accent:
          'bg-[var(--color-accent)] text-[var(--color-accent-foreground)] hover:bg-[#f8dcc6] border border-[#f2d2b8]',
        destructive: 'bg-[var(--color-danger)] text-white hover:bg-[#991b1b]',
      },
      size: {
        sm: 'h-9 px-3.5 text-sm',
        md: 'h-10 px-4 py-2 text-sm',
        lg: 'h-11 px-6 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);
