import { z } from 'zod';

const httpsUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((val) => val.startsWith('https://') || val.startsWith('http://localhost'), {
    message: 'Supabase URL must use HTTPS (or localhost for local development).',
  });

export interface EnvConfig {
  supabaseUrl: string | undefined;
  supabasePublishableKey: string | undefined;
  vapidPublicKey: string | undefined;
}

export interface EnvStatus {
  isSupabaseConfigured: boolean;
  isSupabaseUrlValid: boolean;
  isVapidConfigured: boolean;
  missingKeys: readonly string[];
}

function readOptionalEnv(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getPublicEnvConfig(): EnvConfig {
  return {
    supabaseUrl: readOptionalEnv(import.meta.env.VITE_SUPABASE_URL),
    supabasePublishableKey: readOptionalEnv(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
    vapidPublicKey: readOptionalEnv(import.meta.env.VITE_VAPID_PUBLIC_KEY),
  };
}

export function getEnvStatus(config: EnvConfig = getPublicEnvConfig()): EnvStatus {
  const missingKeys: string[] = [];

  if (!config.supabaseUrl) {
    missingKeys.push('VITE_SUPABASE_URL');
  }
  if (!config.supabasePublishableKey) {
    missingKeys.push('VITE_SUPABASE_PUBLISHABLE_KEY');
  }
  if (!config.vapidPublicKey) {
    missingKeys.push('VITE_VAPID_PUBLIC_KEY');
  }

  const isSupabaseUrlValid = config.supabaseUrl
    ? httpsUrlSchema.safeParse(config.supabaseUrl).success
    : false;

  const isSupabaseConfigured = Boolean(
    config.supabaseUrl && isSupabaseUrlValid && config.supabasePublishableKey
  );

  return {
    isSupabaseConfigured,
    isSupabaseUrlValid,
    isVapidConfigured: Boolean(config.vapidPublicKey),
    missingKeys,
  };
}
