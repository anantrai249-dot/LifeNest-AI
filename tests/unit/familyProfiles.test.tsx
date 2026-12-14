import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session, User } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActiveMemberProvider } from '@/context/ActiveMemberContext';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContextValue';
import {
  familyMemberSchema,
  formatAllergiesInput,
  parseAllergiesInput,
  personalProfileSchema,
} from '@/features/family/familySchemas';
import * as familyService from '@/features/family/familyService';
import { FamilyPage } from '@/pages/FamilyPage';
import * as supabaseService from '@/services/supabase';
import { validateWithSchema } from '@/lib/validation';

const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';

function createMockAuth(isConfigured = true): AuthContextValue {
  const user = {
    id: MOCK_USER_ID,
    email: 'caregiver@example.com',
    user_metadata: { full_name: 'Caregiver User' },
  } as unknown as User;

  return {
    session: { access_token: 'synthetic', user } as Session,
    user,
    isLoading: false,
    isConfigured,
    signOut: vi.fn(async () => {}),
    refreshSession: vi.fn(async () => {}),
  };
}

function renderFamilyPage(authValue = createMockAuth(true)) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={authValue}>
        <ActiveMemberProvider>
          <MemoryRouter>
            <FamilyPage />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('Phase 5 family schemas and helpers', () => {
  it('parses, deduplicates, and formats comma-separated allergies', () => {
    const parsed = parseAllergiesInput(' Peanuts, penicillin, peanuts , , Dust ');
    expect(parsed).toEqual(['Peanuts', 'penicillin', 'Dust']);
    expect(formatAllergiesInput(parsed)).toBe('Peanuts, penicillin, Dust');
  });

  it('requires permission confirmation and rejects future dates of birth', () => {
    const missingConsent = validateWithSchema(familyMemberSchema, {
      fullName: 'Meera Sharma',
      relationship: 'parent',
      dateOfBirth: '1962-05-14',
      allergiesText: 'Sulfa',
      healthNotes: 'Low sodium diet advised',
      permissionConfirmed: false,
    });
    expect(missingConsent.success).toBe(false);

    const futureDob = validateWithSchema(familyMemberSchema, {
      fullName: 'Meera Sharma',
      relationship: 'parent',
      dateOfBirth: '2099-01-01',
      allergiesText: '',
      healthNotes: '',
      permissionConfirmed: true,
    });
    expect(futureDob.success).toBe(false);

    const valid = validateWithSchema(familyMemberSchema, {
      fullName: 'Meera Sharma',
      relationship: 'parent',
      dateOfBirth: '1962-05-14',
      allergiesText: 'Sulfa',
      healthNotes: 'Low sodium diet advised',
      permissionConfirmed: true,
    });
    expect(valid.success).toBe(true);
  });

  it('validates personal profile timezone requirement', () => {
    expect(
      validateWithSchema(personalProfileSchema, { fullName: 'Alex', timezone: 'Asia/Kolkata' })
        .success
    ).toBe(true);
    expect(
      validateWithSchema(personalProfileSchema, { fullName: 'Alex', timezone: '' }).success
    ).toBe(false);
  });
});

describe('Phase 5 FamilyPage CRUD and active member selection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists saved members, selects active member, and creates a new family member', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);

    const membersList: familyService.FamilyMemberRow[] = [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        user_id: MOCK_USER_ID,
        full_name: 'Meera Sharma',
        relationship: 'parent',
        date_of_birth: '1962-05-14',
        allergies: ['Penicillin'],
        health_notes: 'Low sodium diet',
        created_at: '2026-12-14T10:00:00Z',
        updated_at: '2026-12-14T10:00:00Z',
      },
    ];

    vi.spyOn(familyService, 'fetchPersonalProfile').mockResolvedValue({
      user_id: MOCK_USER_ID,
      full_name: 'Caregiver User',
      avatar_path: null,
      timezone: 'Asia/Kolkata',
      created_at: '2026-12-14T10:00:00Z',
      updated_at: '2026-12-14T10:00:00Z',
    });
    vi.spyOn(familyService, 'listFamilyMembers').mockImplementation(async () => [...membersList]);
    const createSpy = vi
      .spyOn(familyService, 'createFamilyMember')
      .mockImplementation(async (userId, values) => {
        const created: familyService.FamilyMemberRow = {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          user_id: userId,
          full_name: values.fullName,
          relationship: values.relationship,
          date_of_birth: values.dateOfBirth || null,
          allergies: parseAllergiesInput(values.allergiesText),
          health_notes: values.healthNotes || null,
          created_at: '2026-12-14T11:00:00Z',
          updated_at: '2026-12-14T11:00:00Z',
        };
        membersList.push(created);
        return created;
      });

    const user = userEvent.setup();
    renderFamilyPage();

    expect(await screen.findByText('Meera Sharma')).toBeInTheDocument();
    expect(screen.getByText('Allergy: Penicillin')).toBeInTheDocument();

    // Select active profile
    await user.click(screen.getByRole('button', { name: /Select Profile/i }));
    expect(await screen.findByText('Active Filter')).toBeInTheDocument();

    // Open Add Family Member form and create a new profile
    await user.click(screen.getByRole('button', { name: /Add Family Member/i }));
    await user.type(screen.getByLabelText('Full name'), 'Rohan Sharma');
    await user.selectOptions(screen.getByLabelText('Relationship'), 'child');
    await user.type(screen.getByLabelText(/Allergies/i), 'Peanuts');
    await user.click(
      screen.getByRole('checkbox', { name: /appropriate permission/i })
    );
    await user.click(screen.getByRole('button', { name: /Add Profile/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        MOCK_USER_ID,
        expect.objectContaining({
          fullName: 'Rohan Sharma',
          relationship: 'child',
          allergiesText: 'Peanuts',
          permissionConfirmed: true,
        })
      );
    });

    expect(await screen.findByText('Rohan Sharma')).toBeInTheDocument();
  });

  it('enforces the 10-profile limit in UI when limit is reached', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'fetchPersonalProfile').mockResolvedValue(null);

    const tenMembers: familyService.FamilyMemberRow[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      user_id: MOCK_USER_ID,
      full_name: `Family Member ${idx + 1}`,
      relationship: 'other',
      date_of_birth: null,
      allergies: [],
      health_notes: null,
      created_at: '2026-12-14T10:00:00Z',
      updated_at: '2026-12-14T10:00:00Z',
    }));

    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue(tenMembers);

    renderFamilyPage();

    expect(await screen.findByText('10 / 10 profiles')).toBeInTheDocument();
    expect(
      screen.getByText(/Maximum prototype limit of 10 family profiles reached/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Family Member/i })).toBeDisabled();
  });

  it('degrades gracefully when Supabase configuration is missing', () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(false);
    renderFamilyPage(createMockAuth(false));

    expect(
      screen.getByText(/Supabase public keys are not configured/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Family Member/i })).toBeDisabled();
  });
});
