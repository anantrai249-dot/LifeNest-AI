// LifeNest AI — Web Push Service Worker (Prescribed Tablet Reminders Only)
// Privacy rule: Lock-screen notifications intentionally avoid exposing medicine names or medical details.

self.addEventListener('push', (event) => {
  let payload = {
    title: 'LifeNest AI',
    body: 'You have a scheduled tablet check-in. Open LifeNest AI to view your schedule.',
    url: '/reminders',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed.title === 'string') {
        payload.title = parsed.title;
      }
      if (parsed && typeof parsed.body === 'string') {
        payload.body = parsed.body;
      }
      if (parsed && typeof parsed.url === 'string' && parsed.url.startsWith('/')) {
        payload.url = parsed.url;
      }
    } catch {
      // Fall back to safe generic reminder copy
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      tag: 'lifenest-tablet-reminder',
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/reminders';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
