import {
  toIsoTimestampFromLocal,
  type CheckupFormValues,
} from '@/features/checkups/checkupSchemas';
import { sanitizePlainText } from '@/lib/validation';
import { getSupabaseClient } from '@/services/supabase';
import type { CheckupStatus, Database } from '@/types/database';

export type HealthCheckupRow = Database['public']['Tables']['health_checkups']['Row'];

function toSafeCheckupError(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    if (error.message.toLowerCase().includes('row-level security')) {
      return 'You are not authorized to access or modify this checkup.';
    }
  }
  return fallback;
}

export async function listHealthCheckups(
  userId: string,
  memberId?: string
): Promise<HealthCheckupRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  let query = client
    .from('health_checkups')
    .select('*')
    .eq('user_id', userId);

  if (memberId && memberId !== 'all' && memberId !== 'self') {
    query = query.eq('member_id', memberId);
  }

  const { data, error } = await query.order('appointment_at', { ascending: true });

  if (error) {
    throw new Error(toSafeCheckupError(error, 'Unable to load health checkups.'));
  }

  return data ?? [];
}

export async function createHealthCheckup(
  userId: string,
  values: CheckupFormValues
): Promise<HealthCheckupRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const memberId =
    values.memberId && values.memberId !== 'all' && values.memberId !== 'self'
      ? values.memberId
      : null;

  const { data, error } = await client
    .from('health_checkups')
    .insert({
      user_id: userId,
      member_id: memberId,
      doctor_name: sanitizePlainText(values.doctorName),
      hospital_name: sanitizePlainText(values.hospitalName) || null,
      checkup_type: sanitizePlainText(values.checkupType),
      appointment_at: toIsoTimestampFromLocal(values.appointmentLocal),
      instructions: sanitizePlainText(values.instructions) || null,
      related_document_id: values.relatedDocumentId || null,
      status: values.status,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeCheckupError(error, 'Unable to schedule health checkup.'));
  }

  return data;
}

export async function updateHealthCheckup(
  userId: string,
  checkupId: string,
  values: CheckupFormValues
): Promise<HealthCheckupRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const memberId =
    values.memberId && values.memberId !== 'all' && values.memberId !== 'self'
      ? values.memberId
      : null;

  const { data, error } = await client
    .from('health_checkups')
    .update({
      member_id: memberId,
      doctor_name: sanitizePlainText(values.doctorName),
      hospital_name: sanitizePlainText(values.hospitalName) || null,
      checkup_type: sanitizePlainText(values.checkupType),
      appointment_at: toIsoTimestampFromLocal(values.appointmentLocal),
      instructions: sanitizePlainText(values.instructions) || null,
      related_document_id: values.relatedDocumentId || null,
      status: values.status,
    })
    .eq('id', checkupId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeCheckupError(error, 'Unable to update health checkup.'));
  }

  return data;
}

export async function updateHealthCheckupStatus(
  userId: string,
  checkupId: string,
  status: CheckupStatus
): Promise<HealthCheckupRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { data, error } = await client
    .from('health_checkups')
    .update({ status })
    .eq('id', checkupId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeCheckupError(error, 'Unable to update checkup status.'));
  }

  return data;
}

export async function deleteHealthCheckup(userId: string, checkupId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { error } = await client
    .from('health_checkups')
    .delete()
    .eq('id', checkupId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(toSafeCheckupError(error, 'Unable to remove health checkup.'));
  }
}
