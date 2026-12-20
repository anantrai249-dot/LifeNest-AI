import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildUserDocumentPath, sanitizeStorageFileName } from '@/lib/storagePaths';

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../supabase/migrations');

function readAllMigrations(): string {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  return files.map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8')).join('\n');
}

const EXPECTED_TABLES = [
  'profiles',
  'family_members',
  'documents',
  'medicines',
  'tablet_reminders',
  'medicine_logs',
  'health_checkups',
  'diet_preferences',
  'diet_plans',
  'conversations',
  'messages',
  'push_subscriptions',
  'ai_usage',
  'notification_events',
] as const;

describe('Phase 2 database schema & RLS security verification', () => {
  const sql = readAllMigrations();

  it('defines all 14 planned tables and enables RLS on every single one', () => {
    for (const table of EXPECTED_TABLES) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`, 'i'));
      expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`, 'i'));
      expect(sql).toMatch(new RegExp(`CREATE POLICY ${table}_select_own ON public\\.${table}`, 'i'));
    }
  });

  it('revokes anon/public access and never uses permissive USING (true) bypasses', () => {
    expect(sql).toMatch(/REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, PUBLIC;/i);
    expect(sql).not.toMatch(/GRANT .* TO anon\b/i);
    expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(sql).not.toMatch(/WITH CHECK\s*\(\s*true\s*\)/i);
  });

  it('enforces ownership-aware composite foreign keys for cross-table links', () => {
    expect(sql).toMatch(/FOREIGN KEY \(member_id, user_id\)\s+REFERENCES public\.family_members\(id, user_id\)/i);
    expect(sql).toMatch(/FOREIGN KEY \(prescription_id, user_id\)\s+REFERENCES public\.documents\(id, user_id\)/i);
    expect(sql).toMatch(/FOREIGN KEY \(medicine_id, user_id\)\s+REFERENCES public\.medicines\(id, user_id\)/i);
    expect(sql).toMatch(/FOREIGN KEY \(reminder_id, user_id\)\s+REFERENCES public\.tablet_reminders\(id, user_id\)/i);
    expect(sql).toMatch(/FOREIGN KEY \(related_document_id, user_id\)\s+REFERENCES public\.documents\(id, user_id\)/i);
    expect(sql).toMatch(/FOREIGN KEY \(conversation_id, user_id\)\s+REFERENCES public\.conversations\(id, user_id\)/i);
  });

  it('prevents negative stock, duplicate slot deductions, and unauthenticated RPC calls', () => {
    expect(sql).toMatch(/CHECK\s*\(\s*current_stock\s*>=\s*0\s*\)/i);
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS medicine_logs_unique_reminder_slot_idx/i);
    expect(sql).toMatch(/CONSTRAINT notification_events_reminder_slot_unique UNIQUE \(reminder_id, scheduled_at\)/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.record_tablet_consumption/i);
    expect(sql).toMatch(/v_user_id UUID := auth\.uid\(\);/i);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.record_tablet_consumption.*FROM PUBLIC, anon;/i);
  });

  it('configures private medical-documents bucket with user-folder RLS', () => {
    expect(sql).toMatch(/'medical-documents',\s*'medical-documents',\s*false/i);
    expect(sql).toMatch(/\(storage\.foldername\(name\)\)\[1\]\s*=\s*\(SELECT auth\.uid\(\)::text\)/i);
  });

  it('builds safe user-scoped storage paths and rejects invalid UUIDs', () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const docId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

    const pathResult = buildUserDocumentPath(userId, docId, '../../my prescription (1).pdf');
    expect(pathResult).toBe(`${userId}/${docId}/my_prescription_1_.pdf`);
    expect(sanitizeStorageFileName('../..')).toBe('document');

    expect(() => buildUserDocumentPath('not-a-uuid', docId, 'rx.pdf')).toThrow();
  });

  it('configures medicine_catalog as read-only for authenticated users with autocomplete and FTS indexes', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.medicine_catalog\b/i);
    expect(sql).toMatch(/ALTER TABLE public\.medicine_catalog ENABLE ROW LEVEL SECURITY;/i);
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.medicine_catalog FROM anon, PUBLIC;/i);
    expect(sql).toMatch(/GRANT SELECT ON TABLE public\.medicine_catalog TO authenticated;/i);
    expect(sql).toMatch(
      /CREATE POLICY medicine_catalog_select_authenticated ON public\.medicine_catalog\s+FOR SELECT TO authenticated\s+USING \(\(SELECT auth\.uid\(\)\) IS NOT NULL\);/i
    );
    expect(sql).not.toMatch(/CREATE POLICY .* ON public\.medicine_catalog\s+FOR (INSERT|UPDATE|DELETE)/i);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS medicine_catalog_normalized_prefix_idx/i);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS medicine_catalog_name_trgm_idx/i);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS medicine_catalog_search_vector_gin_idx/i);
  });
});
