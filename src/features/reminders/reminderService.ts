import { APP_LIMITS } from '@/config/limits';
import type { ReminderFormValues } from '@/features/reminders/reminderSchemas';
import { computeNextRunAt } from '@/features/reminders/reminderScheduleUtils';
import { sanitizePlainText } from '@/lib/validation';
import { getSupabaseClient } from '@/services/supabase';
import type { Database } from '@/types/database';

export type TabletReminderRow = Database['public']['Tables']['tablet_reminders']['Row'];
export type PushSubscriptionRow = Database['public']['Tables']['push_subscriptions']['Row'];

function toSafeReminderError(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    const msg = error.message.toLowerCase();
    if (msg.includes('30 active tablet reminders')) {
      return `Maximum limit of ${APP_LIMITS.maxActiveTabletSchedulesPerAccount} active tablet reminders reached.`;
    }
    if (msg.includes('row-level security')) {
      return 'You are not authorized to access or modify this schedule.';
    }
  }
  return fallback;
}

export async function listTabletReminders(userId: string): Promise<TabletReminderRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('tablet_reminders')
    .select('*')
    .eq('user_id', userId)
    .order('is_active', { ascending: false })
    .order('scheduled_time', { ascending: true });

  if (error) {
    throw new Error(toSafeReminderError(error, 'Unable to load tablet reminders.'));
  }

  return data ?? [];
}

export async function createTabletReminder(
  userId: string,
  values: ReminderFormValues
): Promise<TabletReminderRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const timezone = sanitizePlainText(values.timezone) || 'UTC';
  const nextRunAt = computeNextRunAt({
    scheduledTime: values.scheduledTime,
    timezone,
    repeatDays: values.repeatDays,
    startDate: values.startDate,
    endDate: values.endDate || null,
    isActive: values.isActive,
  });

  const { data, error } = await client
    .from('tablet_reminders')
    .insert({
      user_id: userId,
      medicine_id: values.medicineId,
      scheduled_time: `${values.scheduledTime}:00`,
      timezone,
      tablets_per_dose: Math.trunc(values.tabletsPerDose),
      repeat_days: [...new Set(values.repeatDays)].sort((a, b) => a - b),
      start_date: values.startDate,
      end_date: values.endDate || null,
      next_run_at: nextRunAt,
      is_active: values.isActive,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeReminderError(error, 'Unable to create tablet reminder.'));
  }

  return data;
}

export async function updateTabletReminder(
  userId: string,
  reminderId: string,
  values: ReminderFormValues
): Promise<TabletReminderRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const timezone = sanitizePlainText(values.timezone) || 'UTC';
  const nextRunAt = computeNextRunAt({
    scheduledTime: values.scheduledTime,
    timezone,
    repeatDays: values.repeatDays,
    startDate: values.startDate,
    endDate: values.endDate || null,
    isActive: values.isActive,
  });

  const { data, error } = await client
    .from('tablet_reminders')
    .update({
      medicine_id: values.medicineId,
      scheduled_time: `${values.scheduledTime}:00`,
      timezone,
      tablets_per_dose: Math.trunc(values.tabletsPerDose),
      repeat_days: [...new Set(values.repeatDays)].sort((a, b) => a - b),
      start_date: values.startDate,
      end_date: values.endDate || null,
      next_run_at: nextRunAt,
      is_active: values.isActive,
    })
    .eq('id', reminderId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeReminderError(error, 'Unable to update tablet reminder.'));
  }

  return data;
}

export async function toggleTabletReminderActive(
  userId: string,
  reminder: TabletReminderRow,
  isActive: boolean
): Promise<TabletReminderRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  // Cancels future scheduled runs immediately when set inactive
  const nextRunAt = isActive
    ? computeNextRunAt({
        scheduledTime: reminder.scheduled_time,
        timezone: reminder.timezone,
        repeatDays: reminder.repeat_days,
        startDate: reminder.start_date,
        endDate: reminder.end_date,
        isActive: true,
      })
    : null;

  const { data, error } = await client
    .from('tablet_reminders')
    .update({
      is_active: isActive,
      next_run_at: nextRunAt,
    })
    .eq('id', reminder.id)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeReminderError(error, 'Unable to update reminder status.'));
  }

  return data;
}

export async function deleteTabletReminder(userId: string, reminderId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { error } = await client
    .from('tablet_reminders')
    .delete()
    .eq('id', reminderId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(toSafeReminderError(error, 'Unable to delete tablet reminder.'));
  }
}

export async function listActivePushSubscriptions(
  userId: string
): Promise<PushSubscriptionRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('push_subscriptions')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true);

  if (error) {
    throw new Error('Unable to check notification subscriptions.');
  }

  return data ?? [];
}
