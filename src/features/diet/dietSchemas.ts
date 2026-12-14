import { z } from 'zod';
import { parseAllergiesInput } from '@/features/family/familySchemas';
import { nonEmptyTextSchema } from '@/lib/validation';

export const DIETARY_PREFERENCE_OPTIONS = [
  'Balanced',
  'Vegetarian',
  'Non-Vegetarian',
  'Eggetarian',
  'Vegan',
  'Pescatarian',
] as const;

export const dietPreferenceSchema = z.object({
  dietaryPreference: z.string().trim().max(120, 'Dietary preference must be at most 120 characters.'),
  allergiesText: z.string().max(500, 'Allergies list must be at most 500 characters.'),
  dislikedFoodsText: z.string().max(500, 'Disliked foods list must be at most 500 characters.'),
  userGoal: z.string().trim().max(300, 'Goal must be at most 300 characters.'),
  doctorRestrictions: z
    .string()
    .trim()
    .max(1000, 'Doctor restrictions must be at most 1000 characters.'),
  budget: z.string().trim().max(120, 'Budget note must be at most 120 characters.'),
});

export const generateDietRequestSchema = z
  .object({
    mode: z.enum(['doctor_based', 'user_requirement']),
    userRequest: nonEmptyTextSchema('Dietary request', 1000),
    doctorRestrictions: z.string().trim().max(1000),
  })
  .refine(
    (data) => {
      if (data.mode !== 'doctor_based') return true;
      return data.doctorRestrictions.trim().length > 0;
    },
    {
      message: 'Doctor-based mode requires entering verified doctor dietary instructions first.',
      path: ['doctorRestrictions'],
    }
  );

export type DietPreferenceFormValues = z.infer<typeof dietPreferenceSchema>;
export type GenerateDietRequestValues = z.infer<typeof generateDietRequestSchema>;

export function parseFoodList(raw: string): string[] {
  return parseAllergiesInput(raw);
}
