import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useEnvStatus } from '@/hooks/useEnvStatus';
import { cn } from '@/lib/utils';

interface ConfigStatusBannerProps {
  compact?: boolean;
  className?: string;
}

/**
 * Displays whether public client environment variables are configured without
 * printing or exposing any actual key values.
 */
export function ConfigStatusBanner({ compact = false, className }: ConfigStatusBannerProps) {
  const status = useEnvStatus();

  if (status.isSupabaseConfigured && compact) {
    return null;
  }

  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm',
        status.isSupabaseConfigured
          ? 'border-[#c6e5d2] bg-[var(--color-secondary)] text-[var(--color-success-text)]'
          : 'border-[#f1d1b7] bg-[var(--color-accent)] text-[var(--color-accent-foreground)]',
        className
      )}
    >
      {status.isSupabaseConfigured ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <div className="space-y-1">
        <p className="font-medium">
          {status.isSupabaseConfigured
            ? 'Public Supabase client environment configured.'
            : 'Running in offline Phase 1 foundation mode (Supabase public keys not yet set in .env.local).'}
        </p>
        {!compact && !status.isSupabaseConfigured && (
          <p className="text-xs leading-relaxed opacity-90">
            Missing variables: {status.missingKeys.join(', ')}. The application shell and design
            system remain fully accessible while backend features are built in later phases.
          </p>
        )}
      </div>
    </div>
  );
}
