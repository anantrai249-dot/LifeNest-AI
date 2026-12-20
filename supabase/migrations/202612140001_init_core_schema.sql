-- LifeNest AI — Phase 2 Migration 0001: Core Normalized Database Schema
-- Target: Supabase PostgreSQL (15+)
-- Note: Every account-owned table stores user_id referencing auth.users(id)
-- and uses composite (id, user_id) unique keys for ownership-aware foreign keys.

-- Shared updated_at trigger function with locked search_path
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '' CHECK (char_length(full_name) <= 120),
  avatar_path TEXT CHECK (avatar_path IS NULL OR char_length(avatar_path) <= 512),
  timezone TEXT NOT NULL DEFAULT 'UTC' CHECK (char_length(trim(timezone)) BETWEEN 1 AND 64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_profiles_updated_at ON public.profiles;
CREATE TRIGGER set_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. family_members
CREATE TABLE IF NOT EXISTS public.family_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 120),
  relationship TEXT NOT NULL CHECK (char_length(trim(relationship)) BETWEEN 1 AND 60),
  date_of_birth DATE,
  allergies TEXT[] NOT NULL DEFAULT '{}',
  health_notes TEXT CHECK (health_notes IS NULL OR char_length(health_notes) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT family_members_id_user_unique UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS family_members_user_id_idx
  ON public.family_members (user_id, created_at DESC);

DROP TRIGGER IF EXISTS set_family_members_updated_at ON public.family_members;
CREATE TRIGGER set_family_members_updated_at
  BEFORE UPDATE ON public.family_members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. documents
CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id UUID,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  document_type TEXT NOT NULL CHECK (
    document_type IN (
      'prescription',
      'medical_report',
      'vaccination_card',
      'medical_bill',
      'insurance',
      'personal',
      'other'
    )
  ),
  storage_path TEXT NOT NULL CHECK (
    char_length(trim(storage_path)) BETWEEN 1 AND 512
    AND storage_path LIKE (user_id::text || '/%')
  ),
  file_size BIGINT NOT NULL CHECK (file_size > 0 AND file_size <= 5242880),
  mime_type TEXT NOT NULL CHECK (
    mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
  ),
  extracted_text TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  document_date DATE,
  verification_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (
    verification_status IN ('pending_review', 'verified', 'rejected')
  ),
  search_vector TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(document_type, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(extracted_text, '')), 'C')
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT documents_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT documents_member_owner_fk
    FOREIGN KEY (member_id, user_id)
    REFERENCES public.family_members(id, user_id)
    ON DELETE SET NULL (member_id)
);

CREATE INDEX IF NOT EXISTS documents_user_created_idx
  ON public.documents (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS documents_user_type_date_idx
  ON public.documents (user_id, document_type, document_date DESC);

CREATE INDEX IF NOT EXISTS documents_search_vector_gin_idx
  ON public.documents USING GIN (search_vector);

DROP TRIGGER IF EXISTS set_documents_updated_at ON public.documents;
CREATE TRIGGER set_documents_updated_at
  BEFORE UPDATE ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. medicines
CREATE TABLE IF NOT EXISTS public.medicines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id UUID,
  prescription_id UUID,
  medicine_name TEXT NOT NULL CHECK (char_length(trim(medicine_name)) BETWEEN 1 AND 160),
  strength TEXT CHECK (strength IS NULL OR char_length(strength) <= 60),
  dosage_instructions TEXT CHECK (dosage_instructions IS NULL OR char_length(dosage_instructions) <= 500),
  current_stock INTEGER NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  expiry_date DATE,
  start_date DATE,
  end_date DATE,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT medicines_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT medicines_date_range_check CHECK (
    end_date IS NULL OR start_date IS NULL OR end_date >= start_date
  ),
  CONSTRAINT medicines_member_owner_fk
    FOREIGN KEY (member_id, user_id)
    REFERENCES public.family_members(id, user_id)
    ON DELETE SET NULL (member_id),
  CONSTRAINT medicines_prescription_owner_fk
    FOREIGN KEY (prescription_id, user_id)
    REFERENCES public.documents(id, user_id)
    ON DELETE SET NULL (prescription_id)
);

