import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session, User } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActiveMemberProvider } from '@/context/ActiveMemberContext';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContextValue';
import {
  checkupFormSchema,
  toIsoTimestampFromLocal,
  toLocalDateTimeInputValue,
} from '@/features/checkups/checkupSchemas';
import * as checkupService from '@/features/checkups/checkupService';
import * as documentService from '@/features/documents/documentService';
import * as familyService from '@/features/family/familyService';
import { validateWithSchema } from '@/lib/validation';
import { CheckupsPage } from '@/pages/CheckupsPage';
import * as supabaseService from '@/services/supabase';

const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';
const MOCK_DOC_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function renderCheckupsPage() {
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
            <CheckupsPage />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('Phase 9 checkup schemas and datetime helpers', () => {
  it('validates appointment form fields and converts local datetime to ISO', () => {
    const invalid = validateWithSchema(checkupFormSchema, {
      doctorName: '',
      hospitalName: '',
      checkupType: 'Cardiology',
      appointmentLocal: 'not-a-date',
      instructions: '',
      memberId: '',
      relatedDocumentId: '',
      status: 'upcoming',
    });
    expect(invalid.success).toBe(false);

    const valid = validateWithSchema(checkupFormSchema, {
      doctorName: 'Dr. A. Nair',
      hospitalName: 'City Clinic',
      checkupType: 'Routine Checkup',
      appointmentLocal: '2026-12-20T10:30',
      instructions: 'Fasting blood test',
      memberId: '',
      relatedDocumentId: MOCK_DOC_ID,
      status: 'upcoming',
    });
    expect(valid.success).toBe(true);

    const iso = toIsoTimestampFromLocal('2026-12-20T10:30');
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(toLocalDateTimeInputValue(iso)).toBe('2026-12-20T10:30');
  });
});

describe('Phase 9 CheckupsPage scheduling, status updates, and filtering', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists checkups, filters by status, marks completed, and schedules a new checkup', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([]);
    vi.spyOn(documentService, 'listDocumentSummaries').mockResolvedValue([
      {
        id: MOCK_DOC_ID,
        user_id: MOCK_USER_ID,
        title: 'Lab Referral Letter',
        document_type: 'medical_report',
        storage_path: `${MOCK_USER_ID}/${MOCK_DOC_ID}/referral.pdf`,
        document_date: '2026-12-10',
      },
    ]);

    const checkups: checkupService.HealthCheckupRow[] = [
      {
        id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
        user_id: MOCK_USER_ID,
        member_id: null,
        doctor_name: 'Dr. A. Nair',
        hospital_name: 'City Clinic',
        checkup_type: 'Cardiology Follow-up',
        appointment_at: '2026-12-22T09:30:00.000Z',
        instructions: 'Bring ECG report',
        related_document_id: MOCK_DOC_ID,
        status: 'upcoming',
        created_at: '2026-12-14T10:00:00Z',
        updated_at: '2026-12-14T10:00:00Z',
      },
      {
        id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
        user_id: MOCK_USER_ID,
        member_id: null,
        doctor_name: 'Dr. S. Patel',
        hospital_name: 'General Hospital',
        checkup_type: 'Annual Dental Exam',
        appointment_at: '2026-11-15T11:00:00.000Z',
        instructions: null,
        related_document_id: null,
        status: 'completed',
        created_at: '2026-11-01T10:00:00Z',
        updated_at: '2026-11-15T12:00:00Z',
      },
    ];

    vi.spyOn(checkupService, 'listHealthCheckups').mockImplementation(async () =>
      checkups.map((c) => ({ ...c }))
    );

    const statusSpy = vi
      .spyOn(checkupService, 'updateHealthCheckupStatus')
      .mockImplementation(async (_userId, checkupId, nextStatus) => {
        const target = checkups.find((c) => c.id === checkupId)!;
        target.status = nextStatus;
        return { ...target };
      });

    const createSpy = vi
      .spyOn(checkupService, 'createHealthCheckup')
      .mockImplementation(async (userId, values) => {
        const created: checkupService.HealthCheckupRow = {
          id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
          user_id: userId,
          member_id: null,
          doctor_name: values.doctorName,
          hospital_name: values.hospitalName || null,
          checkup_type: values.checkupType,
          appointment_at: toIsoTimestampFromLocal(values.appointmentLocal),
          instructions: values.instructions || null,
          related_document_id: values.relatedDocumentId || null,
          status: values.status,
          created_at: '2026-12-14T11:00:00Z',
          updated_at: '2026-12-14T11:00:00Z',
        };
        checkups.push(created);
        return created;
      });

    const user = userEvent.setup();
    renderCheckupsPage();

    expect(
      await screen.findByText(/do not generate automatic push reminders/i)
    ).toBeInTheDocument();
    expect(await screen.findByText('Cardiology Follow-up')).toBeInTheDocument();
    expect(screen.getByText('Annual Dental Exam')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View Linked Document: Lab Referral Letter/i })).toBeInTheDocument();

    // Filter to Completed only
    await user.click(screen.getByRole('button', { name: /^Completed$/i }));
    expect(screen.queryByText('Cardiology Follow-up')).not.toBeInTheDocument();
    expect(screen.getByText('Annual Dental Exam')).toBeInTheDocument();

    // Switch back to All and mark Cardiology Follow-up as Completed
    await user.click(screen.getByRole('button', { name: /^All$/i }));
    await user.click(screen.getByRole('button', { name: /Mark Completed/i }));

    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith(
        MOCK_USER_ID,
        'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
        'completed'
      );
    });

    // Schedule a new checkup
    await user.click(screen.getByRole('button', { name: /Schedule Checkup/i }));
    await user.type(screen.getByLabelText('Checkup type'), 'Eye Checkup');
    await user.type(screen.getByLabelText('Doctor name'), 'Dr. R. Iyer');
    await user.type(screen.getByLabelText(/Appointment date/i), '2026-12-28T14:00');
    await user.selectOptions(screen.getByLabelText(/Linked medical document/i), MOCK_DOC_ID);
    await user.click(screen.getByRole('button', { name: /Save Appointment/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        MOCK_USER_ID,
        expect.objectContaining({
          checkupType: 'Eye Checkup',
          doctorName: 'Dr. R. Iyer',
          relatedDocumentId: MOCK_DOC_ID,
        })
      );
    });
    expect(await screen.findByText('Eye Checkup')).toBeInTheDocument();
  });
});
