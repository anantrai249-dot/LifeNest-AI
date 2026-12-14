import { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { getSupabaseClient } from '@/services/supabase';

export function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function completeCallback() {
      const oauthError = searchParams.get('error_description') ?? searchParams.get('error');
      if (oauthError) {
        if (active) setErrorMessage(oauthError);
        return;
      }

      const client = getSupabaseClient();
      if (!client) {
        if (active) {
          setErrorMessage('Supabase public configuration is missing. Please configure .env.local.');
        }
        return;
      }

      const code = searchParams.get('code');
      if (code) {
        const { error } = await client.auth.exchangeCodeForSession(code);
        if (error) {
          if (active) setErrorMessage(error.message);
          return;
        }
      }

      await refreshSession();
      const { data } = await client.auth.getSession();

      if (!active) return;

      if (data.session) {
        navigate('/dashboard', { replace: true });
      } else {
        setErrorMessage('Authentication could not be verified. Please try signing in again.');
      }
    }

    void completeCallback();

    return () => {
      active = false;
    };
  }, [navigate, refreshSession, searchParams]);

  return (
    <PublicLayout>
      <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Completing Sign-In</CardTitle>
            <CardDescription>
              Verifying your authentication callback with Supabase Auth.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {errorMessage ? (
              <>
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] p-3.5 text-sm text-[var(--color-danger)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
                <Link to="/login" className="block">
                  <Button variant="primary" className="w-full">
                    Return to Sign In
                  </Button>
                </Link>
              </>
            ) : (
              <div className="flex items-center gap-3 py-4 text-sm text-[var(--color-text-secondary)]">
                <Loader2
                  className="h-5 w-5 animate-spin text-[var(--color-primary-strong)]"
                  aria-hidden="true"
                />
                <span>Securing your session...</span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
