import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ConfigStatusBanner } from '@/components/common/ConfigStatusBanner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  loginSchema,
  mfaCodeSchema,
  type LoginFormValues,
  type MfaCodeFormValues,
} from '@/features/auth/authSchemas';
import {
  signInWithGoogle,
  signInWithPassword,
  verifyMfaLogin,
} from '@/features/auth/authService';
import { useAuth } from '@/features/auth/useAuth';

function getSafeRedirectTarget(state: unknown): string {
  if (
    state &&
    typeof state === 'object' &&
    'from' in state &&
    typeof state.from === 'string' &&
    state.from.startsWith('/') &&
    !state.from.startsWith('//')
  ) {
    return state.from;
  }
  return '/dashboard';
}

export function LoginPage() {
  const { isConfigured, refreshSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = getSafeRedirectTarget(location.state);

  const [serverError, setServerError] = useState<string | null>(null);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [googlePending, setGooglePending] = useState(false);

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const mfaForm = useForm<MfaCodeFormValues>({
    resolver: zodResolver(mfaCodeSchema),
    defaultValues: { code: '' },
  });

  const handlePasswordSubmit = loginForm.handleSubmit(async (values) => {
    setServerError(null);
    const result = await signInWithPassword(values);
    if (result.error) {
      setServerError(result.error);
      return;
    }

    if (result.data?.requiresMfa && result.data.mfaFactorId) {
      setMfaFactorId(result.data.mfaFactorId);
      return;
    }

    await refreshSession();
    navigate(redirectTo, { replace: true });
  });

  const handleMfaSubmit = mfaForm.handleSubmit(async (values) => {
    if (!mfaFactorId) return;
    setServerError(null);
    const result = await verifyMfaLogin({ factorId: mfaFactorId, code: values.code });
    if (result.error) {
      setServerError(result.error);
      return;
    }

    await refreshSession();
    navigate(redirectTo, { replace: true });
  });

  const handleGoogleSignIn = async () => {
    setServerError(null);
    setGooglePending(true);
    const result = await signInWithGoogle();
    if (result.error) {
      setServerError(result.error);
      setGooglePending(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col gap-5 px-4 py-12 sm:px-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-primary-strong)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Landing Page</span>
        </Link>

        <ConfigStatusBanner />

        <Card>
          <CardHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-secondary)] text-[var(--color-primary-strong)]">
              {mfaFactorId ? (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Lock className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <CardTitle>
              {mfaFactorId ? 'Two-Factor Verification' : 'Sign in to LifeNest AI'}
            </CardTitle>
            <CardDescription>
              {mfaFactorId
                ? 'Enter the 6-digit code from your authenticator app to finish signing in.'
                : 'Access your private family health records, tablet reminders, and medicine inventory.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {serverError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--color-danger)]"
              >
                {serverError}
              </div>
            )}

            {mfaFactorId ? (
              <form onSubmit={handleMfaSubmit} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="mfa-code">Authenticator Code</Label>
                  <Input
                    id="mfa-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    hasError={Boolean(mfaForm.formState.errors.code)}
                    {...mfaForm.register('code')}
                  />
                  {mfaForm.formState.errors.code && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {mfaForm.formState.errors.code.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={mfaForm.formState.isSubmitting}
                >
                  {mfaForm.formState.isSubmitting ? 'Verifying...' : 'Verify & Continue'}
                </Button>
              </form>
            ) : (
              <>
                <form onSubmit={handlePasswordSubmit} className="space-y-3.5" noValidate>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email">Email address</Label>
                    <Input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      disabled={!isConfigured || loginForm.formState.isSubmitting}
                      hasError={Boolean(loginForm.formState.errors.email)}
                      {...loginForm.register('email')}
                    />
                    {loginForm.formState.errors.email && (
                      <p className="text-xs text-[var(--color-danger)]">
                        {loginForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="login-password">Password</Label>
                      <Link
                        to="/forgot-password"
                        className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
                      >
                        Forgot password?
                      </Link>
                    </div>
                    <Input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      disabled={!isConfigured || loginForm.formState.isSubmitting}
                      hasError={Boolean(loginForm.formState.errors.password)}
                      {...loginForm.register('password')}
                    />
                    {loginForm.formState.errors.password && (
                      <p className="text-xs text-[var(--color-danger)]">
                        {loginForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    disabled={!isConfigured || loginForm.formState.isSubmitting}
                  >
                    {loginForm.formState.isSubmitting ? 'Signing in...' : 'Sign In'}
                  </Button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[var(--color-border)]" />
                  <span className="mx-3 shrink text-xs text-[var(--color-text-secondary)]">or</span>
                  <div className="flex-grow border-t border-[var(--color-border)]" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={!isConfigured || googlePending}
                  onClick={handleGoogleSignIn}
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>{googlePending ? 'Redirecting to Google...' : 'Continue with Google'}</span>
                </Button>
              </>
            )}

            <p className="border-t border-[var(--color-border)] pt-4 text-center text-xs text-[var(--color-text-secondary)]">
              Don&apos;t have an account?{' '}
              <Link
                to="/register"
                className="font-medium text-[var(--color-primary-strong)] hover:underline"
              >
                Create an account
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
