import type { FeaturePreviewItem } from '@/types/domain';

export const checkupsFeatureMeta: FeaturePreviewItem = {
  id: 'checkups',
  title: 'Health Checkup Scheduling',
  description:
    'Keep doctor appointments, hospital details, recommended tests, and linked medical records together.',
  plannedPhase: 9,
  status: 'foundation',
  highlights: [
    'Track upcoming, completed, and cancelled checkups',
    'Store doctor, hospital, and recommended test notes',
    'Link appointments directly to stored documents',
    'Displayed cleanly without automatic reminder noise',
  ],
};
