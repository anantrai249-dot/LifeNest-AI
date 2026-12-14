import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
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
import { APP_CONFIG } from '@/config/appConfig';
import { APP_LIMITS } from '@/config/limits';
import { useActiveMember } from '@/context/useActiveMember';
import { useAuth } from '@/features/auth/useAuth';
import { getBrowserTimezone } from '@/features/family/familyService';
import { useConsumeTablet, useMedicineLogs, useMedicines } from '@/features/medicines/useMedicineQueries';
import {
  disableBrowserPushNotifications,
  enableBrowserPushNotifications,
  getPushSupportStatus,
} from '@/features/reminders/pushClient';
import { reminderFormSchema, type ReminderFormValues } from '@/features/reminders/reminderSchemas';
import {
  computeTodaySlotIso,
  formatRepeatDays,
  WEEKDAY_OPTIONS,
} from '@/features/reminders/reminderScheduleUtils';
import type { TabletReminderRow } from '@/features/reminders/reminderService';
import {
  useCreateReminder,
  useDeleteReminder,
  usePushSubscriptions,
  useToggleReminderActive,
  useUpdateReminder,
  useTabletReminders,
} from '@/features/reminders/useReminderQueries';
import { cn } from '@/lib/utils';
import { formatDateLabel } from '@/utils/format';

