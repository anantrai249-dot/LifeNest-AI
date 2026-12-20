-- LifeNest AI — Document Storage & Table Verification Script
-- Run in Supabase SQL Editor after applying migrations 0001 through 0008.

-- 1. Verify private bucket configuration
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'medical-documents';

-- 2. Verify storage.objects RLS policies for SELECT, INSERT, UPDATE, DELETE
SELECT policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname LIKE 'medical_documents_%'
ORDER BY cmd;

-- 3. Verify public.documents RLS status and policies
SELECT relname AS table_name, relrowsecurity AS rls_enabled
FROM pg_class
WHERE relnamespace = 'public'::regnamespace
  AND relname = 'documents';

SELECT policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'documents'
ORDER BY cmd;
