-- LifeNest AI — Phase 2 Two-Account RLS & Ownership Isolation Verification Script
-- Run this script inside Supabase SQL Editor. Everything executes in a transaction and rolls back.

BEGIN;

-- Create two synthetic test accounts in auth.users
INSERT INTO auth.users (id, email)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'account-a-synthetic@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'account-b-synthetic@example.test')
ON CONFLICT (id) DO NOTHING;

-- Act as Account A
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

INSERT INTO public.family_members (id, user_id, full_name, relationship)
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Member A', 'self');

INSERT INTO public.documents (id, user_id, member_id, title, document_type, storage_path, file_size, mime_type)
VALUES (
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'Synthetic Rx A',
  'prescription',
  '11111111-1111-4111-8111-111111111111/dddddddd-dddd-4ddd-8ddd-dddddddddddd/rx.pdf',
  1024,
  'application/pdf'
);

INSERT INTO public.medicines (id, user_id, member_id, prescription_id, medicine_name, current_stock)
VALUES (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  'Synthetic Vitamin D3',
  10
);

-- Verify atomic consumption decrements stock from 10 -> 8
SELECT public.record_tablet_consumption(
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  NULL,
  NULL,
  2,
  'taken'
);

DO $$
DECLARE
  v_stock INTEGER;
BEGIN
  SELECT current_stock INTO v_stock
  FROM public.medicines
  WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  IF v_stock <> 8 THEN
    RAISE EXCEPTION 'Expected stock 8 after consuming 2 tablets, got %', v_stock;
  END IF;
END $$;

-- Switch to Account B and verify strict isolation
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

DO $$
DECLARE
  v_visible_count INTEGER;
  v_fk_blocked BOOLEAN := false;
BEGIN
  -- 1. Account B must see zero records belonging to Account A
  SELECT count(*) INTO v_visible_count FROM public.family_members;
  IF v_visible_count <> 0 THEN
    RAISE EXCEPTION 'RLS isolation breach: Account B saw % family_members', v_visible_count;
  END IF;

  SELECT count(*) INTO v_visible_count FROM public.documents;
  IF v_visible_count <> 0 THEN
    RAISE EXCEPTION 'RLS isolation breach: Account B saw % documents', v_visible_count;
  END IF;

  SELECT count(*) INTO v_visible_count FROM public.medicines;
  IF v_visible_count <> 0 THEN
    RAISE EXCEPTION 'RLS isolation breach: Account B saw % medicines', v_visible_count;
  END IF;

  -- 2. Account B must NOT be able to link its own medicine to Account A's member_id
  BEGIN
    INSERT INTO public.medicines (user_id, member_id, medicine_name, current_stock)
    VALUES (
      '22222222-2222-4222-8222-222222222222',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'Cross-Account Link Attempt',
      5
    );
  EXCEPTION WHEN foreign_key_violation THEN
    v_fk_blocked := true;
  END;

  IF NOT v_fk_blocked THEN
    RAISE EXCEPTION 'Ownership FK failure: cross-account member_id link was allowed';
  END IF;
END $$;

-- Verify anon role cannot read personal records
SET LOCAL ROLE anon;
DO $$
DECLARE
  v_anon_blocked BOOLEAN := false;
BEGIN
  BEGIN
    PERFORM count(*) FROM public.documents;
  EXCEPTION WHEN insufficient_privilege THEN
    v_anon_blocked := true;
  END;

  IF NOT v_anon_blocked THEN
    RAISE EXCEPTION 'Security failure: anon role was able to query public.documents';
  END IF;
END $$;

ROLLBACK;
