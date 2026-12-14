export const WEEKDAY_OPTIONS = [
  { value: 0, short: 'Sun', label: 'Sunday' },
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
] as const;

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export interface ZonedDateParts {
  dateStr: string;
  weekday: number;
  hours: number;
  minutes: number;
}

function resolveValidTimezone(timezone: string): string {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return timezone;
  } catch {
    return 'UTC';
  }
}

export function getZonedDateParts(date: Date, timezone: string): ZonedDateParts {
  const tz = resolveValidTimezone(timezone);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    lookup[part.type] = part.value;
  }

  const year = lookup.year ?? '1970';
  const month = lookup.month ?? '01';
  const day = lookup.day ?? '01';
  const weekday = WEEKDAY_MAP[lookup.weekday ?? 'Sun'] ?? 0;
  const hours = Number(lookup.hour ?? '0') % 24;
  const minutes = Number(lookup.minute ?? '0');

  return {
    dateStr: `${year}-${month}-${day}`,
    weekday,
    hours,
    minutes,
  };
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

/**
 * Converts a wall-clock YYYY-MM-DD and HH:MM in a given IANA timezone to a UTC ISO string.
 */
export function zonedWallClockToUtcIso(
  dateStr: string,
  timeStr: string,
  timezone: string
): string {
  const tz = resolveValidTimezone(timezone);
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);

  const utcGuessMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  const zonedAtGuess = getZonedDateParts(new Date(utcGuessMs), tz);
  const [zy, zm, zd] = zonedAtGuess.dateStr.split('-').map(Number);
  const zonedWallAsUtcMs = Date.UTC(zy, zm - 1, zd, zonedAtGuess.hours, zonedAtGuess.minutes, 0, 0);

  const offsetMs = zonedWallAsUtcMs - utcGuessMs;
  return new Date(utcGuessMs - offsetMs).toISOString();
}

export function computeNextRunAt(
  input: {
    scheduledTime: string;
    timezone: string;
    repeatDays: readonly number[];
    startDate: string;
    endDate?: string | null;
    isActive: boolean;
  },
  now: Date = new Date()
): string | null {
  if (!input.isActive || input.repeatDays.length === 0) {
    return null;
  }

  const normalizedTime = input.scheduledTime.slice(0, 5);
  const todayParts = getZonedDateParts(now, input.timezone);
  const baseDate = todayParts.dateStr < input.startDate ? input.startDate : todayParts.dateStr;

  for (let offset = 0; offset <= 7; offset++) {
    const candidateDate = addDaysToIsoDate(baseDate, offset);
    if (input.endDate && candidateDate > input.endDate) {
      return null;
    }

    const candidateUtcIso = zonedWallClockToUtcIso(candidateDate, normalizedTime, input.timezone);
    const candidateDateObj = new Date(candidateUtcIso);
    if (candidateDateObj.getTime() < now.getTime()) {
      continue;
    }

    const candidateParts = getZonedDateParts(candidateDateObj, input.timezone);
    if (input.repeatDays.includes(candidateParts.weekday)) {
      return candidateUtcIso;
    }
  }

  return null;
}

export function computeTodaySlotIso(
  reminder: {
    scheduled_time: string;
    timezone: string;
    repeat_days: readonly number[];
    start_date: string;
    end_date: string | null;
    is_active: boolean;
  },
  now: Date = new Date()
): string | null {
  if (!reminder.is_active) return null;

  const todayParts = getZonedDateParts(now, reminder.timezone);
  if (todayParts.dateStr < reminder.start_date) return null;
  if (reminder.end_date && todayParts.dateStr > reminder.end_date) return null;
  if (!reminder.repeat_days.includes(todayParts.weekday)) return null;

  return zonedWallClockToUtcIso(
    todayParts.dateStr,
    reminder.scheduled_time.slice(0, 5),
    reminder.timezone
  );
}

export function formatRepeatDays(repeatDays: readonly number[]): string {
  const uniqueSorted = [...new Set(repeatDays)].sort((a, b) => a - b);
  if (uniqueSorted.length === 7) return 'Every day';
  if (
    uniqueSorted.length === 5 &&
    uniqueSorted.every((d, i) => d === i + 1)
  ) {
    return 'Weekdays';
  }
  return uniqueSorted
    .map((day) => WEEKDAY_OPTIONS.find((opt) => opt.value === day)?.short ?? '')
    .filter(Boolean)
    .join(', ');
}
