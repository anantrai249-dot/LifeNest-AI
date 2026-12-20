import { z } from 'zod';
import { ALLOWED_DOCUMENT_MIME_TYPES, APP_LIMITS } from '@/config/limits';
import { fileUploadMetaSchema, nonEmptyTextSchema, sanitizePlainText } from '@/lib/validation';
import type { DocumentType, VerificationStatus } from '@/types/database';
import { formatFileSize } from '@/utils/format';

export const DOCUMENT_CATEGORY_OPTIONS: readonly { value: DocumentType; label: string }[] = [
  { value: 'prescription', label: 'Prescription' },
  { value: 'medical_report', label: 'Medical Report' },
  { value: 'vaccination_card', label: 'Vaccination Card' },
  { value: 'medical_bill', label: 'Medical Bill' },
  { value: 'insurance', label: 'Insurance Document' },
  { value: 'personal', label: 'Personal Document' },
  { value: 'other', label: 'Other Record' },
] as const;

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  pending_review: 'Pending Review',
  verified: 'User Verified',
  rejected: 'Needs Correction',
};

export interface ParsedDocumentMetadata {
  doctorName: string;
  medicinesText: string;
  dosageInstructions: string;
  checkupInstructions: string;
  manufacturer?: string;
  batchNumber?: string;
  extractionMethod: 'pdf-text' | 'ocr-image' | 'ocr-pdf' | 'manual';
}

export const documentReviewSchema = z.object({
  title: nonEmptyTextSchema('Document title', 200),
  documentType: z.enum([
    'prescription',
    'medical_report',
    'vaccination_card',
    'medical_bill',
    'insurance',
    'personal',
    'other',
  ]),
  memberId: z.string().trim(),
  documentDate: z
    .string()
    .trim()
    .refine((val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val), {
      message: 'Document date must use YYYY-MM-DD format.',
    }),
  doctorName: z.string().trim().max(120, 'Doctor name must be at most 120 characters.'),
  medicinesText: z.string().trim().max(1000, 'Medicine list must be at most 1000 characters.'),
  dosageInstructions: z
    .string()
    .trim()
    .max(1000, 'Dosage instructions must be at most 1000 characters.'),
  checkupInstructions: z
    .string()
    .trim()
    .max(1000, 'Checkup instructions must be at most 1000 characters.'),
  manufacturer: z.string().trim().max(160).optional(),
  batchNumber: z.string().trim().max(60).optional(),
  extractedText: z.string().max(50000, 'Extracted text exceeds maximum allowed length.'),
  verificationStatus: z.enum(['pending_review', 'verified', 'rejected']),
  reviewConfirmed: z.boolean().refine((val) => val === true, {
    message: 'Please review and confirm the document details before saving.',
  }),
});

export type DocumentReviewFormValues = z.infer<typeof documentReviewSchema>;

export function validateDocumentFileForUpload(
  file: Pick<File, 'name' | 'size' | 'type'>,
  existingDocumentCount: number,
  existingTotalBytes: number
): string | null {
  if (existingDocumentCount >= APP_LIMITS.maxDocumentsPerAccount) {
    return `Maximum limit of ${APP_LIMITS.maxDocumentsPerAccount} documents per account reached.`;
  }

  const metaCheck = fileUploadMetaSchema.safeParse({
    name: sanitizePlainText(file.name),
    size: file.size,
    type: file.type,
  });

  if (!metaCheck.success) {
    return metaCheck.error.issues[0]?.message ?? 'Invalid file selected.';
  }

  if (existingTotalBytes + file.size > APP_LIMITS.maxTotalStorageBytes) {
    return `Uploading this file would exceed your ${formatFileSize(APP_LIMITS.maxTotalStorageBytes)} account storage limit.`;
  }

  return null;
}

export function isSupportedDocumentMime(mimeType: string): boolean {
  return (ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(mimeType);
}
