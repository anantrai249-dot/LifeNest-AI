import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, KeyRound, UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { ConfigStatusBanner } from '@/components/common/ConfigStatusBanner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { registerSchema, type RegisterFormValues } from '@/features/auth/authSchemas';
import { signInWithGoogle, signUpWithEmail } from '@/features/auth/authService';
import { useAuth } from '@/features/auth/useAuth';

export function RegisterPage() {
  const { isConfigured, refreshSession } = useAuth();
  const navigate = useNavigate();

  const [serverError, setServerError] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [googlePending, setGooglePending] = useState(false);

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const handleSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const result = await signUpWithEmail({
      fullName: values.fullName,
      email: values.email,
      password: values.password,
    });

    if (result.error) {
      setServerError(result.error);
      return;
    }

    if (result.data?.needsEmailVerification) {
      setVerificationEmail(result.data.email);
      return;
    }

    await refreshSession();
    navigate('/dashboard', { replace: true });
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
              <UserPlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <CardTitle>Create your LifeNest AI account</CardTitle>
            <CardDescription>
              Each account maintains private family records, documents, and medicine schedules.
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

            {verificationEmail ? (
              <div
                role="status"
                className="space-y-3 rounded-xl border border-[#c6e5d2] bg-[var(--color-secondary)] p-4 text-sm text-[var(--color-success-text)]"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-semibold">Check your email to verify your account</p>
                    <p className="text-xs leading-relaxed">
                      We sent a verification link to <strong>{verificationEmail}</strong>. Open the
                      link in your inbox to activate your account and sign in.
                    </p>
                  </div>
                </div>
                <Link to="/login" className="block">
                  <Button variant="primary" size="sm" className="w-full">
                    Go to Sign In
                  </Button>
                </Link>
              </div>
            ) : (
              <>
                <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
                  <div className="space-y-1.5">
                    <Label htmlFor="register-name">Full name</Label>
                    <Input
                      id="register-name"
                      type="text"
                      autoComplete="name"
                      placeholder="Alex Sharma"
                      disabled={!isConfigured || form.formState.isSubmitting}
                      hasError={Boolean(form.formState.errors.fullName)}
                      {...form.register('fullName')}
                    />
                    {form.formState.errors.fullName && (
                      <p className="text-xs text-[var(--color-danger)]">
                        {form.formState.errors.fullName.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="register-email">Email address</Label>
                    <Input
                      id="register-email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      disabled={!isConfigured || form.formState.isSubmitting}
                      hasError={Boolean(form.formState.errors.email)}
                      {...form.register('email')}
                    />
                    {form.formState.errors.email && (
                      <p className="text-xs text-[var(--color-danger)]">
                        {form.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="register-password">Password</Label>
                    <Input
                      id="register-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 8 characters with letters & numbers"
                      disabled={!isConfigured || form.formState.isSubmitting}
                      hasError={Boolean(form.formState.errors.password)}
                      {...form.register('password')}
                    />
                    {form.formState.errors.password && (
                      <p className="text-xs text-[var(--color-danger)]">
                        {form.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="register-confirm-password">Confirm password</Label>
                    <Input
                      id="register-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      disabled={!isConfigured || form.formState.isSubmitting}
                      hasError={Boolean(form.formState.errors.confirmPassword)}
                      {...form.register('confirmPassword')}
                    />
                    {form.formState.errors.confirmPassword && (
                      <p className="text-xs text-[var(--color-danger)]">
                        {form.formState.errors.confirmPassword.message}
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    disabled={!isConfigured || form.formState.isSubmitting}
                  >
                    {form.formState.isSubmitting ? 'Creating account...' : 'Create Account'}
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
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-medium text-[var(--color-primary-strong)] hover:underline"
              >
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
