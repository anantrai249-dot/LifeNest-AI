import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CalendarCheck,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Plus,
  Trash2,
  XCircle,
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
import { useActiveMember } from '@/context/useActiveMember';
import { useAuth } from '@/features/auth/useAuth';
import {
  CHECKUP_STATUS_LABELS,
  checkupFormSchema,
  toLocalDateTimeInputValue,
  type CheckupFormValues,
} from '@/features/checkups/checkupSchemas';
import type { HealthCheckupRow } from '@/features/checkups/checkupService';
import {
  useCreateCheckup,
  useDeleteCheckup,
  useHealthCheckups,
  useUpdateCheckup,
  useUpdateCheckupStatus,
} from '@/features/checkups/useCheckupQueries';
import { createSignedDocumentUrl } from '@/features/documents/documentService';
import { useDocumentSummaries } from '@/features/documents/useDocumentQueries';
import { useFamilyMembers } from '@/features/family/useFamilyQueries';
import type { CheckupStatus } from '@/types/database';

type FilterStatus = CheckupStatus | 'all';

export function CheckupsPage() {
  const { isConfigured, user } = useAuth();
  const { selectedMemberId, selectedMemberLabel } = useActiveMember();

  const membersQuery = useFamilyMembers();
  const docsQuery = useDocumentSummaries();
  const checkupsQuery = useHealthCheckups(selectedMemberId);

  const createMutation = useCreateCheckup();
  const updateMutation = useUpdateCheckup();
  const statusMutation = useUpdateCheckupStatus();
  const deleteMutation = useDeleteCheckup();

  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingCheckup, setEditingCheckup] = useState<HealthCheckupRow | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const documents = useMemo(() => docsQuery.data ?? [], [docsQuery.data]);
  const checkups = useMemo(() => checkupsQuery.data ?? [], [checkupsQuery.data]);

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.id, `${m.full_name} (${m.relationship})`);
    }
    return map;
  }, [members]);

  const documentMap = useMemo(() => {
    const map = new Map<string, (typeof documents)[number]>();
    for (const d of documents) {
      map.set(d.id, d);
    }
    return map;
  }, [documents]);

  const filteredCheckups = useMemo(() => {
    if (statusFilter === 'all') return checkups;
    return checkups.filter((c) => c.status === statusFilter);
  }, [checkups, statusFilter]);

  const form = useForm<CheckupFormValues>({
    resolver: zodResolver(checkupFormSchema),
    defaultValues: {
      doctorName: '',
      hospitalName: '',
      checkupType: '',
      appointmentLocal: '',
      instructions: '',
      memberId: '',
      relatedDocumentId: '',
      status: 'upcoming',
    },
  });

  const openAddForm = () => {
    const defaultMember =
      selectedMemberId !== 'all' && selectedMemberId !== 'self' ? selectedMemberId : '';
    setEditingCheckup(null);
    setActionError(null);
    setActionNotice(null);
    form.reset({
      doctorName: '',
      hospitalName: '',
      checkupType: '',
      appointmentLocal: '',
      instructions: '',
      memberId: defaultMember,
      relatedDocumentId: '',
      status: 'upcoming',
    });
    setShowForm(true);
  };

  const openEditForm = (checkup: HealthCheckupRow) => {
    setEditingCheckup(checkup);
    setActionError(null);
    setActionNotice(null);
    form.reset({
      doctorName: checkup.doctor_name,
      hospitalName: checkup.hospital_name ?? '',
      checkupType: checkup.checkup_type,
      appointmentLocal: toLocalDateTimeInputValue(checkup.appointment_at),
      instructions: checkup.instructions ?? '',
      memberId: checkup.member_id ?? '',
      relatedDocumentId: checkup.related_document_id ?? '',
      status: checkup.status,
    });
    setShowForm(true);
  };

  const handleSaveCheckup = form.handleSubmit(async (values) => {
    setActionError(null);
    setActionNotice(null);
    try {
      if (editingCheckup) {
        await updateMutation.mutateAsync({ checkupId: editingCheckup.id, values });
        setActionNotice(`Updated "${values.checkupType.trim()}" appointment.`);
      } else {
        await createMutation.mutateAsync(values);
        setActionNotice(`Scheduled "${values.checkupType.trim()}" appointment.`);
      }
      setShowForm(false);
      setEditingCheckup(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save checkup appointment.');
    }
  });

  const handleStatusChange = async (checkup: HealthCheckupRow, nextStatus: CheckupStatus) => {
    setActionError(null);
    setActionNotice(null);
    try {
      await statusMutation.mutateAsync({ checkupId: checkup.id, status: nextStatus });
      setActionNotice(
        `Marked "${checkup.checkup_type}" as ${CHECKUP_STATUS_LABELS[nextStatus].toLowerCase()}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update checkup status.');
    }
  };

  const handleOpenLinkedDoc = async (docId: string) => {
    if (!user?.id) return;
    const doc = documentMap.get(docId);
    if (!doc) return;
    setActionError(null);
    try {
      const signedUrl = await createSignedDocumentUrl(user.id, doc, 60);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to open linked document.');
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Checkups' }]} />

      <PageHeader
        title="Health Checkup Scheduling"
        description="Keep upcoming doctor appointments, hospital details, recommended tests, and linked documents organized in one place."
        badgeText={`Filter: ${selectedMemberLabel}`}
        actions={
          <Button variant="primary" size="sm" disabled={!isConfigured} onClick={openAddForm}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Schedule Checkup</span>
          </Button>
        }
      />

      {!isConfigured && (
        <Alert variant="warning">
          Supabase public keys are not configured in <code>.env.local</code>. Connect your project
          to save and manage health checkup appointments.
        </Alert>
      )}

      <Alert variant="info">
        Health checkup appointments are displayed here when relevant and do not generate automatic
        push reminders.
      </Alert>

      {actionError && <Alert variant="danger">{actionError}</Alert>}
      {actionNotice && <Alert variant="success">{actionNotice}</Alert>}

      {/* Add / Edit Checkup Form */}
      {showForm && (
        <Card className="border-[var(--color-primary)]">
          <CardHeader>
            <CardTitle className="text-base">
              {editingCheckup ? 'Edit Health Checkup' : 'Schedule Health Checkup'}
            </CardTitle>
            <CardDescription>
              Record appointment details, recommended lab tests, and any related medical document.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveCheckup} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="chk-type">Checkup type</Label>
                  <Input
                    id="chk-type"
                    placeholder="e.g., Cardiology Follow-up"
                    hasError={Boolean(form.formState.errors.checkupType)}
                    {...form.register('checkupType')}
                  />
                  {form.formState.errors.checkupType && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.checkupType.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="chk-doctor">Doctor name</Label>
                  <Input
                    id="chk-doctor"
                    placeholder="e.g., Dr. A. Nair"
                    hasError={Boolean(form.formState.errors.doctorName)}
                    {...form.register('doctorName')}
                  />
                  {form.formState.errors.doctorName && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.doctorName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="chk-hospital">Hospital / clinic (optional)</Label>
                  <Input
                    id="chk-hospital"
                    placeholder="e.g., City Care Clinic"
                    {...form.register('hospitalName')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="chk-datetime">Appointment date &amp; time</Label>
                  <Input
                    id="chk-datetime"
                    type="datetime-local"
                    hasError={Boolean(form.formState.errors.appointmentLocal)}
                    {...form.register('appointmentLocal')}
                  />
                  {form.formState.errors.appointmentLocal && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.appointmentLocal.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="chk-member">Family member (optional)</Label>
                  <Select id="chk-member" {...form.register('memberId')}>
                    <option value="">Account-wide / Unassigned</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.full_name} ({member.relationship})
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="chk-document">Linked medical document (optional)</Label>
                  <Select id="chk-document" {...form.register('relatedDocumentId')}>
                    <option value="">None linked</option>
                    {documents.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.title}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="chk-instructions">
                  Recommended tests &amp; preparation notes (optional)
                </Label>
                <Textarea
                  id="chk-instructions"
                  placeholder="e.g., Fasting lipid profile and HbA1c before visit"
                  {...form.register('instructions')}
                />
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
                    : editingCheckup
                      ? 'Save Changes'
                      : 'Save Appointment'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowForm(false);
                    setEditingCheckup(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Appointments List */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarCheck className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
                <span>Appointments</span>
              </CardTitle>
              <CardDescription>
                View upcoming, completed, and cancelled checkups.
              </CardDescription>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter checkups by status">
              {(['all', 'upcoming', 'completed', 'cancelled'] as const).map((status) => (
                <Button
                  key={status}
                  variant={statusFilter === status ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => setStatusFilter(status)}
                >
                  {status === 'all' ? 'All' : CHECKUP_STATUS_LABELS[status]}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {checkupsQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : checkupsQuery.isError ? (
            <Alert variant="danger">
              {checkupsQuery.error instanceof Error
                ? checkupsQuery.error.message
                : 'Unable to load health checkups.'}
            </Alert>
          ) : filteredCheckups.length === 0 ? (
            <EmptyState
              icon={<CalendarCheck className="h-6 w-6" />}
              title="No checkup appointments found"
              description="Schedule an upcoming doctor visit, record recommended tests, and link relevant prescriptions or lab reports."
              action={
                <Button variant="primary" size="sm" disabled={!isConfigured} onClick={openAddForm}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Schedule Checkup</span>
                </Button>
              }
            />
          ) : (
            filteredCheckups.map((checkup) => {
              const memberLabel = checkup.member_id
                ? memberNameMap.get(checkup.member_id)
                : null;
              const linkedDoc = checkup.related_document_id
                ? documentMap.get(checkup.related_document_id)
                : null;

              return (
                <div
                  key={checkup.id}
                  className="space-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[var(--color-text-primary)]">
                          {checkup.checkup_type}
                        </h3>
                        <Badge
                          variant={
                            checkup.status === 'completed'
                              ? 'mint'
                              : checkup.status === 'cancelled'
                                ? 'danger'
                                : 'peach'
                          }
                        >
                          {CHECKUP_STATUS_LABELS[checkup.status]}
                        </Badge>
                      </div>

                      <p className="text-xs text-[var(--color-text-secondary)]">
                        {checkup.doctor_name}
                        {checkup.hospital_name ? ` · ${checkup.hospital_name}` : ''}
                        {' · '}
                        {new Date(checkup.appointment_at).toLocaleString()}
                      </p>

                      {memberLabel && (
                        <p className="text-xs text-[var(--color-text-secondary)]">
                          Profile: {memberLabel}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {checkup.status === 'upcoming' && (
                        <>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={statusMutation.isPending}
                            onClick={() => handleStatusChange(checkup, 'completed')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Mark Completed</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={statusMutation.isPending}
                            onClick={() => handleStatusChange(checkup, 'cancelled')}
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Cancel</span>
                          </Button>
                        </>
                      )}

                      <Button variant="ghost" size="sm" onClick={() => openEditForm(checkup)}>
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>

                      {confirmDeleteId === checkup.id ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="destructive"
                            size="sm"
                            disabled={deleteMutation.isPending}
                            onClick={() => {
                              deleteMutation.mutate(checkup.id);
                              setConfirmDeleteId(null);
                            }}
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
                          onClick={() => setConfirmDeleteId(checkup.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--color-danger)]" aria-hidden="true" />
                          <span className="text-[var(--color-danger)]">Remove</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  {(checkup.instructions || linkedDoc) && (
                    <div className="flex flex-col gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-xs text-[var(--color-text-secondary)]">
                      {checkup.instructions && (
                        <p>
                          <strong className="text-[var(--color-text-primary)]">
                            Recommended tests &amp; notes:{' '}
                          </strong>
                          {checkup.instructions}
                        </p>
                      )}
                      {linkedDoc && (
                        <div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenLinkedDoc(linkedDoc.id)}
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>View Linked Document: {linkedDoc.title}</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
