import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import type { ReminderFormValues } from '@/features/reminders/reminderSchemas';
import {
  createTabletReminder,
  deleteTabletReminder,
  listActivePushSubscriptions,
  listTabletReminders,
  toggleTabletReminderActive,
  updateTabletReminder,
  type TabletReminderRow,
} from '@/features/reminders/reminderService';
import { isSupabaseReady } from '@/services/supabase';

export function useTabletReminders() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['tablet-reminders', userId],
    queryFn: () => listTabletReminders(userId!),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function usePushSubscriptions() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['push-subscriptions', userId],
    queryFn: () => listActivePushSubscriptions(userId!),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useCreateReminder() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (values: ReminderFormValues) => {
      if (!user?.id) throw new Error('Authentication required.');
      return createTabletReminder(user.id, values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tablet-reminders', user?.id] });
    },
  });
}

export function useUpdateReminder() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { reminderId: string; values: ReminderFormValues }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return updateTabletReminder(user.id, input.reminderId, input.values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tablet-reminders', user?.id] });
    },
  });
}

export function useToggleReminderActive() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { reminder: TabletReminderRow; isActive: boolean }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return toggleTabletReminderActive(user.id, input.reminder, input.isActive);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tablet-reminders', user?.id] });
    },
  });
}

export function useDeleteReminder() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (reminderId: string) => {
      if (!user?.id) throw new Error('Authentication required.');
      return deleteTabletReminder(user.id, reminderId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tablet-reminders', user?.id] });
    },
  });
}
