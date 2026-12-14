import { z } from 'zod';
import { nonEmptyTextSchema } from '@/lib/validation';

const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.');

const optionalIsoDateSchema = z
  .string()
  .trim()
  .refine((val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val), {
    message: 'Use YYYY-MM-DD date format.',
  });

export const reminderFormSchema = z
  .object({
    medicineId: z.string().uuid('Please select a prescribed medicine from your inventory.'),
    tabletsPerDose: z
      .number({ message: 'Tablets per dose must be a valid number.' })
      .int('Tablets per dose must be a whole number.')
      .min(1, 'At least 1 tablet per dose is required.')
      .max(20, 'Maximum 20 tablets per dose.'),
    scheduledTime: z
      .string()
      .trim()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid 24-hour time (HH:MM).'),
    timezone: nonEmptyTextSchema('Time zone', 64),
    repeatDays: z
      .array(z.number().int().min(0).max(6))
      .min(1, 'Select at least one day of the week.'),
    startDate: isoDateSchema,
    endDate: optionalIsoDateSchema,
    isActive: z.boolean(),
  })
  .refine(
    (data) => {
      if (!data.endDate) return true;
      return data.endDate >= data.startDate;
    },
    {
      message: 'End date must be on or after the start date.',
      path: ['endDate'],
    }
  );

export type ReminderFormValues = z.infer<typeof reminderFormSchema>;
