# LifeNest AI — Deployment Guide (Supabase + AWS Amplify)

This guide walks through deploying **LifeNest AI** using the existing GitHub repository (`https://github.com/anantrai249-dot/LifeNest-AI.git`), managed Supabase free-tier services, and AWS Amplify Hosting.

> **Cost Notice:** Verify current AWS Amplify and Supabase free-tier limits on your account before provisioning resources. Never commit `.env.local` or paste private keys (`GEMINI_API_KEY`, `USDA_API_KEY`, `VAPID_PRIVATE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) into frontend build variables.

---

## 1. Supabase Database & Private Storage Setup

1. Open your Supabase project (`https://kfdmcsdwvgszuoodxmgw.supabase.co`) → **SQL Editor**.
2. Run each migration file from `supabase/migrations/` in exact numerical order:
   - `202612140001_init_core_schema.sql`
   - `202612140002_rls_and_grants.sql`
   - `202612140003_atomic_functions_and_limits.sql`
   - `202612140004_private_storage_bucket.sql`
   - `202612140005_medicine_refill_rpc.sql`
   - `202612140006_reminders_cron_note.sql`
   - `202612140007_ai_quota_rpc.sql`
   - `202612140008_performance_indexes.sql`
3. Run `supabase/tests/two_account_isolation_verification.sql` in the SQL Editor to confirm two-account RLS isolation, composite ownership FKs, atomic stock deduction, and `anon` denial.

---

## 2. Supabase Edge Functions & Scheduled Cron

1. Confirm these **Edge Function Secrets** are set in **Supabase Dashboard → Edge Functions → Secrets**:
   - `GEMINI_API_KEY`
   - `USDA_API_KEY`
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT`
2. Deploy all 9 Edge Functions from `supabase/functions/`:
   - `delete-account`
   - `process-document`
   - `consume-tablet`
   - `refill-medicine`
   - `register-push`
   - `dispatch-reminders`
   - `check-ai-quota`
   - `generate-diet`
   - `assistant-chat`
3. Configure a **Supabase Cron** job (every 5 minutes) invoking `dispatch-reminders` via `POST` with `Authorization: Bearer <service_role_key from Vault>`.

---

## 3. AWS Amplify Hosting Setup

1. Open **AWS Amplify Console → Create new app → GitHub**.
2. Authorize and select `anantrai249-dot/LifeNest-AI`, branch `main`.
3. Amplify automatically detects `amplify.yml` in the repository root (`dist` output directory, `npm ci`, lint/typecheck/test/build checks, and security/service-worker headers).
4. Under **App settings → Environment variables**, add only the 3 public `VITE_*` variables:
   - `VITE_SUPABASE_URL` = `https://kfdmcsdwvgszuoodxmgw.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = `<your Supabase publishable key>`
   - `VITE_VAPID_PUBLIC_KEY` = `<your VAPID public key>`
5. Under **Hosting → Rewrites and redirects**, add an SPA rewrite rule so React Router paths (`/dashboard`, `/login`, `/documents`, etc.) resolve cleanly on refresh:
   - **Source address:** `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|mjs|png|svg|txt|webp|woff|woff2|json)$)([^.]+$)/>`
   - **Target address:** `/index.html`
   - **Type:** `200 (Rewrite)`
6. Trigger a build and note your deployed Amplify URL (`https://main.<app-id>.amplifyapp.com`).

---

## 4. Post-Deployment Auth & Smoke Verification

1. In **Supabase Dashboard → Authentication → URL Configuration**:
   - Set **Site URL** to your Amplify URL (`https://main.<app-id>.amplifyapp.com`).
   - Add Redirect URLs:
     - `https://main.<app-id>.amplifyapp.com/auth/callback`
     - `https://main.<app-id>.amplifyapp.com/reset-password`
2. Verify in the live Amplify URL:
   - Landing page renders in warm-white/sage light mode without console errors.
   - Sign up / Sign in / Google OAuth redirect cleanly.
   - Family Profiles, Document Scan & Signed URL view, Medicine atomic `Take 1 Tablet`, Tablet Reminders, Health Checkups, Diet Planner, and Hybrid AI Assistant operate with strict per-account isolation.
