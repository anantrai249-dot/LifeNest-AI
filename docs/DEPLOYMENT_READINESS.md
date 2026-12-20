# LifeNest AI — Cloud & AWS Amplify Deployment Readiness

**Date:** 2026-12-20  
**Frontend Build:** `npm run build` (`tsc -b && vite build`) succeeded in `1.49s` (`2530` modules, Vitest `99/99` passed across `20` files, Playwright `5/5` passed on `dist/` via `vite preview`)

---

## 1. GitHub & Source Control Readiness

- **`.gitignore`:** Excludes `node_modules/`, `dist/`, `.env`, `.env.*`, `!.env.example`, `*.local`, `*.pem`, `*.key`, `coverage/`, `playwright-report/`, `test-results/`, `playwright/.auth/`, `.auth/`, `*.auth.json`, and `supabase/.temp/`.
- **Tracked Env Files:** Only `.env.example` is tracked; `.env.local` is untracked and ignored.
- **Git History Scan:** Zero secrets or private keys committed anywhere in repo history (`166a99c`, `8831c24`, and docs update commit).

---

## 2. AWS Amplify Hosting Checklist

- **`amplify.yml`:** Verified (`npm ci`, `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `baseDirectory: dist`, CSP/security headers, `Cache-Control: no-cache` on `/sw.js`).
- **Measured Bundle Output (`dist/`):**
  - App entry (`index-lxTjrybK.js`): `77.12 kB` (gzip `20.62 kB`)
  - Vendor chunks: `vendor-react` (`249.53 kB`), `vendor-supabase` (`218.88 kB`), `vendor-data` (`165.15 kB`), `vendor-icons` (`16.65 kB`)
  - Lazy PDF bundle: `pdf-DipdKTYB.js` (`444.21 kB`, gzip `133.59 kB`) + `pdf.worker.min-*.mjs` (`1,271.91 kB`, loaded on demand)
- **Required Public Amplify Environment Variables:**
  - `VITE_SUPABASE_URL` = `https://kfdmcsdwvgszuoodxmgw.supabase.co`
  - `VITE_SUPABASE_PUBLISHABLE_KEY` = *(public publishable key from Supabase Dashboard)*
  - `VITE_VAPID_PUBLIC_KEY` = *(matching frontend VAPID public key from `.env.local`)*
- **Mandatory Post-Amplify Configuration:**
  1. Add SPA `200 (Rewrite)` rule (`</^[^.]+$|\.(?!(css|gif|ico|jpg|js|mjs|png|svg|txt|webp|woff|woff2|json)$)([^.]+$)/>` -> `/index.html`) in Amplify Console.
  2. Add Amplify HTTPS domain to Supabase Auth **Site URL** and **Redirect URLs** (`/auth/callback`, `/reset-password`).

---

## 3. Supabase Capacity, Medicine Catalog & External Integrations

- **Database Capacity:** Current DB size is **`13 MB`** (`13,915,827` bytes) out of the **500 MB** Supabase free-tier limit (16 tables with RLS enabled; zero QA test users remaining).
- **Estimated Medicine Catalog Capacity (Before Future Licensed Import):**
  - Schema row + generated `normalized_name` + generated `search_vector` + 8 indexes (B-tree prefix, GIN trigram on `normalized_name` & `salt_composition`, GIN `search_vector`, GIN `aliases`) uses roughly `~1.0–1.5 kB` per row on disk -> `25,000` rows ≈ `25–38 MB` (~7% of free-tier storage), comfortably safe under 500 MB once an officially licensed dataset is supplied.
- **Medicine Dataset Import Stopped at Provenance Gate:**
  - Audited `junioralive/Indian-Medicine-Dataset`: repository `LICENSE` is a standard MIT software notice (`"in the Software"`), and `README.md` provides no upstream data publisher citation or proof of redistribution rights for commercial drug/MRP tables. Import was stopped cleanly per project policy (`medicine_catalog` remains at `0` rows). Importer tool ([`scripts/importMedicineCatalog.mjs`](file:///c:/Users/anant/Desktop/LifeNest-AI/scripts/importMedicineCatalog.mjs)) passed `--dry-run` (`2` synthetic rows) and unit tests (`2/2`).
  - Recommended licensed Indian alternatives to evaluate next: **PMBJP / Jan Aushadhi** product list (Government Open Data License - India) or **ABDM Drug Registry**.
- **USDA FoodData Central Status:** `generate-diet` (v12) sends the documented `POST /fdc/v1/foods/search` + `X-Api-Key` header cleanly; live execution against `USDA_API_KEY` observed `usdaHttpStatus: 400` from USDA's upstream service, so plans safely mark `usdaSourceUsed: false` and display explicit `"Gemini AI Suggestions"` + `"USDA Reference Unavailable"` badges without fabricating nutrients.
- **Manual Hardware & Interactive Checks:** Actual camera hardware capture and real-world Tesseract.js OCR accuracy on physical medicine packs/prescriptions, plus interactive email confirmation, Google OAuth consent, and OS Web Push notifications require manual verification in a live HTTPS browser session.
