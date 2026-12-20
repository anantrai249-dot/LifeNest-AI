-- LifeNest AI — Migration 0010: Grant Backend Edge Function (service_role) Table Access
-- Required because automatic API grants for new tables are disabled on this Supabase project.
-- Keeps anon/PUBLIC revoked and leaves authenticated least-privilege grants unchanged.

GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.family_members,
  public.documents,
  public.medicines,
  public.tablet_reminders,
  public.medicine_logs,
  public.health_checkups,
  public.diet_preferences,
  public.diet_plans,
  public.conversations,
  public.messages,
  public.push_subscriptions,
  public.ai_usage,
  public.notification_events,
  public.medicine_catalog
TO service_role;
