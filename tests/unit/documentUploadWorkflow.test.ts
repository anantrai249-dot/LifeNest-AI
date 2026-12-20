import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_LIMITS } from '@/config/limits';
import type { DocumentReviewFormValues } from '@/features/documents/documentSchemas';
import {
  createSignedDocumentUrl,
  deleteDocumentRecord,
  toSafeDocumentError,
  uploadAndSaveDocument,
  type DocumentRow,
} from '@/features/documents/documentService';
import * as supabaseService from '@/services/supabase';

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';

function makeReviewValues(overrides: Partial<DocumentReviewFormValues> = {}): DocumentReviewFormValues {
  return {
    title: 'Sample Prescription',
    documentType: 'prescription',
    memberId: '',
    documentDate: '2026-12-14',
    doctorName: 'Dr. A. Nair',
    medicinesText: 'Metformin 500 mg',
    dosageInstructions: '1 tablet daily',
    checkupInstructions: '',
    extractedText: 'Sample prescription text',
    verificationStatus: 'verified',
    reviewConfirmed: true,
    ...overrides,
  };
}

function createStatefulMockSupabase(options: {
  sessionUserId?: string | null;
  insertError?: { message: string; code?: string } | null;
} = {}) {
  const storageObjects = new Map<string, { contentType: string; size: number }>();
  const dbRows = new Map<string, DocumentRow>();

  const removeSpy = vi.fn(async (paths: string[]) => {
    for (const p of paths) {
      storageObjects.delete(p);
    }
    return { data: paths, error: null };
  });

  const uploadSpy = vi.fn(async (storagePath: string, file: File) => {
    if (!options.sessionUserId) {
      return { data: null, error: { message: 'Invalid JWT', statusCode: '401' } };
    }
    storageObjects.set(storagePath, { contentType: file.type, size: file.size });
    return { data: { path: storagePath }, error: null };
  });

  const createSignedUrlSpy = vi.fn(
    async (storagePath: string, expiresIn: number, opts?: { download?: boolean | string }) => {
      const suffix = opts?.download ? '&download=1' : '';
      return {
        data: {
          signedUrl: `https://example.supabase.co/storage/v1/object/sign/medical-documents/${storagePath}?token=synthetic&exp=${expiresIn}${suffix}`,
        },
        error: null,
      };
    }
  );

  const client = {
    auth: {
      getUser: vi.fn(async () => {
        if (!options.sessionUserId) {
          return { data: { user: null }, error: { message: 'Auth session missing' } };
        }
        return { data: { user: { id: options.sessionUserId } }, error: null };
      }),
    },
    storage: {
      from: vi.fn(() => ({
        upload: uploadSpy,
        remove: removeSpy,
        createSignedUrl: createSignedUrlSpy,
      })),
    },
    from: vi.fn(() => ({
      insert: vi.fn((payload: Record<string, unknown>) => ({
        select: vi.fn(() => ({
          single: vi.fn(async () => {
            if (options.insertError) {
              return { data: null, error: options.insertError };
            }
            const row: DocumentRow = {
              id: String(payload.id),
              user_id: String(payload.user_id),
              member_id: (payload.member_id as string | null) ?? null,
              title: String(payload.title),
              document_type: payload.document_type as DocumentRow['document_type'],
              storage_path: String(payload.storage_path),
              file_size: Number(payload.file_size),
              mime_type: String(payload.mime_type),
              extracted_text: String(payload.extracted_text),
              metadata: payload.metadata as DocumentRow['metadata'],
              document_date: (payload.document_date as string | null) ?? null,
              verification_status:
                payload.verification_status as DocumentRow['verification_status'],
              created_at: '2026-12-14T15:00:00Z',
              updated_at: '2026-12-14T15:00:00Z',
            };
            dbRows.set(row.id, row);
            return { data: row, error: null };
          }),
        })),
      })),
      delete: vi.fn(() => {
        let targetId = '';
        let targetUser = '';
        const chain = {
          eq: vi.fn((col: string, val: string) => {
            if (col === 'id') targetId = val;
            if (col === 'user_id') targetUser = val;
            if (targetId && targetUser) {
              const row = dbRows.get(targetId);
              if (row && row.user_id === targetUser) {
                dbRows.delete(targetId);
              }
              return Promise.resolve({ error: null });
            }
            return chain;
          }),
        };
        return chain;
      }),
    })),
  };

  return { client, storageObjects, dbRows, uploadSpy, removeSpy, createSignedUrlSpy };
}

