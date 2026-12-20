import fs from 'node:fs';
import path from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session, User } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_LIMITS } from '@/config/limits';
import { ActiveMemberProvider } from '@/context/ActiveMemberContext';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContextValue';
import * as documentExtractor from '@/features/documents/documentExtractor';
import { parseDocumentText } from '@/features/documents/documentParser';
import {
  documentReviewSchema,
  validateDocumentFileForUpload,
} from '@/features/documents/documentSchemas';
import * as documentService from '@/features/documents/documentService';
import * as familyService from '@/features/family/familyService';
import { validateWithSchema } from '@/lib/validation';
import { DocumentsPage } from '@/pages/DocumentsPage';
import * as supabaseService from '@/services/supabase';

const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';

function renderDocumentsPage(isConfigured = true) {
  const user = {
    id: MOCK_USER_ID,
    email: 'caregiver@example.com',
    user_metadata: { full_name: 'Caregiver User' },
  } as unknown as User;

  const authValue: AuthContextValue = {
    session: { access_token: 'synthetic', user } as Session,
    user,
    isLoading: false,
    isConfigured,
    signOut: vi.fn(async () => {}),
    refreshSession: vi.fn(async () => {}),
  };

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={authValue}>
        <ActiveMemberProvider>
          <MemoryRouter>
            <DocumentsPage />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('Phase 6 document parser, validation, and quota enforcement', () => {
  it('extracts prescription metadata deterministically from untrusted OCR text', () => {
    const sampleOcr = [
      'City Clinic\u0000',
      'Date: 14/12/2026',
      'Dr. Asha Rao',
      'Rx: Metformin 500 mg Tablet - once daily after breakfast',
      'Follow-up blood test after 4 weeks',
    ].join('\n');

    const parsed = parseDocumentText(sampleOcr, 'clinic_rx_scan.png', 'ocr-image');

    expect(parsed.title).toBe('clinic rx scan');
    expect(parsed.documentType).toBe('prescription');
    expect(parsed.documentDate).toBe('2026-12-14');
    expect(parsed.metadata.doctorName).toBe('Dr. Asha Rao');
    expect(parsed.metadata.medicinesText).toContain('Metformin 500 mg');
    expect(parsed.metadata.dosageInstructions).toContain('once daily after breakfast');
    expect(parsed.metadata.checkupInstructions).toContain('Follow-up blood test');
    expect(parsed.extractedText).not.toContain('\u0000');
  });

  it('enforces file size, MIME type, 50-doc limit, and 25 MB account quota', () => {
    expect(
      validateDocumentFileForUpload(
        { name: 'rx.pdf', size: 1024 * 1024, type: 'application/pdf' },
        0,
        0
      )
    ).toBeNull();

    expect(
      validateDocumentFileForUpload(
        { name: 'too-big.pdf', size: APP_LIMITS.maxFileSizeBytes + 1, type: 'application/pdf' },
        0,
        0
      )
    ).toMatch(/5 MB/i);

    expect(
      validateDocumentFileForUpload(
        { name: 'bad.html', size: 512, type: 'text/html' },
        0,
        0
      )
    ).toMatch(/Only PDF, JPEG, PNG, and WebP/i);

    expect(
      validateDocumentFileForUpload(
        { name: 'rx.pdf', size: 1024, type: 'application/pdf' },
        APP_LIMITS.maxDocumentsPerAccount,
        1024
      )
    ).toMatch(/50 documents/i);

    expect(
      validateDocumentFileForUpload(
        { name: 'rx.pdf', size: 2 * 1024 * 1024, type: 'application/pdf' },
        5,
        APP_LIMITS.maxTotalStorageBytes - 1024
      )
    ).toMatch(/storage limit/i);
  });

  it('requires explicit user review confirmation before saving', () => {
    const unconfirmed = validateWithSchema(documentReviewSchema, {
      title: 'Rx Scan',
      documentType: 'prescription',
      memberId: '',
      documentDate: '2026-12-14',
      doctorName: 'Dr. Rao',
      medicinesText: '',
      dosageInstructions: '',
      checkupInstructions: '',
      extractedText: 'Sample',
      verificationStatus: 'verified',
      reviewConfirmed: false,
    });
    expect(unconfirmed.success).toBe(false);
  });

  it('blocks cross-account signed URL requests', async () => {
    vi.spyOn(supabaseService, 'getSupabaseClient').mockReturnValue({} as never);
    await expect(
      documentService.createSignedDocumentUrl(MOCK_USER_ID, {
        user_id: '22222222-2222-4222-8222-222222222222',
        storage_path: '22222222-2222-4222-8222-222222222222/doc/rx.pdf',
      })
    ).rejects.toThrow(/Unauthorized/i);
  });
});

describe('Phase 6 DocumentsPage scan, review, and organizer UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('scans a selected file, requires review confirmation, and saves the document', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([]);
    vi.spyOn(documentService, 'getDocumentUsageStats').mockResolvedValue({
      documentCount: 1,
      totalBytes: 2048,
    });

    const savedDocs: documentService.DocumentRow[] = [
      {
        id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        user_id: MOCK_USER_ID,
        member_id: null,
        title: 'Existing Blood Report',
        document_type: 'medical_report',
        storage_path: `${MOCK_USER_ID}/dddddddd-dddd-4ddd-8ddd-dddddddddddd/report.pdf`,
        file_size: 2048,
        mime_type: 'application/pdf',
        extracted_text: 'Hemoglobin 13.5 g/dL',
        metadata: { doctorName: 'Dr. Mehta' },
        document_date: '2026-12-01',
        verification_status: 'verified',
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
    ];

    vi.spyOn(documentService, 'listDocuments').mockImplementation(async () => ({
      items: [...savedDocs],
      totalCount: savedDocs.length,
    }));

    vi.spyOn(documentExtractor, 'extractDocumentTextInBrowser').mockResolvedValue({
      rawText: 'Dr. Nair\nDate: 2026-12-14\nVitamin D3 1000 IU once daily',
      method: 'ocr-image',
    });

    const uploadSpy = vi
      .spyOn(documentService, 'uploadAndSaveDocument')
      .mockImplementation(async ({ values }) => {
        const created: documentService.DocumentRow = {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          user_id: MOCK_USER_ID,
          member_id: null,
          title: values.title,
          document_type: values.documentType,
          storage_path: `${MOCK_USER_ID}/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee/rx.png`,
          file_size: 1024,
          mime_type: 'image/png',
          extracted_text: values.extractedText,
          metadata: { doctorName: values.doctorName },
          document_date: values.documentDate || null,
          verification_status: values.verificationStatus,
          created_at: '2026-12-14T10:00:00Z',
          updated_at: '2026-12-14T10:00:00Z',
        };
        savedDocs.unshift(created);
        return created;
      });

    const user = userEvent.setup();
    renderDocumentsPage();

    expect(await screen.findByText('Existing Blood Report')).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Select a prescription, report, bill, or card/i);
    const mockFile = new File(['synthetic-image'], 'rx_scan.png', { type: 'image/png' });
    await user.upload(fileInput, mockFile);

    expect(await screen.findByDisplayValue('Dr. Nair')).toBeInTheDocument();

    // Must check confirmation box before saving
    await user.click(screen.getByRole('button', { name: /Confirm & Save Document/i }));
    expect(
      await screen.findByText(/Please review and confirm the document details before saving/i)
    ).toBeInTheDocument();
    expect(uploadSpy).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('checkbox', { name: /I have reviewed the extracted information/i })
    );
    await user.click(screen.getByRole('button', { name: /Confirm & Save Document/i }));

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('rx scan')).toBeInTheDocument();
  });
});

describe('Phase 6 process-document Edge Function security checks', () => {
  it('enforces JWT auth and defaults verificationStatus to pending_review', () => {
    const fnSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/process-document/index.ts'),
      'utf8'
    );

    expect(fnSource).toContain('requireAuthenticatedUser(req)');
    expect(fnSource).toContain("verificationStatus: 'pending_review'");
    expect(fnSource).not.toMatch(/body\.userId/i);
  });

  it('classifies pharmacy bills and vaccination cards accurately even when tablet dosage tokens appear', () => {
    const pharmacyBill = parseDocumentText(
      'Apollo Pharmacy Tax Invoice\nDate: 14 Dec 2026\nDolo 650mg Tablet Strip\nGST Total Paid: INR 120',
      'receipt.pdf',
      'pdf-text'
    );
    expect(pharmacyBill.documentType).toBe('medical_bill');
    expect(pharmacyBill.documentDate).toBe('2026-12-14');

    const vaccineCard = parseDocumentText(
      'COVID-19 Vaccination Certificate\nDose 2 Booster 0.5 ml',
      'certificate.png',
      'ocr-image'
    );
    expect(vaccineCard.documentType).toBe('vaccination_card');
  });
});
