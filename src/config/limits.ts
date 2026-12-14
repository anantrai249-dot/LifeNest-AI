export const APP_LIMITS = {
  maxFamilyProfilesPerAccount: 10,
  maxDocumentsPerAccount: 50,
  maxFileSizeBytes: 5 * 1024 * 1024, // 5 MB
  maxTotalStorageBytes: 25 * 1024 * 1024, // 25 MB
  maxAiRequestsPerAccountPerDay: 5,
  maxActiveTabletSchedulesPerAccount: 30,
  searchResultsPerPage: 20,
  maxAiContextMessages: 10,
} as const;

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
