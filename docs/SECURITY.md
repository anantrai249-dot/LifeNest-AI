# LifeNest AI — Security & Privacy Specification

## 1. Controls Implemented in Phase 1

- **Zero Hardcoded Secrets:** No API keys, service-role keys, or private tokens exist in source code or `.env.example`.
- **Git Exclusions:** `.gitignore` excludes `.env`, `.env.*` (except `!.env.example`), `*.local`, `*.pem`, `*.key`, `node_modules/`, `dist/`, and `coverage/`.
- **Graceful Missing-Config Handling:** `src/lib/env.ts` and `src/services/supabase.ts` check public environment variables without throwing or logging secret values, returning `null` when Supabase configuration is absent.
- **Input Validation Foundations:** `src/lib/validation.ts` provides strict Zod schemas for email addresses, positive integer quantities, allowed document MIME types, the 5 MB file size cap, and `sanitizePlainText()`.

## 2. Controls Implemented in Phase 2 (Database & Storage Migrations)

- **Explicit RLS & Least-Privilege Grants:** `202612140002_rls_and_grants.sql` revokes all privileges from `anon` and `PUBLIC`, grants only required operations to `authenticated`, enables RLS on all 14 tables, and enforces `(SELECT auth.uid()) = user_id`.
- **Tamper-Resistant Quota & Audit Tables:** `medicine_logs`, `ai_usage`, and `notification_events` allow `SELECT` only for `authenticated` clients.
- **Ownership-Aware Composite Foreign Keys:** Every cross-table reference includes `user_id` (`FOREIGN KEY (col, user_id) REFERENCES parent(id, user_id)`), preventing cross-account record linking at the database level.
- **Atomic Stock & Idempotency Guards:** `public.record_tablet_consumption`, `public.refill_medicine_stock`, and `public.check_and_consume_ai_quota` derive `auth.uid()` internally, lock rows `FOR UPDATE`, prevent negative stock, and rely on unique indexes to block duplicate deductions/notifications.
- **Private Document Storage:** `medical-documents` bucket (`public = false`, 5 MB cap, MIME whitelist) with `(storage.foldername(name))[1] = (SELECT auth.uid()::text)` RLS and `src/lib/storagePaths.ts`.

## 3. Controls Implemented in Phases 3–10 (Auth, Modules & AI)

- **Session Integrity & Cache Clearing:** `AuthProvider` derives identity from verified Supabase Auth sessions and clears `queryClient` on account switch or sign-out.
- **Open Redirect & XSS Prevention:** `LoginPage` validates internal return paths (`startsWith('/') && !startsWith('//')`); React JSX escaping and zero `dangerouslySetInnerHTML` / `eval` usage prevent XSS.
- **OCR Review & Lock-Screen Privacy:** Extracted document details default to human review; Web Push payloads contain zero medicine names or medical information (`public/sw.js`, `dispatch-reminders`).
- **AI Safety & Quota Isolation:** Hybrid intent routing keeps routine lookups local; `generate-diet` and `assistant-chat` enforce daily quotas, exclude patient PII, prioritize doctor restrictions, and prohibit model-generated SQL.

## 4. Automated Security & Isolation Verification (Phase 12)

- `tests/security/schemaAndPolicies.test.ts` (6 tests): Verifies RLS enablement across all 14 tables, `anon` privilege revocation, composite ownership FKs, atomic consumption/refill/quota RPC security, and private storage policies.
- `tests/security/appSecurityAudit.test.tsx` (5 tests): Scans `src/`, `index.html`, and `.env.example` for leaked private secrets or unapproved `VITE_` keys, verifies zero `dangerouslySetInnerHTML`/`eval`, validates light-mode palette compliance, verifies control-char neutralization, and tests open-redirect blocking.
- `supabase/tests/two_account_isolation_verification.sql`: Transactional SQL test script ready to run in Supabase SQL Editor after applying migrations `0001`–`0008`.
