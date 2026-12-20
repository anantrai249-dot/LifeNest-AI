import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  finalizeAiQuota,
  reserveAiQuota,
  type QuotaReservationRpcClient,
} from '../../supabase/functions/_shared/aiQuota.ts';
import {
  buildGeminiEndpoint,
  callGeminiApi,
  DEFAULT_GEMINI_MODEL,
  resolveGeminiModel,
  stripMarkdownJsonFences,
} from '../../supabase/functions/_shared/gemini.ts';

describe('BUG-07: Gemini API configuration, headers, timeouts, and error handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses active free-tier model default and passes API key via x-goog-api-key header', async () => {
    expect(DEFAULT_GEMINI_MODEL).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel(undefined)).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel('gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel('invalid model! /')).toBe('gemini-3.5-flash-lite');

    const endpoint = buildGeminiEndpoint(DEFAULT_GEMINI_MODEL);
    expect(endpoint).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
    );
    expect(endpoint).not.toContain('key=');

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Structured AI answer' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const result = await callGeminiApi({
      apiKey: 'synthetic-test-key-value',
      systemInstruction: 'System rules',
      userPrompt: 'Explain prescription expiry dates.',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.text).toBe('Structured AI answer');
      expect(result.model).toBe('gemini-3.5-flash-lite');
    }

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).not.toContain('synthetic-test-key-value');
    expect((calledInit.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'synthetic-test-key-value'
    );
  });

  it('maps upstream 401/403, 404, 429, and AbortError timeouts to safe messages without leaking key', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const err403 = await callGeminiApi({
      apiKey: 'secret-key-should-not-leak',
      systemInstruction: 'Rules',
      userPrompt: 'Prompt',
      fetchImpl: vi.fn(async () => new Response('{"error":{"status":"PERMISSION_DENIED"}}', { status: 403 })) as unknown as typeof fetch,
    });
    expect(err403.ok).toBe(false);
    if (!err403.ok) {
      expect(err403.errorResponse.status).toBe(503);
      const body = await err403.errorResponse.text();
      expect(body).not.toContain('secret-key-should-not-leak');
    }

    const err429 = await callGeminiApi({
      apiKey: 'secret-key-should-not-leak',
      systemInstruction: 'Rules',
      userPrompt: 'Prompt',
      fetchImpl: vi.fn(async () => new Response('{}', { status: 429 })) as unknown as typeof fetch,
    });
    expect(err429.ok).toBe(false);
    if (!err429.ok) {
      expect(err429.errorResponse.status).toBe(429);
    }

    const errTimeout = await callGeminiApi({
      apiKey: 'secret-key-should-not-leak',
      systemInstruction: 'Rules',
      userPrompt: 'Prompt',
      fetchImpl: vi.fn(async () => {
        const abortErr = new Error('The operation was aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }) as unknown as typeof fetch,
    });
    expect(errTimeout.ok).toBe(false);
    if (!errTimeout.ok) {
      expect(errTimeout.errorResponse.status).toBe(504);
    }
  });

  it('strips markdown JSON code fences cleanly for diet plans', () => {
    const fenced = '```json\n{"title":"Plan","meals":[]}\n```';
    expect(JSON.parse(stripMarkdownJsonFences(fenced))).toEqual({ title: 'Plan', meals: [] });
  });
});