describe('Phase 6/fix document upload, view, download, delete & security workflows', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    { ext: 'pdf', type: 'application/pdf', label: 'PDF' },
    { ext: 'jpg', type: 'image/jpeg', label: 'JPEG' },
    { ext: 'png', type: 'image/png', label: 'PNG' },
  ])('uploads $label, inserts metadata, views, downloads, and deletes cleanly', async ({ ext, type }) => {
    const mock = createStatefulMockSupabase({ sessionUserId: USER_A_ID });
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue(mock.client as never);

    const file = new File(['synthetic-prescription-bytes'], `prescription.${ext}`, { type });
    const saved = await uploadAndSaveDocument({
      userId: USER_A_ID,
      file,
      values: makeReviewValues({ title: `Test ${ext.toUpperCase()}` }),
      extractionMethod: ext === 'pdf' ? 'pdf-text' : 'ocr-image',
      existingCount: 0,
      existingBytes: 0,
    });

    expect(saved.user_id).toBe(USER_A_ID);
    expect(saved.storage_path).toBe(`${USER_A_ID}/${saved.id}/prescription.${ext}`);
    expect(mock.storageObjects.has(saved.storage_path)).toBe(true);
    expect(mock.dbRows.has(saved.id)).toBe(true);

    // View via short-lived 60s signed URL
    const viewUrl = await createSignedDocumentUrl(USER_A_ID, saved, 60);
    expect(viewUrl).toContain('exp=60');
    expect(viewUrl).not.toContain('download=1');

    // Download via short-lived 60s signed URL with download flag
    const downloadUrl = await createSignedDocumentUrl(USER_A_ID, saved, 60, { download: true });
    expect(downloadUrl).toContain('exp=60');
    expect(downloadUrl).toContain('download=1');

    // Delete removes both metadata row and storage object
    await deleteDocumentRecord(USER_A_ID, saved);
    expect(mock.dbRows.has(saved.id)).toBe(false);
    expect(mock.storageObjects.has(saved.storage_path)).toBe(false);
  });

  it('cleans up uploaded storage object when metadata insertion fails (no orphaned files)', async () => {
    const mock = createStatefulMockSupabase({
      sessionUserId: USER_A_ID,
      insertError: { message: 'new row violates row-level security policy', code: '42501' },
    });
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue(mock.client as never);

    const file = new File(['synthetic-pdf'], 'rx.pdf', { type: 'application/pdf' });

    await expect(
      uploadAndSaveDocument({
        userId: USER_A_ID,
        file,
        values: makeReviewValues(),
        extractionMethod: 'pdf-text',
        existingCount: 0,
        existingBytes: 0,
      })
    ).rejects.toThrow(/Permission denied/i);

    expect(mock.uploadSpy).toHaveBeenCalledTimes(1);
    expect(mock.removeSpy).toHaveBeenCalledTimes(1);
    expect(mock.storageObjects.size).toBe(0);
  });

  it('rejects anonymous / unauthenticated uploads and session-user mismatches', async () => {
    const unauthMock = createStatefulMockSupabase({ sessionUserId: null });
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue(unauthMock.client as never);

    const file = new File(['synthetic-pdf'], 'rx.pdf', { type: 'application/pdf' });

    await expect(
      uploadAndSaveDocument({
        userId: USER_A_ID,
        file,
        values: makeReviewValues(),
        extractionMethod: 'pdf-text',
        existingCount: 0,
        existingBytes: 0,
      })
    ).rejects.toThrow(/Authentication required/i);

    expect(unauthMock.uploadSpy).not.toHaveBeenCalled();

    // Active session is User B, caller attempts upload claiming User A
    const mismatchMock = createStatefulMockSupabase({ sessionUserId: USER_B_ID });
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue(mismatchMock.client as never);

    await expect(
      uploadAndSaveDocument({
        userId: USER_A_ID,
        file,
        values: makeReviewValues(),
        extractionMethod: 'pdf-text',
        existingCount: 0,
        existingBytes: 0,
      })
    ).rejects.toThrow(/active session does not match/i);
  });

  it('blocks cross-account view, download, and deletion attempts', async () => {
    const mockB = createStatefulMockSupabase({ sessionUserId: USER_B_ID });
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue(mockB.client as never);

    const userADoc = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      user_id: USER_A_ID,
      storage_path: `${USER_A_ID}/dddddddd-dddd-4ddd-8ddd-dddddddddddd/rx.pdf`,
    };

    await expect(createSignedDocumentUrl(USER_B_ID, userADoc)).rejects.toThrow(/Unauthorized/i);
    await expect(
      createSignedDocumentUrl(USER_B_ID, userADoc, 60, { download: true })
    ).rejects.toThrow(/Unauthorized/i);
    await expect(deleteDocumentRecord(USER_B_ID, userADoc)).rejects.toThrow(/Unauthorized/i);
  });

  it('rejects invalid file types and oversized files (> 5 MB) before touching storage', async () => {
    const mock = createStatefulMockSupabase({ sessionUserId: USER_A_ID });
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue(mock.client as never);

    const htmlFile = new File(['<script>alert(1)</script>'], 'bad.html', { type: 'text/html' });
    await expect(
      uploadAndSaveDocument({
        userId: USER_A_ID,
        file: htmlFile,
        values: makeReviewValues(),
        extractionMethod: 'manual',
        existingCount: 0,
        existingBytes: 0,
      })
    ).rejects.toThrow(/Only PDF, JPEG, PNG, and WebP/i);

    const oversizedPdf = new File(['x'], 'huge.pdf', { type: 'application/pdf' });
    Object.defineProperty(oversizedPdf, 'size', { value: APP_LIMITS.maxFileSizeBytes + 1 });
    await expect(
      uploadAndSaveDocument({
        userId: USER_A_ID,
        file: oversizedPdf,
        values: makeReviewValues(),
        extractionMethod: 'manual',
        existingCount: 0,
        existingBytes: 0,
      })
    ).rejects.toThrow(/5 MB/i);

    expect(mock.uploadSpy).not.toHaveBeenCalled();
  });

  it('distinguishes missing bucket, missing table, auth, permission, MIME, size, and network errors', () => {
    expect(
      toSafeDocumentError({ message: 'Bucket not found', statusCode: '404' }, 'fallback')
    ).toMatch(/medical-documents.*was not found/i);

    expect(
      toSafeDocumentError(
        { code: 'PGRST205', message: "Could not find the table 'public.documents' in the schema cache" },
        'fallback'
      )
    ).toMatch(/public\.documents.*was not found/i);

    expect(
      toSafeDocumentError({ message: 'Invalid JWT', statusCode: '401' }, 'fallback')
    ).toMatch(/Authentication required/i);

    expect(
      toSafeDocumentError({ message: 'new row violates row-level security policy', statusCode: '403' }, 'fallback')
    ).toMatch(/Permission denied/i);

    expect(
      toSafeDocumentError({ message: 'mime type text/plain is not supported', statusCode: '415' }, 'fallback')
    ).toMatch(/Unsupported file type/i);

    expect(
      toSafeDocumentError({ message: 'The object exceeded the maximum allowed size', statusCode: '413' }, 'fallback')
    ).toMatch(/5 MB maximum upload size/i);

    expect(
      toSafeDocumentError({ message: 'Failed to fetch' }, 'fallback')
    ).toMatch(/Network error/i);
  });
});
