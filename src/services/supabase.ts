import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnvStatus, getPublicEnvConfig } from '@/lib/env';
import type { Database } from '@/types/database';

let cachedClient: SupabaseClient<Database> | null | undefined;

/**
 * Returns a typed Supabase client when public environment variables are valid,
 * or null when configuration is missing so the application degrades gracefully.
 */
export function getSupabaseClient(): SupabaseClient<Database> | null {
  if (cachedClient !== undefined) {
    return cachedClient;
  }

  const config = getPublicEnvConfig();
  const status = getEnvStatus(config);

  if (!status.isSupabaseConfigured || !config.supabaseUrl || !config.supabasePublishableKey) {
    cachedClient = null;
    return null;
  }

  cachedClient = createClient<Database>(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}

export function isSupabaseReady(): boolean {
  return getEnvStatus().isSupabaseConfigured;
}

export function resetSupabaseClientForTests(): void {
  cachedClient = undefined;
}
