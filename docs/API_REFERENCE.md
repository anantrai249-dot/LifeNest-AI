# LifeNest AI — API Reference

> **Status:** Edge Functions authored in `supabase/functions/` across Phases 3, 6, 7, 8, and 10 (remote deployment to Supabase is pending user execution/approval).  
> All private secrets (`GEMINI_API_KEY`, `USDA_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SUPABASE_SERVICE_ROLE_KEY`) remain strictly server-side in Supabase Edge Function Secrets.

## 1. Authored Supabase Edge Functions

| Function | Phase | Responsibility |
|---|---|---|
| `delete-account` | Phase 3 | JWT-verified permanent deletion of user storage objects and `auth.users` row |
| `process-document` | Phase 6 | JWT-verified document metadata sanitization defaulting to `pending_review` |
| `consume-tablet` | Phase 7 | JWT-verified tablet intake wrapper invoking atomic `record_tablet_consumption` RPC |
| `refill-medicine` | Phase 7 | JWT-verified inventory refill wrapper invoking atomic `refill_medicine_stock` RPC |
| `register-push` | Phase 8 | JWT-verified browser Web Push subscription registration/deactivation |
| `dispatch-reminders` | Phase 8 | Service-role Cron dispatcher with `notification_events` slot deduplication & generic VAPID push |
| `check-ai-quota` | Phase 10 | JWT-verified daily per-account & global AI quota check via `check_and_consume_ai_quota` |
| `generate-diet` | Phase 10 | On-demand meal suggestions via Gemini + USDA FoodData Central, prioritizing doctor restrictions |
| `assistant-chat` | Phase 10 | Quota-guarded Gemini handler for complex queries with non-diagnostic & no-SQL instructions |

## 2. Public Frontend Environment Variables

Only public, non-secret configuration keys are permitted in `.env.local` (`VITE_*`):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_VAPID_PUBLIC_KEY`