CREATE INDEX IF NOT EXISTS medicines_user_active_idx
  ON public.medicines (user_id, is_active, created_at DESC);

DROP TRIGGER IF EXISTS set_medicines_updated_at ON public.medicines;
CREATE TRIGGER set_medicines_updated_at
  BEFORE UPDATE ON public.medicines
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. tablet_reminders
CREATE TABLE IF NOT EXISTS public.tablet_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL,
  scheduled_time TIME NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC' CHECK (char_length(trim(timezone)) BETWEEN 1 AND 64),
  tablets_per_dose INTEGER NOT NULL DEFAULT 1 CHECK (tablets_per_dose >= 1 AND tablets_per_dose <= 20),
  repeat_days SMALLINT[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}'::smallint[] CHECK (
    cardinality(repeat_days) > 0
    AND repeat_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[]
  ),
  start_date DATE NOT NULL,
  end_date DATE,
  next_run_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tablet_reminders_id_user_unique UNIQUE (id, user_id),
  CONSTRAINT tablet_reminders_date_range_check CHECK (
    end_date IS NULL OR end_date >= start_date
  ),
  CONSTRAINT tablet_reminders_medicine_owner_fk
    FOREIGN KEY (medicine_id, user_id)
    REFERENCES public.medicines(id, user_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS tablet_reminders_user_active_idx
  ON public.tablet_reminders (user_id, is_active, next_run_at);

CREATE INDEX IF NOT EXISTS tablet_reminders_due_dispatch_idx
  ON public.tablet_reminders (is_active, next_run_at)
  WHERE is_active = true;

DROP TRIGGER IF EXISTS set_tablet_reminders_updated_at ON public.tablet_reminders;
CREATE TRIGGER set_tablet_reminders_updated_at
  BEFORE UPDATE ON public.tablet_reminders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 6. medicine_logs
CREATE TABLE IF NOT EXISTS public.medicine_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL,
  reminder_id UUID,
  scheduled_at TIMESTAMPTZ,
  tablets_taken INTEGER NOT NULL DEFAULT 0 CHECK (tablets_taken >= 0 AND tablets_taken <= 20),
  status TEXT NOT NULL CHECK (status IN ('taken', 'skipped')),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT medicine_logs_status_quantity_check CHECK (
    (status = 'taken' AND tablets_taken >= 1) OR
    (status = 'skipped' AND tablets_taken = 0)
  ),
  CONSTRAINT medicine_logs_medicine_owner_fk
    FOREIGN KEY (medicine_id, user_id)
    REFERENCES public.medicines(id, user_id)
    ON DELETE CASCADE,
  CONSTRAINT medicine_logs_reminder_owner_fk
    FOREIGN KEY (reminder_id, user_id)
    REFERENCES public.tablet_reminders(id, user_id)
    ON DELETE SET NULL (reminder_id)
);

