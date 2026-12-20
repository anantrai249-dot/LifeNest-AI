import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import type { MedicineFormValues } from '@/features/medicines/medicineSchemas';
import {
  createMedicine,
  deleteMedicine,
  listMedicineLogs,
  listMedicines,
  recordAtomicTabletConsumption,
  refillAtomicMedicineStock,
  searchMedicineCatalog,
  updateMedicine,
} from '@/features/medicines/medicineService';
import { isSupabaseReady } from '@/services/supabase';
import type { MedicineLogStatus } from '@/types/database';

export function useMedicines(memberId?: string) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['medicines', userId, memberId ?? 'all'],
    queryFn: () => listMedicines(userId!, memberId),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useMedicineLogs(limit = 25) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['medicine-logs', userId, limit],
    queryFn: () => listMedicineLogs(userId!, limit),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useMedicineCatalogSearch(searchTerm: string) {
  const { user } = useAuth();
  const normalizedTerm = searchTerm.trim().toLowerCase();

  return useQuery({
    queryKey: ['medicine-catalog-search', normalizedTerm],
    queryFn: () => searchMedicineCatalog(normalizedTerm, 8),
    enabled: Boolean(user?.id && isSupabaseReady() && normalizedTerm.length >= 2),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function useCreateMedicine() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (values: MedicineFormValues) => {
      if (!user?.id) throw new Error('Authentication required.');
      return createMedicine(user.id, values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['medicines', user?.id] });
    },
  });
}

export function useUpdateMedicine() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { medicineId: string; values: MedicineFormValues }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return updateMedicine(user.id, input.medicineId, input.values);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['medicines', user?.id] });
    },
  });
}

export function useDeleteMedicine() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (medicineId: string) => {
      if (!user?.id) throw new Error('Authentication required.');
      return deleteMedicine(user.id, medicineId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['medicines', user?.id] });
      void queryClient.invalidateQueries({ queryKey: ['medicine-logs', user?.id] });
    },
  });
}

export function useConsumeTablet() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      medicineId: string;
      reminderId?: string | null;
      scheduledAt?: string | null;
      tabletsTaken: number;
      status: MedicineLogStatus;
    }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return recordAtomicTabletConsumption(input);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['medicines', user?.id] });
      void queryClient.invalidateQueries({ queryKey: ['medicine-logs', user?.id] });
    },
  });
}

export function useRefillMedicine() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { medicineId: string; addedQuantity: number }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return refillAtomicMedicineStock(input.medicineId, input.addedQuantity);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['medicines', user?.id] });
    },
  });
}
