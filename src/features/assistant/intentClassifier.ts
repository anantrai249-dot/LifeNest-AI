export type AssistantIntent =
  | 'faq'
  | 'medicine_query'
  | 'stock_calculation'
  | 'schedule_query'
  | 'checkup_query'
  | 'document_search'
  | 'complex_ai'
  | 'unclear';

export const INTENT_LABELS: Record<AssistantIntent, string> = {
  faq: 'Predefined FAQ · 0 AI quota',
  medicine_query: 'Database Query · 0 AI quota',
  stock_calculation: 'Supply Logic · 0 AI quota',
  schedule_query: 'Schedule Query · 0 AI quota',
  checkup_query: 'Checkup Query · 0 AI quota',
  document_search: 'Document Search · 0 AI quota',
  complex_ai: 'Gemini AI Assistant',
  unclear: 'Clarification · 0 AI quota',
};

const GREETING_ONLY_PATTERN = /^(hi|hello|hey|ok|okay|help|thanks|thank you|\?+)$/i;

/**
 * Deterministically routes user questions before ever considering an external Gemini API call.
 */
export function classifyAssistantIntent(rawQuestion: string): AssistantIntent {
  const q = rawQuestion.trim().toLowerCase();

  if (q.length < 3 || GREETING_ONLY_PATTERN.test(q)) {
    return 'unclear';
  }

  if (
    /\b(how do i|how to|can i)\b/.test(q) &&
    /\b(upload|scan|reminder|notification|family|profile|delete account|privacy|export)\b/.test(q)
  ) {
    return 'faq';
  }

  if (
    /\b(how many days|how long will|supply last|stock last|days left|run out)\b/.test(q)
  ) {
    return 'stock_calculation';
  }

  if (
    /\b(scheduled today|today'?s tablet|take today|tablet schedule|upcoming dose|which tablets.*today)\b/.test(
      q
    )
  ) {
    return 'schedule_query';
  }

  if (
    /\b(next checkup|upcoming checkup|appointment|doctor visit|when is my.*checkup)\b/.test(q)
  ) {
    return 'checkup_query';
  }

  if (
    /\b(how many tablets|tablets remaining|tablets are available|medicine stock|low stock|in stock|currently in stock|expiring|expired|my medicines)\b/.test(
      q
    ) ||
    /\b(which|what|show|list)\s+(medicines|tablets|drugs)\b/.test(q)
  ) {
    return 'medicine_query';
  }

  if (
    /\b(find|search|show|latest|list|what documents|have i uploaded)\b/.test(q) &&
    /\b(document|documents|prescription|prescriptions|bill|bills|report|reports|vaccination|insurance|record|records)\b/.test(
      q
    )
  ) {
    return 'document_search';
  }

  return 'complex_ai';
}
