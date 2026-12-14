import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { ConfigStatusBanner } from '@/components/common/ConfigStatusBanner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { forgotPasswordSchema, type ForgotPasswordFormValues } from '@/features/auth/authSchemas';
import { requestPasswordReset } from '@/features/auth/authService';
import { useAuth } from '@/features/auth/useAuth';

export function ForgotPasswordPage() {
  const { isConfigured } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const form = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const handleSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const result = await requestPasswordReset(values.email);
    if (result.error) {
      setServerError(result.error);
      return;
    }
    setSubmittedEmail(values.email.trim());
  });

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col gap-5 px-4 py-12 sm:px-6">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-primary-strong)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Sign In</span>
        </Link>

        <ConfigStatusBanner />

        <Card>
          <CardHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-secondary)] text-[var(--color-primary-strong)]">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <CardTitle>Reset your password</CardTitle>
            <CardDescription>
              Enter the email linked to your LifeNest AI account and we will send you a recovery
              link.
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

            {submittedEmail ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-[#c6e5d2] bg-[var(--color-secondary)] p-4 text-sm text-[var(--color-success-text)]"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">Password reset link requested</p>
                  <p className="text-xs leading-relaxed">
                    If an account exists for <strong>{submittedEmail}</strong>, a recovery email
                    has been sent. Follow the link to choose a new password.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="forgot-email">Email address</Label>
                  <Input
                    id="forgot-email"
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

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={!isConfigured || form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting ? 'Sending...' : 'Send Reset Link'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
