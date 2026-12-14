-- LifeNest AI — Phase 8 Migration 0006: Tablet Reminder Scheduling Support
-- Note: Supabase Cron (pg_cron + pg_net) schedules are configured in the Supabase Dashboard
-- using Vault secrets (never hardcode service-role keys in versioned SQL migrations).
--
-- Example Supabase Dashboard Cron configuration (every 5 minutes):
--   Target Edge Function: dispatch-reminders
--   Method: POST
--   Headers: Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY from Vault>

-- Ensure efficient index for checking active reminders by user & schedule time
CREATE INDEX IF NOT EXISTS tablet_reminders_user_medicine_idx
  ON public.tablet_reminders (user_id, medicine_id, is_active);
