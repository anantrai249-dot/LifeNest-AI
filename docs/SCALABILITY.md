# LifeNest AI — Scalability & Performance Strategy

## 1. Cost & Resource Philosophy

LifeNest AI targets **₹0 development cost** using managed free-tier limits, client-side processing where practical (Tesseract.js OCR, PDF.js), PostgreSQL Full-Text Search instead of separate vector databases, and a hybrid AI router that avoids sending routine queries to Gemini.

## 2. Configurable Prototype Guardrails (`src/config/limits.ts`)

| Resource | Initial Limit |
|---|---|
| Family profiles per account | 10 |
| Stored documents per account | 50 |
| Maximum upload file size | 5 MB |
| Total document storage per account | 25 MB |
| AI requests per account per day | 5 |
| Active tablet schedules per account | 30 |
| Search results per page | 20 |
| AI conversation context window | 10 recent messages |

## 3. Implemented Optimizations (Phase 11)

- **Route & Vendor Code Splitting (`vite.config.ts`, `src/routes/AppRouter.tsx`):** Route-level `React.lazy` splitting plus `rolldownOptions.output.manualChunks` separating `vendor-react`, `vendor-supabase`, `vendor-data`, `vendor-icons`, `pdf`, and `pdf.worker.min`.
- **Stage 2 Composite & Partial Indexes (`202612140008_performance_indexes.sql`):** Composite indexes on `(user_id, member_id, ...)` for `documents`, `medicines`, `health_checkups`, and `diet_plans`, plus partial indexes for active `push_subscriptions` and reminder slot `medicine_logs`.
- **Lean Query Projections & Caching (`documentService.ts`, `QueryProvider.tsx`):** Dropdowns in `MedicinesPage` and `CheckupsPage` use `listDocumentSummaries` (omitting 50 KB `extracted_text` payloads); TanStack Query configures `staleTime: 60s` and `gcTime: 10m` with zero focus refetch spam.
- **Batched Push Dispatching (`dispatch-reminders/index.ts`):** Batch-loads active `push_subscriptions` via `.in('user_id', uniqueUserIds)` instead of per-reminder queries.
- **Graceful Degradation (`ErrorBoundary.tsx`, `useOnlineStatus.ts`, `AppShell.tsx`):** Runtime error boundary recovery, offline connectivity indicator, and fallback behavior when Gemini/USDA/Edge Functions are unreachable.

## 4. Staged Growth Roadmap

- **Stage 1 — Prototype (10–50 users planning scenario):** Free-tier Supabase services, browser OCR, PostgreSQL FTS, daily AI quotas, TanStack Query caching.
- **Stage 2 — Small User Base (50–500 users planning scenario):** Composite indexes, pagination, column projection, lazy loading, quota enforcement, and batched reminder dispatching (implemented).
- **Stage 3 — Growing Application (500–5,000 users planning scenario):** Benchmark actual database query latency, storage growth, Edge Function concurrency, and external API quotas before provisioning additional resources.
- **Stage 4 — Larger Deployment:** Data-driven infrastructure scaling based on measured telemetry rather than premature complexity.
