import type { MedicineFormValues } from '@/features/medicines/medicineSchemas';
import { sanitizePlainText } from '@/lib/validation';
import { getSupabaseClient } from '@/services/supabase';
import type { Database, MedicineLogStatus } from '@/types/database';

export type MedicineRow = Database['public']['Tables']['medicines']['Row'];
export type MedicineLogRow = Database['public']['Tables']['medicine_logs']['Row'];
export type MedicineCatalogRow = Database['public']['Tables']['medicine_catalog']['Row'];

export type MedicineCatalogSuggestion = Pick<
  MedicineCatalogRow,
  | 'id'
  | 'medicine_name'
  | 'generic_name'
  | 'salt_composition'
  | 'strength'
  | 'dosage_form'
  | 'manufacturer_name'
  | 'pack_size_label'
>;

function toSafeMedicineError(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    const msg = error.message.toLowerCase();
    if (msg.includes('insufficient medicine stock')) {
      return 'Not enough tablets in stock to record that dose.';
    }
    if (msg.includes('duplicate key') || msg.includes('unique')) {
      return 'This scheduled dose has already been recorded.';
    }
    if (msg.includes('row-level security')) {
      return 'You are not authorized to access or modify this medicine.';
    }
  }
  return fallback;
}

export async function listMedicines(
  userId: string,
  memberId?: string
): Promise<MedicineRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  let query = client
    .from('medicines')
    .select('*')
    .eq('user_id', userId);

  if (memberId && memberId !== 'all' && memberId !== 'self') {
    query = query.eq('member_id', memberId);
  }

  const { data, error } = await query
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(toSafeMedicineError(error, 'Unable to load medicine inventory.'));
  }

  return data ?? [];
}

export async function listMedicineLogs(
  userId: string,
  limit = 25
): Promise<MedicineLogRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('medicine_logs')
    .select('*')
    .eq('user_id', userId)
    .order('recorded_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(toSafeMedicineError(error, 'Unable to load medicine consumption history.'));
  }

  return data ?? [];
}

export async function createMedicine(
  userId: string,
  values: MedicineFormValues
): Promise<MedicineRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const memberId =
    values.memberId && values.memberId !== 'all' && values.memberId !== 'self'
      ? values.memberId
      : null;

  const { data, error } = await client
    .from('medicines')
    .insert({
      user_id: userId,
      member_id: memberId,
      prescription_id: values.prescriptionId || null,
      medicine_name: sanitizePlainText(values.medicineName),
      strength: sanitizePlainText(values.strength) || null,
      dosage_instructions: sanitizePlainText(values.dosageInstructions) || null,
      current_stock: Math.max(0, Math.trunc(values.currentStock)),
      expiry_date: values.expiryDate || null,
      start_date: values.startDate || null,
      end_date: values.endDate || null,
      is_verified: values.isVerified,
      is_active: values.isActive,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeMedicineError(error, 'Unable to add medicine to inventory.'));
  }

  return data;
}

export async function updateMedicine(
  userId: string,
  medicineId: string,
  values: MedicineFormValues
): Promise<MedicineRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const memberId =
    values.memberId && values.memberId !== 'all' && values.memberId !== 'self'
      ? values.memberId
      : null;

  const { data, error } = await client
    .from('medicines')
    .update({
      member_id: memberId,
      prescription_id: values.prescriptionId || null,
      medicine_name: sanitizePlainText(values.medicineName),
      strength: sanitizePlainText(values.strength) || null,
      dosage_instructions: sanitizePlainText(values.dosageInstructions) || null,
      current_stock: Math.max(0, Math.trunc(values.currentStock)),
      expiry_date: values.expiryDate || null,
      start_date: values.startDate || null,
      end_date: values.endDate || null,
      is_verified: values.isVerified,
      is_active: values.isActive,
    })
    .eq('id', medicineId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeMedicineError(error, 'Unable to update medicine details.'));
  }

  return data;
}

export async function deleteMedicine(userId: string, medicineId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { error } = await client
    .from('medicines')
    .delete()
    .eq('id', medicineId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(toSafeMedicineError(error, 'Unable to remove medicine.'));
  }
}

export async function recordAtomicTabletConsumption(input: {
  medicineId: string;
  reminderId?: string | null;
  scheduledAt?: string | null;
  tabletsTaken: number;
  status: MedicineLogStatus;
}): Promise<MedicineLogRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { data, error } = await client.rpc('record_tablet_consumption', {
    p_medicine_id: input.medicineId,
    p_reminder_id: input.reminderId ?? null,
    p_scheduled_at: input.scheduledAt ?? null,
    p_tablets_taken: input.status === 'taken' ? Math.max(1, Math.trunc(input.tabletsTaken)) : 0,
    p_status: input.status,
  });

  if (error || !data) {
    throw new Error(toSafeMedicineError(error, 'Unable to record tablet consumption.'));
  }

  return data;
}

export async function refillAtomicMedicineStock(
  medicineId: string,
  addedQuantity: number
): Promise<MedicineRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const { data, error } = await client.rpc('refill_medicine_stock', {
    p_medicine_id: medicineId,
    p_added_quantity: Math.max(1, Math.trunc(addedQuantity)),
  });

  if (error || !data) {
    throw new Error(toSafeMedicineError(error, 'Unable to refill medicine stock.'));
  }

  return data;
}

/**
 * Queries the read-only medicine_catalog table for brand, generic, or salt composition matches.
 * Safely strips PostgREST filter operators and degrades to an empty array if migration 0009 is pending.
 */
export async function searchMedicineCatalog(
  searchTerm: string,
  limit = 8
): Promise<MedicineCatalogSuggestion[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const cleaned = sanitizePlainText(searchTerm)
    .replace(/[,().*%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2) {
    return [];
  }

  const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 20);
  const pattern = `%${cleaned}%`;

  const { data, error } = await client
    .from('medicine_catalog')
    .select(
      'id, medicine_name, generic_name, salt_composition, strength, dosage_form, manufacturer_name, pack_size_label'
    )
    .eq('is_active', true)
    .eq('is_discontinued', false)
    .or(
      `normalized_name.ilike.${pattern},generic_name.ilike.${pattern},salt_composition.ilike.${pattern}`
    )
    .order('medicine_name', { ascending: true })
    .limit(safeLimit);

  if (error) {
    return [];
  }

  return (data ?? []) as MedicineCatalogSuggestion[];
}
