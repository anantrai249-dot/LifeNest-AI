# LifeNest AI

**AI-Powered Family Medicine and Document Management Platform**  
*AWS Amplify — Amplify Your Ideas Hackathon*

## Overview

LifeNest AI helps individuals and families organize prescriptions, medical reports, vaccination cards, medical bills, medicine inventories, prescribed tablet reminders, health checkup appointments, doctor-aligned diet plans, and hybrid AI record queries in one secure light-mode web application.

## Implemented Architecture & Modules

- **Design System & Shell:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui conventions, Lucide React, React Router, TanStack Query, React Hook Form, and Zod (`src/styles/tokens.css`).
- **Database & RLS Security (`supabase/migrations/`):** 14 normalized PostgreSQL tables, explicit Row-Level Security (`auth.uid() = user_id`), ownership-aware composite foreign keys, atomic consumption/refill/AI-quota RPCs, private `medical-documents` storage bucket, and Stage 2 composite indexes.
- **Authentication & Isolation:** Email/password, email verification, Google OAuth, password recovery, optional TOTP MFA, `ProtectedRoute` guards, TanStack Query cache clearing on account switch/logout, and `delete-account` Edge Function.
- **Core Modules:**
  - Personal & Family Profiles (`/family`)
  - Browser OCR & PDF Document Scanner + Full-Text Search Organizer (`/documents`)
  - Medicine Inventory with atomic consumption & refills (`/medicines`)
  - Prescribed Tablet Reminders with Web Push / VAPID & Cron dispatcher (`/reminders`)
  - Health Checkup Scheduling (`/checkups`)
  - On-Demand Diet Recommendations with Doctor-Based & User-Requirement modes (`/diet`)
  - Hybrid AI Assistant keeping routine lookups local (`/assistant`)
- **CI/CD & Hosting Ready:** GitHub Actions CI (`.github/workflows/ci.yml`), AWS Amplify build configuration (`amplify.yml`), and full deployment instructions (`docs/DEPLOYMENT.md`).

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional for offline preview; required for live Supabase features — copy `.env.example` to `.env.local` and set your public keys:
   ```env
   VITE_SUPABASE_URL=https://kfdmcsdwvgszuoodxmgw.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
   VITE_VAPID_PUBLIC_KEY=<your-vapid-public-key>
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```

## Verification Scripts

- `npm run lint` — ESLint checks across source, tests, and Edge Functions.
- `npm run typecheck` — TypeScript project reference checking (`tsc -b`).
- `npm run test` — Unit, cross-module integration, and security tests via Vitest.
- `npm run test:e2e` — Playwright browser E2E smoke tests.
- `npm run build` — Production Vite bundle build (`dist/`).
