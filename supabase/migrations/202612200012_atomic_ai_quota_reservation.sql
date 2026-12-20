-- LifeNest AI — Migration 0012: Database-Backed Atomic AI Quota Reservation & Persistent Failure Limiter
-- Reserves per-account (5/day) and global (250/day) capacity BEFORE calling Gemini using unique UUID
-- reservation IDs, enforces server-side limits (no caller-supplied limit parameters), expires stale
-- in-flight reservations after 90 seconds, ensures idempotent finalization, and tracks failed attempts
-- persistently across all Edge Function isolates.

BEGIN;

CREATE TABLE IF NOT EXISTS public.ai_quota_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'committed', 'released', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finalized_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS ai_quota_reservations_user_active_idx
  ON public.ai_quota_reservations (user_id, request_date, status, expires_at);

CREATE INDEX IF NOT EXISTS ai_quota_reservations_date_active_idx
  ON public.ai_quota_reservations (request_date, status, expires_at);

-- Strict read-only self-view for authenticated users; mutations happen strictly inside SECURITY DEFINER RPCs
REVOKE ALL ON TABLE public.ai_quota_reservations FROM anon, PUBLIC, service_role;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.ai_quota_reservations FROM authenticated;
GRANT SELECT ON TABLE public.ai_quota_reservations TO authenticated;

ALTER TABLE public.ai_quota_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_quota_reservations_select_own ON public.ai_quota_reservations;
CREATE POLICY ai_quota_reservations_select_own ON public.ai_quota_reservations
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

ALTER TABLE public.ai_usage
  ADD COLUMN IF NOT EXISTS failure_window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS failure_window_count INTEGER NOT NULL DEFAULT 0 CHECK (failure_window_count >= 0);

-- 1. Atomically reserve 1 AI quota slot BEFORE calling upstream Gemini
CREATE OR REPLACE FUNCTION public.reserve_ai_quota(
  p_user_id UUID
)
RETURNS TABLE (
  reservation_id UUID,
  allowed BOOLEAN,
  reason TEXT,
  account_used INTEGER,
  account_limit INTEGER,
  global_used INTEGER,
  global_limit INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c_daily_limit CONSTANT INTEGER := 5;
  c_global_daily_limit CONSTANT INTEGER := 250;
  c_max_failures_per_minute CONSTANT INTEGER := 3;
  c_reservation_ttl CONSTANT INTERVAL := interval '90 seconds';
  c_failure_window CONSTANT INTERVAL := interval '60 seconds';

  v_today DATE := CURRENT_DATE;
  v_usage public.ai_usage%ROWTYPE;
  v_recent_failures INTEGER := 0;
  v_user_active_reserved INTEGER := 0;
  v_global_committed INTEGER := 0;
  v_global_active_reserved INTEGER := 0;
  v_account_effective INTEGER := 0;
  v_global_effective INTEGER := 0;
  v_res_id UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User identity is required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'Authenticated user not found' USING ERRCODE = '23503';
  END IF;

  -- Serialize reservation and finalization transitions atomically per day/cluster
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('lifenest_ai_quota_lock'));

  INSERT INTO public.ai_usage (user_id, request_date, request_count)
  VALUES (p_user_id, v_today, 0)
  ON CONFLICT (user_id, request_date) DO NOTHING;

  SELECT *
  INTO v_usage
  FROM public.ai_usage
  WHERE user_id = p_user_id
    AND request_date = v_today
  FOR UPDATE;

  -- Recover any stale reservations from crashed/interrupted Edge Functions
  UPDATE public.ai_quota_reservations
  SET status = 'expired',
      finalized_at = now()
  WHERE request_date = v_today
    AND status = 'reserved'
    AND expires_at < now();

  v_recent_failures := CASE
    WHEN v_usage.failure_window_start < (now() - c_failure_window) THEN 0
    ELSE v_usage.failure_window_count
  END;

  SELECT count(*)::INTEGER
  INTO v_user_active_reserved
  FROM public.ai_quota_reservations
  WHERE user_id = p_user_id
    AND request_date = v_today
    AND status = 'reserved'
    AND expires_at >= now();

  SELECT coalesce(sum(request_count), 0)::INTEGER
  INTO v_global_committed
  FROM public.ai_usage
  WHERE request_date = v_today;

  SELECT count(*)::INTEGER
  INTO v_global_active_reserved
  FROM public.ai_quota_reservations
  WHERE request_date = v_today
    AND status = 'reserved'
    AND expires_at >= now();

  v_account_effective := v_usage.request_count + v_user_active_reserved;
  v_global_effective := v_global_committed + v_global_active_reserved;

  IF v_recent_failures >= c_max_failures_per_minute THEN
    RETURN QUERY SELECT
      NULL::UUID,
      false,
      'failure_burst_limit',
      v_account_effective,
      c_daily_limit,
      v_global_effective,
      c_global_daily_limit;
    RETURN;
  END IF;

  IF v_account_effective >= c_daily_limit OR v_global_effective >= c_global_daily_limit THEN
    RETURN QUERY SELECT
      NULL::UUID,
      false,
      CASE
        WHEN v_global_effective >= c_global_daily_limit THEN 'global_quota_reached'
        ELSE 'daily_quota_reached'
      END,
      v_account_effective,
      c_daily_limit,
      v_global_effective,
      c_global_daily_limit;
    RETURN;
  END IF;

  INSERT INTO public.ai_quota_reservations (user_id, request_date, status, expires_at)
  VALUES (p_user_id, v_today, 'reserved', now() + c_reservation_ttl)
  RETURNING id INTO v_res_id;

  RETURN QUERY SELECT
    v_res_id,
    true,
    'reserved',
    v_account_effective + 1,
    c_daily_limit,
    v_global_effective + 1,
    c_global_daily_limit;
