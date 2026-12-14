-- LifeNest AI — Phase 7 Migration 0005: Atomic Medicine Stock Refill RPC
-- Atomically increments medicine inventory for the verified authenticated user.

CREATE OR REPLACE FUNCTION public.refill_medicine_stock(
  p_medicine_id UUID,
  p_added_quantity INTEGER
)
RETURNS public.medicines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_updated public.medicines%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_added_quantity IS NULL OR p_added_quantity < 1 OR p_added_quantity > 1000 THEN
    RAISE EXCEPTION 'Refill quantity must be between 1 and 1000' USING ERRCODE = '22023';
  END IF;

  UPDATE public.medicines
  SET current_stock = current_stock + p_added_quantity
  WHERE id = p_medicine_id
    AND user_id = v_user_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Medicine not found for current account' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.refill_medicine_stock(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refill_medicine_stock(UUID, INTEGER) TO authenticated;
