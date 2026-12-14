import { HeartHandshake } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  to?: string;
  compact?: boolean;
  className?: string;
}

export function BrandLogo({ to = '/', compact = false, className }: BrandLogoProps) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex items-center gap-2.5 rounded-xl font-semibold tracking-tight text-[var(--color-text-primary)] no-underline',
        className
      )}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--color-secondary)] text-[var(--color-primary-strong)] border border-[#cde6d7]">
        <HeartHandshake className="h-5 w-5" aria-hidden="true" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-base font-semibold text-[var(--color-text-primary)]">
            LifeNest AI
          </span>
          <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
            Family Health Organizer
          </span>
        </span>
      )}
    </Link>
  );
}
