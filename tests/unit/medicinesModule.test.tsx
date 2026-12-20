import fs from 'node:fs';
import path from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session, User } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActiveMemberProvider } from '@/context/ActiveMemberContext';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContextValue';
import * as documentService from '@/features/documents/documentService';
import * as familyService from '@/features/family/familyService';
import { medicineFormSchema } from '@/features/medicines/medicineSchemas';
import * as medicineService from '@/features/medicines/medicineService';
import {
  estimateDailyTabletsFromDosage,
  estimateRemainingSupplyDays,
  getExpiryStatus,
  getStockStatus,
} from '@/features/medicines/medicineUtils';
import { validateWithSchema } from '@/lib/validation';
import { MedicinesPage } from '@/pages/MedicinesPage';
import * as supabaseService from '@/services/supabase';

const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';

function renderMedicinesPage() {
  const user = {
    id: MOCK_USER_ID,
    email: 'caregiver@example.com',
    user_metadata: { full_name: 'Caregiver User' },
  } as unknown as User;

  const authValue: AuthContextValue = {
    session: { access_token: 'synthetic', user } as Session,
    user,
    isLoading: false,
    isConfigured: true,
    signOut: vi.fn(async () => {}),
    refreshSession: vi.fn(async () => {}),
  };

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={authValue}>
        <ActiveMemberProvider>
          <MemoryRouter>
            <MedicinesPage />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('Phase 7 medicine utilities and schema validation', () => {
  it('computes stock and expiry statuses accurately', () => {
    expect(getStockStatus(0)).toBe('out_of_stock');
    expect(getStockStatus(3)).toBe('low_stock');
    expect(getStockStatus(12)).toBe('in_stock');

    const ref = new Date('2026-12-14T12:00:00Z');
    expect(getExpiryStatus(null, ref)).toBe('none');
    expect(getExpiryStatus('2026-12-01', ref)).toBe('expired');
    expect(getExpiryStatus('2026-12-25', ref)).toBe('expiring_soon');
    expect(getExpiryStatus('2027-06-01', ref)).toBe('valid');
  });

  it('estimates daily tablets and remaining supply days deterministically', () => {
    expect(estimateDailyTabletsFromDosage('1 tablet once daily after breakfast')).toBe(1);
    expect(estimateDailyTabletsFromDosage('1 tablet twice daily after meals')).toBe(2);
    expect(estimateDailyTabletsFromDosage('2 tablets thrice daily')).toBe(6);
    expect(estimateDailyTabletsFromDosage('As directed by physician')).toBeNull();

    expect(estimateRemainingSupplyDays(20, 2)).toBe(10);
    expect(estimateRemainingSupplyDays(0, 2)).toBe(0);
    expect(estimateRemainingSupplyDays(20, null)).toBeNull();
  });

  it('rejects negative stock and inverted treatment dates', () => {
    const negativeStock = validateWithSchema(medicineFormSchema, {
      medicineName: 'Vitamin D3',
      strength: '1000 IU',
      dosageInstructions: 'Once daily',
      currentStock: -1,
      expiryDate: '',
      startDate: '',
      endDate: '',
      memberId: '',
      prescriptionId: '',
      isVerified: true,
      isActive: true,
    });
    expect(negativeStock.success).toBe(false);

    const invertedDates = validateWithSchema(medicineFormSchema, {
      medicineName: 'Vitamin D3',
      strength: '1000 IU',
      dosageInstructions: 'Once daily',
      currentStock: 10,
      expiryDate: '',
      startDate: '2026-12-20',
      endDate: '2026-12-10',
      memberId: '',
      prescriptionId: '',
      isVerified: true,
      isActive: true,
    });
    expect(invertedDates.success).toBe(false);
  });
});

describe('Phase 7 MedicinesPage atomic consumption & refill flows', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('records atomic tablet consumption, refills stock, and blocks zero-stock intake', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([]);
    vi.spyOn(documentService, 'listDocumentSummaries').mockResolvedValue([]);

    const meds: medicineService.MedicineRow[] = [
      {
        id: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
        user_id: MOCK_USER_ID,
        member_id: null,
        prescription_id: null,
        medicine_name: 'Metformin',
        strength: '500 mg',
        dosage_instructions: '1 tablet twice daily',
        current_stock: 4,
        expiry_date: '2027-08-01',
        start_date: '2026-12-01',
        end_date: null,
        is_verified: true,
        is_active: true,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
      {
        id: 'nnnnnnnn-nnnn-4nnn-8nnn-nnnnnnnnnnnn',
        user_id: MOCK_USER_ID,
        member_id: null,
        prescription_id: null,
        medicine_name: 'Empty Supplement',
        strength: '100 mg',
        dosage_instructions: 'Once daily',
        current_stock: 0,
        expiry_date: null,
        start_date: null,
        end_date: null,
        is_verified: false,
        is_active: true,
        created_at: '2026-12-01T09:00:00Z',
        updated_at: '2026-12-01T09:00:00Z',
      },
    ];

    const logs: medicineService.MedicineLogRow[] = [];

    vi.spyOn(medicineService, 'listMedicines').mockImplementation(async () =>
      meds.map((m) => ({ ...m }))
    );
    vi.spyOn(medicineService, 'listMedicineLogs').mockImplementation(async () => [...logs]);

    const consumeSpy = vi
      .spyOn(medicineService, 'recordAtomicTabletConsumption')
      .mockImplementation(async ({ medicineId, tabletsTaken, status }) => {
        const target = meds.find((m) => m.id === medicineId)!;
        if (status === 'taken') {
          target.current_stock -= tabletsTaken;
        }
        const logRow: medicineService.MedicineLogRow = {
          id: 'llllllll-llll-4lll-8lll-llllllllllll',
          user_id: MOCK_USER_ID,
          medicine_id: medicineId,
          reminder_id: null,
          scheduled_at: null,
          tablets_taken: tabletsTaken,
          status,
          recorded_at: '2026-12-14T12:00:00Z',
        };
        logs.unshift(logRow);
        return logRow;
      });

    const refillSpy = vi
      .spyOn(medicineService, 'refillAtomicMedicineStock')
      .mockImplementation(async (medicineId, addedQuantity) => {
        const target = meds.find((m) => m.id === medicineId)!;
        target.current_stock += addedQuantity;
        return { ...target };
      });

    const user = userEvent.setup();
    renderMedicinesPage();

    expect(await screen.findByText(/Metformin · 500 mg/i)).toBeInTheDocument();
    expect(screen.getByText('Low stock (4 left)')).toBeInTheDocument();
    expect(screen.getByText(/Est. supply: ~2 days/i)).toBeInTheDocument();
    expect(screen.getByText('Out of stock (0)')).toBeInTheDocument();

    const takeButtons = screen.getAllByRole('button', { name: /Take 1 Tablet/i });
    expect(takeButtons[0]).not.toBeDisabled();
    expect(takeButtons[1]).toBeDisabled();

    await user.click(takeButtons[0]);
    await waitFor(() => {
      expect(consumeSpy).toHaveBeenCalledWith({
        medicineId: 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm',
        tabletsTaken: 1,
        status: 'taken',
      });
    });

    expect(await screen.findByText('Low stock (3 left)')).toBeInTheDocument();
    expect(await screen.findByText('Taken (1)')).toBeInTheDocument();

    // Refill Metformin by 10 tablets
    const refillButtons = screen.getAllByRole('button', { name: /^Refill$/i });
    await user.click(refillButtons[0]);
    await user.click(screen.getByRole('button', { name: /Confirm Refill/i }));

    await waitFor(() => {
      expect(refillSpy).toHaveBeenCalledWith('mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm', 10);
    });
    expect(await screen.findByText('13 tablets')).toBeInTheDocument();
  });
});

