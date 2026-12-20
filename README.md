# LifeNest AI

**AI-Powered Family Medicine and Document Management Platform**  
*Built for AWS Amplify — Amplify Your Ideas Hackathon*

---

## 1. Introduction & Problem Statement

Families routinely struggle to keep prescriptions, lab reports, vaccination cards, medical bills, tablet inventories, consumption schedules, and health checkups organized across physical folders, messaging apps, and mobile galleries. Missing doses, losing track of remaining tablets, or struggling to interpret doctor-provided dietary notes adds unnecessary stress—especially for caregivers and elderly family members.

**Proposed Solution:** **LifeNest AI** centralizes family health administration into a light-themed, accessible, privacy-isolated web platform combining browser-based OCR/PDF extraction, private cloud storage, PostgreSQL Full-Text Search, atomic tablet inventory tracking, timezone-aware Web Push reminders, appointment logs, and a hybrid Gemini AI assistant that handles routine lookups locally without wasting external API quota.

---

## 2. Eight Application Modules

1. **Personal & Family Profiles (`/family`)** — Manage personal settings, active family member switching, allergies, and health notes (up to 10 profiles per account).
2. **Document Scanner (`/documents`)** — Client-side OCR (`Tesseract.js`) and PDF parsing (`PDF.js`) for prescriptions, medical reports, vaccination cards, bills, and insurance files, requiring explicit human verification before saving.
3. **Document Organizer (`/documents`)** — Private user-scoped storage, category/member/date filtering, PostgreSQL Full-Text Search, 60-second signed URL viewing/downloading, and deletion.
4. **Medicine Inventory & Scan Medicine Autofill (`/medicines`)** — Track strength, dosage instructions, expiry dates, prescriptions, refills, read-only `medicine_catalog` autocomplete, and atomic non-negative stock deductions. Includes **Scan Medicine & OCR Autofill** (`MedicineScanPanel` + `medicineOcrParser`) supporting mobile/live camera capture and JPEG/PNG/WebP/PDF uploads (`<= 5 MB`) to pre-fill editable fields (medicine name, strength, manufacturer, quantity, expiry date, batch number, dosage, and multi-medicine lists) with private storage archival, mandatory manual verification, and zero automatic reminder activation.
5. **Tablet Reminders (`/reminders`)** — Recurring timezone-aware schedules (`Asia/Kolkata`, DST-safe) processed via Supabase Cron (`*/5 * * * *`) and Edge Functions using Web Push (VAPID), limited exclusively to prescribed tablet schedules.
6. **Health Checkup Scheduling (`/checkups`)** — Track upcoming, completed, and cancelled appointments with doctor/hospital notes and linked documents (no automatic push reminders generated for checkups).
7. **On-Demand Diet Recommendations (`/diet`)** — User-Requirement Mode and Doctor-Based Mode prioritizing allergies and physician restrictions, cleanly distinguishing Gemini AI suggestions from USDA nutrition references.
8. **Hybrid AI Assistant (`/assistant`)** — Answers FAQs, stock counts, checkup dates, and document lookups locally via PostgreSQL/business logic (`0 AI quota`), calling Gemini (`gemini-3.5-flash-lite`) only when requested for open-ended guidance under a `5/day` per-account atomic limit.

---

## 3. Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui patterns, Lucide React, React Router, TanStack Query, React Hook Form, Zod
- **Client Processing:** Tesseract.js (OCR), PDF.js (text extraction & rendering)
- **Backend & Data:** Supabase Auth (Email + Google OAuth + optional TOTP MFA), PostgreSQL (16 tables with RLS), Private Supabase Storage (`medical-documents`), Supabase Edge Functions (9 Deno functions), Supabase Cron (`pg_cron` + `pg_net` + Vault), Web Push (`web-push` / VAPID)
- **External Integrations:** Google Gemini API (`gemini-3.5-flash-lite`), USDA FoodData Central API
- **Testing & Hosting:** Vitest, React Testing Library, Playwright, ESLint, TypeScript (`tsc -b`), GitHub Actions CI, AWS Amplify

---

## 4. System & Security Architecture

```text
React + TypeScript SPA (Browser OCR/PDF + Protected Routes)
   ├── Supabase Auth (JWT Session + ProtectedRoute + Query Cache Isolation)
   ├── Supabase PostgreSQL (16 Tables, Strict RLS auth.uid() = user_id)
   ├── Private Storage Bucket ("medical-documents", user_id/doc_id/file, 60s Signed URLs)
   └── Supabase Edge Functions (9 ACTIVE Functions, verify_jwt = true)
          ├── dispatch-reminders ── Vault service_role + VAPID Web Push (pg_cron */5)
          ├── assistant-chat / generate-diet ── Atomic Postgres Reservation -> Gemini API
          ├── consume-tablet / refill-medicine ── Atomic FOR UPDATE RPCs
          └── delete-account ── Private Storage Cleanup + auth.admin.deleteUser()
```