export function RemindersPage() {
  const { isConfigured, user } = useAuth();
  const { selectedMemberId, selectedMemberLabel } = useActiveMember();
  const queryClient = useQueryClient();

  const medicinesQuery = useMedicines('all');
  const remindersQuery = useTabletReminders();
  const logsQuery = useMedicineLogs(50);
  const subsQuery = usePushSubscriptions();

  const createMutation = useCreateReminder();
  const updateMutation = useUpdateReminder();
  const toggleMutation = useToggleReminderActive();
  const deleteMutation = useDeleteReminder();
  const consumeMutation = useConsumeTablet();

  const [showForm, setShowForm] = useState(false);
  const [editingReminder, setEditingReminder] = useState<TabletReminderRow | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const pushStatus = getPushSupportStatus();
  const medicines = useMemo(() => medicinesQuery.data ?? [], [medicinesQuery.data]);
  const reminders = useMemo(() => remindersQuery.data ?? [], [remindersQuery.data]);
  const logs = useMemo(() => logsQuery.data ?? [], [logsQuery.data]);
  const activeSubs = subsQuery.data ?? [];

  const medicineMap = useMemo(() => {
    const map = new Map<string, (typeof medicines)[number]>();
    for (const m of medicines) {
      map.set(m.id, m);
    }
    return map;
  }, [medicines]);

  const filteredReminders = useMemo(() => {
    if (selectedMemberId === 'all' || selectedMemberId === 'self') {
      return reminders;
    }
    return reminders.filter((r) => {
      const med = medicineMap.get(r.medicine_id);
      return med?.member_id === selectedMemberId;
    });
  }, [medicineMap, reminders, selectedMemberId]);

  const activeCount = useMemo(
    () => reminders.filter((r) => r.is_active).length,
    [reminders]
  );
  const activeLimitReached = activeCount >= APP_LIMITS.maxActiveTabletSchedulesPerAccount;

  const slotLogMap = useMemo(() => {
    const map = new Map<string, (typeof logs)[number]>();
    for (const log of logs) {
      if (log.reminder_id && log.scheduled_at) {
        map.set(`${log.reminder_id}::${new Date(log.scheduled_at).toISOString()}`, log);
      }
    }
    return map;
  }, [logs]);

  const todayScheduleItems = useMemo(() => {
    const now = new Date();
    return filteredReminders
      .map((reminder) => {
        const slotIso = computeTodaySlotIso(reminder, now);
        if (!slotIso) return null;
        const med = medicineMap.get(reminder.medicine_id);
        const existingLog = slotLogMap.get(`${reminder.id}::${slotIso}`) ?? null;
        return { reminder, slotIso, med, existingLog };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [filteredReminders, medicineMap, slotLogMap]);

  const todayIso = new Date().toISOString().slice(0, 10);

  const form = useForm<ReminderFormValues>({
    resolver: zodResolver(reminderFormSchema),
    defaultValues: {
      medicineId: '',
      tabletsPerDose: 1,
      scheduledTime: '08:30',
      timezone: getBrowserTimezone(),
      repeatDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: todayIso,
      endDate: '',
      isActive: true,
    },
  });

  const openAddForm = () => {
    setEditingReminder(null);
    setActionError(null);
    setActionNotice(null);
    form.reset({
      medicineId: medicines[0]?.id ?? '',
      tabletsPerDose: 1,
      scheduledTime: '08:30',
      timezone: getBrowserTimezone(),
      repeatDays: [0, 1, 2, 3, 4, 5, 6],
      startDate: todayIso,
      endDate: '',
      isActive: true,
    });
    setShowForm(true);
  };

  const openEditForm = (reminder: TabletReminderRow) => {
    setEditingReminder(reminder);
    setActionError(null);
    setActionNotice(null);
    form.reset({
      medicineId: reminder.medicine_id,
      tabletsPerDose: reminder.tablets_per_dose,
      scheduledTime: reminder.scheduled_time.slice(0, 5),
      timezone: reminder.timezone,
      repeatDays: [...reminder.repeat_days],
      startDate: reminder.start_date,
      endDate: reminder.end_date ?? '',
      isActive: reminder.is_active,
    });
    setShowForm(true);
  };

  const handleSaveReminder = form.handleSubmit(async (values) => {
    setActionError(null);
    setActionNotice(null);
    try {
      if (editingReminder) {
        await updateMutation.mutateAsync({ reminderId: editingReminder.id, values });
        setActionNotice('Tablet reminder schedule updated.');
      } else {
        await createMutation.mutateAsync(values);
        setActionNotice('Prescribed tablet reminder created.');
      }
      setShowForm(false);
      setEditingReminder(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save tablet reminder.');
    }
  });

  const handleLogDose = async (
    reminder: TabletReminderRow,
    slotIso: string,
    status: 'taken' | 'skipped'
  ) => {
    setActionError(null);
    setActionNotice(null);
    try {
      await consumeMutation.mutateAsync({
        medicineId: reminder.medicine_id,
        reminderId: reminder.id,
        scheduledAt: slotIso,
        tabletsTaken: status === 'taken' ? reminder.tablets_per_dose : 0,
        status,
      });
      const medName = medicineMap.get(reminder.medicine_id)?.medicine_name ?? 'tablet';
      setActionNotice(
        status === 'taken'
          ? `Marked ${reminder.tablets_per_dose} tablet(s) of ${medName} as taken.`
          : `Marked ${medName} dose as skipped.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record dose status.');
    }
  };

  const handleEnablePush = async () => {
    if (!user?.id) return;
    setActionError(null);
    setActionNotice(null);
    setPushBusy(true);
    try {
      await enableBrowserPushNotifications(user.id);
      await queryClient.invalidateQueries({ queryKey: ['push-subscriptions', user.id] });
      setActionNotice('Browser tablet reminders enabled for this device.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to enable browser reminders.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    if (!user?.id) return;
    setActionError(null);
    setActionNotice(null);
    setPushBusy(true);
    try {
      await disableBrowserPushNotifications(user.id);
      await queryClient.invalidateQueries({ queryKey: ['push-subscriptions', user.id] });
      setActionNotice('Browser tablet reminders disabled on this device.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to disable browser reminders.');
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Reminders' }]} />

      <PageHeader
        title="Prescribed Tablet Reminders"
        description="Configure schedules exclusively for prescribed tablets, log doses as taken or skipped, and manage browser Web Push permissions."
        badgeText={`${activeCount} / ${APP_LIMITS.maxActiveTabletSchedulesPerAccount} active · ${selectedMemberLabel}`}
        actions={
          <Button
            variant="primary"
            size="sm"
            disabled={!isConfigured || medicines.length === 0 || activeLimitReached}
            onClick={openAddForm}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Schedule</span>
          </Button>
        }
      />

      {!isConfigured && (
        <Alert variant="warning">
          Supabase public keys are not configured in <code>.env.local</code>. Connect your project
          to create tablet reminders and register push subscriptions.
        </Alert>
      )}

      <Alert variant="info">{APP_CONFIG.notificationDisclaimer}</Alert>

      {actionError && <Alert variant="danger">{actionError}</Alert>}
      {actionNotice && <Alert variant="success">{actionNotice}</Alert>}

      {/* Browser Push & VAPID Permission Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <BellRing className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
                <span>Browser Web Push Notifications (VAPID)</span>
              </CardTitle>
              <CardDescription>
                Notifications contain only a generic tablet reminder prompt and never expose medicine
                names on lock screens.
              </CardDescription>
            </div>
            <Badge variant={activeSubs.length > 0 ? 'mint' : 'neutral'}>
              {activeSubs.length > 0
                ? `${activeSubs.length} active device(s)`
                : pushStatus.supported
                  ? `Permission: ${pushStatus.permission}`
                  : 'Unsupported browser'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={
              !isConfigured || !pushStatus.supported || !pushStatus.vapidConfigured || pushBusy
            }
            onClick={handleEnablePush}
          >
            <BellRing className="h-4 w-4" aria-hidden="true" />
            <span>{pushBusy ? 'Updating...' : 'Enable Browser Reminders'}</span>
          </Button>

          {activeSubs.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={!isConfigured || pushBusy}
              onClick={handleDisablePush}
            >
              <BellOff className="h-4 w-4" aria-hidden="true" />
              <span>Disable on This Device</span>
            </Button>
          )}

          {!pushStatus.vapidConfigured && (
            <span className="text-xs text-[var(--color-text-secondary)]">
              Set <code>VITE_VAPID_PUBLIC_KEY</code> in <code>.env.local</code> to enable Web
              Push.
            </span>
          )}
        </CardContent>
      </Card>

      {/* Prerequisite note if no medicines exist */}
      {isConfigured && !medicinesQuery.isLoading && medicines.length === 0 && (
        <Alert variant="warning">
          Add at least one medicine in{' '}
          <Link to="/medicines" className="font-semibold underline">
            Medicine Inventory
          </Link>{' '}
          before creating a tablet reminder schedule.
        </Alert>
      )}

      {/* Add / Edit Schedule Form */}
      {showForm && (
        <Card className="border-[var(--color-primary)]">
          <CardHeader>
            <CardTitle className="text-base">
              {editingReminder ? 'Edit Tablet Schedule' : 'New Prescribed Tablet Schedule'}
            </CardTitle>
            <CardDescription>
              Reminders are restricted strictly to prescribed tablet schedules.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveReminder} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="rem-medicine">Prescribed medicine</Label>
                  <Select
                    id="rem-medicine"
                    hasError={Boolean(form.formState.errors.medicineId)}
                    {...form.register('medicineId')}
                  >
                    <option value="">Select medicine...</option>
                    {medicines.map((med) => (
                      <option key={med.id} value={med.id}>
                        {med.medicine_name}
                        {med.strength ? ` (${med.strength})` : ''}
                      </option>
                    ))}
                  </Select>
                  {form.formState.errors.medicineId && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.medicineId.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rem-qty">Tablets per dose</Label>
                  <Input
                    id="rem-qty"
                    type="number"
                    min={1}
                    max={20}
                    hasError={Boolean(form.formState.errors.tabletsPerDose)}
                    {...form.register('tabletsPerDose', { valueAsNumber: true })}
                  />
                  {form.formState.errors.tabletsPerDose && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.tabletsPerDose.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rem-time">Scheduled time</Label>
                  <Input
                    id="rem-time"
                    type="time"
                    hasError={Boolean(form.formState.errors.scheduledTime)}
                    {...form.register('scheduledTime')}
                  />
                  {form.formState.errors.scheduledTime && (
                    <p className="text-xs text-[var(--color-danger)]">
                      {form.formState.errors.scheduledTime.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rem-timezone">Time zone</Label>
                  <Input
                    id="rem-timezone"
                    hasError={Boolean(form.formState.errors.timezone)}
                    {...form.register('timezone')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rem-start">Start date</Label>
                  <Input
                    id="rem-start"
                    type="date"
                    hasError={Boolean(form.formState.errors.startDate)}
                    {...form.register('startDate')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rem-end">End date (optional)</Label>
                  <Input
                    id="rem-end"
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
              </div>

              <div className="space-y-2">
                <Label>Repeating days</Label>
                <Controller
                  control={form.control}
                  name="repeatDays"
                  render={({ field }) => (
                    <div className="flex flex-wrap gap-2">
                      {WEEKDAY_OPTIONS.map((day) => {
                        const selected = field.value.includes(day.value);
                        return (
                          <button
                            key={day.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              const next = selected
                                ? field.value.filter((d) => d !== day.value)
                                : [...field.value, day.value];
                              field.onChange(next);
                            }}
                            className={cn(
                              'rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                              selected
                                ? 'border-[var(--color-primary-strong)] bg-[var(--color-secondary)] text-[var(--color-primary-strong)]'
                                : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)]'
                            )}
                          >
                            {day.short}
                          </button>
                        );
                      })}
                    </div>
                  )}
                />
                {form.formState.errors.repeatDays && (
                  <p className="text-xs text-[var(--color-danger)]">
                    {form.formState.errors.repeatDays.message}
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 text-sm text-[var(--color-text-primary)]">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary-strong)]"
                  {...form.register('isActive')}
                />
                <span>Schedule active</span>
              </label>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? 'Saving...'
                    : editingReminder
                      ? 'Save Schedule'
                      : 'Create Schedule'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowForm(false);
                    setEditingReminder(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Today's Scheduled Tablets */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Today&apos;s Scheduled Tablets</CardTitle>
          <CardDescription>
            Confirming Taken deducts medicine stock atomically and prevents duplicate deductions for
            the same slot.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {remindersQuery.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : todayScheduleItems.length === 0 ? (
            <p className="text-sm text-[var(--color-text-secondary)]">
              No active tablet doses scheduled for today in this view.
            </p>
          ) : (
            todayScheduleItems.map(({ reminder, slotIso, med, existingLog }) => (
              <div
                key={reminder.id}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                      {med?.medicine_name ?? 'Prescribed Tablet'}
                      {med?.strength ? ` (${med.strength})` : ''}
                    </span>
                    <Badge variant="mint">{reminder.tablets_per_dose} tablet(s)</Badge>
                  </div>
                  <p className="flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {reminder.scheduled_time.slice(0, 5)} · {reminder.timezone}
                    </span>
                  </p>
                </div>

                {existingLog ? (
                  <Badge variant={existingLog.status === 'taken' ? 'mint' : 'peach'}>
                    {existingLog.status === 'taken'
                      ? `Taken (${existingLog.tablets_taken})`
                      : 'Skipped'}
                  </Badge>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={
                        consumeMutation.isPending ||
                        (med ? med.current_stock < reminder.tablets_per_dose : false)
                      }
                      onClick={() => handleLogDose(reminder, slotIso, 'taken')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mark as Taken</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={consumeMutation.isPending}
                      onClick={() => handleLogDose(reminder, slotIso, 'skipped')}
                    >
                      <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Skip</span>
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* All Configured Schedules */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Configured Tablet Schedules</CardTitle>
          <CardDescription>
            Pausing or deleting a schedule cancels all future reminder dispatches immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {filteredReminders.length === 0 ? (
            <EmptyState
              icon={<BellRing className="h-6 w-6" />}
              title="No tablet schedules configured"
              description="Add a prescribed tablet schedule to track daily doses and receive optional browser reminders."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!isConfigured || medicines.length === 0}
                  onClick={openAddForm}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Schedule</span>
                </Button>
              }
            />
          ) : (
            filteredReminders.map((reminder) => {
              const med = medicineMap.get(reminder.medicine_id);
              return (
                <div
                  key={reminder.id}
                  className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {med?.medicine_name ?? 'Medicine'} · {reminder.scheduled_time.slice(0, 5)}
                      </span>
                      <Badge variant={reminder.is_active ? 'mint' : 'neutral'}>
                        {reminder.is_active ? 'Active' : 'Paused'}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      {reminder.tablets_per_dose} tablet(s) · {formatRepeatDays(reminder.repeat_days)}{' '}
                      · {reminder.timezone} · Starts {formatDateLabel(reminder.start_date)}
                      {reminder.end_date ? ` · Ends ${formatDateLabel(reminder.end_date)}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={toggleMutation.isPending}
                      onClick={() =>
                        toggleMutation.mutate({
                          reminder,
                          isActive: !reminder.is_active,
                        })
                      }
                    >
                      {reminder.is_active ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Activate</span>
                        </>
                      )}
                    </Button>

                    <Button variant="ghost" size="sm" onClick={() => openEditForm(reminder)}>
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>

                    {confirmDeleteId === reminder.id ? (
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={deleteMutation.isPending}
                          onClick={() => {
                            deleteMutation.mutate(reminder.id);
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
                        onClick={() => setConfirmDeleteId(reminder.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[var(--color-danger)]" aria-hidden="true" />
                        <span className="text-[var(--color-danger)]">Remove</span>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
