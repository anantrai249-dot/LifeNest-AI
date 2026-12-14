import { z } from 'zod';
import { ALLOWED_DOCUMENT_MIME_TYPES, APP_LIMITS } from '@/config/limits';

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Email address is required.')
  .email('Please enter a valid email address.')
  .max(254, 'Email address is too long.');

export function nonEmptyTextSchema(fieldLabel: string, maxLength = 200) {
  return z
    .string()
    .trim()
    .min(1, `${fieldLabel} is required.`)
    .max(maxLength, `${fieldLabel} must be at most ${maxLength} characters.`);
}

export const positiveQuantitySchema = z
  .number({ message: 'Quantity must be a valid number.' })
  .int('Quantity must be a whole number.')
  .min(1, 'Quantity must be at least 1.')
  .max(1000, 'Quantity exceeds the maximum allowed value.');

export const fileUploadMetaSchema = z.object({
  name: nonEmptyTextSchema('File name', 255),
  size: z
    .number()
    .int()
    .positive('File cannot be empty.')
    .max(
      APP_LIMITS.maxFileSizeBytes,
      `File size must not exceed ${Math.round(APP_LIMITS.maxFileSizeBytes / (1024 * 1024))} MB.`
    ),
  type: z.enum(ALLOWED_DOCUMENT_MIME_TYPES, {
    message: 'Only PDF, JPEG, PNG, and WebP files are supported.',
  }),
});

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; fieldErrors: Record<string, string> };

/**
 * Validates input against a Zod schema and normalizes field-level error messages.
 */
export function validateWithSchema<T>(
  schema: z.ZodType<T>,
  input: unknown
): ValidationResult<T> {
  const parsed = schema.safeParse(input);
  if (parsed.success) {
    return { success: true, data: parsed.data };
  }

  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return { success: false, fieldErrors };
}

/**
 * Strips ASCII control characters from untrusted plain text while preserving printable content.
 */
export function sanitizePlainText(input: string): string {
  // Remove C0 control characters except tab, newline, and carriage return
  let result = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    const isAllowedControl = code === 9 || code === 10 || code === 13;
    const isControl = (code >= 0 && code <= 31) || code === 127;
    if (!isControl || isAllowedControl) {
      result += input[i];
    }
  }
  return result.trim();
}
