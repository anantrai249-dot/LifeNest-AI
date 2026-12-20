-- LifeNest AI — Phase 2 Migration 0002: Explicit Table Grants & Row-Level Security
-- Enforces strict per-account ownership (auth.uid() = user_id) and blocks anon access.

-- 1. Revoke default public/anon privileges explicitly
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, PUBLIC;

-- 2. Grant least-privilege permissions to authenticated role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.family_members,
  public.documents,
  public.medicines,
  public.tablet_reminders,
  public.health_checkups,
  public.diet_preferences,
  public.conversations,
  public.push_subscriptions
TO authenticated;

GRANT SELECT, INSERT, DELETE ON TABLE
  public.diet_plans,
  public.messages
TO authenticated;

-- Audit/quota tables: authenticated users can read their own rows only;
-- mutations are performed by Edge Functions or SECURITY DEFINER RPCs.
GRANT SELECT ON TABLE
  public.medicine_logs,
  public.ai_usage,
  public.notification_events
TO authenticated;

-- 3. Enable RLS on every account-owned table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tablet_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_checkups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diet_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diet_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_events ENABLE ROW LEVEL SECURITY;

-- 4. Explicit CRUD RLS policies for user-managed tables

-- profiles
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS profiles_delete_own ON public.profiles;
CREATE POLICY profiles_delete_own ON public.profiles
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- family_members
DROP POLICY IF EXISTS family_members_select_own ON public.family_members;
CREATE POLICY family_members_select_own ON public.family_members
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS family_members_insert_own ON public.family_members;
CREATE POLICY family_members_insert_own ON public.family_members
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS family_members_update_own ON public.family_members;
CREATE POLICY family_members_update_own ON public.family_members
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS family_members_delete_own ON public.family_members;
CREATE POLICY family_members_delete_own ON public.family_members
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- documents
DROP POLICY IF EXISTS documents_select_own ON public.documents;
CREATE POLICY documents_select_own ON public.documents
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS documents_insert_own ON public.documents;
CREATE POLICY documents_insert_own ON public.documents
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS documents_update_own ON public.documents;
CREATE POLICY documents_update_own ON public.documents
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS documents_delete_own ON public.documents;
CREATE POLICY documents_delete_own ON public.documents
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- medicines
DROP POLICY IF EXISTS medicines_select_own ON public.medicines;
CREATE POLICY medicines_select_own ON public.medicines
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS medicines_insert_own ON public.medicines;
CREATE POLICY medicines_insert_own ON public.medicines
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS medicines_update_own ON public.medicines;
CREATE POLICY medicines_update_own ON public.medicines
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS medicines_delete_own ON public.medicines;
CREATE POLICY medicines_delete_own ON public.medicines
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- tablet_reminders
DROP POLICY IF EXISTS tablet_reminders_select_own ON public.tablet_reminders;
CREATE POLICY tablet_reminders_select_own ON public.tablet_reminders
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS tablet_reminders_insert_own ON public.tablet_reminders;
CREATE POLICY tablet_reminders_insert_own ON public.tablet_reminders
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS tablet_reminders_update_own ON public.tablet_reminders;
CREATE POLICY tablet_reminders_update_own ON public.tablet_reminders
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS tablet_reminders_delete_own ON public.tablet_reminders;
CREATE POLICY tablet_reminders_delete_own ON public.tablet_reminders
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- health_checkups
DROP POLICY IF EXISTS health_checkups_select_own ON public.health_checkups;
CREATE POLICY health_checkups_select_own ON public.health_checkups
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS health_checkups_insert_own ON public.health_checkups;
CREATE POLICY health_checkups_insert_own ON public.health_checkups
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS health_checkups_update_own ON public.health_checkups;
CREATE POLICY health_checkups_update_own ON public.health_checkups
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS health_checkups_delete_own ON public.health_checkups;
CREATE POLICY health_checkups_delete_own ON public.health_checkups
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- diet_preferences
DROP POLICY IF EXISTS diet_preferences_select_own ON public.diet_preferences;
CREATE POLICY diet_preferences_select_own ON public.diet_preferences
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS diet_preferences_insert_own ON public.diet_preferences;
CREATE POLICY diet_preferences_insert_own ON public.diet_preferences
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS diet_preferences_update_own ON public.diet_preferences;
CREATE POLICY diet_preferences_update_own ON public.diet_preferences
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS diet_preferences_delete_own ON public.diet_preferences;
CREATE POLICY diet_preferences_delete_own ON public.diet_preferences
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- diet_plans
DROP POLICY IF EXISTS diet_plans_select_own ON public.diet_plans;
CREATE POLICY diet_plans_select_own ON public.diet_plans
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS diet_plans_insert_own ON public.diet_plans;
CREATE POLICY diet_plans_insert_own ON public.diet_plans
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS diet_plans_delete_own ON public.diet_plans;
CREATE POLICY diet_plans_delete_own ON public.diet_plans
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- conversations
DROP POLICY IF EXISTS conversations_select_own ON public.conversations;
CREATE POLICY conversations_select_own ON public.conversations
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS conversations_insert_own ON public.conversations;
CREATE POLICY conversations_insert_own ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS conversations_update_own ON public.conversations;
CREATE POLICY conversations_update_own ON public.conversations
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS conversations_delete_own ON public.conversations;
CREATE POLICY conversations_delete_own ON public.conversations
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- messages
DROP POLICY IF EXISTS messages_select_own ON public.messages;
CREATE POLICY messages_select_own ON public.messages
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS messages_insert_own ON public.messages;
CREATE POLICY messages_insert_own ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS messages_delete_own ON public.messages;
CREATE POLICY messages_delete_own ON public.messages
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- push_subscriptions
DROP POLICY IF EXISTS push_subscriptions_select_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_select_own ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS push_subscriptions_insert_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_insert_own ON public.push_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS push_subscriptions_update_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_update_own ON public.push_subscriptions
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS push_subscriptions_delete_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_delete_own ON public.push_subscriptions
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 5. Read-only RLS policies for server/RPC-managed log and quota tables

-- medicine_logs
DROP POLICY IF EXISTS medicine_logs_select_own ON public.medicine_logs;
CREATE POLICY medicine_logs_select_own ON public.medicine_logs
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ai_usage
DROP POLICY IF EXISTS ai_usage_select_own ON public.ai_usage;
CREATE POLICY ai_usage_select_own ON public.ai_usage
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- notification_events
DROP POLICY IF EXISTS notification_events_select_own ON public.notification_events;
CREATE POLICY notification_events_select_own ON public.notification_events
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);
