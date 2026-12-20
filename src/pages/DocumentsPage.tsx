import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Download,
  Edit3,
  ExternalLink,
  FileSearch,
  FileText,
  Loader2,
  ScanText,
  Trash2,
  Upload,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { APP_LIMITS } from '@/config/limits';
import { useActiveMember } from '@/context/useActiveMember';
import { useAuth } from '@/features/auth/useAuth';
import { extractDocumentTextInBrowser } from '@/features/documents/documentExtractor';
import { parseDocumentText } from '@/features/documents/documentParser';
import {
  DOCUMENT_CATEGORY_OPTIONS,
  documentReviewSchema,
  validateDocumentFileForUpload,
  VERIFICATION_STATUS_LABELS,
  type DocumentReviewFormValues,
  type ParsedDocumentMetadata,
} from '@/features/documents/documentSchemas';
import {
  createSignedDocumentUrl,
  readDocumentMetadata,
  type DocumentRow,
} from '@/features/documents/documentService';
import {
  useDeleteDocument,
  useDocumentList,
  useDocumentUsage,
  useUpdateDocument,
  useUploadDocument,
} from '@/features/documents/useDocumentQueries';
import { useFamilyMembers } from '@/features/family/useFamilyQueries';
import type { DocumentType } from '@/types/database';
import { formatDateLabel, formatFileSize } from '@/utils/format';

