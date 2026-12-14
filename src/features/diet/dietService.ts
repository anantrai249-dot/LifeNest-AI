import {
  parseFoodList,
  type DietPreferenceFormValues,
} from '@/features/diet/dietSchemas';
import { sanitizePlainText } from '@/lib/validation';
import { getSupabaseClient } from '@/services/supabase';
import type { Database } from '@/types/database';

export type DietPreferenceRow = Database['public']['Tables']['diet_preferences']['Row'];
export type DietPlanRow = Database['public']['Tables']['diet_plans']['Row'];

function resolveDbMemberId(memberId?: string): string | null {
  return memberId && memberId !== 'all' && memberId !== 'self' ? memberId : null;
}

export async function fetchDietPreference(
  userId: string,
  memberId?: string
): Promise<DietPreferenceRow | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const dbMemberId = resolveDbMemberId(memberId);
  let query = client.from('diet_preferences').select('*').eq('user_id', userId);
  query = dbMemberId ? query.eq('member_id', dbMemberId) : query.is('member_id', null);

  const { data, error } = await query.maybeSingle();
  if (error) {
    throw new Error('Unable to load dietary preferences.');
  }

  return data;
}

export async function saveDietPreference(
  userId: string,
  memberId: string | undefined,
  values: DietPreferenceFormValues
): Promise<DietPreferenceRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const dbMemberId = resolveDbMemberId(memberId);
  const existing = await fetchDietPreference(userId, memberId);

  const payload = {
    dietary_preference: sanitizePlainText(values.dietaryPreference) || null,
    allergies: parseFoodList(values.allergiesText),
    disliked_foods: parseFoodList(values.dislikedFoodsText),
    user_goal: sanitizePlainText(values.userGoal) || null,
    doctor_restrictions: sanitizePlainText(values.doctorRestrictions) || null,
    budget: sanitizePlainText(values.budget) || null,
  };

  if (existing) {
    const { data, error } = await client
      .from('diet_preferences')
      .update(payload)
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error('Unable to update dietary preferences.');
    }
    return data;
  }

  const { data, error } = await client
    .from('diet_preferences')
    .insert({
      user_id: userId,
      member_id: dbMemberId,
      ...payload,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error('Unable to save dietary preferences.');
  }

  return data;
}

export async function listDietPlans(
  userId: string,
  memberId?: string
): Promise<DietPlanRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const dbMemberId = resolveDbMemberId(memberId);
  let query = client.from('diet_plans').select('*').eq('user_id', userId);
  if (dbMemberId) {
    query = query.eq('member_id', dbMemberId);
  }

  const { data, error } = await query.order('created_at', { ascending: false }).limit(15);
  if (error) {
    throw new Error('Unable to load saved meal plans.');
  }

  return data ?? [];
}

export async function generateOnDemandDietPlan(input: {
  mode: 'doctor_based' | 'user_requirement';
  memberId?: string;
  userRequest: string;
  preferences: DietPreferenceFormValues;
}): Promise<DietPlanRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { data, error } = await client.functions.invoke<{ plan?: DietPlanRow; error?: string }>(
    'generate-diet',
    {
      body: {
        mode: input.mode,
        memberId: resolveDbMemberId(input.memberId),
        userRequest: sanitizePlainText(input.userRequest),
        dietaryPreference: sanitizePlainText(input.preferences.dietaryPreference),
        allergies: parseFoodList(input.preferences.allergiesText),
        dislikedFoods: parseFoodList(input.preferences.dislikedFoodsText),
        userGoal: sanitizePlainText(input.preferences.userGoal),
        doctorRestrictions: sanitizePlainText(input.preferences.doctorRestrictions),
        budget: sanitizePlainText(input.preferences.budget),
      },
    }
  );

  if (error || !data?.plan) {
    throw new Error(
      data?.error ??
        'AI diet generation is currently unavailable. Ensure the generate-diet Edge Function is deployed and your daily quota has remaining requests.'
    );
  }

  return data.plan;
}

export async function deleteDietPlan(userId: string, planId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { error } = await client
    .from('diet_plans')
    .delete()
    .eq('id', planId)
    .eq('user_id', userId);

  if (error) {
    throw new Error('Unable to remove meal plan.');
  }
}
