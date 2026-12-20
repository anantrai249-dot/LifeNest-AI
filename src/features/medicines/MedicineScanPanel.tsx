import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, FileUp, Loader2, ScanText, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { APP_LIMITS } from '@/config/limits';
import { extractDocumentTextInBrowser } from '@/features/documents/documentExtractor';
import {
  validateDocumentFileForUpload,
  type ParsedDocumentMetadata,
} from '@/features/documents/documentSchemas';
import { useDocumentUsage, useUploadDocument } from '@/features/documents/useDocumentQueries';
import {
  parseMedicineScanText,
  type MedicineScanSourceType,
} from '@/features/medicines/medicineOcrParser';
import type { MedicineFormValues } from '@/features/medicines/medicineSchemas';
import { sanitizePlainText } from '@/lib/validation';
import type { DocumentType } from '@/types/database';

export interface EditableScannedMedicine {
  id: string;
  selected: boolean;
  medicineName: string;
  strength: string;
  manufacturer: string;
  quantityInput: string;
  expiryDate: string;
  batchNumber: string;
  dosageInstructions: string;
}

export interface MedicineScanPanelProps {
  isConfigured: boolean;
  defaultMemberId: string;
  onApplySingleToForm: (draft: {
    medicineName: string;
    strength: string;
    manufacturer: string;
    batchNumber: string;
    currentStock: number;
    expiryDate: string;
    dosageInstructions: string;
    prescriptionId: string;
  }) => void;
  onSaveMultipleMedicines: (items: MedicineFormValues[]) => Promise<void>;
  onClose: () => void;
}

function mapSourceTypeToDocumentType(sourceType: MedicineScanSourceType): DocumentType {
  if (sourceType === 'pharmacy_bill') return 'medical_bill';
  if (sourceType === 'prescription') return 'prescription';
  return 'other';
}