CREATE INDEX IF NOT EXISTS medicine_logs_user_recorded_idx
  ON public.medicine_logs (user_id, recorded_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS medicine_logs_unique_reminder_slot_idx
  ON public.medicine_logs (reminder_id, scheduled_at)
  WHERE reminder_id IS NOT NULL AND scheduled_at IS NOT NULL;

-- 7. health_checkups
CREATE TABLE IF NOT EXISTS public.health_checkups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id UUID,
  doctor_name TEXT NOT NULL CHECK (char_length(trim(doctor_name)) BETWEEN 1 AND 120),
  hospital_name TEXT CHECK (hospital_name IS NULL OR char_length(hospital_name) <= 160),
  checkup_type TEXT NOT NULL CHECK (char_length(trim(checkup_type)) BETWEEN 1 AND 120),
  appointment_at TIMESTAMPTZ NOT NULL,
  instructions TEXT CHECK (instructions IS NULL OR char_length(instructions) <= 2000),
  related_document_id UUID,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (
    status IN ('upcoming', 'completed', 'cancelled')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT health_checkups_member_owner_fk
    FOREIGN KEY (member_id, user_id)
    REFERENCES public.family_members(id, user_id)
    ON DELETE SET NULL (member_id),
  CONSTRAINT health_checkups_doc_owner_fk
    FOREIGN KEY (related_document_id, user_id)
    REFERENCES public.documents(id, user_id)
    ON DELETE SET NULL (related_document_id)
);

CREATE INDEX IF NOT EXISTS health_checkups_user_appointment_idx
  ON public.health_checkups (user_id, status, appointment_at ASC);

DROP TRIGGER IF EXISTS set_health_checkups_updated_at ON public.health_checkups;
CREATE TRIGGER set_health_checkups_updated_at
  BEFORE UPDATE ON public.health_checkups
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 8. diet_preferences
CREATE TABLE IF NOT EXISTS public.diet_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id UUID,
  dietary_preference TEXT CHECK (dietary_preference IS NULL OR char_length(dietary_preference) <= 120),
  allergies TEXT[] NOT NULL DEFAULT '{}',
  disliked_foods TEXT[] NOT NULL DEFAULT '{}',
  user_goal TEXT CHECK (user_goal IS NULL OR char_length(user_goal) <= 300),
  doctor_restrictions TEXT CHECK (doctor_restrictions IS NULL OR char_length(doctor_restrictions) <= 1000),
  budget TEXT CHECK (budget IS NULL OR char_length(budget) <= 120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT diet_preferences_member_owner_fk
    FOREIGN KEY (member_id, user_id)
    REFERENCES public.family_members(id, user_id)
    ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS diet_preferences_user_member_unique_idx
  ON public.diet_preferences (user_id, member_id)
  WHERE member_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS diet_preferences_user_self_unique_idx
  ON public.diet_preferences (user_id)
  WHERE member_id IS NULL;

DROP TRIGGER IF EXISTS set_diet_preferences_updated_at ON public.diet_preferences;
CREATE TRIGGER set_diet_preferences_updated_at
  BEFORE UPDATE ON public.diet_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 9. diet_plans
CREATE TABLE IF NOT EXISTS public.diet_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id UUID,
  user_request TEXT NOT NULL CHECK (char_length(trim(user_request)) BETWEEN 1 AND 2000),
  meal_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  nutrition_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_document_ids UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT diet_plans_member_owner_fk
    FOREIGN KEY (member_id, user_id)
    REFERENCES public.family_members(id, user_id)
    ON DELETE SET NULL (member_id)
);

CREATE INDEX IF NOT EXISTS diet_plans_user_created_idx
  ON public.diet_plans (user_id, created_at DESC);

-- 10. conversations
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Conversation' CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT conversations_id_user_unique UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS conversations_user_updated_idx
  ON public.conversations (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS set_conversations_updated_at ON public.conversations;
CREATE TRIGGER set_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 11. messages
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 8000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT messages_conversation_owner_fk
    FOREIGN KEY (conversation_id, user_id)
    REFERENCES public.conversations(id, user_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS messages_conversation_created_idx
  ON public.messages (conversation_id, created_at ASC);

-- 12. push_subscriptions
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL CHECK (char_length(trim(endpoint)) BETWEEN 1 AND 1024),
  subscription_data JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_user_endpoint_unique UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_active_idx
  ON public.push_subscriptions (user_id, is_active);

-- 13. ai_usage
CREATE TABLE IF NOT EXISTS public.ai_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_date DATE NOT NULL DEFAULT CURRENT_DATE,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ai_usage_user_date_unique UNIQUE (user_id, request_date)
);

DROP TRIGGER IF EXISTS set_ai_usage_updated_at ON public.ai_usage;
CREATE TRIGGER set_ai_usage_updated_at
  BEFORE UPDATE ON public.ai_usage
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 14. notification_events
CREATE TABLE IF NOT EXISTS public.notification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reminder_id UUID NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    delivery_status IN ('pending', 'sent', 'failed', 'skipped')
  ),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT notification_events_reminder_owner_fk
    FOREIGN KEY (reminder_id, user_id)
    REFERENCES public.tablet_reminders(id, user_id)
    ON DELETE CASCADE,
  CONSTRAINT notification_events_reminder_slot_unique UNIQUE (reminder_id, scheduled_at)
);

CREATE INDEX IF NOT EXISTS notification_events_user_created_idx
  ON public.notification_events (user_id, created_at DESC);
