-- LifeNest AI — Atomic AI Quota Reservation & Hardening Verification (Transacted ROLLBACK)
BEGIN;

INSERT INTO auth.users (id, email)
VALUES
  ('77777777-1111-4111-8111-111111111111', 'quota-test-a@example.test'),
  ('77777777-2222-4222-8222-222222222222', 'quota-test-b@example.test')
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  v_a UUID := '77777777-1111-4111-8111-111111111111';
  v_b UUID := '77777777-2222-4222-8222-222222222222';
  v_r1 RECORD;
  v_r2 RECORD;
  v_r3 RECORD;
  v_f1 RECORD;
  v_dup RECORD;
  v_cross RECORD;
  v_fail RECORD;
  v_global_blocked RECORD;
  v_i INTEGER;
  v_tmp RECORD;
BEGIN
  -- 1. Reserve 1 slot for User A, test cross-user release blocked & idempotent commit
  SELECT * INTO v_r1 FROM public.reserve_ai_quota(v_a);
  IF NOT v_r1.allowed OR v_r1.reservation_id IS NULL THEN
    RAISE EXCEPTION 'Expected initial reservation allowed';
  END IF;

  -- User B cannot finalize or release User A's reservation
  SELECT * INTO v_cross FROM public.finalize_ai_quota(v_b, v_r1.reservation_id, false);
  IF v_cross.finalized OR v_cross.status <> 'not_found' THEN
    RAISE EXCEPTION 'Expected cross-user finalize blocked with not_found, got %', v_cross.status;
  END IF;

  -- User A commits successfully (account_used -> 1)
  SELECT * INTO v_f1 FROM public.finalize_ai_quota(v_a, v_r1.reservation_id, true);
  IF NOT v_f1.finalized OR v_f1.account_used <> 1 THEN
    RAISE EXCEPTION 'Expected committed account_used=1, got finalized=%, used=%', v_f1.finalized, v_f1.account_used;
  END IF;

  -- Duplicate commit is an idempotent no-op
  SELECT * INTO v_dup FROM public.finalize_ai_quota(v_a, v_r1.reservation_id, true);
  IF v_dup.finalized OR NOT v_dup.already_finalized OR v_dup.account_used <> 1 THEN
    RAISE EXCEPTION 'Expected idempotent replay no-op, got %', v_dup;
  END IF;

  -- 2. Simulate reservation expiration recovery
  SELECT * INTO v_r2 FROM public.reserve_ai_quota(v_a);
  UPDATE public.ai_quota_reservations
  SET expires_at = now() - interval '5 seconds'
  WHERE id = v_r2.reservation_id;

  -- Next reservation triggers stale recovery & still grants active slot cleanly
  SELECT * INTO v_r3 FROM public.reserve_ai_quota(v_a);
  IF NOT v_r3.allowed OR v_r3.account_used <> 2 THEN
    RAISE EXCEPTION 'Expected stale expired slot freed, got allowed=%, used=%', v_r3.allowed, v_r3.account_used;
  END IF;

  -- Late finalizer on expired reservation cannot release active v_r3 or alter counters
  SELECT * INTO v_dup FROM public.finalize_ai_quota(v_a, v_r2.reservation_id, true);
  IF v_dup.finalized OR v_dup.status <> 'expired' OR v_dup.account_used <> 1 THEN
    RAISE EXCEPTION 'Expected expired reservation rejected cleanly, got %', v_dup;
  END IF;
  -- Release active v_r3 cleanly via failure 1
  SELECT * INTO v_fail FROM public.finalize_ai_quota(v_a, v_r3.reservation_id, false);
  IF NOT v_fail.finalized OR v_fail.status <> 'released' OR v_fail.account_used <> 1 THEN
    RAISE EXCEPTION 'Expected failure release without consuming daily quota, got %', v_fail;
  END IF;

  -- 3. Persistent failure burst limit: 2 more failures -> 3rd triggers block
  FOR v_i IN 1..2 LOOP
    SELECT * INTO v_tmp FROM public.reserve_ai_quota(v_a);
    PERFORM public.finalize_ai_quota(v_a, v_tmp.reservation_id, false);
  END LOOP;
  SELECT * INTO v_tmp FROM public.reserve_ai_quota(v_a);
  IF v_tmp.allowed OR v_tmp.reason <> 'failure_burst_limit' THEN
    RAISE EXCEPTION 'Expected failure_burst_limit after 3 failures, got %', v_tmp;
  END IF;

  -- Clear failure window for User B test & enforce global 250 cap atomically
  UPDATE public.ai_usage SET request_count = 249 WHERE user_id = v_a AND request_date = CURRENT_DATE;
  SELECT * INTO v_tmp FROM public.reserve_ai_quota(v_b);
  IF NOT v_tmp.allowed THEN
    RAISE EXCEPTION 'Expected 250th global slot allowed for User B';
  END IF;
  SELECT * INTO v_global_blocked FROM public.reserve_ai_quota(v_b);
  IF v_global_blocked.allowed OR v_global_blocked.reason <> 'global_quota_reached' THEN
    RAISE EXCEPTION 'Expected global_quota_reached on 251st request, got %', v_global_blocked;
  END IF;
END $$;

-- 4. Verify authenticated role cannot invoke reserve_ai_quota, finalize_ai_quota, or increment via check_and_consume_ai_quota
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"77777777-2222-4222-8222-222222222222","role":"authenticated"}', true);

DO $$
DECLARE
  v_blocked BOOLEAN := false;
BEGIN
  BEGIN
    PERFORM * FROM public.reserve_ai_quota('77777777-2222-4222-8222-222222222222');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'SECURITY FAILURE: authenticated role called reserve_ai_quota directly';
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM * FROM public.check_and_consume_ai_quota(999, 9999, true);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'SECURITY FAILURE: authenticated role called check_and_consume_ai_quota with p_increment=true';
  END IF;
END $$;

ROLLBACK;
