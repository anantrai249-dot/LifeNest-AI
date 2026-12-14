import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { jsonResponse } from '../_shared/cors.ts';

// Privacy-safe generic lock-screen message: never include medicine names or medical details.
const GENERIC_PUSH_PAYLOAD = JSON.stringify({
  title: 'LifeNest AI',
  body: 'You have a scheduled tablet check-in. Open LifeNest AI to log your dose.',
  url: '/reminders',
});

function computeNextScheduledTimestamp(
  scheduledTime: string,
  repeatDays: number[],
  endDate: string | null,
  fromDate: Date
): string | null {
  const [hoursStr, minutesStr] = scheduledTime.split(':');
  const hours = Number(hoursStr) || 0;
  const minutes = Number(minutesStr) || 0;

  for (let offsetDays = 1; offsetDays <= 8; offsetDays++) {
    const candidate = new Date(fromDate.getTime());
    candidate.setUTCDate(candidate.getUTCDate() + offsetDays);
    candidate.setUTCHours(hours, minutes, 0, 0);

    const isoDate = candidate.toISOString().slice(0, 10);
    if (endDate && isoDate > endDate) {
      return null;
    }
    if (repeatDays.includes(candidate.getUTCDay())) {
      return candidate.toISOString();
    }
  }

  return null;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  // Only allow scheduled Cron / trusted backend callers bearing the service-role or cron token
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:support@lifenest.local';

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Server environment is incomplete.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (authHeader !== `Bearer ${serviceRoleKey}`) {
    return jsonResponse({ error: 'Unauthorized dispatch caller.' }, 401);
  }

  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse({ error: 'VAPID keys are not configured.' }, 500);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const todayDate = nowIso.slice(0, 10);

  const { data: dueReminders, error: queryError } = await adminClient
    .from('tablet_reminders')
    .select('id, user_id, scheduled_time, repeat_days, start_date, end_date, next_run_at')
    .eq('is_active', true)
    .not('next_run_at', 'is', null)
    .lte('next_run_at', nowIso)
    .lte('start_date', todayDate)
    .limit(100);

  if (queryError) {
    return jsonResponse({ error: 'Unable to query due tablet reminders.' }, 500);
  }

  const reminders = dueReminders ?? [];
  const uniqueUserIds = [...new Set(reminders.map((r) => r.user_id))];

  // Batch-load active push subscriptions once to avoid N+1 database queries
  const subscriptionsByUser = new Map<string, Array<{ id: string; subscription_data: unknown }>>();
  if (uniqueUserIds.length > 0) {
    const { data: allSubs } = await adminClient
      .from('push_subscriptions')
      .select('id, user_id, subscription_data')
      .in('user_id', uniqueUserIds)
      .eq('is_active', true);

    for (const sub of allSubs ?? []) {
      const list = subscriptionsByUser.get(sub.user_id) ?? [];
      list.push({ id: sub.id, subscription_data: sub.subscription_data });
      subscriptionsByUser.set(sub.user_id, list);
    }
  }

  let sentCount = 0;
  let skippedCount = 0;

  for (const reminder of reminders) {
    const slotAt = reminder.next_run_at as string;

    // Duplicate notification prevention via UNIQUE (reminder_id, scheduled_at)
    const { data: eventRow, error: eventInsertError } = await adminClient
      .from('notification_events')
      .upsert(
        {
          user_id: reminder.user_id,
          reminder_id: reminder.id,
          scheduled_at: slotAt,
          delivery_status: 'pending',
          attempt_count: 1,
        },
        { onConflict: 'reminder_id,scheduled_at', ignoreDuplicates: true }
      )
      .select('id')
      .maybeSingle();

    if (eventInsertError || !eventRow) {
      skippedCount++;
      continue;
    }

    const subscriptions = subscriptionsByUser.get(reminder.user_id) ?? [];

    let delivered = false;
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          sub.subscription_data as webpush.PushSubscription,
          GENERIC_PUSH_PAYLOAD
        );
        delivered = true;
      } catch (err: unknown) {
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err ? Number(err.statusCode) : 0;
        if (statusCode === 404 || statusCode === 410) {
          await adminClient
            .from('push_subscriptions')
            .update({ is_active: false })
            .eq('id', sub.id);
        }
      }
    }

    await adminClient
      .from('notification_events')
      .update({ delivery_status: delivered ? 'sent' : 'failed' })
      .eq('id', eventRow.id);

    const nextRunAt = computeNextScheduledTimestamp(
      reminder.scheduled_time,
      reminder.repeat_days,
      reminder.end_date,
      new Date(slotAt)
    );

    await adminClient
      .from('tablet_reminders')
      .update({
        next_run_at: nextRunAt,
        is_active: nextRunAt !== null,
      })
      .eq('id', reminder.id);

    if (delivered) {
      sentCount++;
    }
  }

  return jsonResponse({ processed: (dueReminders ?? []).length, sentCount, skippedCount }, 200);
});
