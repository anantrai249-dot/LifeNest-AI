import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req: Request): Promise<Response> => {
  const preflight = handleCorsPreflight(req);
  if (preflight) {
    return preflight;
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const authResult = await requireAuthenticatedUser(req);
  if (authResult instanceof Response) {
    return authResult;
  }

  let body: {
    action?: unknown;
    endpoint?: unknown;
    subscriptionData?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (typeof body.endpoint !== 'string' || !body.endpoint.startsWith('https://')) {
    return jsonResponse({ error: 'A valid HTTPS push endpoint is required.' }, 400);
  }

  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(authResult.supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (body.action === 'unsubscribe') {
    const { error } = await userClient
      .from('push_subscriptions')
      .update({ is_active: false })
      .eq('user_id', authResult.user.id)
      .eq('endpoint', body.endpoint);

    if (error) {
      return jsonResponse({ error: 'Unable to deactivate push subscription.' }, 400);
    }

    return jsonResponse({ active: false }, 200);
  }

  if (!body.subscriptionData || typeof body.subscriptionData !== 'object') {
    return jsonResponse({ error: 'subscriptionData is required.' }, 400);
  }

  const { data, error } = await userClient
    .from('push_subscriptions')
    .upsert(
      {
        user_id: authResult.user.id,
        endpoint: body.endpoint,
        subscription_data: body.subscriptionData,
        is_active: true,
      },
      { onConflict: 'user_id,endpoint' }
    )
    .select('id, endpoint, is_active')
    .single();

  if (error) {
    return jsonResponse({ error: 'Unable to save push subscription.' }, 400);
  }

  return jsonResponse({ subscription: data }, 200);
});
