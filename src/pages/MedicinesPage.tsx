import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Edit3, History, PackagePlus, Pill, Plus, ScanText, Trash2 } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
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
import { useActiveMember } from '@/context/useActiveMember';
import { useAuth } from '@/features/auth/useAuth';
import { useDocumentSummaries } from '@/features/documents/useDocumentQueries';
import { useFamilyMembers } from '@/features/family/useFamilyQueries';
import { MedicineScanPanel } from '@/features/medicines/MedicineScanPanel';
import {
  medicineFormSchema,
  refillStockSchema,
  type MedicineFormValues,
} from '@/features/medicines/medicineSchemas';
import type {
  MedicineCatalogSuggestion,
  MedicineRow,
} from '@/features/medicines/medicineService';
import {
  estimateDailyTabletsFromDosage,
  estimateRemainingSupplyDays,
  getExpiryStatus,
  getStockStatus,
} from '@/features/medicines/medicineUtils';
import {
  useConsumeTablet,
  useCreateMedicine,
  useDeleteMedicine,
  useMedicineCatalogSearch,
  useMedicineLogs,
  useMedicines,
  useRefillMedicine,
  useUpdateMedicine,
} from '@/features/medicines/useMedicineQueries';
import { sanitizePlainText } from '@/lib/validation';
import { formatDateLabel } from '@/utils/format';

type StockFilter = 'all' | 'active' | 'low_stock';

