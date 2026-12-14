import { APP_LIMITS } from '@/config/limits';
import {
  parseAllergiesInput,
  type FamilyMemberFormValues,
  type PersonalProfileFormValues,
} from '@/features/family/familySchemas';
import { sanitizePlainText } from '@/lib/validation';
import { getSupabaseClient } from '@/services/supabase';
import type { Database } from '@/types/database';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type FamilyMemberRow = Database['public']['Tables']['family_members']['Row'];

function toSafeDbError(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    const msg = error.message;
    if (msg.toLowerCase().includes('maximum limit of 10 family profiles')) {
      return `You can store up to ${APP_LIMITS.maxFamilyProfilesPerAccount} family profiles per account.`;
    }
    if (msg.toLowerCase().includes('row-level security')) {
      return 'You are not authorized to modify this record.';
    }
  }
  return fallback;
}

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export async function fetchPersonalProfile(userId: string): Promise<ProfileRow | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(toSafeDbError(error, 'Unable to load personal profile.'));
  }

  return data;
}

export async function upsertPersonalProfile(
  userId: string,
  values: PersonalProfileFormValues
): Promise<ProfileRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { data, error } = await client
    .from('profiles')
    .upsert(
      {
        user_id: userId,
        full_name: sanitizePlainText(values.fullName),
        timezone: sanitizePlainText(values.timezone) || 'UTC',
      },
      { onConflict: 'user_id' }
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeDbError(error, 'Unable to save personal profile.'));
  }

  return data;
}

export async function listFamilyMembers(userId: string): Promise<FamilyMemberRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('family_members')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(toSafeDbError(error, 'Unable to load family profiles.'));
  }

  return data ?? [];
}

export async function createFamilyMember(
  userId: string,
  values: FamilyMemberFormValues
): Promise<FamilyMemberRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { data, error } = await client
    .from('family_members')
    .insert({
      user_id: userId,
      full_name: sanitizePlainText(values.fullName),
      relationship: sanitizePlainText(values.relationship),
      date_of_birth: values.dateOfBirth ? values.dateOfBirth : null,
      allergies: parseAllergiesInput(values.allergiesText),
      health_notes: sanitizePlainText(values.healthNotes) || null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeDbError(error, 'Unable to add family member.'));
  }

  return data;
}

export async function updateFamilyMember(
  userId: string,
  memberId: string,
  values: FamilyMemberFormValues
): Promise<FamilyMemberRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { data, error } = await client
    .from('family_members')
    .update({
      full_name: sanitizePlainText(values.fullName),
      relationship: sanitizePlainText(values.relationship),
      date_of_birth: values.dateOfBirth ? values.dateOfBirth : null,
      allergies: parseAllergiesInput(values.allergiesText),
      health_notes: sanitizePlainText(values.healthNotes) || null,
    })
    .eq('id', memberId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeDbError(error, 'Unable to update family member.'));
  }

  return data;
}

export async function deleteFamilyMember(userId: string, memberId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { error } = await client
    .from('family_members')
    .delete()
    .eq('id', memberId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(toSafeDbError(error, 'Unable to remove family member.'));
  }
}