export function DocumentsPage() {
  const { isConfigured, user } = useAuth();
  const { selectedMemberId, selectedMemberLabel } = useActiveMember();

  const membersQuery = useFamilyMembers();
  const usageQuery = useDocumentUsage();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<DocumentType | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const docsQuery = useDocumentList({
    searchQuery,
    documentType: filterCategory,
    memberId: selectedMemberId,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    page,
  });

  const uploadMutation = useUploadDocument();
  const updateMutation = useUpdateDocument();
  const deleteMutation = useDeleteDocument();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [editingDoc, setEditingDoc] = useState<DocumentRow | null>(null);
  const [extractionMethod, setExtractionMethod] =
    useState<ParsedDocumentMetadata['extractionMethod']>('manual');
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [fallbackSignedLink, setFallbackSignedLink] = useState<{
    title: string;
    url: string;
  } | null>(null);

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.id, `${m.full_name} (${m.relationship})`);
    }
    return map;
  }, [members]);

  const usage = usageQuery.data ?? { documentCount: 0, totalBytes: 0 };
  const docs = docsQuery.data?.items ?? [];
  const totalCount = docsQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / APP_LIMITS.searchResultsPerPage));

  const reviewForm = useForm<DocumentReviewFormValues>({
    resolver: zodResolver(documentReviewSchema),
    defaultValues: {
      title: '',
      documentType: 'prescription',
      memberId: '',
      documentDate: '',
      doctorName: '',
      medicinesText: '',
      dosageInstructions: '',
      checkupInstructions: '',
      extractedText: '',
      verificationStatus: 'verified',
      reviewConfirmed: false,
    },
  });

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setActionError(null);
    setActionNotice(null);

    const validationError = validateDocumentFileForUpload(
      file,
      usage.documentCount,
      usage.totalBytes
    );
    if (validationError) {
      setActionError(validationError);
      return;
    }

    setEditingDoc(null);
    setSelectedFile(file);
    setFormOpen(true);

    const initialDraft = parseDocumentText('', file.name, 'manual');
    const defaultMember =
      selectedMemberId !== 'all' && selectedMemberId !== 'self' ? selectedMemberId : '';

    reviewForm.reset({
      title: initialDraft.title,
      documentType: initialDraft.documentType,
      memberId: defaultMember,
      documentDate: '',
      doctorName: '',
      medicinesText: '',
      dosageInstructions: '',
      checkupInstructions: '',
      extractedText: '',
      verificationStatus: 'pending_review',
      reviewConfirmed: false,
    });

    // Run local browser OCR / PDF text extraction automatically
    setScanning(true);
    setScanStatus('Starting local document scan...');
    try {
      const extracted = await extractDocumentTextInBrowser(file, (msg) => setScanStatus(msg));
      const parsed = parseDocumentText(extracted.rawText, file.name, extracted.method);
      setExtractionMethod(extracted.method);

      reviewForm.reset({
        title: parsed.title,
        documentType: parsed.documentType,
        memberId: defaultMember,
        documentDate: parsed.documentDate,
        doctorName: parsed.metadata.doctorName,
        medicinesText: parsed.metadata.medicinesText,
        dosageInstructions: parsed.metadata.dosageInstructions,
        checkupInstructions: parsed.metadata.checkupInstructions,
        extractedText: parsed.extractedText,
        verificationStatus: 'verified',
        reviewConfirmed: false,
      });
      setScanStatus(
        extracted.rawText.length > 0
          ? 'Local extraction finished. Please review and confirm all fields below.'
          : 'No readable text detected automatically. Please enter document details manually.'
      );
    } catch {
      setExtractionMethod('manual');
      setScanStatus(
        'Automatic browser extraction could not read this file. You can still enter metadata manually and upload.'
      );
    } finally {
      setScanning(false);
    }
  };

  const openEditDocument = (doc: DocumentRow) => {
    const meta = readDocumentMetadata(doc.metadata);
    setSelectedFile(null);
    setEditingDoc(doc);
    setExtractionMethod(meta.extractionMethod);
    setScanStatus(null);
    setActionError(null);
    setActionNotice(null);
    setFormOpen(true);

    reviewForm.reset({
      title: doc.title,
      documentType: doc.document_type,
      memberId: doc.member_id ?? '',
      documentDate: doc.document_date ?? '',
      doctorName: meta.doctorName,
      medicinesText: meta.medicinesText,
      dosageInstructions: meta.dosageInstructions,
      checkupInstructions: meta.checkupInstructions,
      extractedText: doc.extracted_text,
      verificationStatus: doc.verification_status,
      reviewConfirmed: true,
    });
  };

  const handleSaveDocument = reviewForm.handleSubmit(async (values) => {
    setActionError(null);
    setActionNotice(null);
    try {
      if (editingDoc) {
        await updateMutation.mutateAsync({
          documentId: editingDoc.id,
          values,
          extractionMethod,
        });
        setActionNotice(`Updated metadata for "${values.title.trim()}".`);
      } else {
        if (!selectedFile) {
          setActionError('Please choose a PDF or image file to upload.');
          return;
        }
        await uploadMutation.mutateAsync({
          file: selectedFile,
          values,
          extractionMethod,
          existingCount: usage.documentCount,
          existingBytes: usage.totalBytes,
        });
        setActionNotice(`Saved "${values.title.trim()}" to private document storage.`);
      }

      setFormOpen(false);
      setSelectedFile(null);
      setEditingDoc(null);
      setScanStatus(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save document.');
    }
  });

  const handleOpenDocument = async (doc: DocumentRow) => {
    if (!user?.id) return;
    setActionError(null);
    setFallbackSignedLink(null);
    setOpeningDocId(doc.id);
    try {
      const signedUrl = await createSignedDocumentUrl(user.id, doc, 60);
      const opened = window.open(signedUrl, '_blank', 'noopener,noreferrer');
      if (!opened) {
        setFallbackSignedLink({ title: doc.title, url: signedUrl });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to open document.');
    } finally {
      setOpeningDocId(null);
    }
  };

  const handleDownloadDocument = async (doc: DocumentRow) => {
    if (!user?.id) return;
    setActionError(null);
    setFallbackSignedLink(null);
    setDownloadingDocId(doc.id);
    try {
      const signedUrl = await createSignedDocumentUrl(user.id, doc, 60, { download: true });
      const link = document.createElement('a');
      link.href = signedUrl;
      link.rel = 'noopener noreferrer';
      link.download = doc.storage_path.split('/').pop() ?? `${doc.title}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to download document.');
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleDeleteDocument = async (doc: DocumentRow) => {
    setActionError(null);
    setActionNotice(null);
    try {
      await deleteMutation.mutateAsync(doc);
      setConfirmDeleteId(null);
      setActionNotice(`Deleted "${doc.title}".`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete document.');
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Documents' }]} />

      <PageHeader
        title="Document Scanner & Organizer"
        description="Scan prescriptions, lab reports, vaccination cards, and medical bills locally in your browser, review extracted text, and store files privately."
        badgeText={`${usage.documentCount} / ${APP_LIMITS.maxDocumentsPerAccount} docs · ${formatFileSize(usage.totalBytes)} / ${formatFileSize(APP_LIMITS.maxTotalStorageBytes)}`}
      />

      {!isConfigured && (
        <Alert variant="warning">
          Supabase public keys are not configured in <code>.env.local</code>. Local OCR preview
          works, while private cloud upload and document search require Supabase configuration.
        </Alert>
      )}

      {usageQuery.isError && (
        <Alert variant="danger">
          {usageQuery.error instanceof Error
            ? usageQuery.error.message
            : 'Unable to verify remote document storage state.'}
        </Alert>
      )}

      {actionError && <Alert variant="danger">{actionError}</Alert>}
      {actionNotice && <Alert variant="success">{actionNotice}</Alert>}

      {fallbackSignedLink && (
        <Alert variant="info">
          <div>
            <p className="font-medium">
              Pop-up blocked for &ldquo;{fallbackSignedLink.title}&rdquo;. Use this 60-second
              temporary link:
            </p>
            <a
              href={fallbackSignedLink.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 font-medium text-[var(--color-primary-strong)] underline"
            >
              <span>Open Private Document</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </Alert>
      )}

      {/* Upload & Browser Scanner Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ScanText className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
            <span>Scan &amp; Upload Medical Document</span>
          </CardTitle>
          <CardDescription>
            Supports PDF, JPEG, PNG, and WebP up to{' '}
            {formatFileSize(APP_LIMITS.maxFileSizeBytes)}. OCR runs directly in your browser before
            upload.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-background)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <Label htmlFor="document-file-input" className="text-sm font-medium">
                Select a prescription, report, bill, or card
              </Label>
              <p className="text-xs text-[var(--color-text-secondary)]">
                {selectedFile
                  ? `Selected: ${selectedFile.name} (${formatFileSize(selectedFile.size)})`
                  : 'No file selected yet.'}
              </p>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--color-primary-strong)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-primary-hover)]">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Choose File to Scan</span>
              <input
                id="document-file-input"
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={handleFileChange}
              />
            </label>
          </div>

          {scanStatus && (
            <Alert variant="info">
              <div className="flex items-center gap-2">
                {scanning && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
                <span>{scanStatus}</span>
              </div>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Mandatory Human Review & Confirmation Form */}
      {formOpen && (
        <Card className="border-[var(--color-primary)]">
          <CardHeader>
            <CardTitle className="text-base">
              {editingDoc ? `Edit Document: ${editingDoc.title}` : 'Review & Confirm Extracted Details'}
            </CardTitle>
            <CardDescription>
              Never treat OCR output as automatically verified. Review and correct every field
              before saving.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveDocument} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="doc-title">Document title</Label>
                  <Input
                    id="doc-title"
                    placeholder="e.g., Dr. Rao Cardiology Prescription"
                    hasError={Boolean(reviewForm.formState.errors.title)}
                    {...reviewForm.register('title')}
                  />
                  {reviewForm.formState.errors.title && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {reviewForm.formState.errors.title.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="doc-category">Document category</Label>
                  <Select
                    id="doc-category"
                    hasError={Boolean(reviewForm.formState.errors.documentType)}
                    {...reviewForm.register('documentType')}
                  >
                    {DOCUMENT_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="doc-member">Family member (optional)</Label>
                  <Select id="doc-member" {...reviewForm.register('memberId')}>
                    <option value="">Account-wide / Unassigned</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.full_name} ({member.relationship})
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="doc-date">Document date (optional)</Label>
                  <Input
                    id="doc-date"
                    type="date"
                    hasError={Boolean(reviewForm.formState.errors.documentDate)}
                    {...reviewForm.register('documentDate')}
                  />
                  {reviewForm.formState.errors.documentDate && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {reviewForm.formState.errors.documentDate.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="doc-doctor">Doctor / clinic name (optional)</Label>
                  <Input
                    id="doc-doctor"
                    placeholder="e.g., Dr. A. Nair"
                    {...reviewForm.register('doctorName')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="doc-verification">Verification status</Label>
                  <Select id="doc-verification" {...reviewForm.register('verificationStatus')}>
                    <option value="verified">User Verified</option>
                    <option value="pending_review">Pending Review</option>
                    <option value="rejected">Needs Correction</option>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="doc-medicines">Extracted medicine names (optional)</Label>
                  <Textarea
                    id="doc-medicines"
                    placeholder="Review detected medicines before using in inventory..."
                    {...reviewForm.register('medicinesText')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="doc-dosage">Prescribed dosage instructions (optional)</Label>
                  <Textarea
                    id="doc-dosage"
                    placeholder="e.g., 1 tablet once daily after breakfast"
                    {...reviewForm.register('dosageInstructions')}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="doc-checkup">Checkup / follow-up instructions (optional)</Label>
                <Input
                  id="doc-checkup"
                  placeholder="e.g., Repeat fasting blood test after 4 weeks"
                  {...reviewForm.register('checkupInstructions')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="doc-extracted-text">
                  Extracted searchable text (indexed by PostgreSQL Full-Text Search)
                </Label>
                <Textarea
                  id="doc-extracted-text"
                  className="min-h-[120px]"
                  placeholder="OCR / PDF text appears here for review..."
                  {...reviewForm.register('extractedText')}
                />
              </div>

              <div className="space-y-1">
                <label className="flex items-start gap-2.5 text-sm text-[var(--color-text-primary)]">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary-strong)]"
                    {...reviewForm.register('reviewConfirmed')}
                  />
                  <span>
                    I have reviewed the extracted information and confirm it is accurate enough to
                    store in my private documents.
                  </span>
                </label>
                {reviewForm.formState.errors.reviewConfirmed && (
                  <p className="text-xs text-[var(--color-danger)]">
                    {reviewForm.formState.errors.reviewConfirmed.message}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={
                    !isConfigured ||
                    scanning ||
                    uploadMutation.isPending ||
                    updateMutation.isPending
                  }
                >
                  {uploadMutation.isPending || updateMutation.isPending
                    ? 'Saving...'
                    : editingDoc
                      ? 'Save Metadata Changes'
                      : 'Confirm & Save Document'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFormOpen(false);
                    setSelectedFile(null);
                    setEditingDoc(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Search & Filter Organizer */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSearch className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
                <span>Stored Documents</span>
              </CardTitle>
              <CardDescription>
                PostgreSQL Full-Text Search filtered by {selectedMemberLabel}.
              </CardDescription>
            </div>
            <Badge variant="neutral">{totalCount} matching</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="doc-search">Search text or title</Label>
              <Input
                id="doc-search"
                placeholder="Search prescriptions, doctor, medicine..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="doc-filter-category">Category</Label>
              <Select
                id="doc-filter-category"
                value={filterCategory}
                onChange={(e) => {
                  setFilterCategory(e.target.value as DocumentType | 'all');
                  setPage(1);
                }}
              >
                <option value="all">All Categories</option>
                {DOCUMENT_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="doc-date-from">From date</Label>
              <Input
                id="doc-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="doc-date-to">To date</Label>
              <Input
                id="doc-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>

          {docsQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : docsQuery.isError ? (
            <Alert variant="danger">
              {docsQuery.error instanceof Error
                ? docsQuery.error.message
                : 'Unable to load documents.'}
            </Alert>
          ) : docs.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="No matching documents found"
              description="Scan and confirm a prescription, report, vaccination card, or bill above to store it privately in your account."
            />
          ) : (
            <div className="space-y-3">
              {docs.map((doc) => {
                const meta = readDocumentMetadata(doc.metadata);
                const categoryLabel =
                  DOCUMENT_CATEGORY_OPTIONS.find((c) => c.value === doc.document_type)?.label ??
                  doc.document_type;
                const memberLabel = doc.member_id ? memberNameById.get(doc.member_id) : null;

                return (
                  <div
                    key={doc.id}
                    className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-4 space-y-3"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[var(--color-text-primary)]">
                            {doc.title}
                          </h3>
                          <Badge variant="mint">{categoryLabel}</Badge>
                          <Badge
                            variant={doc.verification_status === 'verified' ? 'mint' : 'peach'}
                          >
                            {VERIFICATION_STATUS_LABELS[doc.verification_status]}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--color-text-secondary)]">
                          {memberLabel ? `${memberLabel} · ` : ''}
                          {doc.document_date ? `Date: ${formatDateLabel(doc.document_date)} · ` : ''}
                          {formatFileSize(doc.file_size)}
                          {meta.doctorName ? ` · ${meta.doctorName}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={openingDocId === doc.id}
                          onClick={() => handleOpenDocument(doc)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{openingDocId === doc.id ? 'Opening...' : 'View'}</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={downloadingDocId === doc.id}
                          onClick={() => handleDownloadDocument(doc)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{downloadingDocId === doc.id ? 'Preparing...' : 'Download'}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditDocument(doc)}
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Button>
                        {confirmDeleteId === doc.id ? (
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={deleteMutation.isPending}
                              onClick={() => handleDeleteDocument(doc)}
                            >
                              Confirm Delete
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteId(doc.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--color-danger)]" aria-hidden="true" />
                            <span className="text-[var(--color-danger)]">Delete</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    {(meta.medicinesText || meta.dosageInstructions || meta.checkupInstructions) && (
                      <div className="grid gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-xs text-[var(--color-text-secondary)] sm:grid-cols-3">
                        {meta.medicinesText && (
                          <div>
                            <p className="font-semibold text-[var(--color-text-primary)]">Medicines</p>
                            <p className="mt-0.5 whitespace-pre-line">{meta.medicinesText}</p>
                          </div>
                        )}
                        {meta.dosageInstructions && (
                          <div>
                            <p className="font-semibold text-[var(--color-text-primary)]">Dosage</p>
                            <p className="mt-0.5 whitespace-pre-line">{meta.dosageInstructions}</p>
                          </div>
                        )}
                        {meta.checkupInstructions && (
                          <div>
                            <p className="font-semibold text-[var(--color-text-primary)]">Checkup</p>
                            <p className="mt-0.5 whitespace-pre-line">{meta.checkupInstructions}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-[var(--color-text-secondary)]">
                  <span>
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
