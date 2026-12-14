import { createClient, type User } from 'https://esm.sh/@supabase/supabase-js@2';
import { jsonResponse } from './cors.ts';

export interface AuthCheckResult {
  user: User;
  supabaseUrl: string;
}

/**
 * Verifies the caller's JWT with Supabase Auth and returns the authenticated user.
 * Never trusts any user_id provided in the request payload.
 */
export async function requireAuthenticatedUser(
  req: Request
): Promise<AuthCheckResult | Response> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !anonKey) {
    return jsonResponse({ error: 'Server authentication configuration is incomplete.' }, 500);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing or invalid authorization header.' }, 401);
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    global: {
      headers: { Authorization: authHeader },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await authClient.auth.getUser();
  if (error || !data.user) {
    return jsonResponse({ error: 'Unauthorized or expired session.' }, 401);
  }

  return {
    user: data.user,
    supabaseUrl,
  };
}
