import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { SkipLink } from '@/components/common/SkipLink';
import { Button } from '@/components/ui/button';
import { buttonVariants } from '@/components/ui/buttonVariants';
import { APP_CONFIG } from '@/config/appConfig';
import { useAuth } from '@/features/auth/useAuth';

interface PublicLayoutProps {
  children: ReactNode;
}

export function PublicLayout({ children }: PublicLayoutProps) {
  const { session, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-background)] text-[var(--color-text-primary)]">
      <SkipLink />

      <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <BrandLogo to="/" />

          <nav aria-label="Public navigation" className="flex items-center gap-2 sm:gap-3">
            {session ? (
              <>
                <Link to="/dashboard" className={buttonVariants({ variant: 'primary', size: 'sm' })}>
                  Dashboard
                </Link>
                <Button variant="outline" size="sm" onClick={handleSignOut}>
                  Sign Out
                </Button>
              </>
            ) : (
              <>
                <Link to="/login" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className={buttonVariants({
                    variant: 'primary',
                    size: 'sm',
                    className: 'hidden sm:inline-flex',
                  })}
                >
                  Get Started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-xs text-[var(--color-text-secondary)] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="space-y-1">
            <p className="font-medium text-[var(--color-text-primary)]">
              {APP_CONFIG.name} — {APP_CONFIG.tagline}
            </p>
            <p className="max-w-2xl leading-relaxed">{APP_CONFIG.disclaimer}</p>
          </div>
          <p className="shrink-0 font-medium text-[var(--color-text-secondary)]">
            LifeNest AI · Family Health Organizer
          </p>
        </div>
      </footer>
    </div>
  );
}
