import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, Lock } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { ConfigStatusBanner } from '@/components/common/ConfigStatusBanner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { resetPasswordSchema, type ResetPasswordFormValues } from '@/features/auth/authSchemas';
import { updateAccountPassword } from '@/features/auth/authService';
import { useAuth } from '@/features/auth/useAuth';

export function ResetPasswordPage() {
  const { isConfigured, session, isLoading } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  const form = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const handleSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const result = await updateAccountPassword(values.password);
    if (result.error) {
      setServerError(result.error);
      return;
    }
    setUpdated(true);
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
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <CardTitle>Choose a new password</CardTitle>
            <CardDescription>
              Set a strong new password for your LifeNest AI account.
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

            {updated ? (
              <div
                role="status"
                className="space-y-3 rounded-xl border border-[#c6e5d2] bg-[var(--color-secondary)] p-4 text-sm text-[var(--color-success-text)]"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Password updated</p>
                    <p className="text-xs">Your account password has been changed successfully.</p>
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={() => navigate('/dashboard', { replace: true })}
                >
                  Continue to Dashboard
                </Button>
              </div>
            ) : !isLoading && !session ? (
              <div className="space-y-3 rounded-xl border border-[#f1d1b7] bg-[var(--color-accent)] p-4 text-sm text-[var(--color-accent-foreground)]">
                <p className="font-medium">No active password recovery session detected.</p>
                <p className="text-xs leading-relaxed">
                  Open this page directly from your password recovery email link, or request a new
                  link.
                </p>
                <Link to="/forgot-password" className="block">
                  <Button variant="outline" size="sm" className="w-full">
                    Request New Reset Link
                  </Button>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="reset-password">New password</Label>
                  <Input
                    id="reset-password"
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
                  <Label htmlFor="reset-confirm-password">Confirm new password</Label>
                  <Input
                    id="reset-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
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
                  {form.formState.isSubmitting ? 'Updating...' : 'Update Password'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
