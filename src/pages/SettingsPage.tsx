import { useEffect, useState } from 'react';
import type { Factor } from '@supabase/supabase-js';
import { LogOut, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ConfigStatusBanner } from '@/components/common/ConfigStatusBanner';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { APP_CONFIG } from '@/config/appConfig';
import { APP_LIMITS } from '@/config/limits';
import {
  deleteOwnAccount,
  enrollTotpMfa,
  listMfaFactors,
  unenrollMfaFactor,
  verifyTotpEnrollment,
  type MfaEnrollmentOutcome,
} from '@/features/auth/authService';
import { useAuth } from '@/features/auth/useAuth';
import { formatFileSize } from '@/utils/format';

export function SettingsPage() {
  const { user, signOut, isConfigured } = useAuth();
  const navigate = useNavigate();

  const [factors, setFactors] = useState<Factor[]>([]);
  const [mfaEnrollment, setMfaEnrollment] = useState<MfaEnrollmentOutcome | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaMessage, setMfaMessage] = useState<string | null>(null);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadFactors() {
      const result = await listMfaFactors();
      if (active && result.data) {
        setFactors(result.data);
      }
    }
    if (isConfigured && user) {
      void loadFactors();
    }
    return () => {
      active = false;
    };
  }, [isConfigured, user]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const handleStartMfaEnroll = async () => {
    setMfaError(null);
    setMfaMessage(null);
    setMfaBusy(true);
    const result = await enrollTotpMfa();
    setMfaBusy(false);

    if (result.error) {
      setMfaError(result.error);
      return;
    }
    if (result.data) {
      setMfaEnrollment(result.data);
    }
  };

  const handleVerifyEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaEnrollment) return;

    setMfaError(null);
    setMfaMessage(null);
    setMfaBusy(true);
    const result = await verifyTotpEnrollment(mfaEnrollment.factorId, mfaCode);
    setMfaBusy(false);

    if (result.error) {
      setMfaError(result.error);
      return;
    }

    setMfaEnrollment(null);
    setMfaCode('');
    setMfaMessage('Two-factor authentication is now enabled on your account.');
    const refreshed = await listMfaFactors();
    if (refreshed.data) {
      setFactors(refreshed.data);
    }
  };

  const handleRemoveFactor = async (factorId: string) => {
    setMfaError(null);
    setMfaMessage(null);
    setMfaBusy(true);
    const result = await unenrollMfaFactor(factorId);
    setMfaBusy(false);

    if (result.error) {
      setMfaError(result.error);
      return;
    }

    setMfaMessage('Authenticator factor removed.');
    const refreshed = await listMfaFactors();
    if (refreshed.data) {
      setFactors(refreshed.data);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);

    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteError('Please type DELETE exactly to confirm permanent account removal.');
      return;
    }

    setDeleting(true);
    const result = await deleteOwnAccount();
    setDeleting(false);

    if (result.error) {
      setDeleteError(result.error);
      return;
    }

    await signOut();
    navigate('/', { replace: true });
  };

  const verifiedFactors = factors.filter((f) => f.status === 'verified');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account & Security Settings"
        description="Manage your authenticated session, optional multi-factor authentication, account deletion, and platform limits."
        badgeText="Phase 3 Active"
      />

      <ConfigStatusBanner />

      {/* Session & Account Identity */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Authenticated Account</CardTitle>
              <CardDescription>
                Account identity is derived strictly from your verified Supabase session.
              </CardDescription>
            </div>
            <Badge variant="mint">Session Verified</Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 text-sm">
            <p>
              <span className="text-[var(--color-text-secondary)]">Email: </span>
              <span className="font-medium text-[var(--color-text-primary)]">
                {user?.email ?? 'Unavailable'}
              </span>
            </p>
            <p className="text-xs text-[var(--color-text-secondary)]">
              Account UUID: <code className="font-mono">{user?.id ?? 'N/A'}</code>
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={handleSignOut}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out</span>
          </Button>
        </CardContent>
      </Card>

      {/* Optional Multi-Factor Authentication */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
                <span>Multi-Factor Authentication (Optional)</span>
              </CardTitle>
              <CardDescription>
                Add a TOTP authenticator app for an extra layer of account protection.
              </CardDescription>
            </div>
            <Badge variant={verifiedFactors.length > 0 ? 'mint' : 'neutral'}>
              {verifiedFactors.length > 0 ? 'Enabled' : 'Not Configured'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {mfaError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--color-danger)]"
            >
              {mfaError}
            </div>
          )}

          {mfaMessage && (
            <div
              role="status"
              className="rounded-xl border border-[#c6e5d2] bg-[var(--color-secondary)] px-3.5 py-2.5 text-sm text-[var(--color-success-text)]"
            >
              {mfaMessage}
            </div>
          )}

          {verifiedFactors.length > 0 ? (
            <div className="space-y-2">
              {verifiedFactors.map((factor) => (
                <div
                  key={factor.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-[var(--color-text-primary)]">
                      {factor.friendly_name ?? 'Authenticator App'}
                    </p>
                    <p className="text-xs text-[var(--color-text-secondary)]">Verified TOTP factor</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={mfaBusy}
                    onClick={() => handleRemoveFactor(factor.id)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          ) : mfaEnrollment ? (
            <form onSubmit={handleVerifyEnrollment} className="space-y-4">
              <div className="flex flex-col gap-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-4 sm:flex-row sm:items-center">
                <img
                  src={mfaEnrollment.qrCode}
                  alt="Authenticator QR Code"
                  className="h-36 w-36 rounded-xl border border-[var(--color-border)] bg-white p-2"
                />
                <div className="space-y-2 text-xs text-[var(--color-text-secondary)]">
                  <p className="font-medium text-[var(--color-text-primary)]">
                    Scan this QR code in your authenticator app
                  </p>
                  <p>
                    Manual setup key:{' '}
                    <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[var(--color-text-primary)]">
                      {mfaEnrollment.secret}
                    </code>
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="enroll-mfa-code">6-digit confirmation code</Label>
                  <Input
                    id="enroll-mfa-code"
                    inputMode="numeric"
                    placeholder="123456"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" disabled={mfaBusy}>
                  {mfaBusy ? 'Verifying...' : 'Enable MFA'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setMfaEnrollment(null)}
                  disabled={mfaBusy}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={!isConfigured || mfaBusy}
              onClick={handleStartMfaEnroll}
            >
              Set Up Authenticator App
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Configured Prototype Resource Limits */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Configured Prototype Resource Limits</CardTitle>
          <CardDescription>
            Configurable free-tier guardrails defined in <code>src/config/limits.ts</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3">
              <dt className="text-xs text-[var(--color-text-secondary)]">Family Profiles</dt>
              <dd className="mt-1 font-semibold">
                {APP_LIMITS.maxFamilyProfilesPerAccount} per account
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3">
              <dt className="text-xs text-[var(--color-text-secondary)]">Document Storage</dt>
              <dd className="mt-1 font-semibold">
                {APP_LIMITS.maxDocumentsPerAccount} docs /{' '}
                {formatFileSize(APP_LIMITS.maxTotalStorageBytes)}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3">
              <dt className="text-xs text-[var(--color-text-secondary)]">Max File Size</dt>
              <dd className="mt-1 font-semibold">{formatFileSize(APP_LIMITS.maxFileSizeBytes)}</dd>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3">
              <dt className="text-xs text-[var(--color-text-secondary)]">AI Quota</dt>
              <dd className="mt-1 font-semibold">
                {APP_LIMITS.maxAiRequestsPerAccountPerDay} requests/day
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Account Deletion */}
      <Card className="border-[var(--color-danger-border)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-[var(--color-danger)]">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            <span>Delete Account &amp; Personal Data</span>
          </CardTitle>
          <CardDescription>
            Permanently deletes your account, family profiles, uploaded medical documents, medicine
            records, schedules, and AI history. This action cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleDeleteAccount} className="space-y-3">
            {deleteError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--color-danger)]"
              >
                {deleteError}
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="delete-confirm">Type DELETE to confirm</Label>
                <Input
                  id="delete-confirm"
                  placeholder="DELETE"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  disabled={!isConfigured || deleting}
                />
              </div>
              <Button type="submit" variant="destructive" disabled={!isConfigured || deleting}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{deleting ? 'Deleting...' : 'Delete My Account'}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Disclaimers */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Notification &amp; Medical Disclaimers</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-[var(--color-text-secondary)]">
          <p>{APP_CONFIG.disclaimer}</p>
          <p>{APP_CONFIG.notificationDisclaimer}</p>
        </CardContent>
      </Card>
    </div>
  );
}
