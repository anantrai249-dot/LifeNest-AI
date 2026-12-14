import { z } from 'zod';
import { nonEmptyTextSchema, sanitizePlainText } from '@/lib/validation';

export const RELATIONSHIP_OPTIONS = [
  { value: 'self', label: 'Self' },
  { value: 'spouse', label: 'Spouse / Partner' },
  { value: 'child', label: 'Child' },
  { value: 'parent', label: 'Parent' },
  { value: 'sibling', label: 'Sibling' },
  { value: 'grandparent', label: 'Grandparent' },
  { value: 'other', label: 'Other Family Member' },
] as const;

export const personalProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .max(120, 'Full name must be at most 120 characters.'),
  timezone: nonEmptyTextSchema('Time zone', 64),
});

export const familyMemberSchema = z.object({
  fullName: nonEmptyTextSchema('Full name', 120),
  relationship: nonEmptyTextSchema('Relationship', 60),
  dateOfBirth: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
        const parsed = new Date(`${val}T00:00:00Z`);
        if (Number.isNaN(parsed.getTime())) return false;
        const today = new Date();
        today.setUTCHours(23, 59, 59, 999);
        return parsed.getTime() <= today.getTime();
      },
      { message: 'Enter a valid date of birth that is not in the future.' }
    ),
  allergiesText: z
    .string()
    .max(500, 'Allergies list must be at most 500 characters.'),
  healthNotes: z
    .string()
    .max(2000, 'Health & dietary notes must be at most 2000 characters.'),
  permissionConfirmed: z.boolean().refine((val) => val === true, {
    message: 'Please confirm you have permission to store this health profile.',
  }),
});

export type PersonalProfileFormValues = z.infer<typeof personalProfileSchema>;
export type FamilyMemberFormValues = z.infer<typeof familyMemberSchema>;

export function parseAllergiesInput(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of raw.split(',')) {
    const cleaned = sanitizePlainText(part).slice(0, 60);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
    if (result.length >= 20) break;
  }

  return result;
}

export function formatAllergiesInput(items: readonly string[]): string {
  return items.join(', ');
}
