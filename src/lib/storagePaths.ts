import { z } from 'zod';

export const PRIVATE_DOCUMENT_BUCKET = 'medical-documents' as const;

const uuidSchema = z.string().uuid();

/**
 * Normalizes a user-supplied filename to ASCII-safe characters without path traversal segments.
 */
export function sanitizeStorageFileName(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? 'document';
  const cleaned = baseName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+/, '')
    .slice(0, 120);

  return cleaned.length > 0 && cleaned !== '.' && cleaned !== '..' ? cleaned : 'document';
}

/**
 * Builds a storage object path strictly scoped to the authenticated user's UUID folder,
 * matching both the PostgreSQL documents.storage_path CHECK constraint and Storage RLS.
 */
export function buildUserDocumentPath(
  userId: string,
  documentId: string,
  fileName: string
): string {
  const safeUserId = uuidSchema.parse(userId);
  const safeDocId = uuidSchema.parse(documentId);
  const safeFileName = sanitizeStorageFileName(fileName);

  return `${safeUserId}/${safeDocId}/${safeFileName}`;
}