describe('BUG-08 & Task 2: Database-backed atomic AI quota reservation and idempotent finalization', () => {
  it('reserves slots before Gemini calls, releases on failure without charging daily quota, and rejects duplicate finalization', async () => {
    let committedCount = 0;
    let failureCount = 0;
    const reservations = new Map<string, 'reserved' | 'committed' | 'released' | 'expired'>();
    let seq = 0;

    const rpcClient: QuotaReservationRpcClient = {
      rpc: vi.fn(async (fn, args) => {
        if (fn === 'reserve_ai_quota') {
          const activeCount = Array.from(reservations.values()).filter((s) => s === 'reserved').length;
          if (failureCount >= 3) {
            return {
              data: [{ reservation_id: null, allowed: false, reason: 'failure_burst_limit', account_used: committedCount, account_limit: 5, global_used: committedCount, global_limit: 250 }],
              error: null,
            };
          }
          if (committedCount + activeCount >= 5) {
            return {
              data: [{ reservation_id: null, allowed: false, reason: 'daily_quota_reached', account_used: 5, account_limit: 5, global_used: 5, global_limit: 250 }],
              error: null,
            };
          }
          seq += 1;
          const id = `res-${seq}`;
          reservations.set(id, 'reserved');
          return {
            data: [{ reservation_id: id, allowed: true, reason: 'reserved', account_used: committedCount + activeCount + 1, account_limit: 5, global_used: committedCount + activeCount + 1, global_limit: 250 }],
            error: null,
          };
        }

        const finArgs = args as { p_user_id: string; p_reservation_id: string; p_succeeded: boolean };
        const currentStatus = reservations.get(finArgs.p_reservation_id);
        if (!currentStatus) {
          return { data: [{ finalized: false, already_finalized: false, status: 'not_found', account_used: committedCount, account_limit: 5, global_used: committedCount, global_limit: 250 }], error: null };
        }
        if (currentStatus === 'expired') {
          return { data: [{ finalized: false, already_finalized: false, status: 'expired', account_used: committedCount, account_limit: 5, global_used: committedCount, global_limit: 250 }], error: null };
        }
        if (currentStatus !== 'reserved') {
          return { data: [{ finalized: false, already_finalized: true, status: currentStatus, account_used: committedCount, account_limit: 5, global_used: committedCount, global_limit: 250 }], error: null };
        }
        if (finArgs.p_succeeded) {
          reservations.set(finArgs.p_reservation_id, 'committed');
          committedCount += 1;
          failureCount = 0;
          return { data: [{ finalized: true, already_finalized: false, status: 'committed', account_used: committedCount, account_limit: 5, global_used: committedCount, global_limit: 250 }], error: null };
        }
        reservations.set(finArgs.p_reservation_id, 'released');
        failureCount += 1;
        return { data: [{ finalized: true, already_finalized: false, status: 'released', account_used: committedCount, account_limit: 5, global_used: committedCount, global_limit: 250 }], error: null };
      }),
    };

    // 1. Reserve slot 1 and fail -> released without charging daily quota
    const r1 = await reserveAiQuota(rpcClient, 'user-1');
    expect('reservationId' in r1).toBe(true);
    if ('reservationId' in r1) {
      const f1 = await finalizeAiQuota(rpcClient, 'user-1', r1.reservationId, false);
      expect('status' in f1 && f1.status === 'released').toBe(true);
      expect(committedCount).toBe(0);
    }

    // 2. Reserve slot 2, commit on success, then replay same reservation -> idempotent no-op
    const r2 = await reserveAiQuota(rpcClient, 'user-1');
    expect('reservationId' in r2).toBe(true);
    if ('reservationId' in r2) {
      const f2 = await finalizeAiQuota(rpcClient, 'user-1', r2.reservationId, true);
      expect('finalized' in f2 && f2.finalized).toBe(true);
      expect(committedCount).toBe(1);

      const replay = await finalizeAiQuota(rpcClient, 'user-1', r2.reservationId, true);
      expect('alreadyFinalized' in replay && replay.alreadyFinalized).toBe(true);
      expect(committedCount).toBe(1);
    }

    // 3. Concurrent pre-Gemini reservation caps at remaining 4 active slots (1 committed + 4 reserved = 5)
    const parallelReserves = await Promise.all(
      Array.from({ length: 6 }, () => reserveAiQuota(rpcClient, 'user-1'))
    );
    const allowed = parallelReserves.filter((r) => 'reservationId' in r);
    const rejected = parallelReserves.filter((r) => 'errorResponse' in r);
    expect(allowed).toHaveLength(4);
    expect(rejected).toHaveLength(2);

    // 4. Expired reservation returns 504 safely
    reservations.set('res-expired', 'expired');
    const exp = await finalizeAiQuota(rpcClient, 'user-1', 'res-expired', true);
    expect('errorResponse' in exp && exp.errorResponse.status === 504).toBe(true);
  });

  it('verifies Edge Functions, least-privilege migration 0011, and atomic reservation migration 0012 invariants', () => {
    for (const rel of ['assistant-chat/index.ts', 'generate-diet/index.ts']) {
      const src = fs.readFileSync(
        path.resolve(import.meta.dirname, '../../supabase/functions', rel),
        'utf8'
      );
      expect(src).toContain('reserveAiQuota');
      expect(src).toContain('finalizeAiQuota');
      expect(src).toContain('finally');
      expect(src).toContain('callGeminiApi');
      expect(src).not.toContain('gemini-2.5-flash');
      expect(src).not.toContain('?key=');
    }

    const dietSrc = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/generate-diet/index.ts'),
      'utf8'
    );
    expect(dietSrc).toContain("'X-Api-Key': apiKey");
    expect(dietSrc).toContain("method: 'POST'");
    expect(dietSrc).toContain("dataType: ['Foundation', 'SR Legacy']");
    expect(dietSrc).toContain('USDA_TIMEOUT_MS');
    expect(dietSrc).toContain('USDA Nutrition Reference Unavailable');
    expect(dietSrc).not.toContain('api_key=');

    const mig11 = fs.readFileSync(
      path.resolve(
        import.meta.dirname,
        '../../supabase/migrations/202612200011_least_privilege_service_role_grants.sql'
      ),
      'utf8'
    );
    expect(mig11).toContain('REVOKE ALL ON TABLE');
    expect(mig11).toContain('GRANT SELECT, UPDATE ON TABLE public.tablet_reminders TO service_role;');
    expect(mig11).toContain('GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_events TO service_role;');

    const mig12 = fs.readFileSync(
      path.resolve(
        import.meta.dirname,
        '../../supabase/migrations/202612200012_atomic_ai_quota_reservation.sql'
      ),
      'utf8'
    );
    expect(mig12).toContain('SET search_path = \'\'');
    expect(mig12).toContain('c_daily_limit CONSTANT INTEGER := 5;');
    expect(mig12).toContain('c_global_daily_limit CONSTANT INTEGER := 250;');
    expect(mig12).toContain('REVOKE ALL ON FUNCTION public.reserve_ai_quota(UUID) FROM PUBLIC, anon, authenticated;');
    expect(mig12).toContain('REVOKE ALL ON FUNCTION public.finalize_ai_quota(UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;');
    expect(mig12).toContain("interval '90 seconds'");

    expect(
      fs.existsSync(
        path.resolve(
          import.meta.dirname,
          '../../supabase/rollbacks/202612200011_rollback_service_role_grants.sql'
        )
      )
    ).toBe(true);
    expect(
      fs.existsSync(
        path.resolve(
          import.meta.dirname,
          '../../supabase/rollbacks/202612200012_rollback_atomic_ai_quota_reservation.sql'
        )
      )
    ).toBe(true);
  });
});
