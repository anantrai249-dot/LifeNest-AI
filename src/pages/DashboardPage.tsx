import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, SkipForward, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { NavIcon } from '@/components/layout/NavIcons';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useActiveMember } from '@/context/useActiveMember';
import { useAuth } from '@/features/auth/useAuth';
import { useConsumeTablet, useMedicineLogs, useMedicines } from '@/features/medicines/useMedicineQueries';
import { computeTodaySlotIso } from '@/features/reminders/reminderScheduleUtils';
import { useTabletReminders } from '@/features/reminders/useReminderQueries';
import { sanitizePlainText } from '@/lib/validation';
import { APP_NAVIGATION_ITEMS } from '@/routes/routeConfig';

const SYNTHETIC_TABLET_PREVIEW = [
  {
    id: 'sample-1',
    tablet: 'Sample Vitamin D3 1000 IU (Synthetic Preview)',
    time: '08:30 AM · After Breakfast',
  },
  {
    id: 'sample-2',
    tablet: 'Sample Calcium Supplement 500 mg (Synthetic Preview)',
    time: '08:30 PM · After Dinner',
  },
] as const;

const DASHBOARD_CARD_LABELS: Record<string, string> = {
  '/family': 'Family Profiles',
  '/documents': 'My Documents',
  '/medicines': 'Medicine Stock',
  '/checkups': 'Health Checkups',
  '/diet': 'Diet Planner',
  '/assistant': 'AI Assistant',
};

