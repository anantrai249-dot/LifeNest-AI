-- LifeNest AI — Migration 0011: Least-Privilege service_role Table Grants
-- Narrowing service_role DML grants from 202612200010 to verified Edge Function dependencies only.
-- Preserves all existing RLS policies and all authenticated / anon permissions.

BEGIN;

REVOKE ALL ON TABLE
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
FROM service_role;

-- dispatch-reminders required DML access
GRANT SELECT, UPDATE ON TABLE public.tablet_reminders TO service_role;
GRANT SELECT, UPDATE ON TABLE public.push_subscriptions TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_events TO service_role;

-- Non-PII medicine_catalog reference access (and controlled admin seeding if approved)
GRANT SELECT, INSERT, UPDATE ON TABLE public.medicine_catalog TO service_role;

COMMIT;
