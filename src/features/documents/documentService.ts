import type { SupabaseClient } from '@supabase/supabase-js';
import { APP_LIMITS } from '@/config/limits';
import {
  validateDocumentFileForUpload,
  type DocumentReviewFormValues,
  type ParsedDocumentMetadata,
} from '@/features/documents/documentSchemas';
import { buildUserDocumentPath, PRIVATE_DOCUMENT_BUCKET } from '@/lib/storagePaths';
import { sanitizePlainText } from '@/lib/validation';
import { getSupabaseClient } from '@/services/supabase';
import type { Database, DocumentType, Json } from '@/types/database';

export type DocumentRow = Database['public']['Tables']['documents']['Row'];
export type DocumentSummary = Pick<
  DocumentRow,
  'id' | 'title' | 'document_type' | 'document_date' | 'user_id' | 'storage_path'
>;

export interface DocumentSearchFilters {
  searchQuery?: string;
  documentType?: DocumentType | 'all';
  memberId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
}

export interface DocumentListResult {
  items: DocumentRow[];
  totalCount: number;
}

export interface DocumentUsageStats {
  documentCount: number;
  totalBytes: number;
}

function readErrorMeta(error: unknown): { message: string; code: string; status: string } {
  if (!error || typeof error !== 'object') {
    return { message: '', code: '', status: '' };
  }
  const rec = error as Record<string, unknown>;
  const message = typeof rec.message === 'string' ? rec.message : '';
  const code = typeof rec.code === 'string' ? rec.code : '';
  const status =
    typeof rec.statusCode === 'string' || typeof rec.statusCode === 'number'
      ? String(rec.statusCode)
      : typeof rec.status === 'string' || typeof rec.status === 'number'
        ? String(rec.status)
        : '';
  return { message, code, status };
}

/**
 * Translates raw Supabase Storage and PostgREST errors into clear, actionable categories
 * without exposing sensitive tokens or document contents.
 */
export function toSafeDocumentError(error: unknown, fallback: string): string {
  const { message, code, status } = readErrorMeta(error);
  const combined = `${code} ${status} ${message}`.toLowerCase();

  if (combined.includes('bucket not found') || combined.includes('nosuchbucket')) {
    return `Private storage bucket '${PRIVATE_DOCUMENT_BUCKET}' was not found. Apply migration 202612140004_private_storage_bucket.sql in the Supabase SQL Editor.`;
  }

  if (
    combined.includes('pgrst205') ||
    combined.includes('could not find the table') ||
    combined.includes('42p01') ||
    (combined.includes('relation') && combined.includes('does not exist'))
  ) {
    return "Database table 'public.documents' was not found. Apply migrations 202612140001 through 202612140008 in the Supabase SQL Editor.";
  }

  if (
    status === '401' ||
    combined.includes('invalid jwt') ||
    combined.includes('jwt expired') ||
    combined.includes('session_not_found') ||
    combined.includes('auth session missing') ||
    combined.includes('authentication required') ||
    combined.includes('not authenticated')
  ) {
    return 'Authentication required: your session is missing or expired. Please sign in again.';
  }

  if (
    status === '403' ||
    code === '42501' ||
    combined.includes('row-level security') ||
    combined.includes('permission denied') ||
    combined.includes('not authorized') ||
    combined.includes('unauthorized')
  ) {
    return 'Permission denied by database or storage security policy. Verify you are signed in as the owning account and RLS policies are applied.';
  }

  if (
    status === '415' ||
    combined.includes('mime type') ||
    combined.includes('invalid_mime_type') ||
    combined.includes('unsupported media type')
  ) {
    return 'Unsupported file type. Only PDF, JPEG, PNG, and WebP files are allowed.';
  }

  if (combined.includes('50 documents')) {
    return `Maximum limit of ${APP_LIMITS.maxDocumentsPerAccount} documents reached.`;
  }

  if (combined.includes('25 mb')) {
    return 'Maximum account document storage limit (25 MB) exceeded.';
  }

  if (
    status === '413' ||
    combined.includes('maximum allowed size') ||
    combined.includes('payload too large') ||
    combined.includes('entity too large')
  ) {
    return 'File exceeds the 5 MB maximum upload size limit.';
  }

  if (
    combined.includes('failed to fetch') ||
    combined.includes('networkerror') ||
    combined.includes('network request failed') ||
    combined.includes('load failed') ||
    combined.includes('timeout') ||
    combined.includes('econnrefused')
  ) {
    return 'Network error while reaching Supabase. Check your internet connection and try again.';
  }

  const sanitizedMsg = sanitizePlainText(message).slice(0, 140);
  return sanitizedMsg ? `${fallback} (${sanitizedMsg})` : fallback;
}

/**
 * Derives and verifies the authenticated user's UUID directly from Supabase Auth
 * rather than trusting client-supplied identifiers alone.
 */
