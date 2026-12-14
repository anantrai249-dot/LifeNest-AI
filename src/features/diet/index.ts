import type { FeaturePreviewItem } from '@/types/domain';

export const dietFeatureMeta: FeaturePreviewItem = {
  id: 'diet',
  title: 'AI Diet Recommendations',
  description:
    'On-demand meal suggestions balancing doctor-prescribed restrictions, allergies, preferences, and USDA nutrition data.',
  plannedPhase: 10,
  status: 'foundation',
  highlights: [
    'Doctor-based mode and user-requirement mode',
    'USDA FoodData Central nutritional grounding',
    'Doctor restrictions always take priority',
    'Generated only on user request with safety notes',
  ],
};
