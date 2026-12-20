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

export function resolveValidTimezone(timezone: string): string {
  const candidate = timezone.trim();
  if (!candidate) return 'UTC';
  try {
    Intl.DateTimeFormat(undefined, { timeZone: candidate });
    return candidate;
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
 * Converts a wall-clock YYYY-MM-DD and HH:MM in an IANA timezone (e.g., Asia/Kolkata)
 * into the exact UTC ISO timestamp using two-pass offset resolution for DST safety.
 */
export function zonedWallClockToUtcIso(
  dateStr: string,
  timeStr: string,
  timezone: string
): string {
  const tz = resolveValidTimezone(timezone);
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hhStr, mmStr] = timeStr.split(':');
  const hh = Number(hhStr) || 0;
  const mm = Number(mmStr) || 0;

  const targetWallAsUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0);

  const zonedAtGuess = getZonedDateParts(new Date(targetWallAsUtcMs), tz);
  const [zy1, zm1, zd1] = zonedAtGuess.dateStr.split('-').map(Number);
  const wall1Ms = Date.UTC(zy1, zm1 - 1, zd1, zonedAtGuess.hours, zonedAtGuess.minutes, 0, 0);
  const pass1Ms = targetWallAsUtcMs - (wall1Ms - targetWallAsUtcMs);

  const zonedAtPass1 = getZonedDateParts(new Date(pass1Ms), tz);
  const [zy2, zm2, zd2] = zonedAtPass1.dateStr.split('-').map(Number);
  const wall2Ms = Date.UTC(zy2, zm2 - 1, zd2, zonedAtPass1.hours, zonedAtPass1.minutes, 0, 0);
  const pass2Ms = pass1Ms - (wall2Ms - targetWallAsUtcMs);

  return new Date(pass2Ms).toISOString();
}

export interface NextReminderSlotInput {
  scheduledTime: string;
  timezone: string;
  repeatDays: readonly number[];
  startDate: string;
  endDate: string | null;
  slotAt: string;
}

/**
 * Computes the next recurring UTC run timestamp after both slotAt and now,
 * evaluating calendar dates, repeat weekdays, and wall-clock time in the user's timezone.
 */
export function computeNextScheduledTimestamp(
  input: NextReminderSlotInput,
  now: Date = new Date()
): string | null {
  if (!input.repeatDays || input.repeatDays.length === 0) {
    return null;
  }

  const tz = resolveValidTimezone(input.timezone);
  const normalizedTime = input.scheduledTime.slice(0, 5);
  const slotMs = new Date(input.slotAt).getTime();
  const nowMs = now.getTime();
  const floorMs = Math.max(Number.isFinite(slotMs) ? slotMs : nowMs, nowMs);

  const floorLocalDate = getZonedDateParts(new Date(floorMs), tz).dateStr;
  const baseDate = floorLocalDate < input.startDate ? input.startDate : floorLocalDate;

  for (let offsetDays = 0; offsetDays <= 8; offsetDays++) {
    const candidateDate = addDaysToIsoDate(baseDate, offsetDays);
    if (input.endDate && candidateDate > input.endDate) {
      return null;
    }

    const candidateIso = zonedWallClockToUtcIso(candidateDate, normalizedTime, tz);
    const candidateDateObj = new Date(candidateIso);
    const candidateMs = candidateDateObj.getTime();

    if (candidateMs <= floorMs) {
      continue;
    }

    const candidateParts = getZonedDateParts(candidateDateObj, tz);
    if (input.repeatDays.includes(candidateParts.weekday)) {
      return candidateIso;
    }
  }

  return null;
}