### Security Controls
- **Two-Account Isolation:** Strict RLS (`(SELECT auth.uid()) = user_id`) and ownership-aware composite foreign keys block cross-account reads, mutations, or links; `anon` has zero table/storage access.
- **Least-Privilege `service_role` (`0011`):** `service_role` has zero `DELETE` privileges on `public` tables and no access to PII tables, narrowed strictly to `tablet_reminders`, `push_subscriptions`, `notification_events`, and `medicine_catalog`.
- **Database-Backed Atomic AI Quota Reservation (`0012`):** `reserve_ai_quota` + `finalize_ai_quota` (`SECURITY DEFINER`, `SET search_path = ''`, `service_role`-only) enforce server-hardcoded `5/day` account and `250/day` global caps *before* calling Gemini, recover expired 90-second leases, block duplicate replay finalizations, and track 60-second failure burst limits (`3` failures max) across serverless instances.
- **Rollback Scripts:** Reversible SQL rollback scripts for migrations `0011` and `0012` live in [`supabase/rollbacks/`](supabase/rollbacks/).

---

## 5. Local Installation & Environment Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure public frontend variables:** Copy `.env.example` to `.env.local` (never commit `.env.local`):
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
   VITE_VAPID_PUBLIC_KEY=your-vapid-public-key
   ```
   Backend secrets (`GEMINI_API_KEY`, `USDA_API_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and service-role keys) belong exclusively in **Supabase Edge Function Secrets** / **Supabase Vault** and must never be added to `.env.local` or `VITE_*` variables.
3. **Run locally:**
   ```bash
   npm run dev
   ```

---

## 6. Testing & Quality Verification

```bash
npm run lint       # ESLint static checks across app, tests, and Edge Functions
npm run typecheck  # Strict TypeScript project checks (tsc -b)
npm run test       # Vitest unit, security, and cross-module integration suites
npm run test:e2e   # Playwright Chromium responsiveness, SW registration, and routing E2E
npm run build      # Production Vite bundle build (dist/)
```

---

## 7. AWS Amplify Deployment Instructions

[`amplify.yml`](amplify.yml) configures CI build phases (`npm ci`, `lint`, `typecheck`, `test`, `build`), outputs `dist/`, sets security headers, and enforces `no-cache` on `/sw.js`. Full steps are documented in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md):
1. Connect the GitHub repository in AWS Amplify Hosting (`main` branch).
2. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_VAPID_PUBLIC_KEY` in Amplify Environment Variables.
3. Add the SPA `200 (Rewrite)` rule pointing unknown non-asset paths to `/index.html`.
4. Add your assigned Amplify HTTPS URL to Supabase Authentication **Site URL** and **Redirect URLs**.

---

## 8. Known Limitations & Synthetic-Data Guidance

- **Medicine Catalog Currently Empty (`0` Rows):** `public.medicine_catalog` currently contains **0 rows**. Ingestion of a third-party dataset was halted because underlying pharmaceutical data provenance and commercial redistribution rights could not be legally verified. Autocomplete degrades cleanly; an approved, officially licensed Indian dataset (e.g., **PMBJP / Jan Aushadhi** under *Government Open Data License - India* or **ABDM Drug Registry**) can be loaded later via [`scripts/importMedicineCatalog.mjs`](scripts/importMedicineCatalog.mjs).
- **USDA Nutrition Reference Temporarily Unavailable:** Upstream calls to `https://api.nal.usda.gov/fdc/v1/foods/search` currently return `HTTP 400` from USDA's service. `generate-diet` handles this gracefully (`usdaSourceUsed: false`), labels plans clearly as **Gemini AI Suggestions (USDA Nutrition Reference Unavailable)**, and never fabricates nutrient measurements.
- **Manual Interactive Browser & Hardware Checks:** Interactive email verification link confirmation, live Google OAuth consent after Amplify URL setup, OS-level Web Push notifications, actual camera hardware capture (`getUserMedia` / mobile camera), and real-world Tesseract.js OCR accuracy on physical medicine strips and prescriptions still require manual testing in a live browser on an HTTPS origin.
- **Synthetic Data Only for Free-Tier Demo & Development:** Do **not** upload or submit real identifiable patient records during development, hackathon judging, or when invoking the free-tier Gemini API. LifeNest AI provides organizational assistance only and never diagnoses conditions, prescribes treatment, or replaces clinical advice.
