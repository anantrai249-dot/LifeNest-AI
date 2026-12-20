import { getPublicEnvConfig } from '@/lib/env';
import { getSupabaseClient } from '@/services/supabase';

export interface PushSupportStatus {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  vapidConfigured: boolean;
}

export function getPushSupportStatus(): PushSupportStatus {
  const { vapidPublicKey } = getPublicEnvConfig();
  const supported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  return {
    supported,
    permission: supported ? Notification.permission : 'unsupported',
    vapidConfigured: Boolean(vapidPublicKey),
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function haveEqualApplicationServerKey(
  subscription: PushSubscription,
  expectedKey: Uint8Array
): boolean {
  const rawKey = subscription.options?.applicationServerKey;
  if (!rawKey) return false;
  const currentBytes = new Uint8Array(rawKey);
  if (currentBytes.length !== expectedKey.length) return false;
  for (let i = 0; i < expectedKey.length; i++) {
    if (currentBytes[i] !== expectedKey[i]) return false;
  }
  return true;
}

export async function enableBrowserPushNotifications(userId: string): Promise<{ endpoint: string }> {
  const status = getPushSupportStatus();
  if (!status.supported) {
    throw new Error('Browser Web Push notifications are not supported on this device or browser.');
  }

  const { vapidPublicKey } = getPublicEnvConfig();
  if (!vapidPublicKey) {
    throw new Error('VITE_VAPID_PUBLIC_KEY is not configured in .env.local.');
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase configuration is missing.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }

  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;

  const existing = await registration.pushManager.getSubscription();
  const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);

  let subscription: PushSubscription;
  if (existing && haveEqualApplicationServerKey(existing, applicationServerKey)) {
    subscription = existing;
  } else {
    if (existing) {
      const oldEndpoint = existing.endpoint;
      await existing.unsubscribe();
      await client
        .from('push_subscriptions')
        .update({ is_active: false })
        .eq('user_id', userId)
        .eq('endpoint', oldEndpoint);
    }

    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });
    } catch {
      // Recover if browser still holds a stale subscription bound to an older VAPID key
      const stale = await registration.pushManager.getSubscription();
      if (stale) {
        const staleEndpoint = stale.endpoint;
        await stale.unsubscribe();
        await client
          .from('push_subscriptions')
          .update({ is_active: false })
          .eq('user_id', userId)
          .eq('endpoint', staleEndpoint);
      }
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });
    }
  }

  const subscriptionJson = subscription.toJSON();
  const endpoint = subscription.endpoint;

  const { error: fnError } = await client.functions.invoke('register-push', {
    body: {
      action: 'subscribe',
      endpoint,
      subscriptionData: subscriptionJson,
    },
  });

  // Fallback to direct RLS-protected upsert if Edge Function is not deployed yet
  if (fnError) {
    const { error: dbError } = await client.from('push_subscriptions').upsert(
      {
        user_id: userId,
        endpoint,
        subscription_data: subscriptionJson as never,
        is_active: true,
      },
      { onConflict: 'user_id,endpoint' }
    );

    if (dbError) {
      throw new Error('Unable to register browser push subscription.');
    }
  }

  return { endpoint };
}

export async function disableBrowserPushNotifications(userId: string): Promise<void> {
  const status = getPushSupportStatus();
  const client = getSupabaseClient();
  if (!status.supported || !client) return;

  const registration = await navigator.serviceWorker.getRegistration('/sw.js');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;

  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();

  await client
    .from('push_subscriptions')
    .update({ is_active: false })
    .eq('user_id', userId)
    .eq('endpoint', endpoint);
}