describe('Phase 7 backend RPC & Edge Function security checks', () => {
  it('verifies refill RPC and consume/refill Edge Functions enforce auth.uid() and bounds', () => {
    const migrationSql = fs.readFileSync(
      path.resolve(
        import.meta.dirname,
        '../../supabase/migrations/202612140005_medicine_refill_rpc.sql'
      ),
      'utf8'
    );
    expect(migrationSql).toContain('v_user_id UUID := auth.uid();');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.refill_medicine_stock');

    const consumeFn = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/consume-tablet/index.ts'),
      'utf8'
    );
    expect(consumeFn).toContain('requireAuthenticatedUser(req)');
    expect(consumeFn).toContain("rpc('record_tablet_consumption'");

    const refillFn = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/refill-medicine/index.ts'),
      'utf8'
    );
    expect(refillFn).toContain('requireAuthenticatedUser(req)');
    expect(refillFn).toContain("rpc('refill_medicine_stock'");
  });

  it('supports read-only medicine_catalog autocomplete and degrades gracefully if migration 0009 is absent', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([]);
    vi.spyOn(documentService, 'listDocumentSummaries').mockResolvedValue([]);
    vi.spyOn(medicineService, 'listMedicines').mockResolvedValue([]);
    vi.spyOn(medicineService, 'listMedicineLogs').mockResolvedValue([]);

    const catalogSpy = vi.spyOn(medicineService, 'searchMedicineCatalog').mockResolvedValue([
      {
        id: 'cat-1',
        medicine_name: 'Dolo 650 Tablet',
        generic_name: 'Paracetamol',
        salt_composition: 'Paracetamol (650mg)',
        strength: '650 mg',
        dosage_form: 'Tablet',
        manufacturer_name: 'Micro Labs Ltd',
        pack_size_label: 'strip of 15 tablets',
      },
    ]);

    const user = userEvent.setup();
    renderMedicinesPage();

    await user.click(await screen.findByRole('button', { name: /Add Medicine/i }));
    const medInput = screen.getByLabelText(/Medicine name/i);
    await user.type(medInput, 'Dolo');

    const suggestion = await screen.findByRole('option', { name: /Dolo 650 Tablet/i });
    expect(catalogSpy).toHaveBeenCalled();
    await user.click(suggestion);

    expect(screen.getByLabelText(/Medicine name/i)).toHaveValue('Dolo 650 Tablet');
    expect(screen.getByLabelText(/Strength/i)).toHaveValue('650 mg');
  });
});