export function MedicineScanPanel({
  isConfigured,
  defaultMemberId,
  onApplySingleToForm,
  onSaveMultipleMedicines,
  onClose,
}: MedicineScanPanelProps) {
  const usageQuery = useDocumentUsage();
  const uploadMutation = useUploadDocument();
  const usage = usageQuery.data ?? { documentCount: 0, totalBytes: 0 };

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saveToPrivateDocs, setSaveToPrivateDocs] = useState(true);
  const [uploadedDocumentId, setUploadedDocumentId] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<MedicineScanSourceType>('unknown');
  const [extractionMethod, setExtractionMethod] =
    useState<ParsedDocumentMetadata['extractionMethod']>('ocr-image');
  const [extractedText, setExtractedText] = useState('');
  const [candidates, setCandidates] = useState<EditableScannedMedicine[]>([]);
  const [verifiedConfirmed, setVerifiedConfirmed] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);

  const stopCameraStream = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setLiveCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const processScannedFile = async (file: File) => {
    setScanError(null);
    setScanStatus(null);
    setVerifiedConfirmed(false);
    setUploadedDocumentId('');

    const validationError = validateDocumentFileForUpload(
      file,
      usage.documentCount,
      usage.totalBytes
    );
    if (validationError) {
      setScanError(validationError);
      return;
    }

    setSelectedFile(file);
    setScanning(true);

    try {
      const extraction = await extractDocumentTextInBrowser(file, (statusMsg) => {
        setScanStatus(statusMsg);
      });

      const parsed = parseMedicineScanText(extraction.rawText, file.name, extraction.method);
      setSourceType(parsed.sourceType);
      setExtractionMethod(parsed.extractionMethod);
      setExtractedText(parsed.extractedText);

      const mapped: EditableScannedMedicine[] = parsed.medicines.map((item) => ({
        id: item.id,
        selected: true,
        medicineName: item.medicineName,
        strength: item.strength,
        manufacturer: item.manufacturer,
        quantityInput: item.quantity !== null ? String(item.quantity) : '',
        expiryDate: item.expiryDate,
        batchNumber: item.batchNumber,
        dosageInstructions: item.dosageInstructions,
      }));

      setCandidates(mapped);
      if (mapped.length === 0) {
        setScanStatus(
          'No structured medicine rows were confidently detected. Add a manual entry below or review the raw OCR text.'
        );
      } else {
        setScanStatus(
          `Extracted ${mapped.length} editable medicine ${mapped.length === 1 ? 'draft' : 'drafts'}. Verify all fields before saving.`
        );
      }
    } catch {
      setScanError(
        'Could not scan text from this file automatically. You can enter medicine details manually below.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleFileInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await processScannedFile(file);
  };

  const handleOpenLiveCamera = async () => {
    setScanError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      cameraFileInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setLiveCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      // Fallback gracefully to system camera capture input if permission is declined or unavailable
      cameraFileInputRef.current?.click();
    }
  };

  const handleCaptureCameraFrame = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setScanError('Camera preview is not ready yet. Try again or upload an image file.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      stopCameraStream();
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCameraStream();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (!blob) {
      setScanError('Could not capture frame from camera.');
      return;
    }

    const capturedFile = new File([blob], `medicine-scan-${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    await processScannedFile(capturedFile);
  };

  const updateCandidate = (
    id: string,
    patch: Partial<EditableScannedMedicine>
  ) => {
    setCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const addBlankCandidate = () => {
    setCandidates((prev) => [
      ...prev,
      {
        id: `manual-scan-${Date.now()}`,
        selected: true,
        medicineName: '',
        strength: '',
        manufacturer: '',
        quantityInput: '',
        expiryDate: '',
        batchNumber: '',
        dosageInstructions: '',
      },
    ]);
  };

  const ensurePrivateDocumentUploaded = async (): Promise<string> => {
    if (uploadedDocumentId) return uploadedDocumentId;
    if (!saveToPrivateDocs || !selectedFile || !isConfigured) return '';

    const summaryNames = candidates
      .filter((c) => c.selected && c.medicineName.trim())
      .map((c) => c.medicineName.trim())
      .join(', ');
    const firstMeta = candidates.find((c) => c.selected && c.medicineName.trim()) ?? candidates[0];

    const doc = await uploadMutation.mutateAsync({
      file: selectedFile,
      extractionMethod,
      existingCount: usage.documentCount,
      existingBytes: usage.totalBytes,
      values: {
        title: sanitizePlainText(firstMeta?.medicineName || selectedFile.name.replace(/\.[^/.]+$/, '')) || 'Scanned Medicine Record',
        documentType: mapSourceTypeToDocumentType(sourceType),
        memberId: defaultMemberId,
        documentDate: '',
        doctorName: '',
        medicinesText: summaryNames.slice(0, 1000),
        dosageInstructions: firstMeta?.dosageInstructions?.slice(0, 1000) ?? '',
        checkupInstructions: '',
        manufacturer: firstMeta?.manufacturer ?? '',
        batchNumber: firstMeta?.batchNumber ?? '',
        extractedText: extractedText.slice(0, 50000),
        verificationStatus: 'verified',
        reviewConfirmed: true,
      },
    });
    setUploadedDocumentId(doc.id);
    return doc.id;
  };

  const handleLoadCandidateToForm = async (candidate: EditableScannedMedicine) => {
    setScanError(null);
    let docId = uploadedDocumentId;
    if (saveToPrivateDocs && selectedFile && !docId) {
      try {
        docId = await ensurePrivateDocumentUploaded();
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Unable to save scanned document.');
        return;
      }
    }

    const parsedQty = candidate.quantityInput.trim() ? Number(candidate.quantityInput) : 0;
    onApplySingleToForm({
      medicineName: candidate.medicineName.trim(),
      strength: candidate.strength.trim(),
      manufacturer: candidate.manufacturer.trim(),
      batchNumber: candidate.batchNumber.trim(),
      currentStock: Number.isInteger(parsedQty) && parsedQty >= 0 ? parsedQty : 0,
      expiryDate: candidate.expiryDate.trim(),
      dosageInstructions: candidate.dosageInstructions.trim(),
      prescriptionId: docId,
    });
  };

  const handleSaveSelectedVerified = async () => {
    setScanError(null);
    const chosen = candidates.filter((c) => c.selected);
    if (chosen.length === 0) {
      setScanError('Select at least one medicine entry to save.');
      return;
    }

    if (!verifiedConfirmed) {
      setScanError('Please confirm that you reviewed and verified all extracted fields before saving.');
      return;
    }

    for (const item of chosen) {
      if (!item.medicineName.trim()) {
        setScanError('Every selected medicine must have a medicine name.');
        return;
      }
      if (
        item.quantityInput.trim() === '' ||
        !Number.isInteger(Number(item.quantityInput)) ||
        Number(item.quantityInput) < 0
      ) {
        setScanError(
          `Enter a valid whole-number available quantity (0 or more) for "${item.medicineName.trim()}".`
        );
        return;
      }
      if (item.expiryDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate.trim())) {
        setScanError(`Use YYYY-MM-DD expiry date format for "${item.medicineName.trim()}".`);
        return;
      }
    }

    setSavingBatch(true);
    try {
      const docId = await ensurePrivateDocumentUploaded();
      const payload: MedicineFormValues[] = chosen.map((item) => ({
        medicineName: item.medicineName.trim(),
        strength: item.strength.trim(),
        manufacturer: item.manufacturer.trim(),
        batchNumber: item.batchNumber.trim(),
        dosageInstructions: item.dosageInstructions.trim(),
        currentStock: Math.trunc(Number(item.quantityInput)),
        expiryDate: item.expiryDate.trim(),
        startDate: '',
        endDate: '',
        memberId: defaultMemberId,
        prescriptionId: docId,
        isVerified: true,
        isActive: true,
      }));

      await onSaveMultipleMedicines(payload);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to save scanned medicines.');
    } finally {
      setSavingBatch(false);
    }
  };

  return (
    <Card className="border-[var(--color-primary)]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ScanText className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
              <span>Scan Medicine Strip, Box, Prescription, or Pharmacy Bill</span>
            </CardTitle>
            <CardDescription>
              Runs private browser OCR (no external AI required) to pre-fill editable inventory
              fields. Review and correct everything before saving.
            </CardDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Close scanner">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Upload & Camera Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={uploadInputRef}
            id="med-scan-file"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            aria-label="Upload medicine image or PDF"
            className="sr-only"
            onChange={handleFileInputChange}
          />
          <input
            ref={cameraFileInputRef}
            id="med-scan-camera"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            aria-label="Capture medicine photo from camera"
            className="sr-only"
            onChange={handleFileInputChange}
          />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!isConfigured || scanning}
            onClick={() => uploadInputRef.current?.click()}
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>Upload Image / PDF</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!isConfigured || scanning}
            onClick={() => cameraFileInputRef.current?.click()}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>Camera Photo</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!isConfigured || scanning}
            onClick={handleOpenLiveCamera}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>Live Camera</span>
          </Button>

          <span className="text-xs text-[var(--color-text-secondary)]">
            Max 5 MB · PDF, JPEG, PNG, WebP ({usage.documentCount}/{APP_LIMITS.maxDocumentsPerAccount} docs used)
          </span>
        </div>

        {/* Live WebRTC Camera Capture */}
        {liveCameraOpen && (
          <div className="space-y-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-3">
            <video ref={videoRef} playsInline muted className="max-h-64 w-full rounded-xl bg-black/5 object-contain" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="primary" size="sm" onClick={handleCaptureCameraFrame}>
                Capture &amp; Scan
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={stopCameraStream}>
                Close Camera
              </Button>
            </div>
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-[var(--color-text-primary)]">
          <input
            type="checkbox"
            checked={saveToPrivateDocs}
            onChange={(e) => setSaveToPrivateDocs(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary-strong)]"
          />
          <span>
            Save scanned image/PDF to Private Documents ({usage.documentCount}/
            {APP_LIMITS.maxDocumentsPerAccount}) &amp; link to saved medicines
          </span>
        </label>

        {scanning && (
          <div className="flex items-center gap-2 text-xs text-[var(--color-primary-strong)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>{scanStatus || 'Scanning document in browser...'}</span>
          </div>
        )}

        {scanError && <Alert variant="danger">{scanError}</Alert>}
        {!scanning && scanStatus && <Alert variant="info">{scanStatus}</Alert>}

        {/* Editable Extracted Medicines */}
        {(selectedFile || candidates.length > 0) && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="mint">Source: {sourceType.replace('_', ' ')}</Badge>
                <Badge variant="neutral">
                  {candidates.length} extracted {candidates.length === 1 ? 'medicine' : 'medicines'}
                </Badge>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={addBlankCandidate}>
                + Add Empty Medicine Row
              </Button>
            </div>

            {candidates.map((item, idx) => (
              <div
                key={item.id}
                className="space-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={(e) => updateCandidate(item.id, { selected: e.target.checked })}
                      className="h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary-strong)]"
                    />
                    <span>Medicine #{idx + 1}</span>
                  </label>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleLoadCandidateToForm(item)}
                  >
                    Load into Form
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor={`scan-name-${item.id}`}>Medicine name</Label>
                    <Input
                      id={`scan-name-${item.id}`}
                      value={item.medicineName}
                      onChange={(e) => updateCandidate(item.id, { medicineName: e.target.value })}
                      placeholder="Verify medicine name"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`scan-strength-${item.id}`}>Strength</Label>
                    <Input
                      id={`scan-strength-${item.id}`}
                      value={item.strength}
                      onChange={(e) => updateCandidate(item.id, { strength: e.target.value })}
                      placeholder="e.g., 500 mg (leave blank if N/A)"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`scan-mfg-${item.id}`}>Manufacturer</Label>
                    <Input
                      id={`scan-mfg-${item.id}`}
                      value={item.manufacturer}
                      onChange={(e) => updateCandidate(item.id, { manufacturer: e.target.value })}
                      placeholder="Manufacturer (if printed)"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`scan-qty-${item.id}`}>
                      Available quantity {item.quantityInput === '' ? '(enter manually)' : ''}
                    </Label>
                    <Input
                      id={`scan-qty-${item.id}`}
                      type="number"
                      min={0}
                      step={1}
                      value={item.quantityInput}
                      onChange={(e) => updateCandidate(item.id, { quantityInput: e.target.value })}
                      placeholder="Not printed — enter qty"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`scan-exp-${item.id}`}>Expiry date (YYYY-MM-DD)</Label>
                    <Input
                      id={`scan-exp-${item.id}`}
                      type="date"
                      value={item.expiryDate}
                      onChange={(e) => updateCandidate(item.id, { expiryDate: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`scan-batch-${item.id}`}>Batch number</Label>
                    <Input
                      id={`scan-batch-${item.id}`}
                      value={item.batchNumber}
                      onChange={(e) => updateCandidate(item.id, { batchNumber: e.target.value })}
                      placeholder="Batch / Lot No."
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor={`scan-dosage-${item.id}`}>
                    Dosage instructions (only pre-filled when printed; never guessed)
                  </Label>
                  <Input
                    id={`scan-dosage-${item.id}`}
                    value={item.dosageInstructions}
                    onChange={(e) =>
                      updateCandidate(item.id, { dosageInstructions: e.target.value })
                    }
                    placeholder="Enter doctor-prescribed dosage if applicable"
                  />
                </div>
              </div>
            ))}

            {candidates.length > 0 && (
              <div className="space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
                <label className="flex items-start gap-2 text-xs text-[var(--color-text-primary)]">
                  <input
                    type="checkbox"
                    checked={verifiedConfirmed}
                    onChange={(e) => setVerifiedConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary-strong)]"
                  />
                  <span>
                    I reviewed and verified all extracted medicine names, strengths, quantities,
                    and expiry dates against the physical strip, bill, or prescription. Tablet
                    reminders will not be created automatically.
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={savingBatch || uploadMutation.isPending}
                    onClick={handleSaveSelectedVerified}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {savingBatch ? 'Saving verified items...' : 'Save Verified Medicines'}
                    </span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
