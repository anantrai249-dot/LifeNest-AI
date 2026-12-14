import type { FeaturePreviewItem } from '@/types/domain';

export const authFeatureMeta: FeaturePreviewItem = {
  id: 'auth',
  title: 'Account & Security Isolation',
  description:
    'Email/password sign-up, Google Sign-in via Supabase Auth, password recovery, optional TOTP MFA, and strict per-account ownership.',
  plannedPhase: 3,
  status: 'foundation',
  highlights: [
    'Email verification & password reset flows',
    'Google OAuth through Supabase Auth',
    'Protected routes derived from verified sessions',
    'Secure account deletion of personal records & storage',
  ],
};
