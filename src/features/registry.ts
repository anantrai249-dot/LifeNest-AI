import { assistantFeatureMeta } from '@/features/assistant';
import { authFeatureMeta } from '@/features/auth';
import { checkupsFeatureMeta } from '@/features/checkups';
import { dietFeatureMeta } from '@/features/diet';
import { documentsFeatureMeta } from '@/features/documents';
import { familyFeatureMeta } from '@/features/family';
import { medicinesFeatureMeta } from '@/features/medicines';
import { remindersFeatureMeta } from '@/features/reminders';

export const PLATFORM_MODULES = [
  familyFeatureMeta,
  documentsFeatureMeta,
  medicinesFeatureMeta,
  remindersFeatureMeta,
  checkupsFeatureMeta,
  dietFeatureMeta,
  assistantFeatureMeta,
  authFeatureMeta,
] as const;
