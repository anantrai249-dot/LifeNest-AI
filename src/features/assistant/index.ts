import type { FeaturePreviewItem } from '@/types/domain';

export const assistantFeatureMeta: FeaturePreviewItem = {
  id: 'assistant',
  title: 'Hybrid AI Assistant',
  description:
    'Ask questions about your own records using a hybrid pipeline that avoids unnecessary external AI calls.',
  plannedPhase: 10,
  status: 'foundation',
  highlights: [
    'Predefined FAQ & deterministic stock calculations',
    'Authorized database & Full-Text Search queries',
    'Gemini API reserved for complex recommendations',
    'Strict account isolation and daily quota protection',
  ],
};
