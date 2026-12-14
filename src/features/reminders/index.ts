import type { FeaturePreviewItem } from '@/types/domain';

export const remindersFeatureMeta: FeaturePreviewItem = {
  id: 'reminders',
  title: 'Prescribed Tablet Reminders',
  description:
    'Configure tablet schedules and receive browser Web Push notifications exclusively for prescribed tablets.',
  plannedPhase: 8,
  status: 'foundation',
  highlights: [
    'Scheduled via Supabase Cron & Web Push (VAPID)',
    'Mark doses as taken or skipped with history logs',
    'Privacy-conscious notifications without lock-screen exposure',
    'Duplicate notification prevention & timezone support',
  ],
};
