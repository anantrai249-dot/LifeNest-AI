# LifeNest AI — Database Schema (Phase 2 Migrations Authored)

> **Status:** SQL migrations and TypeScript types authored in Phase 2 (`supabase/migrations/` and `src/types/database.ts`).  
> **Remote Execution Status:** Pending manual execution in the Supabase SQL Editor (no local Docker/Supabase CLI is used, and remote credentials are not connected in this environment).

## 1. Migration Files

1. `supabase/migrations/202612140001_init_core_schema.sql` — Creates all 14 normalized PostgreSQL tables, `updated_at` triggers, check constraints, composite `(id, user_id)` unique keys, ownership-aware composite foreign keys, GIN full-text search index on `documents.search_vector`, and partial unique indexes.
2. `supabase/migrations/202612140002_rls_and_grants.sql` — Revokes all `anon`/`PUBLIC` privileges, grants least-privilege permissions to `authenticated`, enables RLS on all 14 tables, and creates explicit per-user policies (`(SELECT auth.uid()) = user_id`).
3. `supabase/migrations/202612140003_atomic_functions_and_limits.sql` — Adds `handle_new_user()` profile provisioning trigger, atomic `record_tablet_consumption(...)` RPC (`SECURITY DEFINER` with `auth.uid()` enforcement and `FOR UPDATE` row locking), and DB-level quota guard triggers (10 family members, 50 documents / 25 MB, 30 active tablet reminders).
4. `supabase/migrations/202612140004_private_storage_bucket.sql` — Provisions the private `medical-documents` bucket (`public = false`, 5 MB file limit, allowed PDF/image MIME types) and user-prefix `storage.objects` RLS policies.
5. `supabase/migrations/202612140005_medicine_refill_rpc.sql` — Adds atomic `refill_medicine_stock(p_medicine_id, p_added_quantity)` RPC (`SECURITY DEFINER`, `SET search_path = ''`, `auth.uid()` enforcement).
6. `supabase/migrations/202612140006_reminders_cron_note.sql` — Adds index `(user_id, medicine_id, is_active)` and Supabase Dashboard Cron notes for `dispatch-reminders`.
7. `supabase/migrations/202612140007_ai_quota_rpc.sql` — Adds atomic `check_and_consume_ai_quota(p_daily_limit, p_global_daily_limit, p_increment)` RPC (`SECURITY DEFINER`, `SET search_path = ''`, `auth.uid()` enforcement).
8. `supabase/migrations/202612140008_performance_indexes.sql` — Adds Stage 2 composite and partial indexes for member-filtered documents, medicines, checkups, diet plans, reminder logs, and active push subscriptions.
9. `supabase/tests/two_account_isolation_verification.sql` — Transactional two-account RLS, composite FK, atomic stock deduction, and `anon` denial verification script for Supabase SQL Editor.

## 2. Implemented Tables & Ownership Model

Every account-owned table references `auth.users(id) ON DELETE CASCADE` via `user_id`. Cross-table relationships use composite `(id, user_id)` foreign keys so Account A can never link records to Account B's family members, documents, medicines, reminders, or conversations.

| Table | Primary Key | Key Security & Integrity Controls |
|---|---|---|
| `profiles` | `user_id` | Auto-provisioned via `handle_new_user()`, RLS `SELECT/INSERT/UPDATE/DELETE` |
| `family_members` | `id` | `UNIQUE (id, user_id)`, max 10 per account trigger, RLS CRUD |
| `documents` | `id` | `storage_path LIKE user_id || '/%'`, 5 MB max, MIME whitelist, FTS `search_vector` GIN index, composite FK to `family_members`, max 50 docs / 25 MB trigger |
| `medicines` | `id` | `current_stock >= 0`, composite FKs to `family_members` & `documents`, RLS CRUD |
| `tablet_reminders` | `id` | `tablets_per_dose` 1–20, `repeat_days` 0–6 check, composite FK to `medicines`, max 30 active trigger |
| `medicine_logs` | `id` | Unique partial index on `(reminder_id, scheduled_at)`, `SELECT`-only for `authenticated`; mutations via `record_tablet_consumption` RPC |
| `health_checkups` | `id` | Composite FKs to `family_members` & `documents`, RLS CRUD |
| `diet_preferences` | `id` | Unique per `(user_id, member_id)` & self profile, composite FK to `family_members` |
| `diet_plans` | `id` | Composite FK to `family_members`, `SELECT/INSERT/DELETE` RLS |
| `conversations` | `id` | `UNIQUE (id, user_id)`, RLS CRUD |
| `messages` | `id` | Composite FK to `conversations`, `SELECT/INSERT/DELETE` RLS |
| `push_subscriptions` | `id` | `UNIQUE (user_id, endpoint)`, RLS CRUD |
| `ai_usage` | `id` | `UNIQUE (user_id, request_date)`, `SELECT`-only for `authenticated` (server-managed) |
| `notification_events` | `id` | `UNIQUE (reminder_id, scheduled_at)`, composite FK to `tablet_reminders`, `SELECT`-only for `authenticated` |
