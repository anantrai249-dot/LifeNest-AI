import { APP_LIMITS } from '@/config/limits';
import {
  classifyAssistantIntent,
  type AssistantIntent,
} from '@/features/assistant/intentClassifier';
import { listHealthCheckups } from '@/features/checkups/checkupService';
import { listDocuments } from '@/features/documents/documentService';
import {
  listMedicines,
} from '@/features/medicines/medicineService';
import {
  estimateDailyTabletsFromDosage,
  estimateRemainingSupplyDays,
  getStockStatus,
} from '@/features/medicines/medicineUtils';
import { computeTodaySlotIso } from '@/features/reminders/reminderScheduleUtils';
import { listTabletReminders } from '@/features/reminders/reminderService';
import { sanitizePlainText } from '@/lib/validation';
import { getSupabaseClient } from '@/services/supabase';
import type { Database, DocumentType } from '@/types/database';
import { formatDateLabel } from '@/utils/format';

export type ConversationRow = Database['public']['Tables']['conversations']['Row'];
export type MessageRow = Database['public']['Tables']['messages']['Row'];

export interface AssistantReplyResult {
  intent: AssistantIntent;
  answer: string;
  usedExternalAi: boolean;
}

function buildFaqAnswer(question: string): string {
  const q = question.toLowerCase();
  if (q.includes('upload') || q.includes('scan')) {
    return 'To upload a document, open Documents from the sidebar, click "Choose File to Scan" (PDF, JPEG, PNG, or WebP up to 5 MB), review the browser-extracted text and fields, check the confirmation box, and click "Confirm & Save Document".';
  }
  if (q.includes('reminder') || q.includes('notification')) {
    return 'Open Reminders to create a prescribed tablet schedule and click "Enable Browser Reminders" for Web Push alerts. Browser reminders depend on device support, permission, and connectivity.';
  }
  if (q.includes('family') || q.includes('profile')) {
    return 'Open Family Profiles to add up to 10 family members within your account. You can then filter documents, medicines, checkups, and diet preferences using the Active Profile Filter in the sidebar.';
  }
  if (q.includes('delete account')) {
    return 'You can permanently delete your account, uploaded files, and records from Settings under "Delete Account & Personal Data".';
  }
  return 'You can manage Family Profiles, scan and search Documents, track Medicine Stock, schedule Tablet Reminders, organize Health Checkups, and generate on-demand Diet Plans directly from the left navigation.';
}

function detectDocumentFilterFromQuestion(q: string): DocumentType | 'all' {
  const lower = q.toLowerCase();
  if (lower.includes('prescription')) return 'prescription';
  if (lower.includes('bill')) return 'medical_bill';
  if (lower.includes('vaccin')) return 'vaccination_card';
  if (lower.includes('insurance')) return 'insurance';
  if (lower.includes('report')) return 'medical_report';
  return 'all';
}

export async function getTodayAiUsageCount(userId: string): Promise<number> {
  const client = getSupabaseClient();
  if (!client) return 0;

  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await client
    .from('ai_usage')
    .select('request_count')
    .eq('user_id', userId)
    .eq('request_date', today)
    .maybeSingle();

  if (error || !data) return 0;
  return data.request_count;
}

export async function listConversations(userId: string): Promise<ConversationRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('conversations')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(20);

  if (error) throw new Error('Unable to load AI conversations.');
  return data ?? [];
}

export async function listConversationMessages(
  userId: string,
  conversationId: string
): Promise<MessageRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('messages')
    .select('*')
    .eq('user_id', userId)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(APP_LIMITS.maxAiContextMessages);

  if (error) throw new Error('Unable to load conversation messages.');
  return data ?? [];
}

export async function createConversation(
  userId: string,
  title: string
): Promise<ConversationRow> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase configuration is missing.');

  const { data, error } = await client
    .from('conversations')
    .insert({
      user_id: userId,
      title: sanitizePlainText(title).slice(0, 100) || 'Assistant Chat',
    })
    .select('*')
    .single();

  if (error || !data) throw new Error('Unable to start conversation.');
  return data;
}

export async function saveChatMessage(input: {
  userId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
}): Promise<MessageRow> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase configuration is missing.');

  const { data, error } = await client
    .from('messages')
    .insert({
      user_id: input.userId,
      conversation_id: input.conversationId,
      role: input.role,
      content: sanitizePlainText(input.content).slice(0, 8000),
    })
    .select('*')
    .single();

  if (error || !data) throw new Error('Unable to save message.');
  return data;
}

