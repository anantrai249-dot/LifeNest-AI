import { useEffect, useState } from 'react';
import { LogOut, Menu, Users, WifiOff, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ConfigStatusBanner } from '@/components/common/ConfigStatusBanner';
import { SkipLink } from '@/components/common/SkipLink';
import { NavIcon } from '@/components/layout/NavIcons';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { APP_CONFIG } from '@/config/appConfig';
import { useActiveMember } from '@/context/useActiveMember';
import { useAuth } from '@/features/auth/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { cn } from '@/lib/utils';
import { APP_NAVIGATION_ITEMS } from '@/routes/routeConfig';

const MOBILE_QUICK_PATHS = new Set([
  '/dashboard',
  '/documents',
  '/medicines',
  '/reminders',
  '/assistant',
]);

function getUserInitials(email: string | undefined, fullName: unknown): string {
  if (typeof fullName === 'string' && fullName.trim().length > 0) {
    const parts = fullName.trim().split(/\s+/);
    return parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }
  if (email && email.length > 0) {
    return email[0].toUpperCase();
  }
  return 'U';
}

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { selectedMemberId, memberOptions, setSelectedMemberId } = useActiveMember();
  const isOnline = useOnlineStatus();

  const currentNav = APP_NAVIGATION_ITEMS.find((item) => item.path === location.pathname);
  const mobileQuickItems = APP_NAVIGATION_ITEMS.filter((item) =>
    MOBILE_QUICK_PATHS.has(item.path)
  );

  const displayName =
    typeof user?.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : user?.email ?? 'Account User';
  const initials = getUserInitials(user?.email, user?.user_metadata?.full_name);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
      {APP_NAVIGATION_ITEMS.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors no-underline',
              isActive
                ? 'border border-[#c6e5d2] bg-[var(--color-secondary)] text-[var(--color-primary-strong)]'
                : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-background)] hover:text-[var(--color-text-primary)]'
            )
          }
        >
          <span className="flex items-center gap-2.5">
            <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </span>
          <span className="text-[11px] font-normal opacity-75">{item.phaseLabel}</span>
        </NavLink>
      ))}
    </nav>
  );

  const renderMemberSwitcher = (idSuffix: string) => (
    <div className="space-y-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3">
      <Label
        htmlFor={`active-member-select-${idSuffix}`}
        className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-secondary)]"
      >
        <Users className="h-3.5 w-3.5 text-[var(--color-primary-strong)]" aria-hidden="true" />
        <span>Active Profile Filter</span>
      </Label>
      <Select
        id={`active-member-select-${idSuffix}`}
        value={selectedMemberId}
        onChange={(e) => setSelectedMemberId(e.target.value)}
        className="h-9 bg-[var(--color-surface)] text-xs"
      >
        {memberOptions.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </Select>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--color-background)] text-[var(--color-text-primary)]">
      <SkipLink />

      {/* Desktop Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-[var(--color-border)] bg-[var(--color-surface)] lg:flex lg:flex-col">
        <div className="flex h-16 items-center border-b border-[var(--color-border)] px-5">
          <BrandLogo to="/" />
        </div>
        <div className="border-b border-[var(--color-border)] p-3">
          {renderMemberSwitcher('desktop')}
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">{renderNavLinks()}</div>
        <div className="border-t border-[var(--color-border)] p-4">
          <Link
            to="/settings"
            className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-2.5 text-left transition-colors hover:border-[var(--color-primary)] no-underline"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-secondary)] text-xs font-semibold text-[var(--color-primary-strong)]">
              {initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-[var(--color-text-primary)]">
                {displayName}
              </span>
              <span className="block truncate text-[11px] text-[var(--color-text-secondary)]">
                {user?.email ?? 'Account Settings'}
              </span>
            </span>
          </Link>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[#293b35]/30 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-50 flex w-76 max-w-[85vw] flex-col border-r border-[var(--color-border)] bg-[var(--color-surface)] shadow-lg">
            <div className="flex h-16 items-center justify-between border-b border-[var(--color-border)] px-4">
              <BrandLogo to="/" />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="border-b border-[var(--color-border)] p-3">
              {renderMemberSwitcher('mobile')}
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              {renderNavLinks(() => setMobileMenuOpen(false))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <span className="truncate text-sm font-semibold text-[var(--color-text-primary)]">
              {currentNav?.label ?? 'Workspace'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/settings"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-primary)] no-underline"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-secondary)] text-[11px] font-semibold text-[var(--color-primary-strong)]">
                {initials}
              </span>
              <span className="hidden max-w-36 truncate sm:inline">{displayName}</span>
            </Link>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          <ConfigStatusBanner compact />
          {!isOnline && (
            <Alert variant="warning">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                You appear to be offline. Cached views remain readable, while saving changes and AI
                requests require an internet connection.
              </span>
            </Alert>
          )}
          <Outlet />
        </main>

        <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4 text-xs text-[var(--color-text-secondary)] sm:px-6">
          <p className="mx-auto max-w-5xl">{APP_CONFIG.disclaimer}</p>
        </footer>
      </div>

      {/* Mobile Bottom Quick Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-[var(--color-border)] bg-[var(--color-surface)] lg:hidden"
      >
        {mobileQuickItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium no-underline',
                isActive
                  ? 'text-[var(--color-primary-strong)]'
                  : 'text-[var(--color-text-secondary)]'
              )
            }
          >
            <NavIcon name={item.icon} className="h-4 w-4" />
            <span className="truncate">{item.label.split(' ')[0]}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
