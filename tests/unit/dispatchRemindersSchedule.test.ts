import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeNextScheduledTimestamp,
  getZonedDateParts,
  resolveValidTimezone,
  zonedWallClockToUtcIso,
} from '../../supabase/functions/dispatch-reminders/schedule.ts';

describe('dispatch-reminders timezone-aware scheduling', () => {
  it('computes the next daily Asia/Kolkata (+05:30) slot accurately in UTC', () => {
    // 2026-12-20 08:30 IST === 2026-12-20T03:00:00.000Z
    const slotAt = '2026-12-20T03:00:00.000Z';
    const now = new Date('2026-12-20T03:01:00.000Z');

    const next = computeNextScheduledTimestamp(
      {
        scheduledTime: '08:30:00',
        timezone: 'Asia/Kolkata',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        startDate: '2026-12-20',
        endDate: null,
        slotAt,
      },
      now
    );

    expect(next).toBe('2026-12-21T03:00:00.000Z');
  });

  it('evaluates local calendar date & weekday across UTC midnight boundary in Asia/Kolkata', () => {
    // 2026-12-21 is Monday in Asia/Kolkata.
    // 2026-12-21 00:30 IST === 2026-12-20T19:00:00.000Z (which is Sunday evening in UTC).
    const slotAt = zonedWallClockToUtcIso('2026-12-21', '00:30', 'Asia/Kolkata');
    expect(slotAt).toBe('2026-12-20T19:00:00.000Z');

    const parts = getZonedDateParts(new Date(slotAt), 'Asia/Kolkata');
    expect(parts.dateStr).toBe('2026-12-21');
    expect(parts.weekday).toBe(1); // Monday in IST

    // Repeat only on Mondays (1) and Wednesdays (3)
    const next = computeNextScheduledTimestamp(
      {
        scheduledTime: '00:30:00',
        timezone: 'Asia/Kolkata',
        repeatDays: [1, 3],
        startDate: '2026-12-21',
        endDate: null,
        slotAt,
      },
      new Date('2026-12-20T19:01:00.000Z')
    );

    // Next Wednesday 2026-12-23 00:30 IST === 2026-12-22T19:00:00.000Z
    expect(next).toBe('2026-12-22T19:00:00.000Z');
  });

  it('preserves wall-clock reminder time across DST transitions (America/New_York)', () => {
    // US Spring Forward on 2026-03-08: 2026-03-07 is EST (-05:00), 2026-03-08 is EDT (-04:00)
    const beforeDst = '2026-03-07T14:00:00.000Z'; // 09:00 EST
    const next = computeNextScheduledTimestamp(
      {
        scheduledTime: '09:00:00',
        timezone: 'America/New_York',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        startDate: '2026-03-01',
        endDate: null,
        slotAt: beforeDst,
      },
      new Date('2026-03-07T14:01:00.000Z')
    );

    // 2026-03-08 09:00 EDT === 13:00 UTC
    expect(next).toBe('2026-03-08T13:00:00.000Z');
  });

  it('returns null once end_date is exceeded in the user timezone and catches up past-due slots', () => {
    // Last slot on endDate in Asia/Kolkata -> next day exceeds endDate
    const endSlot = computeNextScheduledTimestamp(
      {
        scheduledTime: '21:00:00',
        timezone: 'Asia/Kolkata',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        startDate: '2026-12-01',
        endDate: '2026-12-20',
        slotAt: '2026-12-20T15:30:00.000Z',
      },
      new Date('2026-12-20T15:32:00.000Z')
    );
    expect(endSlot).toBeNull();

    // If cron runs 3 days late, next_run_at jumps forward to a future slot instead of a stale day
    const catchup = computeNextScheduledTimestamp(
      {
        scheduledTime: '08:00:00',
        timezone: 'Asia/Kolkata',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        startDate: '2026-12-01',
        endDate: null,
        slotAt: '2026-12-10T02:30:00.000Z',
      },
      new Date('2026-12-13T04:00:00.000Z') // 09:30 IST on Dec 13 (past 08:00 IST)
    );
    expect(catchup).toBe('2026-12-14T02:30:00.000Z');
  });

  it('falls back to UTC on invalid timezones and preserves security guards in index.ts', () => {
    expect(resolveValidTimezone('Invalid/Zone')).toBe('UTC');
    expect(resolveValidTimezone('Asia/Kolkata')).toBe('Asia/Kolkata');

    const indexSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/dispatch-reminders/index.ts'),
      'utf8'
    );
    expect(indexSource).toContain("select('id, user_id, scheduled_time, timezone,");
    expect(indexSource).toContain('authHeader !== `Bearer ${serviceRoleKey}`');
    expect(indexSource).toContain("onConflict: 'reminder_id,scheduled_at', ignoreDuplicates: true");
    expect(indexSource).toContain('GENERIC_PUSH_PAYLOAD');
    expect(indexSource).not.toContain('medicine_name');
  });
});
