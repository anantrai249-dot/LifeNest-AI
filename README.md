# LifeNest AI

**AI-Powered Family Medicine and Document Management Platform**  
*AWS Amplify — Amplify Your Ideas Hackathon Prototype*

## Current Status

**Phase 1 — Project Foundation & Design System** is complete and verified.  
Backend database tables, Supabase Auth workflows, Edge Functions, and feature modules will be implemented incrementally in Phases 2–14.

## Key Implemented Foundations

- React + TypeScript + Vite + Tailwind CSS v4 (Sage Green `#639A83` & Warm White `#F8FAF7` light-mode design system).
- Reusable accessible UI primitives (`Button`, `Card`, `Input`, `Label`, `Badge`) and responsive `PublicLayout` + `AppShell`.
- Route foundations for public pages (`/`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/callback`) and workspace modules (`/dashboard`, `/family`, `/documents`, `/medicines`, `/reminders`, `/checkups`, `/diet`, `/assistant`, `/settings`).
- TanStack Query provider, Zod validation utilities, configurable prototype limits, and graceful Supabase client initialization.
- ESLint, TypeScript project checking, Vitest + React Testing Library unit tests, and production Vite build.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional for Phase 1 (required in Phase 2+): copy `.env.example` to `.env.local` and enter your public keys:
   ```env
   VITE_SUPABASE_URL=https://kfdmcsdwvgszuoodxmgw.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
   VITE_VAPID_PUBLIC_KEY=<your-vapid-public-key>
   ```
3. Start the local development server:
   ```bash
   npm run dev
   ```

## Verification Scripts

- `npm run lint` — Run ESLint across the codebase.
- `npm run typecheck` — Run TypeScript type checking (`tsc -b`).
- `npm run test` — Run unit and component tests via Vitest.
- `npm run build` — Run TypeScript check and production Vite build.
