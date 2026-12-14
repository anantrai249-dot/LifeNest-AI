export type AppRoutePath =
  | '/'
  | '/login'
  | '/register'
  | '/forgot-password'
  | '/reset-password'
  | '/auth/callback'
  | '/dashboard'
  | '/family'
  | '/documents'
  | '/medicines'
  | '/reminders'
  | '/checkups'
  | '/diet'
  | '/assistant'
  | '/settings';

export type NavIconKey =
  | 'dashboard'
  | 'family'
  | 'documents'
  | 'medicines'
  | 'reminders'
  | 'checkups'
  | 'diet'
  | 'assistant'
  | 'settings';

export interface AppNavItem {
  label: string;
  path: AppRoutePath;
  icon: NavIconKey;
  phaseLabel: string;
  summary: string;
}