export function DashboardPage() {
  const { isConfigured } = useAuth();
  const { selectedMemberId, selectedMemberLabel } = useActiveMember();
  const navigate = useNavigate();
  const [questionDraft, setQuestionDraft] = useState('');
  const [doseNotice, setDoseNotice] = useState<string | null>(null);
  const [doseError, setDoseError] = useState<string | null>(null);

  const medicinesQuery = useMedicines('all');
  const remindersQuery = useTabletReminders();
  const logsQuery = useMedicineLogs(40);
  const consumeMutation = useConsumeTablet();

  const medicines = useMemo(() => medicinesQuery.data ?? [], [medicinesQuery.data]);
  const reminders = useMemo(() => remindersQuery.data ?? [], [remindersQuery.data]);
  const logs = useMemo(() => logsQuery.data ?? [], [logsQuery.data]);

  const medicineMap = useMemo(() => {
    const map = new Map<string, (typeof medicines)[number]>();
    for (const m of medicines) {
      map.set(m.id, m);
    }
    return map;
  }, [medicines]);

  const slotLogMap = useMemo(() => {
    const map = new Map<string, (typeof logs)[number]>();
    for (const log of logs) {
      if (log.reminder_id && log.scheduled_at) {
        map.set(`${log.reminder_id}::${new Date(log.scheduled_at).toISOString()}`, log);
      }
    }
    return map;
  }, [logs]);

  const todayDoses = useMemo(() => {
    const now = new Date();
    return reminders
      .filter((r) => {
        if (selectedMemberId === 'all' || selectedMemberId === 'self') return true;
        return medicineMap.get(r.medicine_id)?.member_id === selectedMemberId;
      })
      .map((reminder) => {
        const slotIso = computeTodaySlotIso(reminder, now);
        if (!slotIso) return null;
        const med = medicineMap.get(reminder.medicine_id);
        const existingLog = slotLogMap.get(`${reminder.id}::${slotIso}`) ?? null;
        return { reminder, slotIso, med, existingLog };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [medicineMap, reminders, selectedMemberId, slotLogMap]);

  const quickModules = APP_NAVIGATION_ITEMS.filter(
    (item) => item.path in DASHBOARD_CARD_LABELS
  );

  const handleAssistantJump = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePlainText(questionDraft);
    if (cleaned.length > 0) {
      navigate(`/assistant?q=${encodeURIComponent(cleaned)}`);
    } else {
      navigate('/assistant');
    }
  };

  const handleQuickDose = async (
    reminderId: string,
    medicineId: string,
    slotIso: string,
    tabletsPerDose: number,
    status: 'taken' | 'skipped'
  ) => {
    setDoseError(null);
    setDoseNotice(null);
    try {
      await consumeMutation.mutateAsync({
        medicineId,
        reminderId,
        scheduledAt: slotIso,
        tabletsTaken: status === 'taken' ? tabletsPerDose : 0,
        status,
      });
      setDoseNotice(status === 'taken' ? 'Dose marked as taken.' : 'Dose marked as skipped.');
    } catch (err) {
      setDoseError(err instanceof Error ? err.message : 'Unable to record dose.');
    }
  };

  const showLiveEmpty = isConfigured && reminders.length === 0 && !remindersQuery.isLoading;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Welcome to LifeNest"
        description="Your family's health, organized in one place."
        badgeText={`Filter: ${selectedMemberLabel}`}
        actions={
          <Link to="/reminders">
            <Button variant="secondary" size="sm">
              Manage Reminders
            </Button>
          </Link>
        }
      />

      {doseError && <Alert variant="danger">{doseError}</Alert>}
      {doseNotice && <Alert variant="success">{doseNotice}</Alert>}

      {/* Today's Tablets Task Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                {isConfigured
                  ? "Today's Tablets"
                  : "Today's Tablets (Sample Preview)"}
              </CardTitle>
              <CardDescription>
                {isConfigured
                  ? 'Scheduled doses for today. Marking Taken updates your medicine stock atomically.'
                  : 'Connect Supabase keys in .env.local to manage live tablet schedules.'}
              </CardDescription>
            </div>
            <Badge variant={isConfigured ? 'mint' : 'peach'}>
              {isConfigured ? `${todayDoses.length} scheduled today` : 'Synthetic Sample'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {!isConfigured ? (
            SYNTHETIC_TABLET_PREVIEW.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">{item.tablet}</p>
                  <p className="flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{item.time}</span>
                  </p>
                </div>
                <Button variant="secondary" size="sm" disabled>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Mark as Taken</span>
                </Button>
              </div>
            ))
          ) : showLiveEmpty || todayDoses.length === 0 ? (
            <div className="flex flex-col gap-3 rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-background)] p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-[var(--color-text-secondary)]">
                No prescribed tablets scheduled for today in this view.
              </p>
              <Link to="/reminders">
                <Button variant="outline" size="sm">
                  Set Up Tablet Schedule
                </Button>
              </Link>
            </div>
          ) : (
            todayDoses.map(({ reminder, slotIso, med, existingLog }) => (
              <div
                key={reminder.id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">
                    {med?.medicine_name ?? 'Prescribed Tablet'}
                    {med?.strength ? ` (${med.strength})` : ''} · {reminder.tablets_per_dose}{' '}
                    tablet(s)
                  </p>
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
                      onClick={() =>
                        handleQuickDose(
                          reminder.id,
                          reminder.medicine_id,
                          slotIso,
                          reminder.tablets_per_dose,
                          'taken'
                        )
                      }
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Mark as Taken</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={consumeMutation.isPending}
                      onClick={() =>
                        handleQuickDose(
                          reminder.id,
                          reminder.medicine_id,
                          slotIso,
                          reminder.tablets_per_dose,
                          'skipped'
                        )
                      }
                    >
                      <SkipForward className="h-4 w-4" aria-hidden="true" />
                      <span>Skip</span>
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Six Core Module Cards */}
      <section aria-label="Core workspace modules" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {quickModules.map((item) => (
          <Link key={item.path} to={item.path} className="group no-underline">
            <Card className="h-full transition-colors group-hover:border-[var(--color-primary)]">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--color-secondary)] text-[var(--color-primary-strong)]">
                    <NavIcon name={item.icon} className="h-4 w-4" />
                  </div>
                  <Badge variant="neutral">{item.phaseLabel}</Badge>
                </div>
                <CardTitle className="pt-2 text-base">
                  {DASHBOARD_CARD_LABELS[item.path] ?? item.label}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-end justify-between gap-2">
                <CardDescription className="line-clamp-2">{item.summary}</CardDescription>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--color-primary-strong)]"
                  aria-hidden="true"
                />
              </CardContent>
            </Card>
          </Link>
        ))}
      </section>

      {/* Quick Assistant Jump Bar */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
            <span>How can I help you today?</span>
          </CardTitle>
          <CardDescription>
            Draft a question and jump to the AI Assistant module (live hybrid queries activate in
            Phase 10).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAssistantJump} className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Ask LifeNest AI"
              placeholder="Ask LifeNest AI... e.g., When is my next checkup?"
              value={questionDraft}
              onChange={(e) => setQuestionDraft(e.target.value)}
            />
            <Button type="submit" variant="primary" className="shrink-0">
              <span>Continue to Assistant</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
