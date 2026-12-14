import fs from 'node:fs';
import path from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  forgotPasswordSchema,
  loginSchema,
  mfaCodeSchema,
  registerSchema,
  resetPasswordSchema,
} from '@/features/auth/authSchemas';
import { useAuth } from '@/features/auth/useAuth';
import { validateWithSchema } from '@/lib/validation';
import { LoginPage } from '@/pages/LoginPage';
import * as supabaseService from '@/services/supabase';

describe('Phase 3 auth validation schemas', () => {
  it('enforces strong password and matching confirmation on registration', () => {
    const mismatch = validateWithSchema(registerSchema, {
      fullName: 'Alex Sharma',
      email: 'alex@example.com',
      password: 'Password123',
      confirmPassword: 'Password999',
    });
    expect(mismatch.success).toBe(false);

    const weak = validateWithSchema(registerSchema, {
      fullName: 'Alex Sharma',
      email: 'alex@example.com',
      password: 'short',
      confirmPassword: 'short',
    });
    expect(weak.success).toBe(false);

    const valid = validateWithSchema(registerSchema, {
      fullName: 'Alex Sharma',
      email: 'alex@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    expect(valid.success).toBe(true);
  });

  it('validates login, password reset, and 6-digit MFA codes', () => {
    expect(
      validateWithSchema(loginSchema, { email: 'user@example.com', password: 'Password1' }).success
    ).toBe(true);
    expect(validateWithSchema(forgotPasswordSchema, { email: 'bad-email' }).success).toBe(false);
    expect(
      validateWithSchema(resetPasswordSchema, {
        password: 'NewPassword1',
        confirmPassword: 'NewPassword1',
      }).success
    ).toBe(true);
    expect(validateWithSchema(mfaCodeSchema, { code: '123456' }).success).toBe(true);
    expect(validateWithSchema(mfaCodeSchema, { code: '12ab' }).success).toBe(false);
  });
});

describe('Phase 3 session isolation & query cache clearing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clears TanStack Query cache when switching accounts or signing out', async () => {
    let authListener: ((event: AuthChangeEvent, session: Session | null) => void) | undefined;

    const accountASession = {
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com' },
    } as Session;
    const accountBSession = {
      user: { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com' },
    } as Session;

    const fakeClient = {
      auth: {
        getSession: vi.fn(async () => ({ data: { session: accountASession }, error: null })),
        onAuthStateChange: vi.fn((cb: (event: AuthChangeEvent, session: Session | null) => void) => {
          authListener = cb;
          return { data: { subscription: { unsubscribe: vi.fn() } } };
        }),
        signOut: vi.fn(async () => ({ error: null })),
      },
    };

    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue(
      fakeClient as unknown as ReturnType<typeof supabaseService.getSupabaseClient>
    );

    const queryClient = new QueryClient();
    queryClient.setQueryData(['private-records'], ['Account A sensitive record']);
    const clearSpy = vi.spyOn(queryClient, 'clear');

    function Consumer() {
      const { user } = useAuth();
      return <span data-testid="active-user">{user?.email ?? 'signed-out'}</span>;
    }

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Consumer />
        </AuthProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-user')).toHaveTextContent('a@example.com');
    });

    // Switch directly to Account B
    act(() => {
      authListener?.('SIGNED_IN', accountBSession);
    });

    await waitFor(() => {
      expect(screen.getByTestId('active-user')).toHaveTextContent('b@example.com');
    });
    expect(clearSpy).toHaveBeenCalled();
    expect(queryClient.getQueryData(['private-records'])).toBeUndefined();

    // Sign out
    queryClient.setQueryData(['private-records'], ['Account B record']);
    act(() => {
      authListener?.('SIGNED_OUT', null);
    });

    await waitFor(() => {
      expect(screen.getByTestId('active-user')).toHaveTextContent('signed-out');
    });
    expect(queryClient.getQueryData(['private-records'])).toBeUndefined();
  });

  it('validates login form inputs client-side before calling Supabase', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue({
      auth: {
        getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
        onAuthStateChange: vi.fn(() => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        })),
        signInWithPassword: vi.fn(),
      },
    } as unknown as ReturnType<typeof supabaseService.getSupabaseClient>);

    const user = userEvent.setup();

    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <MemoryRouter>
            <LoginPage />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

    const submitButton = (await screen.findAllByRole('button', { name: 'Sign In' })).find(
      (btn) => btn.getAttribute('type') === 'submit'
    );
    expect(submitButton).toBeDefined();
    await waitFor(() => expect(submitButton).not.toBeDisabled());

    await user.click(submitButton!);
    expect(await screen.findByText(/Email address is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/Password is required/i)).toBeInTheDocument();
  });
});

describe('Phase 3 delete-account Edge Function security checks', () => {
  it('verifies authenticated session, explicit DELETE confirmation, and storage cleanup', () => {
    const fnSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/delete-account/index.ts'),
      'utf8'
    );

    expect(fnSource).toContain('requireAuthenticatedUser(req)');
    expect(fnSource).toContain("body.confirm !== 'DELETE'");
    expect(fnSource).toContain('auth.admin.deleteUser(userId)');
    expect(fnSource).toContain("from(DOCUMENT_BUCKET)");
    expect(fnSource).not.toMatch(/body\.user_id/i);
  });
});
