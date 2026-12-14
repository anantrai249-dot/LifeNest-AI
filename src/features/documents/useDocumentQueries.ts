import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import type {
  DocumentReviewFormValues,
  ParsedDocumentMetadata,
} from '@/features/documents/documentSchemas';
import {
  deleteDocumentRecord,
  getDocumentUsageStats,
  listDocuments,
  listDocumentSummaries,
  updateDocumentMetadata,
  uploadAndSaveDocument,
  type DocumentRow,
  type DocumentSearchFilters,
} from '@/features/documents/documentService';
import { isSupabaseReady } from '@/services/supabase';
import type { DocumentType } from '@/types/database';

export function useDocumentUsage() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['documents-usage', userId],
    queryFn: () => getDocumentUsageStats(userId!),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useDocumentSummaries(documentType?: DocumentType) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['document-summaries', userId, documentType ?? 'all'],
    queryFn: () => listDocumentSummaries(userId!, documentType),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useDocumentList(filters: DocumentSearchFilters) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['documents', userId, filters],
    queryFn: () => listDocuments(userId!, filters),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useUploadDocument() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      file: File;
      values: DocumentReviewFormValues;
      extractionMethod: ParsedDocumentMetadata['extractionMethod'];
      existingCount: number;
      existingBytes: number;
    }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return uploadAndSaveDocument({
        userId: user.id,
        ...input,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['documents', user?.id] });
      void queryClient.invalidateQueries({ queryKey: ['documents-usage', user?.id] });
    },
  });
}

export function useUpdateDocument() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      documentId: string;
      values: DocumentReviewFormValues;
      extractionMethod: ParsedDocumentMetadata['extractionMethod'];
    }) => {
      if (!user?.id) throw new Error('Authentication required.');
      return updateDocumentMetadata({
        userId: user.id,
        ...input,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['documents', user?.id] });
    },
  });
}

export function useDeleteDocument() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (doc: Pick<DocumentRow, 'id' | 'user_id' | 'storage_path'>) => {
      if (!user?.id) throw new Error('Authentication required.');
      return deleteDocumentRecord(user.id, doc);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['documents', user?.id] });
      void queryClient.invalidateQueries({ queryKey: ['documents-usage', user?.id] });
    },
  });
}
