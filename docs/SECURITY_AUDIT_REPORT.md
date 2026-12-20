# LifeNest AI — Security & Two-Account Isolation Audit Report

**Date:** 2026-12-20  
**Project:** `kfdmcsdwvgszuoodxmgw`

---

## 1. Live Two-Account & Storage Isolation Results

Verified both via [`two_account_isolation_verification.sql`](file:///c:/Users/anant/Desktop/LifeNest-AI/supabase/tests/two_account_isolation_verification.sql) (`BEGIN; ... ROLLBACK;`) and live end-to-end synthetic Accounts A & B (`delete-account` verified `remaining_qa_users = 0` afterward):

| Resource | Isolation Test (Account B vs Account A / Anon) | Outcome |
|---|---|---|
| `family_members`, `documents`, `medicines`, `tablet_reminders`, `medicine_logs`, `health_checkups`, `diet_preferences`, `diet_plans`, `conversations`, `messages`, `push_subscriptions`, `ai_usage`, `ai_quota_reservations` | Account B `SELECT` / cross-update / Edge `consume-tablet` + `anon` access | **PASS** (`0` rows / blocked by RLS & `SECURITY DEFINER` checks) |
| `medical-documents` Storage Bucket | Account B `download()` & `remove()`, `anon` upload | **PASS** (Blocked by Storage RLS; short-lived 60s signed URL `200` for Account A only) |
| `medicine_catalog` | `authenticated` `SELECT` vs `INSERT` | **PASS** (`SELECT` allowed, `INSERT/UPDATE/DELETE` blocked) |

---

## 2. Database Security Optimizations Applied (`0011` & `0012`)

### Migration `0011` — Least-Privilege `service_role` Table Grants
- **Applied:** [`202612200011_least_privilege_service_role_grants.sql`](file:///c:/Users/anant/Desktop/LifeNest-AI/supabase/migrations/202612200011_least_privilege_service_role_grants.sql) | **Rollback:** [`202612200011_rollback_service_role_grants.sql`](file:///c:/Users/anant/Desktop/LifeNest-AI/supabase/rollbacks/202612200011_rollback_service_role_grants.sql)
- **Live PostgreSQL ACL Audit (`pg_class`):**
  - `anon`: `SELECT/INSERT/UPDATE/DELETE = false` across all **16 / 16** tables.
  - `authenticated`: untouched least-privilege grants (read-only on `ai_quota_reservations`, `ai_usage`, `medicine_catalog`, `medicine_logs`, `notification_events`).
  - `service_role`: **Zero `DELETE` privileges on any `public` table**; `SELECT/INSERT/UPDATE/DELETE = false` on all 12 personal/PII tables (`profiles`, `family_members`, `documents`, `medicines`, `medicine_logs`, `health_checkups`, `diet_preferences`, `diet_plans`, `conversations`, `messages`, `ai_usage`, `ai_quota_reservations`). Restricted exclusively to:
    - `tablet_reminders`: `SELECT, UPDATE` (for `dispatch-reminders`)
    - `push_subscriptions`: `SELECT, UPDATE` (for `dispatch-reminders`)
    - `notification_events`: `SELECT, INSERT, UPDATE` (for `dispatch-reminders`)
    - `medicine_catalog`: `SELECT, INSERT, UPDATE` (non-PII catalog reference seeding)
- **Post-Migration Regression Verified:** Cron job `lifenest-tablet-reminders` (`runid 33`, `15:10:00 UTC`) returned `HTTP 200`, and `delete-account` deleted both synthetic test accounts + storage files cleanly via `auth.admin.deleteUser()`.

### Migration `0012` — Atomic Pre-Gemini AI Quota Reservation & Persistent Failure Limiter
- **Applied:** [`202612200012_atomic_ai_quota_reservation.sql`](file:///c:/Users/anant/Desktop/LifeNest-AI/supabase/migrations/202612200012_atomic_ai_quota_reservation.sql) | **Rollback:** [`202612200012_rollback_atomic_ai_quota_reservation.sql`](file:///c:/Users/anant/Desktop/LifeNest-AI/supabase/rollbacks/202612200012_rollback_atomic_ai_quota_reservation.sql)
- **Controls Verified (`pg_proc` + [`quota_reservation_verification.sql`](file:///c:/Users/anant/Desktop/LifeNest-AI/supabase/tests/quota_reservation_verification.sql) + Live 6x Concurrency):**
  - **Pre-Gemini Reservation & Global Serialization:** `reserve_ai_quota(p_user_id UUID)` acquires `pg_advisory_xact_lock`, locks `ai_usage` `FOR UPDATE`, expires stale reservations (`expires_at < now()`, 90s lease), enforces `5/day` account and `250/day` global limits using active un-expired `ai_quota_reservations` rows **before** calling Gemini (`6` parallel calls at `2/5` yielded `3x 200, 3x 429` cleanly).
  - **Idempotent UUID Finalization:** `finalize_ai_quota(p_user_id, p_reservation_id, p_succeeded)` matches exact `(id, user_id)` `FOR UPDATE`, treats repeat calls as idempotent no-ops (`already_finalized: true`), rejects expired leases (`status: 'expired'`), and cannot release another user's or another request's slot.
  - **Cross-Instance Persistent Failure Limiter:** Replaces isolate-local `Map` with `ai_usage.failure_window_start` and `failure_window_count` (`3` failures in `60s` -> `'failure_burst_limit'`).
  - **RPC Hardening (`SECURITY DEFINER`, `SET search_path = ''`):**
    - `reserve_ai_quota` & `finalize_ai_quota`: `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;` — verified live that `authenticated` direct calls fail (`42501 insufficient_privilege`).
    - `check_and_consume_ai_quota`: hardened to hardcode `5` and `250` server-side regardless of arguments and raise `42501` if `p_increment = true` is attempted directly.

---

## 3. Secret Hygiene & Remaining Security Notes

- **Obsolete Secrets Removed:** `"Generated private key"` and `"Generated public key"` (verified zero code/migration/cron references) removed via `supabase secrets unset --remote`. All 13 active secrets remain intact.
- **Git & Frontend Secrets:** Zero credentials in `src/` or full Git commit history; `.env.local` excluded via `.gitignore`.
- **Remaining Low-Severity Hardening Backlog:**
  1. `dispatch-reminders/index.ts` checks `authHeader !== \`Bearer ${serviceRoleKey}\`` using standard string inequality rather than constant-time comparison.
  2. External USDA FoodData Central search currently returns `HTTP 400` from USDA's upstream Java backend (application fails closed/cleanly without fabricating nutrition metrics).
