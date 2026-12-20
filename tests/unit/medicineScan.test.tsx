import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session, User } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActiveMemberProvider } from '@/context/ActiveMemberContext';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContextValue';
import * as documentExtractor from '@/features/documents/documentExtractor';
import * as documentService from '@/features/documents/documentService';
import * as familyService from '@/features/family/familyService';
import { parseMedicineScanText } from '@/features/medicines/medicineOcrParser';
import * as medicineService from '@/features/medicines/medicineService';
import { MedicinesPage } from '@/pages/MedicinesPage';
import * as supabaseService from '@/services/supabase';

const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';

function renderMedicinesPage() {
  const user = {
    id: MOCK_USER_ID,
    email: 'caregiver@example.com',
    user_metadata: { full_name: 'Caregiver User' },
  } as unknown as User;

  const authValue: AuthContextValue = {
    session: { access_token: 'synthetic', user } as Session,
    user,
    isLoading: false,
    isConfigured: true,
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
            <MedicinesPage />
          </MemoryRouter>
        </ActiveMemberProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('Medicine OCR & PDF parser (medicineOcrParser)', () => {
  it('extracts name, strength, manufacturer, quantity, expiry date, and batch from a synthetic strip without inventing dosage', () => {
    const rawStrip = [
      'Dolo-650',
      'Paracetamol Tablets IP 650 mg',
      'Strip of 15 Tablets',
      'Mfg. by Micro Labs Ltd',
      'Batch No: DL6509A',
      'EXP: 08/2027',
    ].join('\n');

    const parsed = parseMedicineScanText(rawStrip, 'dolo-strip.jpg', 'ocr-image');
    expect(parsed.sourceType).toBe('medicine_strip');
    expect(parsed.medicines).toHaveLength(1);
    expect(parsed.medicines[0]).toMatchObject({
      medicineName: 'Dolo-650',
      strength: '650 mg',
      manufacturer: 'Micro Labs Ltd',
      quantity: 15,
      expiryDate: '2027-08-31',
      batchNumber: 'DL6509A',
      dosageInstructions: '',
    });
  });

  it('extracts multiple medicines from a synthetic pharmacy bill with per-line metadata', () => {
    const rawBill = [
      'Wellness Pharmacy Store — Tax Invoice',
      '1. Augmentin 625 Duo (Amoxycillin 500mg + Clavulanic Acid 125mg) | Qty: 10 | Batch: B9021 | Exp: 11/2027 | Mfg: GlaxoSmithKline Pharmaceuticals Ltd',
      '2. Pan-D Capsule (Pantoprazole 40mg) | Qty: 15 | B.No: PD441 | Expiry: 06/2028',
      'Total Paid: Rs. 398.00',
    ].join('\n');

    const parsed = parseMedicineScanText(rawBill, 'pharmacy-bill.pdf', 'pdf-text');
    expect(parsed.sourceType).toBe('pharmacy_bill');
    expect(parsed.medicines).toHaveLength(2);
    expect(parsed.medicines[0]).toMatchObject({
      medicineName: 'Augmentin 625 Duo',
      strength: '500mg + 125mg',
      quantity: 10,
      batchNumber: 'B9021',
      expiryDate: '2027-11-30',
      manufacturer: 'GlaxoSmithKline Pharmaceuticals Ltd',
    });
    expect(parsed.medicines[1]).toMatchObject({
      medicineName: 'Pan-D Capsule',
      strength: '40mg',
      quantity: 15,
      batchNumber: 'PD441',
      expiryDate: '2028-06-30',
    });
  });

  it('extracts multiple medicines from a synthetic prescription and never guesses unprinted quantities', () => {
    const rawRx = [
      'Dr. Synthetic Clinic',
      'Rx',
      '1. Tab. Metformin 500 mg — 1 tablet twice daily after food (30 Tablets)',
      '2. Cap. Atorvastatin 10 mg — 1 capsule at bedtime daily',
      'Follow up after 30 days',
    ].join('\n');

    const parsed = parseMedicineScanText(rawRx, 'rx.pdf', 'pdf-text');
    expect(parsed.sourceType).toBe('prescription');
    expect(parsed.medicines).toHaveLength(2);
    expect(parsed.medicines[0]).toMatchObject({
      medicineName: 'Metformin',
      strength: '500 mg',
      quantity: 30,
      dosageInstructions: '1 tablet twice daily after food',
    });
    expect(parsed.medicines[1]).toMatchObject({
      medicineName: 'Atorvastatin',
      strength: '10 mg',
      quantity: null,
      dosageInstructions: '1 capsule at bedtime daily',
    });
  });

  it('returns an empty candidate list when no medicine info exists instead of fabricating values', () => {
    const parsed = parseMedicineScanText('General store grocery receipt apples 1kg', 'misc.jpg');
    expect(parsed.medicines).toEqual([]);
  });
});

describe('MedicinesPage Scan Medicine UI, verification, storage link, and empty catalog compatibility', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('scans a camera strip photo without a populated catalog, lets user correct values, stores file privately, and saves verified items', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([]);
    vi.spyOn(documentService, 'listDocumentSummaries').mockResolvedValue([]);
    vi.spyOn(documentService, 'getDocumentUsageStats').mockResolvedValue({
      documentCount: 1,
      totalBytes: 2048,
    });
    vi.spyOn(medicineService, 'listMedicines').mockResolvedValue([]);
    vi.spyOn(medicineService, 'listMedicineLogs').mockResolvedValue([]);
    vi.spyOn(medicineService, 'searchMedicineCatalog').mockResolvedValue([]);

    vi.spyOn(documentExtractor, 'extractDocumentTextInBrowser').mockResolvedValue({
      method: 'ocr-image',
      rawText: [
        'Synthetic Cefixime 200',
        'Cefixime Tablets IP 200 mg',
        'Strip of 10 Tablets',
        'Mfg. by Synthetic Pharma Ltd',
        'Batch No: CFX204',
        'EXP: 10/2027',
      ].join('\n'),
    });

    const uploadSpy = vi.spyOn(documentService, 'uploadAndSaveDocument').mockResolvedValue({
      id: '99999999-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      user_id: MOCK_USER_ID,
      member_id: null,
      title: 'Synthetic Cefixime 200',
      document_type: 'other',
      storage_path: `${MOCK_USER_ID}/99999999-aaaa-4aaa-8aaa-aaaaaaaaaaaa/strip.jpg`,
      file_size: 1200,
      mime_type: 'image/jpeg',
      extracted_text: 'Synthetic Cefixime 200',
      metadata: {
        manufacturer: 'Synthetic Pharma Ltd',
        batchNumber: 'CFX204',
      },
      document_date: null,
      verification_status: 'verified',
      created_at: '2026-12-20T15:00:00Z',
      updated_at: '2026-12-20T15:00:00Z',
    });

    const createMedSpy = vi.spyOn(medicineService, 'createMedicine').mockResolvedValue({
      id: '88888888-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      user_id: MOCK_USER_ID,
      member_id: null,
      prescription_id: '99999999-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      medicine_name: 'Synthetic Cefixime 200 Verified',
      strength: '200 mg',
      dosage_instructions: null,
      current_stock: 12,
      expiry_date: '2027-10-31',
      start_date: null,
      end_date: null,
      is_verified: true,
      is_active: true,
      created_at: '2026-12-20T15:01:00Z',
      updated_at: '2026-12-20T15:01:00Z',
    });

    const user = userEvent.setup();
    renderMedicinesPage();

    await user.click(screen.getByRole('button', { name: /Scan Medicine \/ Rx/i }));

    // Verify camera capture input carries capture="environment"
    const cameraInput = document.getElementById('med-scan-camera') as HTMLInputElement;
    expect(cameraInput.getAttribute('capture')).toBe('environment');

    const cameraFile = new File(['fake-jpg-bytes'], 'strip.jpg', { type: 'image/jpeg' });
    fireEvent.change(cameraInput, { target: { files: [cameraFile] } });

    expect(await screen.findByDisplayValue('Synthetic Cefixime 200')).toBeInTheDocument();
    expect(screen.getByDisplayValue('200 mg')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Synthetic Pharma Ltd')).toBeInTheDocument();
    expect(screen.getByDisplayValue('10')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2027-10-31')).toBeInTheDocument();
    expect(screen.getByDisplayValue('CFX204')).toBeInTheDocument();

    // User manually corrects name and stock before saving
    const nameInput = screen.getByLabelText('Medicine name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Synthetic Cefixime 200 Verified');

    const qtyInput = screen.getByLabelText(/Available quantity/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, '12');

    // Saving without checking verification box is rejected
    await user.click(screen.getByRole('button', { name: /Save Verified Medicines/i }));
    expect(
      await screen.findByText(/confirm that you reviewed and verified/i)
    ).toBeInTheDocument();
    expect(createMedSpy).not.toHaveBeenCalled();

    // Confirm verification checkbox & save
    await user.click(
      screen.getByLabelText(/reviewed and verified all extracted medicine names/i)
    );
    await user.click(screen.getByRole('button', { name: /Save Verified Medicines/i }));

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
      expect(createMedSpy).toHaveBeenCalledTimes(1);
    });

    expect(createMedSpy).toHaveBeenCalledWith(
      MOCK_USER_ID,
      expect.objectContaining({
        medicineName: 'Synthetic Cefixime 200 Verified',
        strength: '200 mg',
        manufacturer: 'Synthetic Pharma Ltd',
        batchNumber: 'CFX204',
        currentStock: 12,
        expiryDate: '2027-10-31',
        prescriptionId: '99999999-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        isVerified: true,
      })
    );
  });

  it('extracts multiple medicines from a PDF prescription, requires missing quantity input, and allows saving all verified entries', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([]);
    vi.spyOn(documentService, 'listDocumentSummaries').mockResolvedValue([]);
    vi.spyOn(documentService, 'getDocumentUsageStats').mockResolvedValue({
      documentCount: 0,
      totalBytes: 0,
    });
    vi.spyOn(medicineService, 'listMedicines').mockResolvedValue([]);
    vi.spyOn(medicineService, 'listMedicineLogs').mockResolvedValue([]);
    vi.spyOn(medicineService, 'searchMedicineCatalog').mockResolvedValue([]);

    vi.spyOn(documentExtractor, 'extractDocumentTextInBrowser').mockResolvedValue({
      method: 'pdf-text',
      rawText: [
        'Dr. Rivera Care Clinic',
        'Rx',
        '1. Tab. Paracetamol 500 mg — 1 tablet twice daily (15 Tablets)',
        '2. Tab. Azithromycin 500 mg — 1 tablet once daily',
      ].join('\n'),
    });

    vi.spyOn(documentService, 'uploadAndSaveDocument').mockResolvedValue({
      id: '77777777-cccc-4ccc-8ccc-cccccccccccc',
      user_id: MOCK_USER_ID,
      member_id: null,
      title: 'Paracetamol',
      document_type: 'prescription',
      storage_path: `${MOCK_USER_ID}/77777777-cccc-4ccc-8ccc-cccccccccccc/rx.pdf`,
      file_size: 800,
      mime_type: 'application/pdf',
      extracted_text: 'Rx',
      metadata: {},
      document_date: null,
      verification_status: 'verified',
      created_at: '2026-12-20T15:00:00Z',
      updated_at: '2026-12-20T15:00:00Z',
    });

    const createMedSpy = vi.spyOn(medicineService, 'createMedicine').mockImplementation(
      async (_uid, values) => ({
        id: crypto.randomUUID(),
        user_id: MOCK_USER_ID,
        member_id: null,
        prescription_id: values.prescriptionId || null,
        medicine_name: values.medicineName,
        strength: values.strength || null,
        dosage_instructions: values.dosageInstructions || null,
        current_stock: values.currentStock,
        expiry_date: values.expiryDate || null,
        start_date: null,
        end_date: null,
        is_verified: values.isVerified,
        is_active: values.isActive,
        created_at: '2026-12-20T15:01:00Z',
        updated_at: '2026-12-20T15:01:00Z',
      })
    );

    const user = userEvent.setup();
    renderMedicinesPage();

    await user.click(screen.getByRole('button', { name: /Scan Medicine \/ Rx/i }));
    const pdfInput = document.getElementById('med-scan-file') as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4'], 'rx.pdf', { type: 'application/pdf' });
    fireEvent.change(pdfInput, { target: { files: [pdfFile] } });

    expect(await screen.findByDisplayValue('Paracetamol')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Azithromycin')).toBeInTheDocument();

    // Medicine 2 has no quantity printed -> confirm checkbox + try save -> asks user to enter quantity!
    await user.click(
      screen.getByLabelText(/reviewed and verified all extracted medicine names/i)
    );
    await user.click(screen.getByRole('button', { name: /Save Verified Medicines/i }));
    expect(
      await screen.findByText(/Enter a valid whole-number available quantity.*Azithromycin/i)
    ).toBeInTheDocument();

    // Enter user-verified quantity for Azithromycin and save both
    const azQtyInput = document.getElementById('scan-qty-ocr-med-2') as HTMLInputElement;
    await user.type(azQtyInput, '6');
    await user.click(screen.getByRole('button', { name: /Save Verified Medicines/i }));

    await waitFor(() => {
      expect(createMedSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('loads extracted strip fields including manufacturer and batch number into the main editable form', async () => {
    vi.spyOn(supabaseService, 'isSupabaseReady').mockReturnValue(true);
    vi.spyOn(familyService, 'listFamilyMembers').mockResolvedValue([]);
    vi.spyOn(documentService, 'listDocumentSummaries').mockResolvedValue([]);
    vi.spyOn(documentService, 'getDocumentUsageStats').mockResolvedValue({
      documentCount: 0,
      totalBytes: 0,
    });
    vi.spyOn(medicineService, 'listMedicines').mockResolvedValue([]);
    vi.spyOn(medicineService, 'listMedicineLogs').mockResolvedValue([]);
    vi.spyOn(medicineService, 'searchMedicineCatalog').mockResolvedValue([]);

    vi.spyOn(documentExtractor, 'extractDocumentTextInBrowser').mockResolvedValue({
      method: 'ocr-image',
      rawText: [
        'Dolo-650',
        'Paracetamol Tablets IP 650 mg',
        'Strip of 15 Tablets',
        'Mfg. by Micro Labs Ltd',
        'Batch No: DL6509A',
        'EXP: 08/2027',
      ].join('\n'),
    });

    vi.spyOn(documentService, 'uploadAndSaveDocument').mockResolvedValue({
      id: '66666666-dddd-4ddd-8ddd-dddddddddddd',
      user_id: MOCK_USER_ID,
      member_id: null,
      title: 'Dolo-650',
      document_type: 'other',
      storage_path: `${MOCK_USER_ID}/66666666-dddd-4ddd-8ddd-dddddddddddd/dolo.png`,
      file_size: 900,
      mime_type: 'image/png',
      extracted_text: 'Dolo-650',
      metadata: { manufacturer: 'Micro Labs Ltd', batchNumber: 'DL6509A' },
      document_date: null,
      verification_status: 'verified',
      created_at: '2026-12-20T15:00:00Z',
      updated_at: '2026-12-20T15:00:00Z',
    });

    const user = userEvent.setup();
    renderMedicinesPage();

    await user.click(screen.getByRole('button', { name: /Scan Medicine \/ Rx/i }));
    const fileInput = document.getElementById('med-scan-file') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(['png'], 'dolo.png', { type: 'image/png' })] },
    });

    expect(await screen.findByDisplayValue('Dolo-650')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Load into Form/i }));

    expect(await screen.findByDisplayValue('Dolo-650')).toHaveAttribute('id', 'med-name');
    expect(screen.getByDisplayValue('650 mg')).toHaveAttribute('id', 'med-strength');
    expect(screen.getByDisplayValue('Micro Labs Ltd')).toHaveAttribute('id', 'med-manufacturer');
    expect(screen.getByDisplayValue('DL6509A')).toHaveAttribute('id', 'med-batch');
    expect(screen.getByDisplayValue('15')).toHaveAttribute('id', 'med-stock');
    expect(screen.getByDisplayValue('2027-08-31')).toHaveAttribute('id', 'med-expiry');
  });
});