async function requireVerifiedSessionUserId(
  client: SupabaseClient<Database>,
  expectedUserId?: string
): Promise<string> {
  if (typeof client.auth?.getUser !== 'function') {
    if (!expectedUserId) {
      throw new Error('Authentication required: your session is missing or expired.');
    }
    return expectedUserId;
  }

  const { data, error } = await client.auth.getUser();
  if (error || !data?.user?.id) {
    throw new Error('Authentication required: your session is missing or expired. Please sign in again.');
  }

  if (expectedUserId && data.user.id !== expectedUserId) {
    throw new Error('Permission denied: active session does not match requested account.');
  }

  return data.user.id;
}

function buildMetadataJson(
  values: DocumentReviewFormValues,
  method: ParsedDocumentMetadata['extractionMethod']
): Json {
  return {
    doctorName: sanitizePlainText(values.doctorName),
    medicinesText: sanitizePlainText(values.medicinesText),
    dosageInstructions: sanitizePlainText(values.dosageInstructions),
    checkupInstructions: sanitizePlainText(values.checkupInstructions),
    ...(values.manufacturer ? { manufacturer: sanitizePlainText(values.manufacturer) } : {}),
    ...(values.batchNumber ? { batchNumber: sanitizePlainText(values.batchNumber) } : {}),
    extractionMethod: method,
  };
}

export function readDocumentMetadata(metadata: Json): ParsedDocumentMetadata {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {
      doctorName: '',
      medicinesText: '',
      dosageInstructions: '',
      checkupInstructions: '',
      extractionMethod: 'manual',
    };
  }

  const record = metadata as Record<string, Json | undefined>;
  const method = record.extractionMethod;
  const validMethod: ParsedDocumentMetadata['extractionMethod'] =
    method === 'pdf-text' || method === 'ocr-image' || method === 'ocr-pdf' || method === 'manual'
      ? method
      : 'manual';

  return {
    doctorName: typeof record.doctorName === 'string' ? record.doctorName : '',
    medicinesText: typeof record.medicinesText === 'string' ? record.medicinesText : '',
    dosageInstructions:
      typeof record.dosageInstructions === 'string' ? record.dosageInstructions : '',
    checkupInstructions:
      typeof record.checkupInstructions === 'string' ? record.checkupInstructions : '',
    extractionMethod: validMethod,
  };
}

export async function getDocumentUsageStats(userId: string): Promise<DocumentUsageStats> {
  const client = getSupabaseClient();
  if (!client) {
    return { documentCount: 0, totalBytes: 0 };
  }

  const verifiedUserId = await requireVerifiedSessionUserId(client, userId);

  const { data, error } = await client
    .from('documents')
    .select('file_size')
    .eq('user_id', verifiedUserId);

  if (error) {
    throw new Error(toSafeDocumentError(error, 'Unable to check document storage usage.'));
  }

  const rows = data ?? [];
  const totalBytes = rows.reduce((sum, row) => sum + (Number(row.file_size) || 0), 0);
  return {
    documentCount: rows.length,
    totalBytes,
  };
}

export async function listDocumentSummaries(
  userId: string,
  documentType?: DocumentType
): Promise<DocumentSummary[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const verifiedUserId = await requireVerifiedSessionUserId(client, userId);

  let query = client
    .from('documents')
    .select('id, title, document_type, document_date, user_id, storage_path')
    .eq('user_id', verifiedUserId);

  if (documentType) {
    query = query.eq('document_type', documentType);
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(APP_LIMITS.maxDocumentsPerAccount);

  if (error) {
    throw new Error(toSafeDocumentError(error, 'Unable to load document references.'));
  }

  return data ?? [];
}

export async function listDocuments(
  userId: string,
  filters: DocumentSearchFilters = {}
): Promise<DocumentListResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { items: [], totalCount: 0 };
  }

  const verifiedUserId = await requireVerifiedSessionUserId(client, userId);

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = APP_LIMITS.searchResultsPerPage;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('documents')
    .select('*', { count: 'exact' })
    .eq('user_id', verifiedUserId);

  if (filters.memberId && filters.memberId !== 'all' && filters.memberId !== 'self') {
    query = query.eq('member_id', filters.memberId);
  }

  if (filters.documentType && filters.documentType !== 'all') {
    query = query.eq('document_type', filters.documentType);
  }

  if (filters.dateFrom) {
    query = query.gte('document_date', filters.dateFrom);
  }

  if (filters.dateTo) {
    query = query.lte('document_date', filters.dateTo);
  }

  const searchTerm = sanitizePlainText(filters.searchQuery ?? '');
  if (searchTerm.length > 0) {
    query = query.textSearch('search_vector', searchTerm, {
      type: 'websearch',
      config: 'english',
    });
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(toSafeDocumentError(error, 'Unable to search stored documents.'));
  }

  return {
    items: data ?? [],
    totalCount: count ?? 0,
  };
}

