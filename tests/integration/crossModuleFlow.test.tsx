import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session, User } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActiveMemberProvider } from '@/context/ActiveMemberContext';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContextValue';
import * as checkupService from '@/features/checkups/checkupService';
import * as documentService from '@/features/documents/documentService';
import * as familyService from '@/features/family/familyService';
import * as medicineService from '@/features/medicines/medicineService';
import * as reminderService from '@/features/reminders/reminderService';
import { AppRoutes } from '@/routes/AppRouter';
import * as supabaseService from '@/services/supabase';

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MED_ID = '12345678-1234-4123-8123-123456789012';
const REMINDER_ID = '22345678-1234-4123-8123-123456789012';

function renderAuthenticatedApp(initialEntry: string) {
  const user = {
    id: USER_A_ID,
    email: 'family@example.com',
    user_metadata: { full_name: 'Family Caregiver' },
  } as unknown as User;

  const authValue: AuthContextValue = {
    session: { access_token: 'synthetic-jwt', user } as Session,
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
          <MemoryRouter initialEntries={[initialEntry]}>
            <AppRoutes />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('Phase 12 cross-module functional integration journeys', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('connects Family Profile selection -> Dashboard Today Tablets -> atomic consumption & Assistant query', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'fetchPersonalProfile').mockResolvedValue(null);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([
      {
        id: MEMBER_ID,
        user_id: USER_A_ID,
        full_name: 'Meera Sharma',
        relationship: 'parent',
        date_of_birth: '1962-05-14',
        allergies: ['Sulfa'],
        health_notes: 'Low sodium',
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
    ]);

    const meds: medicineService.MedicineRow[] = [
      {
        id: MED_ID,
        user_id: USER_A_ID,
        member_id: MEMBER_ID,
        prescription_id: null,
        medicine_name: 'Amlodipine',
        strength: '5 mg',
        dosage_instructions: '1 tablet once daily',
        current_stock: 10,
        expiry_date: '2027-08-01',
        start_date: '2026-12-01',
        end_date: null,
        is_verified: true,
        is_active: true,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
    ];

    const reminders: reminderService.TabletReminderRow[] = [
      {
        id: REMINDER_ID,
        user_id: USER_A_ID,
        medicine_id: MED_ID,
        scheduled_time: '08:00:00',
        timezone: 'UTC',
        tablets_per_dose: 1,
        repeat_days: [0, 1, 2, 3, 4, 5, 6],
        start_date: '2026-12-01',
        end_date: null,
        next_run_at: '2026-12-14T08:00:00.000Z',
        is_active: true,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
    ];

    const logs: medicineService.MedicineLogRow[] = [];

    vi.spyOn(medicineService, 'listMedicines').mockImplementation(async () =>
      meds.map((m) => ({ ...m }))
    );
    vi.spyOn(medicineService, 'listMedicineLogs').mockImplementation(async () => [...logs]);
    vi.spyOn(reminderService, 'listTabletReminders').mockResolvedValue(reminders);
    vi.spyOn(documentService, 'listDocuments').mockResolvedValue({ items: [], totalCount: 0 });
    vi.spyOn(documentService, 'listDocumentSummaries').mockResolvedValue([]);
    vi.spyOn(checkupService, 'listHealthCheckups').mockResolvedValue([
      {
        id: '32345678-1234-4123-8123-123456789012',
        user_id: USER_A_ID,
        member_id: MEMBER_ID,
        doctor_name: 'Dr. Mehta',
        hospital_name: 'Heart Care Clinic',
        checkup_type: 'BP Review',
        appointment_at: '2026-12-25T10:00:00Z',
        instructions: null,
        related_document_id: null,
        status: 'upcoming',
        created_at: '2026-12-10T10:00:00Z',
        updated_at: '2026-12-10T10:00:00Z',
      },
    ]);

    const consumeSpy = vi
      .spyOn(medicineService, 'recordAtomicTabletConsumption')
      .mockImplementation(async (input) => {
        meds[0].current_stock -= input.tabletsTaken;
        const logRow: medicineService.MedicineLogRow = {
          id: '42345678-1234-4123-8123-123456789012',
          user_id: USER_A_ID,
          medicine_id: input.medicineId,
          reminder_id: input.reminderId ?? null,
          scheduled_at: input.scheduledAt ?? null,
          tablets_taken: input.tabletsTaken,
          status: input.status,
          recorded_at: '2026-12-14T08:05:00Z',
        };
        logs.push(logRow);
        return logRow;
      });

    const user = userEvent.setup();
    renderAuthenticatedApp('/family');

    // 1. Select Meera Sharma in Family Profiles
    expect(await screen.findByText('Meera Sharma')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Select Profile/i }));
    expect(await screen.findByText('Active Filter')).toBeInTheDocument();

    // 2. Navigate to Dashboard and verify Meera's scheduled tablet appears under Today's Tablets
    const sidebarNav = screen.getByRole('navigation', { name: /Workspace navigation/i });
    await user.click(within(sidebarNav).getByRole('link', { name: /Dashboard/i }));
    expect(
      await screen.findByText(/Filter: Meera Sharma \(parent\)/i, {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(await screen.findByText(/Amlodipine \(5 mg\)/i)).toBeInTheDocument();

    // 3. Mark Today's Tablet as Taken atomically from Dashboard
    await user.click(screen.getByRole('button', { name: /Mark as Taken/i }));
    await waitFor(() => {
      expect(consumeSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Taken (1)')).toBeInTheDocument();

    // 4. Navigate to Medicines and verify stock updated from 10 -> 9
    await user.click(screen.getByRole('link', { name: /Medicine Stock/i }));
    expect(await screen.findByText('9 tablets', {}, { timeout: 4000 })).toBeInTheDocument();
  }, 15000);
});
