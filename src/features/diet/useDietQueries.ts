import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import type { DietPreferenceFormValues } from '@/features/diet/dietSchemas';
import {
  deleteDietPlan,
  fetchDietPreference,
  generateOnDemandDietPlan,
  listDietPlans,
  saveDietPreference,
} from '@/features/diet/dietService';
import { isSupabaseReady } from '@/services/supabase';

export function useDietPreference(memberId?: string) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['diet-preference', userId, memberId ?? 'all'],
    queryFn: () => fetchDietPreference(userId!, memberId),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useSaveDietPreference(memberId?: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (values: DietPreferenceFormValues) => {
      if (!user?.id) throw new Error('Authentication required.');
      return saveDietPreference(user.id, memberId, values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['diet-preference', user?.id] });
    },
  });
}

export function useDietPlans(memberId?: string) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['diet-plans', userId, memberId ?? 'all'],
    queryFn: () => listDietPlans(userId!, memberId),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useGenerateDietPlan(memberId?: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      mode: 'doctor_based' | 'user_requirement';
      userRequest: string;
      preferences: DietPreferenceFormValues;
    }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return generateOnDemandDietPlan({ memberId, ...input });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['diet-plans', user?.id] });
      void queryClient.invalidateQueries({ queryKey: ['ai-usage', user?.id] });
    },
  });
}

export function useDeleteDietPlan() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (planId: string) => {
      if (!user?.id) throw new Error('Authentication required.');
      return deleteDietPlan(user.id, planId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['diet-plans', user?.id] });
    },
  });
}
