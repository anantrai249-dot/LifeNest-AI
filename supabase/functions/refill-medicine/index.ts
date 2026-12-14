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

  let body: { medicineId?: unknown; addedQuantity?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (typeof body.medicineId !== 'string' || body.medicineId.trim().length === 0) {
    return jsonResponse({ error: 'medicineId is required.' }, 400);
  }

  const qty = typeof body.addedQuantity === 'number' ? Math.trunc(body.addedQuantity) : 0;
  if (qty < 1 || qty > 1000) {
    return jsonResponse({ error: 'addedQuantity must be between 1 and 1000.' }, 400);
  }

  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(authResult.supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await userClient.rpc('refill_medicine_stock', {
    p_medicine_id: body.medicineId,
    p_added_quantity: qty,
  });

  if (error) {
    return jsonResponse({ error: error.message || 'Unable to refill medicine stock.' }, 400);
  }

  return jsonResponse({ medicine: data }, 200);
});
