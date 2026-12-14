import type { AuthError, Factor, Session, User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/services/supabase';

export interface AuthActionResult<T = void> {
  data?: T;
  error?: string;
}

export interface SignInOutcome {
  session: Session | null;
  user: User | null;
  requiresMfa: boolean;
  mfaFactorId?: string;
}

export interface SignUpOutcome {
  needsEmailVerification: boolean;
  email: string;
}

export interface MfaEnrollmentOutcome {
  factorId: string;
  qrCode: string;
  secret: string;
}

function toSafeAuthErrorMessage(error: AuthError | Error | unknown, fallback: string): string {
  if (!error || typeof error !== 'object') {
    return fallback;
  }

  const message = 'message' in error && typeof error.message === 'string' ? error.message : '';
  const normalized = message.toLowerCase();

  if (normalized.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (normalized.includes('email not confirmed')) {
    return 'Please verify your email address before signing in.';
  }
  if (normalized.includes('user already registered')) {
    return 'An account with this email address already exists.';
  }
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many attempts. Please wait a few moments before trying again.';
  }
  if (normalized.includes('session_not_found') || normalized.includes('jwt expired')) {
    return 'Your session has expired. Please sign in again.';
  }
  if (message.trim().length > 0 && message.length < 180) {
    return message;
  }

  return fallback;
}

function getRedirectOrigin(): string {
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export async function signInWithPassword(input: {
  email: string;
  password: string;
}): Promise<AuthActionResult<SignInOutcome>> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Authentication is unavailable until Supabase public keys are configured.' };
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: input.email.trim(),
    password: input.password,
  });

  if (error) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to sign in.') };
  }

  // Check if the user has an active TOTP factor requiring AAL2 verification
  const { data: aalData } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData && aalData.nextLevel === 'aal2' && aalData.currentLevel !== 'aal2') {
    const { data: factorsData } = await client.auth.mfa.listFactors();
    const verifiedTotp = factorsData?.totp?.find((f) => f.status === 'verified');
    if (verifiedTotp) {
      return {
        data: {
          session: data.session,
          user: data.user,
          requiresMfa: true,
          mfaFactorId: verifiedTotp.id,
        },
      };
    }
  }

  return {
    data: {
      session: data.session,
      user: data.user,
      requiresMfa: false,
    },
  };
}

export async function verifyMfaLogin(input: {
  factorId: string;
  code: string;
}): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Authentication is unavailable until Supabase public keys are configured.' };
  }

  const { data: challengeData, error: challengeError } = await client.auth.mfa.challenge({
    factorId: input.factorId,
  });
  if (challengeError || !challengeData) {
    return {
      error: toSafeAuthErrorMessage(challengeError, 'Unable to start MFA verification challenge.'),
    };
  }

  const { error: verifyError } = await client.auth.mfa.verify({
    factorId: input.factorId,
    challengeId: challengeData.id,
    code: input.code.trim(),
  });

  if (verifyError) {
    return { error: toSafeAuthErrorMessage(verifyError, 'Invalid verification code.') };
  }

  return {};
}

export async function signUpWithEmail(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthActionResult<SignUpOutcome>> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Registration is unavailable until Supabase public keys are configured.' };
  }

  const origin = getRedirectOrigin();
  const { data, error } = await client.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      data: {
        full_name: input.fullName.trim(),
      },
      emailRedirectTo: origin ? `${origin}/auth/callback` : undefined,
    },
  });

  if (error) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to create account.') };
  }

  return {
    data: {
      needsEmailVerification: !data.session,
      email: input.email.trim(),
    },
  };
}

export async function signInWithGoogle(): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Google Sign-in is unavailable until Supabase public keys are configured.' };
  }

  const origin = getRedirectOrigin();
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: origin ? `${origin}/auth/callback` : undefined,
    },
  });

  if (error) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to start Google Sign-in.') };
  }

  return {};
}

export async function requestPasswordReset(email: string): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Password recovery is unavailable until Supabase public keys are configured.' };
  }

  const origin = getRedirectOrigin();
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: origin ? `${origin}/reset-password` : undefined,
  });

  if (error) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to send password reset email.') };
  }

  return {};
}

export async function updateAccountPassword(newPassword: string): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Password update is unavailable until Supabase public keys are configured.' };
  }

  const { error } = await client.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to update password.') };
  }

  return {};
}

export async function signOutAccount(): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {};
  }

  const { error } = await client.auth.signOut();
  if (error) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to sign out cleanly.') };
  }

  return {};
}

export async function listMfaFactors(): Promise<AuthActionResult<Factor[]>> {
  const client = getSupabaseClient();
  if (!client) {
    return { data: [] };
  }

  const { data, error } = await client.auth.mfa.listFactors();
  if (error) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to load MFA factors.') };
  }

  return { data: data?.totp ?? [] };
}

export async function enrollTotpMfa(): Promise<AuthActionResult<MfaEnrollmentOutcome>> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'MFA setup requires Supabase configuration.' };
  }

  const { data, error } = await client.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: 'LifeNest Authenticator',
  });

  if (error || !data) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to initialize authenticator setup.') };
  }

  return {
    data: {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
    },
  };
}

export async function verifyTotpEnrollment(
  factorId: string,
  code: string
): Promise<AuthActionResult> {
  return verifyMfaLogin({ factorId, code });
}

export async function unenrollMfaFactor(factorId: string): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'MFA update requires Supabase configuration.' };
  }

  const { error } = await client.auth.mfa.unenroll({ factorId });
  if (error) {
    return { error: toSafeAuthErrorMessage(error, 'Unable to remove authenticator factor.') };
  }

  return {};
}

export async function deleteOwnAccount(): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Account deletion requires Supabase configuration.' };
  }

  const { data, error } = await client.functions.invoke<{ deleted?: boolean; error?: string }>(
    'delete-account',
    {
      body: { confirm: 'DELETE' },
    }
  );

  if (error || !data?.deleted) {
    return {
      error:
        data?.error ??
        toSafeAuthErrorMessage(
          error,
          'Account deletion failed. Ensure the delete-account Edge Function is deployed.'
        ),
    };
  }

  await client.auth.signOut();
  return {};
}
