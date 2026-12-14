import { z } from 'zod';
import { nonEmptyTextSchema } from '@/lib/validation';
import type { CheckupStatus } from '@/types/database';

export const CHECKUP_STATUS_LABELS: Record<CheckupStatus, string> = {
  upcoming: 'Upcoming',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const checkupFormSchema = z.object({
  doctorName: nonEmptyTextSchema('Doctor name', 120),
  hospitalName: z.string().trim().max(160, 'Hospital or clinic name must be at most 160 characters.'),
  checkupType: nonEmptyTextSchema('Checkup type', 120),
  appointmentLocal: z
    .string()
    .trim()
    .min(1, 'Appointment date and time are required.')
    .refine(
      (val) => {
        const parsed = new Date(val);
        return !Number.isNaN(parsed.getTime());
      },
      { message: 'Enter a valid appointment date and time.' }
    ),
  instructions: z
    .string()
    .trim()
    .max(2000, 'Recommended tests and instructions must be at most 2000 characters.'),
  memberId: z.string().trim(),
  relatedDocumentId: z.string().trim(),
  status: z.enum(['upcoming', 'completed', 'cancelled']),
});

export type CheckupFormValues = z.infer<typeof checkupFormSchema>;

export function toIsoTimestampFromLocal(localDateTime: string): string {
  const parsed = new Date(localDateTime);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Invalid appointment date and time.');
  }
  return parsed.toISOString();
}

export function toLocalDateTimeInputValue(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = parsed.getFullYear();
  const month = pad(parsed.getMonth() + 1);
  const day = pad(parsed.getDate());
  const hours = pad(parsed.getHours());
  const minutes = pad(parsed.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}
