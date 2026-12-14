import type { FeaturePreviewItem } from '@/types/domain';

export const documentsFeatureMeta: FeaturePreviewItem = {
  id: 'documents',
  title: 'Document Scanner & Organizer',
  description:
    'Upload prescriptions, reports, vaccination cards, and bills with browser OCR and private storage.',
  plannedPhase: 6,
  status: 'foundation',
  highlights: [
    'Browser-based Tesseract.js OCR & PDF.js extraction',
    'User review required before confirming extracted data',
    'Private Supabase Storage with short-lived signed URLs',
    'PostgreSQL Full-Text Search & category filters',
  ],
};
