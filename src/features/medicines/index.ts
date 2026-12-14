import type { FeaturePreviewItem } from '@/types/domain';

export const medicinesFeatureMeta: FeaturePreviewItem = {
  id: 'medicines',
  title: 'Medicine Inventory',
  description:
    'Track prescribed tablets, current stock, expiry dates, and atomic consumption history.',
  plannedPhase: 7,
  status: 'foundation',
  highlights: [
    'Record strength, dosage instructions, and stock',
    'Atomic stock deduction on confirmed intake',
    'Duplicate deduction & negative stock prevention',
    'Visible low-stock & expiry status without alert spam',
  ],
};
