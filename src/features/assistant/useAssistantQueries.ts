import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import {
  getTodayAiUsageCount,
  listConversationMessages,
  listConversations,
} from '@/features/assistant/assistantService';
import { isSupabaseReady } from '@/services/supabase';

export function useTodayAiUsage() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['ai-usage', userId],
    queryFn: () => getTodayAiUsageCount(userId!),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useConversations() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['conversations', userId],
    queryFn: () => listConversations(userId!),
    enabled: Boolean(userId && isSupabaseReady()),
  });
}

export function useConversationMessages(conversationId: string | null) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['messages', userId, conversationId],
    queryFn: () => listConversationMessages(userId!, conversationId!),
    enabled: Boolean(userId && conversationId && isSupabaseReady()),
  });
}
