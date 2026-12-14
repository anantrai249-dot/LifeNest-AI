import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';

const DOCUMENT_BUCKET = 'medical-documents';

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

  let body: { confirm?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (body.confirm !== 'DELETE') {
    return jsonResponse({ error: 'Explicit account deletion confirmation is required.' }, 400);
  }

  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceRoleKey) {
    return jsonResponse({ error: 'Account deletion service is not configured.' }, 500);
  }

  const adminClient = createClient(authResult.supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const userId = authResult.user.id;

  // 1. Delete all user-scoped storage objects under `${userId}/`
  try {
    const foldersToVisit = [userId];
    const pathsToDelete: string[] = [];

    while (foldersToVisit.length > 0) {
      const currentPrefix = foldersToVisit.pop()!;
      const { data: items, error: listError } = await adminClient.storage
        .from(DOCUMENT_BUCKET)
        .list(currentPrefix, { limit: 100 });

      if (listError) {
        return jsonResponse({ error: 'Failed to enumerate stored files for deletion.' }, 500);
      }

      for (const item of items ?? []) {
        const fullPath = `${currentPrefix}/${item.name}`;
        if (item.id === null) {
          foldersToVisit.push(fullPath);
        } else {
          pathsToDelete.push(fullPath);
        }
      }
    }

    if (pathsToDelete.length > 0) {
      const { error: removeError } = await adminClient.storage
        .from(DOCUMENT_BUCKET)
        .remove(pathsToDelete);

      if (removeError) {
        return jsonResponse({ error: 'Failed to remove uploaded user files.' }, 500);
      }
    }
  } catch {
    return jsonResponse({ error: 'Unexpected error while cleaning up storage files.' }, 500);
  }

  // 2. Delete the Supabase Auth user (cascades all account-owned PostgreSQL records)
  const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
  if (deleteError) {
    return jsonResponse({ error: 'Failed to delete user account.' }, 500);
  }

  return jsonResponse({ deleted: true }, 200);
});
