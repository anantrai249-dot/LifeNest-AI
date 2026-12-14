-- LifeNest AI — Phase 11 Migration 0008: Stage 2 Scalability Composite Indexes
-- Optimizes per-member filtered lists, appointment sorting, log lookups, and Cron push batching.

CREATE INDEX IF NOT EXISTS documents_user_member_created_idx
  ON public.documents (user_id, member_id, created_at DESC);

CREATE INDEX IF NOT EXISTS medicines_user_member_active_idx
  ON public.medicines (user_id, member_id, is_active DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS health_checkups_user_member_appt_idx
  ON public.health_checkups (user_id, member_id, appointment_at ASC);

CREATE INDEX IF NOT EXISTS medicine_logs_user_reminder_slot_idx
  ON public.medicine_logs (user_id, reminder_id, scheduled_at)
  WHERE reminder_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS diet_plans_user_member_created_idx
  ON public.diet_plans (user_id, member_id, created_at DESC);

CREATE INDEX IF NOT EXISTS push_subscriptions_active_user_idx
  ON public.push_subscriptions (user_id)
  WHERE is_active = true;