export async function uploadAndSaveDocument(input: {
  userId: string;
  file: File;
  values: DocumentReviewFormValues;
  extractionMethod: ParsedDocumentMetadata['extractionMethod'];
  existingCount: number;
  existingBytes: number;
}): Promise<DocumentRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const verifiedUserId = await requireVerifiedSessionUserId(client, input.userId);

  const fileError = validateDocumentFileForUpload(
    input.file,
    input.existingCount,
    input.existingBytes
  );
  if (fileError) {
    throw new Error(fileError);
  }

  const documentId = crypto.randomUUID();
  const storagePath = buildUserDocumentPath(verifiedUserId, documentId, input.file.name);

  const { error: uploadError } = await client.storage
    .from(PRIVATE_DOCUMENT_BUCKET)
    .upload(storagePath, input.file, {
      contentType: input.file.type,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      toSafeDocumentError(uploadError, 'Failed to upload document file to private storage.')
    );
  }

  const memberIdValue =
    input.values.memberId && input.values.memberId !== 'all' && input.values.memberId !== 'self'
      ? input.values.memberId
      : null;

  const { data, error: insertError } = await client
    .from('documents')
    .insert({
      id: documentId,
      user_id: verifiedUserId,
      member_id: memberIdValue,
      title: sanitizePlainText(input.values.title),
      document_type: input.values.documentType,
      storage_path: storagePath,
      file_size: input.file.size,
      mime_type: input.file.type,
      extracted_text: sanitizePlainText(input.values.extractedText).slice(0, 50000),
      metadata: buildMetadataJson(input.values, input.extractionMethod),
      document_date: input.values.documentDate || null,
      verification_status: input.values.verificationStatus,
    })
    .select('*')
    .single();

  if (insertError || !data) {
    // Roll back uploaded storage object so failed metadata inserts do not leave orphaned files
    try {
      await client.storage.from(PRIVATE_DOCUMENT_BUCKET).remove([storagePath]);
    } catch {
      // Preserve primary database error message
    }
    throw new Error(toSafeDocumentError(insertError, 'Failed to save document metadata.'));
  }

  return data;
}

export async function updateDocumentMetadata(input: {
  userId: string;
  documentId: string;
  values: DocumentReviewFormValues;
  extractionMethod: ParsedDocumentMetadata['extractionMethod'];
}): Promise<DocumentRow> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const verifiedUserId = await requireVerifiedSessionUserId(client, input.userId);

  const memberIdValue =
    input.values.memberId && input.values.memberId !== 'all' && input.values.memberId !== 'self'
      ? input.values.memberId
      : null;

  const { data, error } = await client
    .from('documents')
    .update({
      member_id: memberIdValue,
      title: sanitizePlainText(input.values.title),
      document_type: input.values.documentType,
      extracted_text: sanitizePlainText(input.values.extractedText).slice(0, 50000),
      metadata: buildMetadataJson(input.values, input.extractionMethod),
      document_date: input.values.documentDate || null,
      verification_status: input.values.verificationStatus,
    })
    .eq('id', input.documentId)
    .eq('user_id', verifiedUserId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toSafeDocumentError(error, 'Unable to update document details.'));
  }

  return data;
}

export async function createSignedDocumentUrl(
  userId: string,
  document: Pick<DocumentRow, 'user_id' | 'storage_path'>,
  expiresInSeconds = 60,
  options?: { download?: boolean | string }
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const verifiedUserId = await requireVerifiedSessionUserId(client, userId);

  if (
    document.user_id !== verifiedUserId ||
    !document.storage_path.startsWith(`${verifiedUserId}/`)
  ) {
    throw new Error('Unauthorized document access attempt blocked.');
  }

  const { data, error } = await client.storage
    .from(PRIVATE_DOCUMENT_BUCKET)
    .createSignedUrl(
      document.storage_path,
      expiresInSeconds,
      options?.download ? { download: options.download } : undefined
    );

  if (error || !data?.signedUrl) {
    throw new Error(toSafeDocumentError(error, 'Unable to generate temporary document link.'));
  }

  return data.signedUrl;
}

export async function deleteDocumentRecord(
  userId: string,
  document: Pick<DocumentRow, 'id' | 'user_id' | 'storage_path'>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const verifiedUserId = await requireVerifiedSessionUserId(client, userId);

  if (
    document.user_id !== verifiedUserId ||
    !document.storage_path.startsWith(`${verifiedUserId}/`)
  ) {
    throw new Error('Unauthorized document deletion blocked.');
  }

  const { error: dbError } = await client
    .from('documents')
    .delete()
    .eq('id', document.id)
    .eq('user_id', verifiedUserId);

  if (dbError) {
    throw new Error(toSafeDocumentError(dbError, 'Unable to delete document record.'));
  }

  const { error: storageError } = await client.storage
    .from(PRIVATE_DOCUMENT_BUCKET)
    .remove([document.storage_path]);

  if (storageError) {
    throw new Error(
      toSafeDocumentError(storageError, 'Document record deleted, but stored file cleanup failed.')
    );
  }
}
