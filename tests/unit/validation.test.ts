import { describe, expect, it } from 'vitest';
import { APP_LIMITS } from '@/config/limits';
import {
  emailSchema,
  fileUploadMetaSchema,
  positiveQuantitySchema,
  sanitizePlainText,
  validateWithSchema,
} from '@/lib/validation';

describe('Validation utilities', () => {
  it('validates and trims email addresses', () => {
    const valid = validateWithSchema(emailSchema, '  caregiver@example.com  ');
    expect(valid).toEqual({ success: true, data: 'caregiver@example.com' });

    const invalid = validateWithSchema(emailSchema, 'not-an-email');
    expect(invalid.success).toBe(false);
  });

  it('enforces allowed MIME types and 5 MB file size limit', () => {
    const validPdf = validateWithSchema(fileUploadMetaSchema, {
      name: 'prescription.pdf',
      size: 1024 * 512,
      type: 'application/pdf',
    });
    expect(validPdf.success).toBe(true);

    const oversized = validateWithSchema(fileUploadMetaSchema, {
      name: 'large-scan.png',
      size: APP_LIMITS.maxFileSizeBytes + 1,
      type: 'image/png',
    });
    expect(oversized.success).toBe(false);

    const disallowedType = validateWithSchema(fileUploadMetaSchema, {
      name: 'script.html',
      size: 1024,
      type: 'text/html',
    });
    expect(disallowedType.success).toBe(false);
  });

  it('rejects zero or negative tablet quantities', () => {
    expect(validateWithSchema(positiveQuantitySchema, 2).success).toBe(true);
    expect(validateWithSchema(positiveQuantitySchema, 0).success).toBe(false);
    expect(validateWithSchema(positiveQuantitySchema, -3).success).toBe(false);
  });

  it('strips ASCII control characters from untrusted plain text', () => {
    const cleaned = sanitizePlainText('  Vitamin D3\u0000\u0007 1000 IU  ');
    expect(cleaned).toBe('Vitamin D3 1000 IU');
  });
});
