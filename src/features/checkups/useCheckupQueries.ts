import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import type { CheckupFormValues } from '@/features/checkups/checkupSchemas';
import {
  createHealthCheckup,
  deleteHealthCheckup,
  listHealthCheckups,
  updateHealthCheckup,
  updateHealthCheckupStatus,
} from '@/features/checkups/checkupService';
import { isSupabaseReady } from '@/services/supabase';
import type { CheckupStatus } from '@/types/database';

export function useHealthCheckups(memberId?: string) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['health-checkups', userId, memberId ?? 'all'],
    queryFn: () => listHealthCheckups(userId!, memberId),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useCreateCheckup() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (values: CheckupFormValues) => {
      if (!user?.id) throw new Error('Authentication required.');
      return createHealthCheckup(user.id, values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['health-checkups', user?.id] });
    },
  });
}

export function useUpdateCheckup() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { checkupId: string; values: CheckupFormValues }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return updateHealthCheckup(user.id, input.checkupId, input.values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['health-checkups', user?.id] });
    },
  });
}

export function useUpdateCheckupStatus() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { checkupId: string; status: CheckupStatus }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return updateHealthCheckupStatus(user.id, input.checkupId, input.status);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['health-checkups', user?.id] });
    },
  });
}

export function useDeleteCheckup() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (checkupId: string) => {
      if (!user?.id) throw new Error('Authentication required.');
      return deleteHealthCheckup(user.id, checkupId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['health-checkups', user?.id] });
    },
  });
}
