import type { AppNavItem } from '@/types/navigation';

export const APP_NAVIGATION_ITEMS: readonly AppNavItem[] = [
  {
    label: 'Dashboard',
    path: '/dashboard',
    icon: 'dashboard',
    phaseLabel: 'Phase 4',
    summary: 'Daily overview of scheduled tablets, family shortcuts, and records.',
  },
  {
    label: 'Family Profiles',
    path: '/family',
    icon: 'family',
    phaseLabel: 'Phase 5',
    summary: 'Manage personal and family member profiles, allergies, and notes.',
  },
  {
    label: 'Documents',
    path: '/documents',
    icon: 'documents',
    phaseLabel: 'Phase 6',
    summary: 'Scan prescriptions and medical records, review OCR results, and search securely.',
  },
  {
    label: 'Medicines',
    path: '/medicines',
    icon: 'medicines',
    phaseLabel: 'Phase 7',
    summary: 'Track available tablet quantities, expiry dates, and consumption history.',
  },
  {
    label: 'Reminders',
    path: '/reminders',
    icon: 'reminders',
    phaseLabel: 'Phase 8',
    summary: 'Configure prescribed tablet schedules and browser notification preferences.',
  },
  {
    label: 'Checkups',
    path: '/checkups',
    icon: 'checkups',
    phaseLabel: 'Phase 9',
    summary: 'Record doctor appointments, recommended tests, and linked documents.',
  },
  {
    label: 'Diet Planner',
    path: '/diet',
    icon: 'diet',
    phaseLabel: 'Phase 10',
    summary: 'Request on-demand dietary suggestions aligned with doctor restrictions.',
  },
  {
    label: 'AI Assistant',
    path: '/assistant',
    icon: 'assistant',
    phaseLabel: 'Phase 10',
    summary: 'Ask questions about your authorized records using a hybrid query pipeline.',
  },
  {
    label: 'Settings',
    path: '/settings',
    icon: 'settings',
    phaseLabel: 'Phase 3–4',
    summary: 'Manage account preferences, notifications, and environment status.',
  },
] as const;
