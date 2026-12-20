-- LifeNest AI — Phase 2 Migration 0004: Private Document Storage Bucket & Policies
-- Ensures medical documents are private and strictly scoped by user_id folder prefix.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'medical-documents',
  'medical-documents',
  false,
  5242880,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Drop existing policies if re-running idempotently
DROP POLICY IF EXISTS medical_documents_select_own ON storage.objects;
DROP POLICY IF EXISTS medical_documents_insert_own ON storage.objects;
DROP POLICY IF EXISTS medical_documents_update_own ON storage.objects;
DROP POLICY IF EXISTS medical_documents_delete_own ON storage.objects;

CREATE POLICY medical_documents_select_own ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'medical-documents'
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

CREATE POLICY medical_documents_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'medical-documents'
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

CREATE POLICY medical_documents_update_own ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'medical-documents'
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'medical-documents'
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

CREATE POLICY medical_documents_delete_own ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'medical-documents'
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );
