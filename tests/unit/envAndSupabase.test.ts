import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEnvStatus } from '@/lib/env';
import { getSupabaseClient, resetSupabaseClientForTests } from '@/services/supabase';

describe('Environment status & Supabase client foundation', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetSupabaseClientForTests();
  });

  it('reports missing variables gracefully when public env keys are absent', () => {
    const status = getEnvStatus({
      supabaseUrl: undefined,
      supabasePublishableKey: undefined,
      vapidPublicKey: undefined,
    });

    expect(status.isSupabaseConfigured).toBe(false);
    expect(status.isSupabaseUrlValid).toBe(false);
    expect(status.isVapidConfigured).toBe(false);
    expect(status.missingKeys).toEqual([
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_PUBLISHABLE_KEY',
      'VITE_VAPID_PUBLIC_KEY',
    ]);
  });

  it('rejects non-HTTPS non-localhost Supabase URLs', () => {
    const status = getEnvStatus({
      supabaseUrl: 'http://example.com',
      supabasePublishableKey: 'sb_publishable_example',
      vapidPublicKey: undefined,
    });

    expect(status.isSupabaseUrlValid).toBe(false);
    expect(status.isSupabaseConfigured).toBe(false);
  });

  it('accepts valid HTTPS Supabase URL and publishable key', () => {
    const status = getEnvStatus({
      supabaseUrl: 'https://example-project.supabase.co',
      supabasePublishableKey: 'sb_publishable_example',
      vapidPublicKey: 'vapid_public_example',
    });

    expect(status.isSupabaseUrlValid).toBe(true);
    expect(status.isSupabaseConfigured).toBe(true);
    expect(status.isVapidConfigured).toBe(true);
    expect(status.missingKeys).toEqual([]);
  });

  it('returns null from getSupabaseClient when env config is missing', () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    resetSupabaseClientForTests();

    expect(getSupabaseClient()).toBeNull();
  });
});