export function MedicinesPage() {
  const { isConfigured } = useAuth();
  const { selectedMemberId, selectedMemberLabel } = useActiveMember();

  const membersQuery = useFamilyMembers();
  const docsQuery = useDocumentSummaries('prescription');
  const medicinesQuery = useMedicines(selectedMemberId);
  const logsQuery = useMedicineLogs(20);

  const createMutation = useCreateMedicine();
  const updateMutation = useUpdateMedicine();
  const deleteMutation = useDeleteMedicine();
  const consumeMutation = useConsumeTablet();
  const refillMutation = useRefillMedicine();

  const [searchText, setSearchText] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [showForm, setShowForm] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState<MedicineRow | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [refillTargetId, setRefillTargetId] = useState<string | null>(null);
  const [refillQtyInput, setRefillQtyInput] = useState('10');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [catalogDropdownOpen, setCatalogDropdownOpen] = useState(false);

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const prescriptions = useMemo(() => docsQuery.data ?? [], [docsQuery.data]);
  const medicines = useMemo(() => medicinesQuery.data ?? [], [medicinesQuery.data]);
  const logs = useMemo(() => logsQuery.data ?? [], [logsQuery.data]);

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.id, `${m.full_name} (${m.relationship})`);
    }
    return map;
  }, [members]);

  const prescriptionTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of prescriptions) {
      map.set(d.id, d.title);
    }
    return map;
  }, [prescriptions]);

  const medicineNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const med of medicines) {
      map.set(med.id, med.strength ? `${med.medicine_name} (${med.strength})` : med.medicine_name);
    }
    return map;
  }, [medicines]);

  const filteredMedicines = useMemo(() => {
    const query = sanitizePlainText(searchText).toLowerCase();
    return medicines.filter((med) => {
      if (stockFilter === 'active' && !med.is_active) return false;
      if (stockFilter === 'low_stock' && getStockStatus(med.current_stock) === 'in_stock') {
        return false;
      }
      if (query && !med.medicine_name.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });
  }, [medicines, searchText, stockFilter]);

  const form = useForm<MedicineFormValues>({
    resolver: zodResolver(medicineFormSchema),
    defaultValues: {
      medicineName: '',
      strength: '',
      dosageInstructions: '',
      currentStock: 0,
      expiryDate: '',
      startDate: '',
      endDate: '',
      memberId: '',
      prescriptionId: '',
      isVerified: false,
      isActive: true,
    },
  });

  const watchedMedicineName = useWatch({
    control: form.control,
    name: 'medicineName',
  });
  const catalogQuery = useMedicineCatalogSearch(
    showForm && catalogDropdownOpen ? (watchedMedicineName ?? '') : ''
  );
  const catalogSuggestions = useMemo(() => catalogQuery.data ?? [], [catalogQuery.data]);

  const handleSelectCatalogSuggestion = (item: MedicineCatalogSuggestion) => {
    form.setValue('medicineName', item.medicine_name, { shouldDirty: true, shouldValidate: true });
    if (item.strength && !form.getValues('strength').trim()) {
      form.setValue('strength', item.strength, { shouldDirty: true, shouldValidate: true });
    }
    if (item.manufacturer_name && !(form.getValues('manufacturer') ?? '').trim()) {
      form.setValue('manufacturer', item.manufacturer_name, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
    setCatalogDropdownOpen(false);
  };

  const handleApplyScannedMedicineToForm = (draft: {
    medicineName: string;
    strength: string;
    manufacturer: string;
    batchNumber: string;
    currentStock: number;
    expiryDate: string;
    dosageInstructions: string;
    prescriptionId: string;
  }) => {
    const defaultMember =
      selectedMemberId !== 'all' && selectedMemberId !== 'self' ? selectedMemberId : '';
    setEditingMedicine(null);
    setActionError(null);
    setActionNotice(
      'OCR fields loaded into the form below. Review and verify before saving to inventory.'
    );
    setCatalogDropdownOpen(false);
    form.reset({
      medicineName: draft.medicineName,
      strength: draft.strength,
      manufacturer: draft.manufacturer,
      batchNumber: draft.batchNumber,
      dosageInstructions: draft.dosageInstructions,
      currentStock: draft.currentStock,
      expiryDate: draft.expiryDate,
      startDate: '',
      endDate: '',
      memberId: defaultMember,
      prescriptionId: draft.prescriptionId,
      isVerified: false,
      isActive: true,
    });
    setShowScanner(false);
    setShowForm(true);
  };

  const handleSaveMultipleScanned = async (items: MedicineFormValues[]) => {
    setActionError(null);
    setActionNotice(null);
    let savedCount = 0;
    for (const item of items) {
      await createMutation.mutateAsync(item);
      savedCount += 1;
    }
    setShowScanner(false);
    setActionNotice(
      `Saved ${savedCount} verified ${savedCount === 1 ? 'medicine' : 'medicines'} to inventory.`
    );
  };

  const openAddForm = () => {
    const defaultMember =
      selectedMemberId !== 'all' && selectedMemberId !== 'self' ? selectedMemberId : '';
    setEditingMedicine(null);
    setActionError(null);
    setActionNotice(null);
    setCatalogDropdownOpen(true);
    form.reset({
      medicineName: '',
      strength: '',
      manufacturer: '',
      batchNumber: '',
      dosageInstructions: '',
      currentStock: 10,
      expiryDate: '',
      startDate: '',
      endDate: '',
      memberId: defaultMember,
      prescriptionId: '',
      isVerified: false,
      isActive: true,
    });
    setShowForm(true);
  };

  const openEditForm = (med: MedicineRow) => {
    setEditingMedicine(med);
    setActionError(null);
    setActionNotice(null);
    setCatalogDropdownOpen(false);
    form.reset({
      medicineName: med.medicine_name,
      strength: med.strength ?? '',
      manufacturer: '',
      batchNumber: '',
      dosageInstructions: med.dosage_instructions ?? '',
      currentStock: med.current_stock,
      expiryDate: med.expiry_date ?? '',
      startDate: med.start_date ?? '',
      endDate: med.end_date ?? '',
      memberId: med.member_id ?? '',
      prescriptionId: med.prescription_id ?? '',
      isVerified: med.is_verified,
      isActive: med.is_active,
    });
    setShowForm(true);
  };

  const handleSaveMedicine = form.handleSubmit(async (values) => {
    setActionError(null);
    setActionNotice(null);
    try {
      if (editingMedicine) {
        await updateMutation.mutateAsync({ medicineId: editingMedicine.id, values });
        setActionNotice(`Updated "${values.medicineName.trim()}".`);
      } else {
        await createMutation.mutateAsync(values);
        setActionNotice(`Added "${values.medicineName.trim()}" to medicine inventory.`);
      }
      setShowForm(false);
      setEditingMedicine(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save medicine.');
    }
  });

  const handleTakeTablet = async (med: MedicineRow) => {
    setActionError(null);
    setActionNotice(null);
    try {
      await consumeMutation.mutateAsync({
        medicineId: med.id,
        tabletsTaken: 1,
        status: 'taken',
      });
      setActionNotice(`Recorded 1 tablet taken for ${med.medicine_name}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record tablet intake.');
    }
  };

  const handleRefillSubmit = async (med: MedicineRow) => {
    setActionError(null);
    setActionNotice(null);

    const parsed = refillStockSchema.safeParse({ addedQuantity: Number(refillQtyInput) });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message ?? 'Enter a valid refill quantity.');
      return;
    }

    try {
      await refillMutation.mutateAsync({
        medicineId: med.id,
        addedQuantity: parsed.data.addedQuantity,
      });
      setRefillTargetId(null);
      setActionNotice(
        `Added ${parsed.data.addedQuantity} tablets to ${med.medicine_name}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to refill medicine stock.');
    }
  };

  const handleDelete = async (med: MedicineRow) => {
    setActionError(null);
    setActionNotice(null);
    try {
      await deleteMutation.mutateAsync(med.id);
      setConfirmDeleteId(null);
      setActionNotice(`Removed "${med.medicine_name}" from inventory.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to remove medicine.');
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Medicines' }]} />

      <PageHeader
        title="Medicine Inventory"
        description="Track prescribed tablets, stock levels, expiry dates, and confirmed consumption history."
        badgeText={`Filter: ${selectedMemberLabel}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!isConfigured}
              onClick={() => {
                setActionError(null);
                setActionNotice(null);
                setShowScanner((prev) => !prev);
              }}
            >
              <ScanText className="h-4 w-4" aria-hidden="true" />
              <span>Scan Medicine / Rx</span>
            </Button>
            <Button variant="primary" size="sm" disabled={!isConfigured} onClick={openAddForm}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Medicine</span>
            </Button>
          </div>
        }
      />

      {!isConfigured && (
        <Alert variant="warning">
          Supabase public keys are not configured in <code>.env.local</code>. Connect your project
          to track medicine stock and consumption atomically.
        </Alert>
      )}

      <Alert variant="info">
        Low-stock and expiry statuses are shown here for visibility and do not generate automatic
        reminders. Automatic reminders are reserved strictly for prescribed tablet schedules.
      </Alert>

      {actionError && <Alert variant="danger">{actionError}</Alert>}
      {actionNotice && <Alert variant="success">{actionNotice}</Alert>}

      {/* Scan Medicine Strip / Box / Prescription / Bill Panel */}
      {showScanner && (
        <MedicineScanPanel
          isConfigured={isConfigured}
          defaultMemberId={
            selectedMemberId !== 'all' && selectedMemberId !== 'self' ? selectedMemberId : ''
          }
          onApplySingleToForm={handleApplyScannedMedicineToForm}
          onSaveMultipleMedicines={handleSaveMultipleScanned}
          onClose={() => setShowScanner(false)}
        />
      )}

      {/* Add / Edit Medicine Form */}
      {showForm && (
        <Card className="border-[var(--color-primary)]">
          <CardHeader>
            <CardTitle className="text-base">
              {editingMedicine ? `Edit ${editingMedicine.medicine_name}` : 'Add Medicine to Inventory'}
            </CardTitle>
            <CardDescription>
              Verify dosage instructions and stock quantities directly against your doctor&apos;s
              prescription.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveMedicine} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="relative space-y-1.5">
                  <Label htmlFor="med-name">Medicine name</Label>
                  <Input
                    id="med-name"
                    placeholder="e.g., Metformin or Dolo 650"
                    autoComplete="off"
                    hasError={Boolean(form.formState.errors.medicineName)}
                    {...form.register('medicineName', {
                      onChange: () => setCatalogDropdownOpen(true),
                    })}
                  />
                  {catalogDropdownOpen && catalogSuggestions.length > 0 && (
                    <div
                      role="listbox"
                      aria-label="Medicine catalog suggestions"
                      className="z-20 max-h-56 w-full overflow-y-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-[var(--shadow-soft)]"
                    >
                      {catalogSuggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => handleSelectCatalogSuggestion(item)}
                          className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--color-secondary)]"
                        >
                          <span className="font-semibold text-[var(--color-text-primary)]">
                            {item.medicine_name}
                            {item.strength ? ` · ${item.strength}` : ''}
                            {item.dosage_form ? ` (${item.dosage_form})` : ''}
                          </span>
                          {(item.generic_name || item.salt_composition || item.manufacturer_name) && (
                            <span className="text-[var(--color-text-secondary)]">
                              {[item.salt_composition || item.generic_name, item.manufacturer_name]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                  {form.formState.errors.medicineName && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.medicineName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-strength">Strength (optional)</Label>
                  <Input
                    id="med-strength"
                    placeholder="e.g., 500 mg"
                    {...form.register('strength')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-manufacturer">Manufacturer (optional)</Label>
                  <Input
                    id="med-manufacturer"
                    placeholder="e.g., Micro Labs Ltd"
                    {...form.register('manufacturer')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-batch">Batch number (optional)</Label>
                  <Input
                    id="med-batch"
                    placeholder="e.g., DL6509A"
                    {...form.register('batchNumber')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-stock">Available tablet quantity</Label>
                  <Input
                    id="med-stock"
                    type="number"
                    min={0}
                    step={1}
                    hasError={Boolean(form.formState.errors.currentStock)}
                    {...form.register('currentStock', { valueAsNumber: true })}
                  />
                  {form.formState.errors.currentStock && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.currentStock.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-expiry">Expiry date (optional)</Label>
                  <Input id="med-expiry" type="date" {...form.register('expiryDate')} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-start">Treatment start date (optional)</Label>
                  <Input id="med-start" type="date" {...form.register('startDate')} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-end">Treatment end date (optional)</Label>
                  <Input
                    id="med-end"
                    type="date"
                    hasError={Boolean(form.formState.errors.endDate)}
                    {...form.register('endDate')}
                  />
                  {form.formState.errors.endDate && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.endDate.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-member">Family member (optional)</Label>
                  <Select id="med-member" {...form.register('memberId')}>
                    <option value="">Account-wide / Unassigned</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.full_name} ({member.relationship})
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="med-prescription">Prescription reference (optional)</Label>
                  <Select id="med-prescription" {...form.register('prescriptionId')}>
                    <option value="">None linked</option>
                    {prescriptions.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.title}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="med-dosage">Prescribed dosage instructions (optional)</Label>
                <Input
                  id="med-dosage"
                  placeholder="e.g., 1 tablet twice daily after meals"
                  {...form.register('dosageInstructions')}
                />
              </div>

              <div className="flex flex-wrap gap-6 text-sm text-[var(--color-text-primary)]">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary-strong)]"
                    {...form.register('isVerified')}
                  />
                  <span>I verified these details against a prescription</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary-strong)]"
                    {...form.register('isActive')}
                  />
                  <span>Currently active medicine</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? 'Saving...'
                    : editingMedicine
                      ? 'Save Changes'
                      : 'Add to Inventory'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowForm(false);
                    setEditingMedicine(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Inventory Filter & Cards */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Pill className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
                <span>Available Medicines</span>
              </CardTitle>
              <CardDescription>
                Recording consumption updates medicine stock atomically and prevents negative
                balances.
              </CardDescription>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                aria-label="Filter medicines by name"
                placeholder="Search medicines..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="sm:w-52"
              />
              <Select
                aria-label="Filter medicines by status"
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as StockFilter)}
                className="sm:w-44"
              >
                <option value="all">All Medicines</option>
                <option value="active">Active Only</option>
                <option value="low_stock">Low / Out of Stock</option>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {medicinesQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : medicinesQuery.isError ? (
            <Alert variant="danger">
              {medicinesQuery.error instanceof Error
                ? medicinesQuery.error.message
                : 'Unable to load medicines.'}
            </Alert>
          ) : filteredMedicines.length === 0 ? (
            <EmptyState
              icon={<Pill className="h-6 w-6" />}
              title="No medicines in this view"
              description="Add a prescribed tablet or supplement to track stock levels, expiry dates, and confirmed consumption."
              action={
                <Button variant="primary" size="sm" disabled={!isConfigured} onClick={openAddForm}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Medicine</span>
                </Button>
              }
            />
          ) : (
            filteredMedicines.map((med) => {
              const stockStatus = getStockStatus(med.current_stock);
              const expiryStatus = getExpiryStatus(med.expiry_date);
              const dailyRate = estimateDailyTabletsFromDosage(med.dosage_instructions);
              const remainingDays = estimateRemainingSupplyDays(med.current_stock, dailyRate);
              const memberLabel = med.member_id ? memberNameMap.get(med.member_id) : null;
              const rxTitle = med.prescription_id
                ? prescriptionTitleMap.get(med.prescription_id)
                : null;

              return (
                <div
                  key={med.id}
                  className="space-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[var(--color-text-primary)]">
                          {med.medicine_name}
                          {med.strength ? ` · ${med.strength}` : ''}
                        </h3>

                        <Badge
                          variant={
                            stockStatus === 'out_of_stock'
                              ? 'danger'
                              : stockStatus === 'low_stock'
                                ? 'peach'
                                : 'mint'
                          }
                        >
                          {stockStatus === 'out_of_stock'
                            ? 'Out of stock (0)'
                            : stockStatus === 'low_stock'
                              ? `Low stock (${med.current_stock} left)`
                              : `${med.current_stock} tablets`}
                        </Badge>

                        {expiryStatus === 'expired' && <Badge variant="danger">Expired</Badge>}
                        {expiryStatus === 'expiring_soon' && (
                          <Badge variant="peach">Expiring soon</Badge>
                        )}
                        {!med.is_active && <Badge variant="neutral">Inactive</Badge>}
                        {med.is_verified && <Badge variant="mint">Verified</Badge>}
                      </div>

                      <p className="text-xs text-[var(--color-text-secondary)]">
                        {med.dosage_instructions || 'No dosage instructions entered'}
                        {remainingDays !== null ? ` · Est. supply: ~${remainingDays} days` : ''}
                      </p>

                      <p className="text-xs text-[var(--color-text-secondary)]">
                        {memberLabel ? `Profile: ${memberLabel}` : 'Profile: Account-wide'}
                        {med.expiry_date ? ` · Expires: ${formatDateLabel(med.expiry_date)}` : ''}
                        {rxTitle ? ` · Rx: ${rxTitle}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={med.current_stock < 1 || consumeMutation.isPending}
                        onClick={() => handleTakeTablet(med)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Take 1 Tablet</span>
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setRefillTargetId(refillTargetId === med.id ? null : med.id);
                          setRefillQtyInput('10');
                        }}
                      >
                        <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Refill</span>
                      </Button>

                      <Button variant="ghost" size="sm" onClick={() => openEditForm(med)}>
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>

                      {confirmDeleteId === med.id ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="destructive"
                            size="sm"
                            disabled={deleteMutation.isPending}
                            onClick={() => handleDelete(med)}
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
                          onClick={() => setConfirmDeleteId(med.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--color-danger)]" aria-hidden="true" />
                          <span className="text-[var(--color-danger)]">Remove</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  {refillTargetId === med.id && (
                    <div className="flex flex-col gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 sm:flex-row sm:items-center">
                      <Label htmlFor={`refill-qty-${med.id}`} className="text-xs">
                        Add tablets:
                      </Label>
                      <Input
                        id={`refill-qty-${med.id}`}
                        type="number"
                        min={1}
                        max={1000}
                        value={refillQtyInput}
                        onChange={(e) => setRefillQtyInput(e.target.value)}
                        className="h-9 sm:w-28"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={refillMutation.isPending}
                        onClick={() => handleRefillSubmit(med)}
                      >
                        {refillMutation.isPending ? 'Updating...' : 'Confirm Refill'}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Consumption History */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
            <span>Recent Consumption History</span>
          </CardTitle>
          <CardDescription>
            Verified atomic logs of confirmed tablet intakes and skipped doses.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-[var(--color-text-secondary)]">
              No consumption events recorded yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {logs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-col gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] px-3.5 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant={log.status === 'taken' ? 'mint' : 'peach'}>
                      {log.status === 'taken' ? `Taken (${log.tablets_taken})` : 'Skipped'}
                    </Badge>
                    <span className="font-medium text-[var(--color-text-primary)]">
                      {medicineNameMap.get(log.medicine_id) ?? 'Medicine'}
                    </span>
                  </div>
                  <span className="text-xs text-[var(--color-text-secondary)]">
                    {new Date(log.recorded_at).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