END;
$$;

-- 2. Idempotently finalize a specific reservation (commit on success, release + persistent failure on error)
CREATE OR REPLACE FUNCTION public.finalize_ai_quota(
  p_user_id UUID,
  p_reservation_id UUID,
  p_succeeded BOOLEAN
)
RETURNS TABLE (
  finalized BOOLEAN,
  already_finalized BOOLEAN,
  status TEXT,
  account_used INTEGER,
  account_limit INTEGER,
  global_used INTEGER,
  global_limit INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c_daily_limit CONSTANT INTEGER := 5;
  c_global_daily_limit CONSTANT INTEGER := 250;
  c_failure_window CONSTANT INTERVAL := interval '60 seconds';

  v_res public.ai_quota_reservations%ROWTYPE;
  v_usage public.ai_usage%ROWTYPE;
  v_global_committed INTEGER := 0;
BEGIN
  IF p_user_id IS NULL OR p_reservation_id IS NULL THEN
    RAISE EXCEPTION 'Reservation identity and user identity are required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('lifenest_ai_quota_lock'));

  SELECT *
  INTO v_res
  FROM public.ai_quota_reservations
  WHERE id = p_reservation_id
    AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, 'not_found', 0, c_daily_limit, 0, c_global_daily_limit;
    RETURN;
  END IF;

  SELECT *
  INTO v_usage
  FROM public.ai_usage
  WHERE user_id = p_user_id
    AND request_date = v_res.request_date
  FOR UPDATE;

  IF v_res.status <> 'reserved' THEN
    SELECT coalesce(sum(request_count), 0)::INTEGER
    INTO v_global_committed
    FROM public.ai_usage
    WHERE request_date = v_res.request_date;

    RETURN QUERY SELECT
      false,
      true,
      v_res.status,
      coalesce(v_usage.request_count, 0),
      c_daily_limit,
      v_global_committed,
      c_global_daily_limit;
    RETURN;
  END IF;

  -- Reservation expired before finalization (interrupted worker)
  IF v_res.expires_at < now() THEN
    UPDATE public.ai_quota_reservations
    SET status = 'expired',
        finalized_at = now()
    WHERE id = v_res.id;

    SELECT coalesce(sum(request_count), 0)::INTEGER
    INTO v_global_committed
    FROM public.ai_usage
    WHERE request_date = v_res.request_date;

    RETURN QUERY SELECT
      false,
      false,
      'expired',
      coalesce(v_usage.request_count, 0),
      c_daily_limit,
      v_global_committed,
      c_global_daily_limit;
    RETURN;
  END IF;

  IF p_succeeded THEN
    UPDATE public.ai_quota_reservations
    SET status = 'committed',
        finalized_at = now()
    WHERE id = v_res.id;

    UPDATE public.ai_usage
    SET request_count = request_count + 1,
        failure_window_count = 0,
        updated_at = now()
    WHERE id = v_usage.id
    RETURNING * INTO v_usage;

    SELECT coalesce(sum(request_count), 0)::INTEGER
    INTO v_global_committed
    FROM public.ai_usage
    WHERE request_date = v_res.request_date;

    RETURN QUERY SELECT
      true,
      false,
      'committed',
      v_usage.request_count,
      c_daily_limit,
      v_global_committed,
      c_global_daily_limit;
    RETURN;
  END IF;

  -- Upstream AI call failed: release slot without consuming daily quota, record persistent failure burst
  UPDATE public.ai_quota_reservations
  SET status = 'released',
      finalized_at = now()
  WHERE id = v_res.id;

  UPDATE public.ai_usage
  SET failure_window_start = CASE
        WHEN failure_window_start < (now() - c_failure_window) THEN now()
        ELSE failure_window_start
      END,
      failure_window_count = CASE
        WHEN failure_window_start < (now() - c_failure_window) THEN 1
        ELSE failure_window_count + 1
      END,
      updated_at = now()
  WHERE id = v_usage.id
  RETURNING * INTO v_usage;

  SELECT coalesce(sum(request_count), 0)::INTEGER
  INTO v_global_committed
  FROM public.ai_usage
  WHERE request_date = v_res.request_date;

  RETURN QUERY SELECT
    true,
    false,
    'released',
    v_usage.request_count,
    c_daily_limit,
    v_global_committed,
    c_global_daily_limit;
END;
$$;

-- 3. Harden read-only quota status RPC (prevents caller-supplied limit bypass or direct p_increment abuse)
CREATE OR REPLACE FUNCTION public.check_and_consume_ai_quota(
  p_daily_limit INTEGER DEFAULT 5,
  p_global_daily_limit INTEGER DEFAULT 250,
  p_increment BOOLEAN DEFAULT false
)
RETURNS TABLE (
  allowed BOOLEAN,
  account_used INTEGER,
  account_limit INTEGER,
  global_used INTEGER,
  global_limit INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c_daily_limit CONSTANT INTEGER := 5;
  c_global_daily_limit CONSTANT INTEGER := 250;
  c_max_failures_per_minute CONSTANT INTEGER := 3;
  c_failure_window CONSTANT INTERVAL := interval '60 seconds';

  v_user_id UUID := auth.uid();
  v_today DATE := CURRENT_DATE;
  v_account_committed INTEGER := 0;
  v_account_reserved INTEGER := 0;
  v_global_committed INTEGER := 0;
  v_global_reserved INTEGER := 0;
  v_failure_window_start TIMESTAMPTZ;
  v_failure_window_count INTEGER := 0;
  v_recent_failures INTEGER := 0;
  v_account_effective INTEGER := 0;
  v_global_effective INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_increment IS TRUE THEN
    RAISE EXCEPTION 'Direct quota increment is disabled; use reserve_ai_quota' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(request_count, 0), failure_window_start, coalesce(failure_window_count, 0)
  INTO v_account_committed, v_failure_window_start, v_failure_window_count
  FROM public.ai_usage
  WHERE user_id = v_user_id
    AND request_date = v_today;

  v_account_committed := coalesce(v_account_committed, 0);

  SELECT count(*)::INTEGER
  INTO v_account_reserved
  FROM public.ai_quota_reservations
  WHERE user_id = v_user_id
    AND request_date = v_today
    AND status = 'reserved'
    AND expires_at >= now();

  SELECT coalesce(sum(request_count), 0)::INTEGER
  INTO v_global_committed
  FROM public.ai_usage
  WHERE request_date = v_today;

  SELECT count(*)::INTEGER
  INTO v_global_reserved
  FROM public.ai_quota_reservations
  WHERE request_date = v_today
    AND status = 'reserved'
    AND expires_at >= now();

  v_recent_failures := CASE
    WHEN v_failure_window_start IS NOT NULL AND v_failure_window_start >= (now() - c_failure_window)
      THEN v_failure_window_count
    ELSE 0
  END;

  v_account_effective := v_account_committed + v_account_reserved;
  v_global_effective := v_global_committed + v_global_reserved;

  RETURN QUERY SELECT
    (v_account_effective < c_daily_limit
     AND v_global_effective < c_global_daily_limit
     AND v_recent_failures < c_max_failures_per_minute),
    v_account_effective,
    c_daily_limit,
    v_global_effective,
    c_global_daily_limit;
END;
$$;

-- Strict execution permissions: reservation/finalization RPCs are restricted to backend Edge Functions (service_role)
REVOKE ALL ON FUNCTION public.reserve_ai_quota(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_quota(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_ai_quota(UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_ai_quota(UUID, UUID, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.check_and_consume_ai_quota(INTEGER, INTEGER, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_and_consume_ai_quota(INTEGER, INTEGER, BOOLEAN) TO authenticated;

COMMIT;
