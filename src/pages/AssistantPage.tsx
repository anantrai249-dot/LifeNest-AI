import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bot, PlusCircle, Send } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { PageHeader } from '@/components/common/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { APP_LIMITS } from '@/config/limits';
import { useActiveMember } from '@/context/useActiveMember';
import {
  createConversation,
  processHybridAssistantQuestion,
  saveChatMessage,
} from '@/features/assistant/assistantService';
import { INTENT_LABELS, type AssistantIntent } from '@/features/assistant/intentClassifier';
import {
  useConversationMessages,
  useConversations,
  useTodayAiUsage,
} from '@/features/assistant/useAssistantQueries';
import { useAuth } from '@/features/auth/useAuth';
import { sanitizePlainText } from '@/lib/validation';

interface LocalChatItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  intent?: AssistantIntent;
}

let localMessageSeq = 0;
function nextLocalMessageId(prefix: 'user' | 'assistant'): string {
  localMessageSeq += 1;
  return `${prefix}-${localMessageSeq}`;
}

const EXAMPLE_PROMPTS = [
  'How many tablets are remaining?',
  'How many days will my stock last?',
  'What tablets are scheduled today?',
  'When is my next checkup?',
  'Find my latest prescription',
  'How do I upload a document?',
] as const;

export function AssistantPage() {
  const { isConfigured, user } = useAuth();
  const { selectedMemberId, selectedMemberLabel } = useActiveMember();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const initialQuery = sanitizePlainText(searchParams.get('q') ?? '');

  const [questionDraft, setQuestionDraft] = useState<{
    sourceQuery: string;
    value: string;
  }>(() => ({ sourceQuery: initialQuery, value: initialQuery }));
  const questionInput =
    questionDraft.sourceQuery === initialQuery ? questionDraft.value : initialQuery;
  const setQuestionInput = (value: string) => {
    setQuestionDraft({ sourceQuery: initialQuery, value });
  };

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [localMessages, setLocalMessages] = useState<LocalChatItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const usageQuery = useTodayAiUsage();
  const conversationsQuery = useConversations();
  const messagesQuery = useConversationMessages(activeConversationId);

  const aiUsedToday = usageQuery.data ?? 0;

  const persistedMessages: LocalChatItem[] = (messagesQuery.data ?? []).map((m) => ({
    id: m.id,
    role: m.role === 'user' ? 'user' : 'assistant',
    content: m.content,
  }));

  const displayedMessages =
    activeConversationId && persistedMessages.length > 0 ? persistedMessages : localMessages;

  const submitQuestion = async (rawText: string) => {
    const clean = sanitizePlainText(rawText);
    if (!clean || !user?.id) return;

    setErrorMsg(null);
    setSubmitting(true);
    setQuestionInput('');

    const optimisticUserMsg: LocalChatItem = {
      id: nextLocalMessageId('user'),
      role: 'user',
      content: clean,
    };
    setLocalMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const reply = await processHybridAssistantQuestion({
        userId: user.id,
        question: clean,
        memberId: selectedMemberId,
      });

      const assistantMsg: LocalChatItem = {
        id: nextLocalMessageId('assistant'),
        role: 'assistant',
        content: reply.answer,
        intent: reply.intent,
      };
      setLocalMessages((prev) => [...prev, assistantMsg]);

      if (isConfigured) {
        try {
          let convId = activeConversationId;
          if (!convId) {
            const conv = await createConversation(user.id, clean);
            convId = conv.id;
            setActiveConversationId(convId);
          }
          await saveChatMessage({
            userId: user.id,
            conversationId: convId,
            role: 'user',
            content: clean,
          });
          await saveChatMessage({
            userId: user.id,
            conversationId: convId,
            role: 'assistant',
            content: reply.answer,
          });
          void queryClient.invalidateQueries({ queryKey: ['conversations', user.id] });
          void queryClient.invalidateQueries({ queryKey: ['messages', user.id, convId] });
        } catch {
          // Keep local response visible even if persistence fails
        }
        if (reply.usedExternalAi) {
          void queryClient.invalidateQueries({ queryKey: ['ai-usage', user.id] });
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process your question.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(questionInput);
  };

  const handleNewChat = () => {
    setActiveConversationId(null);
    setLocalMessages([]);
    setErrorMsg(null);
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'AI Assistant' }]} />

      <PageHeader
        title="AI Assistant"
        description="Ask questions about your tablets, schedules, checkups, and documents using a hybrid router that keeps routine lookups free and fast."
        badgeText={`${aiUsedToday} / ${APP_LIMITS.maxAiRequestsPerAccountPerDay} Gemini calls today · ${selectedMemberLabel}`}
        actions={
          <Button variant="outline" size="sm" onClick={handleNewChat}>
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            <span>New Chat</span>
          </Button>
        }
      />

      <Alert variant="info">
        Routine questions (FAQs, stock counts, supply days, today&apos;s schedule, checkups, and
        document search) run deterministically without calling Gemini. Do not send real identifiable
        medical records when testing external AI features.
      </Alert>

      {initialQuery && (
        <Alert variant="success">
          Drafted question from Dashboard: &ldquo;{initialQuery}&rdquo; — Press Ask to run it.
        </Alert>
      )}

      {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}

      {/* Quick Example Prompts */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Quick Record &amp; Help Questions</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {EXAMPLE_PROMPTS.map((prompt) => (
            <Button
              key={prompt}
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => void submitQuestion(prompt)}
            >
              {prompt}
            </Button>
          ))}
        </CardContent>
      </Card>

      {/* Conversation & Input Area */}
      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Recent Threads</CardTitle>
            <CardDescription className="text-xs">
              Up to {APP_LIMITS.maxAiContextMessages} messages per thread.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {(conversationsQuery.data ?? []).length === 0 ? (
              <p className="text-xs text-[var(--color-text-secondary)]">No saved threads yet.</p>
            ) : (
              (conversationsQuery.data ?? []).map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setActiveConversationId(conv.id);
                    setLocalMessages([]);
                  }}
                  className={`w-full truncate rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                    activeConversationId === conv.id
                      ? 'border-[var(--color-primary-strong)] bg-[var(--color-secondary)] text-[var(--color-primary-strong)]'
                      : 'border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-text-primary)]'
                  }`}
                >
                  {conv.title}
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col lg:col-span-3">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
              <span>Conversation</span>
            </CardTitle>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col justify-between gap-4">
            <div className="min-h-[240px] space-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-4">
              {displayedMessages.length === 0 ? (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  Ask a question below or pick a quick prompt above to get started.
                </p>
              ) : (
                displayedMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 rounded-2xl p-3.5 text-sm ${
                      msg.role === 'user'
                        ? 'ml-auto max-w-[85%] border border-[#c6e5d2] bg-[var(--color-secondary)] text-[var(--color-text-primary)]'
                        : 'mr-auto max-w-[90%] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--color-text-secondary)]">
                        {msg.role === 'user' ? 'You' : 'LifeNest AI'}
                      </span>
                      {msg.intent && (
                        <Badge variant={msg.intent === 'complex_ai' ? 'peach' : 'mint'}>
                          {INTENT_LABELS[msg.intent]}
                        </Badge>
                      )}
                    </div>
                    <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleFormSubmit} className="flex flex-col gap-2 sm:flex-row">
              <Input
                aria-label="Ask LifeNest AI assistant"
                placeholder="Ask about tablets, schedules, checkups, documents, or general health info..."
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                disabled={submitting}
              />
              <Button
                type="submit"
                variant="primary"
                className="shrink-0"
                disabled={submitting || questionInput.trim().length === 0}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Thinking...' : 'Ask'}</span>
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
