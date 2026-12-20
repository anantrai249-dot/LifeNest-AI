import { jsonResponse } from './cors.ts';

export interface QuotaStatus {
  allowed: boolean;
  account_used: number;
  account_limit: number;
  global_used: number;
  global_limit: number;
}

export interface QuotaReserveRow extends QuotaStatus {
  reservation_id: string | null;
  reason: string;
}

export interface QuotaFinalizeRow {
  finalized: boolean;
  already_finalized: boolean;
  status: string;
  account_used: number;
  account_limit: number;
  global_used: number;
  global_limit: number;
}

export interface QuotaReservationRpcClient {
  rpc: (
    fn: string,
    args:
      | { p_user_id: string }
      | { p_user_id: string; p_reservation_id: string; p_succeeded: boolean }
  ) => Promise<{ data: unknown; error: unknown }>;
}

/**
 * Atomically reserves 1 per-account (5/day) and global (250/day) AI quota slot
 * inside PostgreSQL BEFORE invoking external Gemini APIs, while enforcing
 * persistent cross-instance failure burst limits.
 */
export async function reserveAiQuota(
  adminClient: QuotaReservationRpcClient,
  userId: string
): Promise<{ reservationId: string; quota: QuotaStatus } | { errorResponse: Response }> {
  const { data: rows, error } = await adminClient.rpc('reserve_ai_quota', {
    p_user_id: userId,
  });

  if (error || !Array.isArray(rows) || rows.length === 0) {
    return { errorResponse: jsonResponse({ error: 'Unable to reserve AI quota.' }, 500) };
  }

  const row = rows[0] as QuotaReserveRow;
  const quota: QuotaStatus = {
    allowed: row.allowed,
    account_used: row.account_used,
    account_limit: row.account_limit,
    global_used: row.global_used,
    global_limit: row.global_limit,
  };

  if (!row.allowed || !row.reservation_id) {
    if (row.reason === 'failure_burst_limit') {
      return {
        errorResponse: jsonResponse(
          {
            error:
              'Too many failed AI requests in a short period. Please wait 60 seconds and try again.',
            retryAfterSeconds: 60,
            quota,
          },
          429
        ),
      };
    }

    if (row.reason === 'global_quota_reached') {
      return {
        errorResponse: jsonResponse(
          {
            error:
              'Daily global AI capacity reached. Local record queries and document search remain available.',
            quota,
          },
          429
        ),
      };
    }

    return {
      errorResponse: jsonResponse(
        {
          error: `Daily AI request limit (${row.account_limit}/day) reached. Local record queries and document search remain available.`,
          quota,
        },
        429
      ),
    };
  }

  return { reservationId: row.reservation_id, quota };
}

/**
 * Idempotently finalizes a specific reservation UUID: commits 1 daily unit when
 * succeeded=true, or releases the slot and increments the persistent 60s failure
 * window when succeeded=false.
 */
export async function finalizeAiQuota(
  adminClient: QuotaReservationRpcClient,
  userId: string,
  reservationId: string,
  succeeded: boolean
): Promise<
  | { finalized: boolean; alreadyFinalized: boolean; status: string; quota: QuotaStatus }
  | { errorResponse: Response }
> {
  const { data: rows, error } = await adminClient.rpc('finalize_ai_quota', {
    p_user_id: userId,
    p_reservation_id: reservationId,
    p_succeeded: succeeded,
  });

  if (error || !Array.isArray(rows) || rows.length === 0) {
    return { errorResponse: jsonResponse({ error: 'Unable to finalize AI quota usage.' }, 500) };
  }

  const row = rows[0] as QuotaFinalizeRow;
  if (row.status === 'expired') {
    return {
      errorResponse: jsonResponse(
        { error: 'AI quota reservation expired before completion. Please try again.' },
        504
      ),
    };
  }

  const quota: QuotaStatus = {
    allowed: row.account_used < row.account_limit && row.global_used < row.global_limit,
    account_used: row.account_used,
    account_limit: row.account_limit,
    global_used: row.global_used,
    global_limit: row.global_limit,
  };

  return {
    finalized: row.finalized,
    alreadyFinalized: row.already_finalized,
    status: row.status,
    quota,
  };
}
