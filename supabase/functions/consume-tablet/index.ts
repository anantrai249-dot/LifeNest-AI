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
    medicineId?: unknown;
    reminderId?: unknown;
    scheduledAt?: unknown;
    tabletsTaken?: unknown;
    status?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (typeof body.medicineId !== 'string' || body.medicineId.trim().length === 0) {
    return jsonResponse({ error: 'medicineId is required.' }, 400);
  }

  const status = body.status === 'skipped' ? 'skipped' : 'taken';
  const tabletsTaken = typeof body.tabletsTaken === 'number' ? Math.trunc(body.tabletsTaken) : 1;

  if (status === 'taken' && (tabletsTaken < 1 || tabletsTaken > 20)) {
    return jsonResponse({ error: 'tabletsTaken must be between 1 and 20.' }, 400);
  }

  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(authResult.supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await userClient.rpc('record_tablet_consumption', {
    p_medicine_id: body.medicineId,
    p_reminder_id: typeof body.reminderId === 'string' ? body.reminderId : null,
    p_scheduled_at: typeof body.scheduledAt === 'string' ? body.scheduledAt : null,
    p_tablets_taken: status === 'taken' ? tabletsTaken : 0,
    p_status: status,
  });

  if (error) {
    return jsonResponse({ error: error.message || 'Unable to record tablet consumption.' }, 400);
  }

  return jsonResponse({ log: data }, 200);
});
