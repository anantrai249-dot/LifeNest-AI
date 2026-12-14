# LifeNest AI — System Architecture

## 1. Conceptual Overview

LifeNest AI uses a modular React + TypeScript Single Page Application backed by managed Supabase services, browser-based document processing, and future AWS Amplify static hosting.

```text
User Browser
  |
  v
React 19 + TypeScript + Vite Web Application
  |-- Tailwind CSS + shadcn/ui Design System (Light Sage & Warm White)
  |-- React Router (Public & Workspace Routes)
  |-- TanStack Query (Server State & Caching)
  |-- Zod Validation Utilities
  |-- Browser OCR (Tesseract.js) & PDF Parsing (PDF.js) [Planned: Phase 6]
  |
  +-- Supabase Client (@supabase/supabase-js)
         |-- Supabase Auth (Email/Password + Google OAuth) [Planned: Phase 3]
         |-- Supabase PostgreSQL + RLS + Full-Text Search [Planned: Phase 2+]
         |-- Supabase Private Storage [Planned: Phase 6]
         +-- Supabase Edge Functions [Planned: Phases 6-10]
                |-- Google Gemini API
                |-- USDA FoodData Central API
                |-- Web Push (VAPID)
                +-- Supabase Cron
```

## 2. Approved Technology Stack

| Layer | Technology | Phase Status |
|---|---|---|
| Frontend | React, TypeScript, Vite | Implemented (Phase 1) |
| Styling & UI | Tailwind CSS v4, shadcn/ui conventions, Lucide React | Implemented (Phase 1) |
| Routing | React Router (`react-router-dom`) | Implemented (Phase 1) |
| Server State | TanStack Query (`@tanstack/react-query`) | Foundation Configured (Phase 1) |
| Validation | Zod | Core Utilities Implemented (Phase 1) |
| Backend Client | `@supabase/supabase-js` | Graceful Client Factory (Phase 1) |
| Testing & Lint | Vitest, React Testing Library, ESLint, TypeScript | Configured & Verified (Phase 1) |
| Forms | React Hook Form | Planned (Phase 3+) |
| OCR / PDF | Tesseract.js, PDF.js | Planned (Phase 6) |
| Database / Auth / Storage | Supabase PostgreSQL, Auth, Private Storage | Planned (Phases 2–6) |
| Server Logic / AI / Push | Supabase Edge Functions, Gemini, USDA, Web Push, Cron | Planned (Phases 7–10) |
| Hosting | AWS Amplify | Planned (Phase 14) |

## 3. Frontend Module Boundaries (`src/`)

- `src/config/`: Application metadata and configurable prototype resource limits.
- `src/styles/`: Centralized CSS design tokens (`tokens.css`) and Tailwind v4 theme definitions.
- `src/components/ui/`: Reusable accessible UI primitives (`Button`, `Card`, `Input`, `Label`, `Badge`).
- `src/components/common/`: Shared feedback and structural elements (`BrandLogo`, `ConfigStatusBanner`, `PageHeader`, `EmptyState`, `PlaceholderNotice`).
- `src/components/layout/`: `PublicLayout` and responsive `AppShell` with sidebar/mobile drawer navigation.
- `src/features/`: Feature-domain modules (`auth`, `family`, `documents`, `medicines`, `reminders`, `checkups`, `diet`, `assistant`).
- `src/pages/`: Route-level pages (landing page, auth placeholders, dashboard shell, module placeholders).
- `src/services/`: External service wrappers (including graceful `getSupabaseClient()`).
- `src/lib/`: Environment validation (`env.ts`), Zod schemas (`validation.ts`), class utilities (`utils.ts`).
- `src/routes/`: Route definitions and navigation configuration.
- `src/context/`: Application providers (`QueryProvider`).

## 4. Phase 1 Adjustment Note

The `create-vite` v9 template defaulted to `oxlint` and `typescript@~7.0.2`. To satisfy the approved ESLint + TypeScript stack without peer-dependency conflicts with `typescript-eslint`, `typescript` was pinned to `~5.9.3` and ESLint 9 flat config (`eslint.config.js`) was configured in place of `oxlint`.
