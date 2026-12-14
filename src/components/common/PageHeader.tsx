import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';

interface PageHeaderProps {
  title: string;
  description: string;
  badgeText?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, badgeText, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            {title}
          </h1>
          {badgeText && <Badge variant="mint">{badgeText}</Badge>}
        </div>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-text-secondary)]">
          {description}
        </p>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
