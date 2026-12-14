import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import type {
  FamilyMemberFormValues,
  PersonalProfileFormValues,
} from '@/features/family/familySchemas';
import {
  createFamilyMember,
  deleteFamilyMember,
  fetchPersonalProfile,
  listFamilyMembers,
  updateFamilyMember,
  upsertPersonalProfile,
} from '@/features/family/familyService';
import { isSupabaseReady } from '@/services/supabase';

export function usePersonalProfile() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['profile', userId],
    queryFn: () => fetchPersonalProfile(userId!),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useUpdatePersonalProfile() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (values: PersonalProfileFormValues) => {
      if (!user?.id) throw new Error('Authentication required.');
      return upsertPersonalProfile(user.id, values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['profile', user?.id] });
    },
  });
}

export function useFamilyMembers() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['family-members', userId],
    queryFn: () => listFamilyMembers(userId!),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useCreateFamilyMember() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (values: FamilyMemberFormValues) => {
      if (!user?.id) throw new Error('Authentication required.');
      return createFamilyMember(user.id, values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['family-members', user?.id] });
    },
  });
}

export function useUpdateFamilyMember() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { memberId: string; values: FamilyMemberFormValues }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return updateFamilyMember(user.id, input.memberId, input.values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['family-members', user?.id] });
    },
  });
}

export function useDeleteFamilyMember() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (memberId: string) => {
      if (!user?.id) throw new Error('Authentication required.');
      return deleteFamilyMember(user.id, memberId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['family-members', user?.id] });
    },
  });
}
