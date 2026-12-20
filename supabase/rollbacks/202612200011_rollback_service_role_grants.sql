-- Rollback script for 202612200011_least_privilege_service_role_grants.sql
-- Restores broad service_role DML table grants from migration 202612200010 if needed.

BEGIN;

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

COMMIT;
