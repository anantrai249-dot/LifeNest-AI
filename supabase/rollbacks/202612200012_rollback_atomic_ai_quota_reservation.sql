-- Rollback script for 202612200012_atomic_ai_quota_reservation.sql
-- Restores migration 202612140007 check_and_consume_ai_quota and removes reservation table/RPCs.

BEGIN;

DROP FUNCTION IF EXISTS public.reserve_ai_quota(UUID);
DROP FUNCTION IF EXISTS public.finalize_ai_quota(UUID, UUID, BOOLEAN);
DROP TABLE IF EXISTS public.ai_quota_reservations;

ALTER TABLE public.ai_usage
  DROP COLUMN IF EXISTS failure_window_start,
  DROP COLUMN IF EXISTS failure_window_count;

CREATE OR REPLACE FUNCTION public.check_and_consume_ai_quota(
  p_daily_limit INTEGER DEFAULT 5,
  p_global_daily_limit INTEGER DEFAULT 250,
  p_increment BOOLEAN DEFAULT true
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
  v_user_id UUID := auth.uid();
  v_today DATE := CURRENT_DATE;
  v_account_count INTEGER := 0;
  v_global_count INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_daily_limit < 1 OR p_global_daily_limit < 1 THEN
    RAISE EXCEPTION 'Invalid quota limits' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.ai_usage (user_id, request_date, request_count)
  VALUES (v_user_id, v_today, 0)
  ON CONFLICT (user_id, request_date) DO NOTHING;

  SELECT request_count INTO v_account_count
  FROM public.ai_usage
  WHERE user_id = v_user_id
    AND request_date = v_today
  FOR UPDATE;

  SELECT coalesce(sum(request_count), 0)::INTEGER INTO v_global_count
  FROM public.ai_usage
  WHERE request_date = v_today;

  IF v_account_count >= p_daily_limit OR v_global_count >= p_global_daily_limit THEN
    RETURN QUERY SELECT false, v_account_count, p_daily_limit, v_global_count, p_global_daily_limit;
    RETURN;
  END IF;

  IF p_increment THEN
    UPDATE public.ai_usage
    SET request_count = request_count + 1
    WHERE user_id = v_user_id
      AND request_date = v_today
    RETURNING request_count INTO v_account_count;

    v_global_count := v_global_count + 1;
  END IF;

  RETURN QUERY SELECT true, v_account_count, p_daily_limit, v_global_count, p_global_daily_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_consume_ai_quota(INTEGER, INTEGER, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_and_consume_ai_quota(INTEGER, INTEGER, BOOLEAN) TO authenticated;

COMMIT;
