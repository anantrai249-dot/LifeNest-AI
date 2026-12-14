-- LifeNest AI — Phase 2 Migration 0003: Atomic Functions, Quota Guards & Profile Trigger

-- 1. Provision profile automatically when a new Supabase Auth user is created
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, full_name)
  VALUES (
    NEW.id,
    coalesce(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 2. Atomic tablet consumption / skip RPC (prevents negative stock & duplicate deductions)
CREATE OR REPLACE FUNCTION public.record_tablet_consumption(
  p_medicine_id UUID,
  p_reminder_id UUID DEFAULT NULL,
  p_scheduled_at TIMESTAMPTZ DEFAULT NULL,
  p_tablets_taken INTEGER DEFAULT 1,
  p_status TEXT DEFAULT 'taken'
)
RETURNS public.medicine_logs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_medicine public.medicines%ROWTYPE;
  v_reminder_exists BOOLEAN;
  v_effective_qty INTEGER;
  v_log public.medicine_logs%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('taken', 'skipped') THEN
    RAISE EXCEPTION 'Invalid consumption status' USING ERRCODE = '22023';
  END IF;

  IF p_status = 'taken' AND (p_tablets_taken IS NULL OR p_tablets_taken < 1 OR p_tablets_taken > 20) THEN
    RAISE EXCEPTION 'Tablets taken must be between 1 and 20' USING ERRCODE = '22023';
  END IF;

  IF p_reminder_id IS NOT NULL AND p_scheduled_at IS NULL THEN
    RAISE EXCEPTION 'scheduled_at is required when reminder_id is provided' USING ERRCODE = '22023';
  END IF;

  -- Lock medicine row owned by the authenticated user
  SELECT *
  INTO v_medicine
  FROM public.medicines
  WHERE id = p_medicine_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Medicine not found for current account' USING ERRCODE = 'P0002';
  END IF;

  IF p_reminder_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.tablet_reminders
      WHERE id = p_reminder_id
        AND user_id = v_user_id
        AND medicine_id = p_medicine_id
    )
    INTO v_reminder_exists;

    IF NOT v_reminder_exists THEN
      RAISE EXCEPTION 'Reminder does not match medicine and account' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_effective_qty := CASE WHEN p_status = 'taken' THEN p_tablets_taken ELSE 0 END;

  IF p_status = 'taken' THEN
    IF v_medicine.current_stock < v_effective_qty THEN
      RAISE EXCEPTION 'Insufficient medicine stock remaining' USING ERRCODE = '22023';
    END IF;

    UPDATE public.medicines
    SET current_stock = current_stock - v_effective_qty
    WHERE id = p_medicine_id
      AND user_id = v_user_id;
  END IF;

  INSERT INTO public.medicine_logs (
    user_id,
    medicine_id,
    reminder_id,
    scheduled_at,
    tablets_taken,
    status
  )
  VALUES (
    v_user_id,
    p_medicine_id,
    p_reminder_id,
    p_scheduled_at,
    v_effective_qty,
    p_status
  )
  RETURNING * INTO v_log;

  RETURN v_log;
END;
$$;

REVOKE ALL ON FUNCTION public.record_tablet_consumption(UUID, UUID, TIMESTAMPTZ, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_tablet_consumption(UUID, UUID, TIMESTAMPTZ, INTEGER, TEXT) TO authenticated;

-- 3. Enforce prototype resource limits at the database boundary
CREATE OR REPLACE FUNCTION public.enforce_family_member_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.family_members
  WHERE user_id = NEW.user_id;

  IF v_count >= 10 THEN
    RAISE EXCEPTION 'Maximum limit of 10 family profiles per account reached' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_family_member_limit ON public.family_members;
CREATE TRIGGER check_family_member_limit
  BEFORE INSERT ON public.family_members
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_family_member_limit();

CREATE OR REPLACE FUNCTION public.enforce_document_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
  v_total_bytes BIGINT;
BEGIN
  SELECT count(*), coalesce(sum(file_size), 0)
  INTO v_count, v_total_bytes
  FROM public.documents
  WHERE user_id = NEW.user_id;

  IF v_count >= 50 THEN
    RAISE EXCEPTION 'Maximum limit of 50 documents per account reached' USING ERRCODE = 'P0001';
  END IF;

  IF (v_total_bytes + NEW.file_size) > 26214400 THEN
    RAISE EXCEPTION 'Maximum document storage limit of 25 MB per account exceeded' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_document_limits ON public.documents;
CREATE TRIGGER check_document_limits
  BEFORE INSERT ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_document_limits();

CREATE OR REPLACE FUNCTION public.enforce_active_reminder_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_active_count INTEGER;
BEGIN
  IF NEW.is_active IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_active_count
  FROM public.tablet_reminders
  WHERE user_id = NEW.user_id
    AND is_active = true
    AND id IS DISTINCT FROM NEW.id;

  IF v_active_count >= 30 THEN
    RAISE EXCEPTION 'Maximum limit of 30 active tablet reminders per account reached' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_active_reminder_limit ON public.tablet_reminders;
CREATE TRIGGER check_active_reminder_limit
  BEFORE INSERT OR UPDATE OF is_active ON public.tablet_reminders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_active_reminder_limit();