export async function processHybridAssistantQuestion(input: {
  userId: string;
  question: string;
  memberId?: string;
}): Promise<AssistantReplyResult> {
  const cleanQuestion = sanitizePlainText(input.question);
  const intent = classifyAssistantIntent(cleanQuestion);

  if (intent === 'unclear') {
    return {
      intent,
      usedExternalAi: false,
      answer:
        'Could you clarify what you would like to check? You can ask things like "How many tablets are remaining?", "What tablets are scheduled today?", "When is my next checkup?", "Find my latest prescription", or ask for general health/diet guidance.',
    };
  }

  if (intent === 'faq') {
    return {
      intent,
      usedExternalAi: false,
      answer: buildFaqAnswer(cleanQuestion),
    };
  }

  if (intent === 'medicine_query') {
    const meds = await listMedicines(input.userId, input.memberId);
    if (meds.length === 0) {
      return {
        intent,
        usedExternalAi: false,
        answer: 'You have no medicines recorded in your inventory yet.',
      };
    }

    const lines = meds.slice(0, 8).map((m) => {
      const status = getStockStatus(m.current_stock);
      const tag =
        status === 'out_of_stock'
          ? ' (out of stock)'
          : status === 'low_stock'
            ? ' (low stock)'
            : '';
      return `• ${m.medicine_name}${m.strength ? ` ${m.strength}` : ''}: ${m.current_stock} tablet(s) remaining${tag}`;
    });

    return {
      intent,
      usedExternalAi: false,
      answer: `Here is your current medicine stock:\n${lines.join('\n')}`,
    };
  }

  if (intent === 'stock_calculation') {
    const meds = await listMedicines(input.userId, input.memberId);
    const activeMeds = meds.filter((m) => m.is_active);
    if (activeMeds.length === 0) {
      return {
        intent,
        usedExternalAi: false,
        answer: 'No active medicines were found to calculate remaining supply days.',
      };
    }

    const lines = activeMeds.slice(0, 8).map((m) => {
      const rate = estimateDailyTabletsFromDosage(m.dosage_instructions);
      const days = estimateRemainingSupplyDays(m.current_stock, rate);
      return days !== null
        ? `• ${m.medicine_name}: ${m.current_stock} tablet(s) left (~${days} day(s) at ${rate}/day)`
        : `• ${m.medicine_name}: ${m.current_stock} tablet(s) left (daily dosage frequency not recognized)`;
    });

    return {
      intent,
      usedExternalAi: false,
      answer: `Estimated remaining supply:\n${lines.join('\n')}`,
    };
  }

  if (intent === 'schedule_query') {
    const [reminders, meds] = await Promise.all([
      listTabletReminders(input.userId),
      listMedicines(input.userId, input.memberId),
    ]);
    const medMap = new Map(meds.map((m) => [m.id, m]));
    const now = new Date();

    const todayItems = reminders
      .filter((r) => medMap.has(r.medicine_id) && computeTodaySlotIso(r, now) !== null)
      .map((r) => {
        const med = medMap.get(r.medicine_id)!;
        return `• ${med.medicine_name}${med.strength ? ` (${med.strength})` : ''}: ${r.tablets_per_dose} tablet(s) at ${r.scheduled_time.slice(0, 5)} (${r.timezone})`;
      });

    return {
      intent,
      usedExternalAi: false,
      answer:
        todayItems.length > 0
          ? `Today's scheduled tablets:\n${todayItems.join('\n')}`
          : 'You have no active tablet reminders scheduled for today.',
    };
  }

  if (intent === 'checkup_query') {
    const checkups = await listHealthCheckups(input.userId, input.memberId);
    const upcoming = checkups.filter((c) => c.status === 'upcoming');
    if (upcoming.length === 0) {
      return {
        intent,
        usedExternalAi: false,
        answer: 'You have no upcoming health checkups scheduled.',
      };
    }

    const nowMs = Date.now();
    const next = upcoming.find((c) => new Date(c.appointment_at).getTime() >= nowMs) ?? upcoming[0];
    return {
      intent,
      usedExternalAi: false,
      answer: `Your next checkup is ${next.checkup_type} with ${next.doctor_name}${next.hospital_name ? ` at ${next.hospital_name}` : ''} on ${new Date(next.appointment_at).toLocaleString()}.`,
    };
  }

  if (intent === 'document_search') {
    const docType = detectDocumentFilterFromQuestion(cleanQuestion);
    const result = await listDocuments(input.userId, {
      documentType: docType,
      memberId: input.memberId,
      page: 1,
    });

    if (result.items.length === 0) {
      return {
        intent,
        usedExternalAi: false,
        answer: 'No matching documents were found in your account.',
      };
    }

    const lines = result.items.slice(0, 5).map((doc) => {
      const dateText = doc.document_date ? ` (${formatDateLabel(doc.document_date)})` : '';
      return `• ${doc.title} [${doc.document_type}]${dateText}`;
    });

    return {
      intent,
      usedExternalAi: false,
      answer: `Found ${result.totalCount} matching document(s):\n${lines.join('\n')}`,
    };
  }

  // Complex recommendations / terminology -> invoke assistant-chat Edge Function (quota-checked)
  const client = getSupabaseClient();
  if (!client) {
    return {
      intent,
      usedExternalAi: false,
      answer:
        'External AI responses require Supabase configuration and the assistant-chat Edge Function. Routine stock, schedule, checkup, and document queries remain available offline/locally.',
    };
  }

  const { data, error } = await client.functions.invoke<{ answer?: string; error?: string }>(
    'assistant-chat',
    {
      body: { question: cleanQuestion },
    }
  );

  if (error || !data?.answer) {
    return {
      intent,
      usedExternalAi: false,
      answer:
        data?.error ??
        'The Gemini AI service is currently unavailable. Routine record queries, supply calculations, and document search still work normally.',
    };
  }

  return {
    intent,
    usedExternalAi: true,
    answer: data.answer,
  };
}
