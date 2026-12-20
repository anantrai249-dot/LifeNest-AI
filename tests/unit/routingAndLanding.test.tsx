import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session, User } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveMemberProvider } from '@/context/ActiveMemberContext';
import { QueryProvider } from '@/context/QueryProvider';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContextValue';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { AppRoutes } from '@/routes/AppRouter';
import { resetSupabaseClientForTests } from '@/services/supabase';

function renderWithAuthProvider(initialEntry: string) {
  return render(
    <QueryProvider>
      <AuthProvider>
        <ActiveMemberProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <AppRoutes />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthProvider>
    </QueryProvider>
  );
}

function renderWithMockAuth(initialEntry: string, value: AuthContextValue) {
  return render(
    <QueryProvider>
      <AuthContext.Provider value={value}>
        <ActiveMemberProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <AppRoutes />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthContext.Provider>
    </QueryProvider>
  );
}

function createMockAuthValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  const mockUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'caregiver@example.com',
    user_metadata: { full_name: 'Caregiver User' },
  } as unknown as User;

  const mockSession = {
    access_token: 'synthetic-access-token',
    user: mockUser,
  } as Session;

  return {
    session: mockSession,
    user: mockUser,
    isLoading: false,
    isConfigured: true,
    signOut: vi.fn(async () => {}),
    refreshSession: vi.fn(async () => {}),
    ...overrides,
  };
}

describe('LifeNest AI Phase 4 routing, interface, and navigation', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    resetSupabaseClientForTests();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetSupabaseClientForTests();
  });

  it('renders the landing page with purpose, modules, and safe status banner', () => {
    renderWithAuthProvider('/');

    expect(
      screen.getByRole('heading', {
        name: /Your family's health records and medicine schedules/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create Account/i })).toBeInTheDocument();
    expect(screen.getByText(/Platform Modules/i)).toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected routes to /login', () => {
    renderWithAuthProvider('/dashboard');

    expect(screen.getByRole('heading', { name: /Sign in to LifeNest AI/i })).toBeInTheDocument();
  });

  it('renders the dashboard shell with active member switching and user display', async () => {
    const user = userEvent.setup();
    renderWithMockAuth('/dashboard', createMockAuthValue());

    expect(screen.getByRole('heading', { name: /Welcome to LifeNest/i })).toBeInTheDocument();
    expect(screen.getByText(/Today's Tablets/i)).toBeInTheDocument();
    expect(screen.getByText(/Filter: All Family Members/i)).toBeInTheDocument();
    expect(screen.getAllByText('Caregiver User').length).toBeGreaterThanOrEqual(1);

    const select = screen.getByLabelText(/Active Profile Filter/i);
    await user.selectOptions(select, 'self');
    expect(screen.getByText(/Filter: Personal Profile \(Self\)/i)).toBeInTheDocument();
  });

  it('navigates from Dashboard assistant prompt bar to /assistant with drafted query', async () => {
    const user = userEvent.setup();
    renderWithMockAuth('/dashboard', createMockAuthValue());

    const input = screen.getByLabelText('Ask LifeNest AI');
    await user.type(input, 'When is my next checkup?');
    await user.click(screen.getByRole('button', { name: /Continue to Assistant/i }));

    expect(
      await screen.findByRole('heading', { name: 'AI Assistant', level: 1 }, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Drafted question from Dashboard/i, {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('When is my next checkup?')).toBeInTheDocument();
  });

  it('renders auth pages cleanly when Supabase config is absent', async () => {
    renderWithAuthProvider('/register');

    expect(
      await screen.findByRole('heading', { name: /Create your LifeNest AI account/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Account/i })).toBeDisabled();
  });

  it('renders account settings and prototype limits when authenticated', async () => {
    renderWithMockAuth('/settings', createMockAuthValue({ isConfigured: false }));

    expect(
      await screen.findByRole('heading', { name: /Account & Security Settings/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Configured Prototype Resource Limits/i)).toBeInTheDocument();
    expect(screen.getByText('5.0 MB')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete My Account/i })).toBeInTheDocument();
  });

  it('renders a clean 404 page for unknown routes', async () => {
    renderWithAuthProvider('/unknown-route');

    expect(await screen.findByRole('heading', { name: /Page not found/i })).toBeInTheDocument();
  });
});
