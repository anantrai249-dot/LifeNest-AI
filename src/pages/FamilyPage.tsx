import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Edit3, Plus, Trash2, UserCheck, Users } from 'lucide-react';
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
import {
  familyMemberSchema,
  formatAllergiesInput,
  personalProfileSchema,
  RELATIONSHIP_OPTIONS,
  type FamilyMemberFormValues,
  type PersonalProfileFormValues,
} from '@/features/family/familySchemas';
import { getBrowserTimezone, type FamilyMemberRow } from '@/features/family/familyService';
import {
  useCreateFamilyMember,
  useDeleteFamilyMember,
  useFamilyMembers,
  usePersonalProfile,
  useUpdateFamilyMember,
  useUpdatePersonalProfile,
} from '@/features/family/useFamilyQueries';
import { formatDateLabel } from '@/utils/format';

export function FamilyPage() {
  const { isConfigured, user } = useAuth();
  const { selectedMemberId, setSelectedMemberId } = useActiveMember();

  const profileQuery = usePersonalProfile();
  const updateProfileMutation = useUpdatePersonalProfile();

  const membersQuery = useFamilyMembers();
  const createMemberMutation = useCreateFamilyMember();
  const updateMemberMutation = useUpdateFamilyMember();
  const deleteMemberMutation = useDeleteFamilyMember();

  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [editingMember, setEditingMember] = useState<FamilyMemberRow | null>(null);
  const [showMemberForm, setShowMemberForm] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [memberNotice, setMemberNotice] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);

  const defaultProfileName =
    typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '';

  const profileForm = useForm<PersonalProfileFormValues>({
    resolver: zodResolver(personalProfileSchema),
    defaultValues: {
      fullName: defaultProfileName,
      timezone: getBrowserTimezone(),
    },
  });

  useEffect(() => {
    if (profileQuery.data) {
      profileForm.reset({
        fullName: profileQuery.data.full_name || defaultProfileName,
        timezone: profileQuery.data.timezone || getBrowserTimezone(),
      });
    }
  }, [defaultProfileName, profileForm, profileQuery.data]);

  const memberForm = useForm<FamilyMemberFormValues>({
    resolver: zodResolver(familyMemberSchema),
    defaultValues: {
      fullName: '',
      relationship: 'self',
      dateOfBirth: '',
      allergiesText: '',
      healthNotes: '',
      permissionConfirmed: false,
    },
  });

  const members = membersQuery.data ?? [];
  const limitReached = members.length >= APP_LIMITS.maxFamilyProfilesPerAccount;

  const openAddMemberForm = () => {
    setEditingMember(null);
    setMemberError(null);
    setMemberNotice(null);
    memberForm.reset({
      fullName: '',
      relationship: members.length === 0 ? 'self' : 'parent',
      dateOfBirth: '',
      allergiesText: '',
      healthNotes: '',
      permissionConfirmed: false,
    });
    setShowMemberForm(true);
  };

  const openEditMemberForm = (member: FamilyMemberRow) => {
    setEditingMember(member);
    setMemberError(null);
    setMemberNotice(null);
    memberForm.reset({
      fullName: member.full_name,
      relationship: member.relationship,
      dateOfBirth: member.date_of_birth ?? '',
      allergiesText: formatAllergiesInput(member.allergies),
      healthNotes: member.health_notes ?? '',
      permissionConfirmed: true,
    });
    setShowMemberForm(true);
  };

  const handleSaveProfile = profileForm.handleSubmit(async (values) => {
    setProfileError(null);
    setProfileNotice(null);
    try {
      await updateProfileMutation.mutateAsync(values);
      setProfileNotice('Personal profile updated.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save personal profile.');
    }
  });

  const handleSaveMember = memberForm.handleSubmit(async (values) => {
    setMemberError(null);
    setMemberNotice(null);
    try {
      if (editingMember) {
        await updateMemberMutation.mutateAsync({ memberId: editingMember.id, values });
        setMemberNotice(`Updated profile for ${values.fullName.trim()}.`);
      } else {
        const created = await createMemberMutation.mutateAsync(values);
        setMemberNotice(`Added ${created.full_name} to your family profiles.`);
      }
      setShowMemberForm(false);
      setEditingMember(null);
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : 'Unable to save family member.');
    }
  });

  const handleDeleteMember = async (member: FamilyMemberRow) => {
    setMemberError(null);
    setMemberNotice(null);
    try {
      await deleteMemberMutation.mutateAsync(member.id);
      if (selectedMemberId === member.id) {
        setSelectedMemberId('all');
      }
      setConfirmDeleteId(null);
      setMemberNotice(`Removed ${member.full_name} from family profiles.`);
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : 'Unable to remove family member.');
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Family Profiles' }]} />

      <PageHeader
        title="Personal & Family Profiles"
        description="Maintain your personal account details and organize health profiles, allergies, and dietary notes for family members."
        badgeText={`${members.length} / ${APP_LIMITS.maxFamilyProfilesPerAccount} profiles`}
        actions={
          <Button
            variant="primary"
            size="sm"
            disabled={!isConfigured || limitReached}
            onClick={openAddMemberForm}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Family Member</span>
          </Button>
        }
      />

      {!isConfigured && (
        <Alert variant="warning">
          Supabase public keys are not configured in <code>.env.local</code>. Connect your project
          to save personal and family profiles.
        </Alert>
      )}

      {/* Personal Account Profile Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Personal Account Profile</CardTitle>
          <CardDescription>
            Your display name and default time zone used for scheduled tablet reminders.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {profileError && <Alert variant="danger">{profileError}</Alert>}
          {profileNotice && <Alert variant="success">{profileNotice}</Alert>}

          {profileQuery.isLoading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <form onSubmit={handleSaveProfile} className="grid gap-4 sm:grid-cols-2" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="personal-full-name">Account holder name</Label>
                <Input
                  id="personal-full-name"
                  placeholder="Your full name"
                  disabled={!isConfigured || updateProfileMutation.isPending}
                  hasError={Boolean(profileForm.formState.errors.fullName)}
                  {...profileForm.register('fullName')}
                />
                {profileForm.formState.errors.fullName && (
                  <p className="text-xs text-[var(--color-danger)]">
                    {profileForm.formState.errors.fullName.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="personal-timezone">Time zone</Label>
                  <button
                    type="button"
                    className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
                    onClick={() => profileForm.setValue('timezone', getBrowserTimezone())}
                  >
                    Use browser timezone
                  </button>
                </div>
                <Input
                  id="personal-timezone"
                  placeholder="e.g., Asia/Kolkata"
                  disabled={!isConfigured || updateProfileMutation.isPending}
                  hasError={Boolean(profileForm.formState.errors.timezone)}
                  {...profileForm.register('timezone')}
                />
                {profileForm.formState.errors.timezone && (
                  <p className="text-xs text-[var(--color-danger)]">
                    {profileForm.formState.errors.timezone.message}
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={!isConfigured || updateProfileMutation.isPending}
                >
                  {updateProfileMutation.isPending ? 'Saving...' : 'Save Personal Profile'}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Family Member Add / Edit Form */}
      {showMemberForm && (
        <Card className="border-[var(--color-primary)]">
          <CardHeader>
            <CardTitle className="text-base">
              {editingMember ? `Edit ${editingMember.full_name}` : 'Add Family Member'}
            </CardTitle>
            <CardDescription>
              Family profiles stay strictly private inside your account and do not create separate
              login accounts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveMember} className="space-y-4" noValidate>
              {memberError && <Alert variant="danger">{memberError}</Alert>}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="member-name">Full name</Label>
                  <Input
                    id="member-name"
                    placeholder="e.g., Meera Sharma"
                    hasError={Boolean(memberForm.formState.errors.fullName)}
                    {...memberForm.register('fullName')}
                  />
                  {memberForm.formState.errors.fullName && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {memberForm.formState.errors.fullName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="member-relationship">Relationship</Label>
                  <Select
                    id="member-relationship"
                    hasError={Boolean(memberForm.formState.errors.relationship)}
                    {...memberForm.register('relationship')}
                  >
                    {RELATIONSHIP_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                  {memberForm.formState.errors.relationship && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {memberForm.formState.errors.relationship.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="member-dob">Date of birth (optional)</Label>
                  <Input
                    id="member-dob"
                    type="date"
                    hasError={Boolean(memberForm.formState.errors.dateOfBirth)}
                    {...memberForm.register('dateOfBirth')}
                  />
                  {memberForm.formState.errors.dateOfBirth && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {memberForm.formState.errors.dateOfBirth.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="member-allergies">Allergies (comma-separated, optional)</Label>
                  <Input
                    id="member-allergies"
                    placeholder="e.g., Peanuts, Penicillin"
                    hasError={Boolean(memberForm.formState.errors.allergiesText)}
                    {...memberForm.register('allergiesText')}
                  />
                  {memberForm.formState.errors.allergiesText && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {memberForm.formState.errors.allergiesText.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="member-notes">
                  Dietary restrictions &amp; care notes (optional)
                </Label>
                <Textarea
                  id="member-notes"
                  placeholder="Record relevant dietary restrictions or doctor notes..."
                  hasError={Boolean(memberForm.formState.errors.healthNotes)}
                  {...memberForm.register('healthNotes')}
                />
                {memberForm.formState.errors.healthNotes && (
                  <p className="text-xs text-[var(--color-danger)]">
                    {memberForm.formState.errors.healthNotes.message}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="flex items-start gap-2.5 text-sm text-[var(--color-text-primary)]">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary-strong)]"
                    {...memberForm.register('permissionConfirmed')}
                  />
                  <span>
                    I confirm I have appropriate permission to store and manage this person&apos;s
                    health and medication information.
                  </span>
                </label>
                {memberForm.formState.errors.permissionConfirmed && (
                  <p className="text-xs text-[var(--color-danger)]">
                    {memberForm.formState.errors.permissionConfirmed.message}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={createMemberMutation.isPending || updateMemberMutation.isPending}
                >
                  {createMemberMutation.isPending || updateMemberMutation.isPending
                    ? 'Saving...'
                    : editingMember
                      ? 'Save Changes'
                      : 'Add Profile'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowMemberForm(false);
                    setEditingMember(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Family Members List */}
      <section aria-label="Saved family profiles" className="space-y-4">
        {memberNotice && <Alert variant="success">{memberNotice}</Alert>}
        {!showMemberForm && memberError && <Alert variant="danger">{memberError}</Alert>}
        {limitReached && (
          <Alert variant="info">
            Maximum prototype limit of {APP_LIMITS.maxFamilyProfilesPerAccount} family profiles
            reached. Remove an unused profile to add another.
          </Alert>
        )}

        {membersQuery.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        ) : membersQuery.isError ? (
          <Alert variant="danger">
            {membersQuery.error instanceof Error
              ? membersQuery.error.message
              : 'Unable to load family profiles.'}
          </Alert>
        ) : members.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No family profiles added yet"
            description="Create profiles for yourself and family members to filter documents, medicines, checkups, and dietary preferences by person."
            action={
              <Button
                variant="primary"
                size="sm"
                disabled={!isConfigured}
                onClick={openAddMemberForm}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add First Profile</span>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {members.map((member) => {
              const isActive = selectedMemberId === member.id;
              return (
                <Card
                  key={member.id}
                  className={isActive ? 'border-[var(--color-primary-strong)]' : undefined}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{member.full_name}</CardTitle>
                        <CardDescription className="capitalize">
                          {member.relationship}
                          {member.date_of_birth
                            ? ` · DOB ${formatDateLabel(member.date_of_birth)}`
                            : ''}
                        </CardDescription>
                      </div>
                      <Badge variant={isActive ? 'mint' : 'neutral'}>
                        {isActive ? 'Active Filter' : member.relationship}
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    {member.allergies.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {member.allergies.map((allergy) => (
                          <Badge key={allergy} variant="peach">
                            Allergy: {allergy}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {member.health_notes && (
                      <p className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-2.5 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                        {member.health_notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        variant={isActive ? 'secondary' : 'outline'}
                        size="sm"
                        onClick={() => setSelectedMemberId(isActive ? 'all' : member.id)}
                      >
                        {isActive ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Active (Show All)</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Select Profile</span>
                          </>
                        )}
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditMemberForm(member)}
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>

                      {confirmDeleteId === member.id ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="destructive"
                            size="sm"
                            disabled={deleteMemberMutation.isPending}
                            onClick={() => handleDeleteMember(member)}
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
                          onClick={() => setConfirmDeleteId(member.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--color-danger)]" aria-hidden="true" />
                          <span className="text-[var(--color-danger)]">Remove</span>
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
