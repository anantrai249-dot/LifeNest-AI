import { z } from 'zod';
import { nonEmptyTextSchema } from '@/lib/validation';

const optionalIsoDateSchema = z
  .string()
  .trim()
  .refine((val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val), {
    message: 'Use YYYY-MM-DD date format.',
  });

export const medicineFormSchema = z
  .object({
    medicineName: nonEmptyTextSchema('Medicine name', 160),
    strength: z.string().trim().max(60, 'Strength must be at most 60 characters.'),
    manufacturer: z
      .string()
      .trim()
      .max(160, 'Manufacturer name must be at most 160 characters.')
      .optional(),
    batchNumber: z
      .string()
      .trim()
      .max(60, 'Batch number must be at most 60 characters.')
      .optional(),
    dosageInstructions: z
      .string()
      .trim()
      .max(500, 'Dosage instructions must be at most 500 characters.'),
    currentStock: z
      .number({ message: 'Available quantity must be a valid number.' })
      .int('Available quantity must be a whole number.')
      .min(0, 'Available stock cannot be negative.')
      .max(10000, 'Available stock cannot exceed 10,000 tablets.'),
    expiryDate: optionalIsoDateSchema,
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    memberId: z.string().trim(),
    prescriptionId: z.string().trim(),
    isVerified: z.boolean(),
    isActive: z.boolean(),
  })
  .refine(
    (data) => {
      if (!data.startDate || !data.endDate) return true;
      return data.endDate >= data.startDate;
    },
    {
      message: 'Treatment end date must be on or after the start date.',
      path: ['endDate'],
    }
  );

export const refillStockSchema = z.object({
  addedQuantity: z
    .number({ message: 'Refill quantity must be a valid number.' })
    .int('Refill quantity must be a whole number.')
    .min(1, 'Refill quantity must be at least 1 tablet.')
    .max(1000, 'Refill quantity cannot exceed 1000 tablets per action.'),
});

export const consumeDoseSchema = z.object({
  tabletsTaken: z
    .number({ message: 'Dose quantity must be a valid number.' })
    .int('Dose quantity must be a whole number.')
    .min(1, 'Dose quantity must be at least 1 tablet.')
    .max(20, 'Dose quantity cannot exceed 20 tablets.'),
});

export type MedicineFormValues = z.infer<typeof medicineFormSchema>;
export type RefillStockValues = z.infer<typeof refillStockSchema>;
export type ConsumeDoseValues = z.infer<typeof consumeDoseSchema>;
