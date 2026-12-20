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
import * as familyService from '@/features/family/familyService';
import * as medicineService from '@/features/medicines/medicineService';
import { reminderFormSchema } from '@/features/reminders/reminderSchemas';
import {
  computeNextRunAt,
  computeTodaySlotIso,
  formatRepeatDays,
} from '@/features/reminders/reminderScheduleUtils';
import * as reminderService from '@/features/reminders/reminderService';
import { validateWithSchema } from '@/lib/validation';
import { RemindersPage } from '@/pages/RemindersPage';
import * as supabaseService from '@/services/supabase';

const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';
const MOCK_MED_ID = '12345678-1234-4123-8123-123456789012';

function renderRemindersPage() {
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
            <RemindersPage />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('Phase 8 reminder schedule math and schema validation', () => {
  it('computes timezone-aware next_run_at and returns null when inactive or expired', () => {
    const now = new Date('2026-12-14T02:00:00Z'); // 07:30 in Asia/Kolkata

    const nextIst = computeNextRunAt(
      {
        scheduledTime: '08:30',
        timezone: 'Asia/Kolkata',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        startDate: '2026-12-14',
        endDate: null,
        isActive: true,
      },
      now
    );
    expect(nextIst).toBe('2026-12-14T03:00:00.000Z');

    const inactive = computeNextRunAt(
      {
        scheduledTime: '08:30',
        timezone: 'Asia/Kolkata',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        startDate: '2026-12-14',
        endDate: null,
        isActive: false,
      },
      now
    );
    expect(inactive).toBeNull();

    const expired = computeNextRunAt(
      {
        scheduledTime: '08:30',
        timezone: 'UTC',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        startDate: '2026-12-01',
        endDate: '2026-12-10',
        isActive: true,
      },
      now
    );
    expect(expired).toBeNull();
  });

  it('computes today slot ISO and formats repeat days', () => {
    const now = new Date('2026-12-14T06:00:00Z'); // Monday UTC (weekday 1)
    const slot = computeTodaySlotIso(
      {
        scheduled_time: '08:30:00',
        timezone: 'UTC',
        repeat_days: [1, 3, 5],
        start_date: '2026-12-01',
        end_date: null,
        is_active: true,
      },
      now
    );
    expect(slot).toBe('2026-12-14T08:30:00.000Z');

    expect(formatRepeatDays([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
    expect(formatRepeatDays([1, 2, 3, 4, 5])).toBe('Weekdays');
    expect(formatRepeatDays([1, 3, 5])).toBe('Mon, Wed, Fri');
  });

  it('validates reminder form inputs strictly', () => {
    const noDays = validateWithSchema(reminderFormSchema, {
      medicineId: MOCK_MED_ID,
      tabletsPerDose: 1,
      scheduledTime: '08:30',
      timezone: 'UTC',
      repeatDays: [],
      startDate: '2026-12-14',
      endDate: '',
      isActive: true,
    });
    expect(noDays.success).toBe(false);

    const valid = validateWithSchema(reminderFormSchema, {
      medicineId: MOCK_MED_ID,
      tabletsPerDose: 2,
      scheduledTime: '08:30',
      timezone: 'UTC',
      repeatDays: [1, 3, 5],
      startDate: '2026-12-14',
      endDate: '2026-12-30',
      isActive: true,
    });
    expect(valid.success).toBe(true);
  });
});

describe('Phase 8 RemindersPage today slot logging and schedule toggling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('marks today tablet slot as taken atomically and toggles active schedule', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([]);

    const meds: medicineService.MedicineRow[] = [
      {
        id: MOCK_MED_ID,
        user_id: MOCK_USER_ID,
        member_id: null,
        prescription_id: null,
        medicine_name: 'Metformin',
        strength: '500 mg',
        dosage_instructions: '1 tablet daily',
        current_stock: 10,
        expiry_date: null,
        start_date: null,
        end_date: null,
        is_verified: true,
        is_active: true,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
    ];

    const reminders: reminderService.TabletReminderRow[] = [
      {
        id: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
        user_id: MOCK_USER_ID,
        medicine_id: MOCK_MED_ID,
        scheduled_time: '08:30:00',
        timezone: 'UTC',
        tablets_per_dose: 1,
        repeat_days: [0, 1, 2, 3, 4, 5, 6],
        start_date: '2026-12-01',
        end_date: null,
        next_run_at: '2026-12-14T08:30:00.000Z',
        is_active: true,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
    ];

    const logs: medicineService.MedicineLogRow[] = [];

    vi.spyOn(medicineService, 'listMedicines').mockResolvedValue(meds);
    vi.spyOn(medicineService, 'listMedicineLogs').mockImplementation(async () => [...logs]);
    vi.spyOn(reminderService, 'listTabletReminders').mockImplementation(async () =>
      reminders.map((r) => ({ ...r }))
    );
    vi.spyOn(reminderService, 'listActivePushSubscriptions').mockResolvedValue([]);

    const consumeSpy = vi
      .spyOn(medicineService, 'recordAtomicTabletConsumption')
      .mockImplementation(async (input) => {
        const logRow: medicineService.MedicineLogRow = {
          id: 'llllllll-llll-4lll-8lll-llllllllllll',
          user_id: MOCK_USER_ID,
          medicine_id: input.medicineId,
          reminder_id: input.reminderId ?? null,
          scheduled_at: input.scheduledAt ?? null,
          tablets_taken: input.tabletsTaken,
          status: input.status,
          recorded_at: '2026-12-14T08:35:00Z',
        };
        logs.push(logRow);
        return logRow;
      });

    const toggleSpy = vi
      .spyOn(reminderService, 'toggleTabletReminderActive')
      .mockImplementation(async (_userId, reminder, isActive) => {
        reminder.is_active = isActive;
        reminder.next_run_at = isActive ? '2026-12-15T08:30:00.000Z' : null;
        return { ...reminder };
      });

    const user = userEvent.setup();
    renderRemindersPage();

    expect(
      await screen.findByText(/depend on device support, permission, and connectivity/i)
    ).toBeInTheDocument();
    expect(await screen.findByText(/Metformin \(500 mg\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Mark as Taken/i }));

    await waitFor(() => {
      expect(consumeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          medicineId: MOCK_MED_ID,
          reminderId: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr',
          tabletsTaken: 1,
          status: 'taken',
        })
      );
    });

    expect(await screen.findByText('Taken (1)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Pause/i }));
    await waitFor(() => {
      expect(toggleSpy).toHaveBeenCalledWith(
        MOCK_USER_ID,
        expect.objectContaining({ id: 'rrrrrrrr-rrrr-4rrr-8rrr-rrrrrrrrrrrr' }),
        false
      );
    });
  });
});

describe('Phase 8 Web Push & Cron Edge Function security checks', () => {
  it('avoids medical exposure in lock-screen payloads and prevents duplicate notifications', () => {
    const dispatchFn = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/dispatch-reminders/index.ts'),
      'utf8'
    );
    expect(dispatchFn).toContain('authHeader !== `Bearer ${serviceRoleKey}`');
    expect(dispatchFn).toContain("onConflict: 'reminder_id,scheduled_at', ignoreDuplicates: true");
    expect(dispatchFn).toContain('GENERIC_PUSH_PAYLOAD');
    expect(dispatchFn).not.toContain('medicine_name');

    const registerFn = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/register-push/index.ts'),
      'utf8'
    );
    expect(registerFn).toContain('requireAuthenticatedUser(req)');
    expect(registerFn).toContain('user_id: authResult.user.id');

    const swCode = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../public/sw.js'),
      'utf8'
    );
    expect(swCode).toContain("self.addEventListener('push'");
    expect(swCode).toContain("self.addEventListener('notificationclick'");
  });

  it('unsubscribes and renews existing browser push subscriptions bound to an older VAPID key', async () => {
    const oldKey = new Uint8Array(65).fill(1);
    const newPubKey = 'B'.padEnd(87, 'A');
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', newPubKey);

    const oldUnsubscribe = vi.fn(async () => true);
    const oldSub = {
      endpoint: 'https://push.example/old-endpoint',
      options: { applicationServerKey: oldKey.buffer },
      unsubscribe: oldUnsubscribe,
      toJSON: () => ({ endpoint: 'https://push.example/old-endpoint' }),
    } as unknown as PushSubscription;

    const newSub = {
      endpoint: 'https://push.example/new-endpoint',
      toJSON: () => ({ endpoint: 'https://push.example/new-endpoint', keys: { p256dh: 'x', auth: 'y' } }),
    } as unknown as PushSubscription;

    const subscribeSpy = vi.fn(async () => newSub);
    const dbUpdateEq2 = vi.fn(async () => ({ error: null }));
    const dbUpdateEq1 = vi.fn(() => ({ eq: dbUpdateEq2 }));
    const dbUpdateSpy = vi.fn(() => ({ eq: dbUpdateEq1 }));
    const dbUpsertSpy = vi.fn(async () => ({ error: null }));

    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue({
      functions: { invoke: vi.fn(async () => ({ error: new Error('fallback') })) },
      from: vi.fn(() => ({
        update: dbUpdateSpy,
        upsert: dbUpsertSpy,
      })),
    } as never);

    const pushManagerMock = {
      getSubscription: vi.fn(async () => oldSub),
      subscribe: subscribeSpy,
    };

    vi.stubGlobal('Notification', {
      permission: 'granted',
      requestPermission: vi.fn(async () => 'granted'),
    });
    vi.stubGlobal('PushManager', function PushManager() {});
    vi.stubGlobal('navigator', {
      serviceWorker: {
        register: vi.fn(async () => ({ pushManager: pushManagerMock })),
        ready: Promise.resolve({ pushManager: pushManagerMock }),
      },
    });

    const { enableBrowserPushNotifications } = await import('@/features/reminders/pushClient');
    const result = await enableBrowserPushNotifications(MOCK_USER_ID);

    expect(oldUnsubscribe).toHaveBeenCalledTimes(1);
    expect(dbUpdateSpy).toHaveBeenCalledWith({ is_active: false });
    expect(subscribeSpy).toHaveBeenCalledTimes(1);
    expect(result.endpoint).toBe('https://push.example/new-endpoint');

    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
