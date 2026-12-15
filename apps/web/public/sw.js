/**
 * FoCient PWA Service Worker
 * Handles background Web Push notifications, persistent Active Focus OS session controls,
 * notification action buttons (complete_task / snooze_task), and standalone PWA window focusing.
 */

const CACHE_NAME = 'focient-pwa-assets-v4';
const ACTIVE_FOCUS_TAG = 'focient-active-focus';
const PRECACHE_ASSETS = [
  '/manifest.json',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/icon-maskable-192x192.png',
  '/icons/icon-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/brand/focient-logo.png',
];

function addMinutesToHHmm(hhmm, deltaMinutes) {
  const now = new Date();
  let totalMinutes = now.getHours() * 60 + now.getMinutes();
  if (typeof hhmm === 'string' && /^\d{1,2}:\d{2}$/.test(hhmm.trim())) {
    const parts = hhmm.trim().split(':');
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (!Number.isNaN(h) && !Number.isNaN(m)) {
      totalMinutes = h * 60 + m;
    }
  }
  const shifted = ((totalMinutes + deltaMinutes) % 1440 + 1440) % 1440;
  const nextH = String(Math.floor(shifted / 60)).padStart(2, '0');
  const nextM = String(shifted % 60).padStart(2, '0');
  return `${nextH}:${nextM}`;
}

async function closeActiveFocusNotifications() {
  if (!self.registration || typeof self.registration.getNotifications !== 'function') {
    return;
  }
  const activeList = await self.registration.getNotifications({ tag: ACTIVE_FOCUS_TAG });
  for (const notif of activeList) {
    notif.close();
  }
}

async function showNotificationWithFallback(title, options) {
  try {
    await self.registration.showNotification(title, options);
  } catch (_err) {
    // Safe fallback if a platform rejects action buttons or extended options
    const safeFallback = {
      body: options.body || '',
      icon: options.icon || '/icons/icon-192x192.png',
      badge: options.badge || '/icons/icon-192x192.png',
      tag: options.tag || 'focient-notification',
      data: options.data || { url: '/today' },
    };
    await self.registration.showNotification(title, safeFallback);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// Network-first pass-through with icon/manifest cache fallback for reliable PWA installability
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/brand/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/apple-touch-icon.png'
  ) {
    event.respondWith(
      caches.match(event.request).then((cached) => cached || fetch(event.request))
    );
  }
});

// Push notification event listener (always wrapped in event.waitUntil with safe fallback)
self.addEventListener('push', (event) => {
  let data = {
    title: 'FoCient Focus Reminder',
    body: 'Waktunya menyelaraskan ritme fokus Anda dengan tenang.',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-192x192.png',
    url: '/today',
    tag: 'focient-notification',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        data = { ...data, ...parsed };
      }
    } catch (_err) {
      try {
        const textBody = event.data.text();
        if (textBody) data.body = textBody;
      } catch (_inner) {
        // Keep calm default body
      }
    }
  }

  const isActiveFocus = data.tag === ACTIVE_FOCUS_TAG;
  const isSilent = Boolean(data.silent);

  const defaultActions = isActiveFocus
    ? [
        { action: 'complete_task', title: '✓ Selesai' },
        { action: 'snooze_task', title: '+15 Menit' },
      ]
    : [
        { action: 'open', title: 'Buka FoCient' },
        { action: 'dismiss', title: 'Tutup' },
      ];

  const options = isActiveFocus
    ? {
        body: data.body,
        icon: data.icon || '/icons/icon-192x192.png',
        badge: data.badge || '/icons/icon-192x192.png',
        tag: ACTIVE_FOCUS_TAG,
        renotify: false,
        requireInteraction: true,
        silent: isSilent,
        data: {
          url: data.url || '/today',
          taskId: data.taskId || null,
          taskTitle: data.taskTitle || data.title || '',
          startHourDisplay: data.startHourDisplay || '',
          targetEndHHmm: data.targetEndHHmm || '',
          locale: data.locale || 'id',
        },
        ...(isSilent ? {} : { vibrate: [80, 40, 80] }),
        actions: Array.isArray(data.actions) && data.actions.length > 0 ? data.actions : defaultActions,
      }
    : {
        body: data.body,
        icon: data.icon || '/icons/icon-192x192.png',
        badge: data.badge || '/icons/icon-192x192.png',
        tag: data.tag || `focient-notification-${Date.now()}`,
        renotify: true,
        data: {
          url: data.url || '/today',
          taskId: data.taskId || null,
        },
        ...(isSilent ? { silent: true } : { vibrate: [100, 50, 100] }),
        actions: Array.isArray(data.actions) && data.actions.length > 0 ? data.actions : defaultActions,
      };

  event.waitUntil(showNotificationWithFallback(data.title, options));
});

// Notification click event listener: handles complete_task, snooze_task (+15m), and main /today focus
self.addEventListener('notificationclick', (event) => {
  const action = event.action;
  const notifData = event.notification.data || {};
  const taskId = notifData.taskId || null;
  const locale = notifData.locale === 'en' ? 'en' : 'id';

  if (action === 'dismiss') {
    event.notification.close();
    return;
  }

  // Action 1: Complete active task in background and immediately clear OS notification card
  if (action === 'complete_task') {
    event.notification.close();
    event.waitUntil(
      (async () => {
        await closeActiveFocusNotifications();
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });

        let notifiedOpenClient = false;
        for (const client of windowClients) {
          client.postMessage({
            type: 'FOCIENT_SW_NOTIFICATION_ACTION',
            action: 'complete_task',
            taskId,
          });
          notifiedOpenClient = true;
        }

        if (!notifiedOpenClient && taskId) {
          try {
            await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
              method: 'PUT',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                status: 'COMPLETED',
                completedAt: new Date().toISOString(),
              }),
            });
          } catch (_err) {
            // Offline graceful handling
          }
        }
      })()
    );
    return;
  }

  // Action 2: Snooze / shift +15 minutes and silently update persistent Active Focus notification
  if (action === 'snooze_task') {
    event.waitUntil(
      (async () => {
        const nextTargetHHmm = addMinutesToHHmm(notifData.targetEndHHmm, 15);
        const nextStartHHmm = notifData.startHourDisplay
          ? addMinutesToHHmm(notifData.startHourDisplay, 15)
          : '';
        const rawTaskTitle =
          notifData.taskTitle ||
          String(event.notification.title || '')
            .replace(/^Sedang Fokus:\s*/i, '')
            .replace(/^Focusing:\s*/i, '')
            .trim() ||
          'Fokus Aktif';

        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });

        let notifiedOpenClient = false;
        for (const client of windowClients) {
          client.postMessage({
            type: 'FOCIENT_SW_NOTIFICATION_ACTION',
            action: 'snooze_task',
            taskId,
            deltaMinutes: 15,
            targetEndHHmm: nextTargetHHmm,
          });
          notifiedOpenClient = true;
        }

        if (!notifiedOpenClient && taskId && nextStartHHmm) {
          try {
            await fetch('/api/schedule/rebalance', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'quick_shift',
                taskId,
                startHourDisplay: nextStartHHmm,
              }),
            });
          } catch (_err) {
            // Offline graceful handling
          }
        }

        const updatedTitle =
          locale === 'en' ? `Focusing: ${rawTaskTitle}` : `Sedang Fokus: ${rawTaskTitle}`;
        const updatedBody =
          locale === 'en'
            ? `Target finish at ${nextTargetHHmm} • Calm uninterrupted rhythm`
            : `Target selesai pukul ${nextTargetHHmm} • Ritme tenang tanpa gangguan`;
        const updatedActions =
          locale === 'en'
            ? [
                { action: 'complete_task', title: '✓ Complete' },
                { action: 'snooze_task', title: '+15 Minutes' },
              ]
            : [
                { action: 'complete_task', title: '✓ Selesai' },
                { action: 'snooze_task', title: '+15 Menit' },
              ];

        await showNotificationWithFallback(updatedTitle, {
          body: updatedBody,
          icon: '/icons/icon-192x192.png',
          badge: '/icons/icon-192x192.png',
          tag: ACTIVE_FOCUS_TAG,
          renotify: false,
          requireInteraction: true,
          silent: true,
          actions: updatedActions,
          data: {
            ...notifData,
            url: '/today',
            taskTitle: rawTaskTitle,
            startHourDisplay: nextStartHHmm || notifData.startHourDisplay || '',
            targetEndHHmm: nextTargetHHmm,
            locale,
          },
        });
      })()
    );
    return;
  }

  // Default / Main card click: focus or open PWA window to /today
  if (event.notification.tag !== ACTIVE_FOCUS_TAG) {
    event.notification.close();
  }
  const targetUrl = notifData.url || '/today';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.postMessage({
            type: 'FOCIENT_SW_NAVIGATE',
            url: targetUrl,
          });
          if ('navigate' in client && !client.url.includes(targetUrl)) {
            try {
              await client.navigate(targetUrl);
            } catch (_err) {
              // Ignore navigate restriction on controlled tabs; postMessage handles SPA routing
            }
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

// Message listener from foreground web client
self.addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object') return;

  if (event.data.type === 'CLEAR_ACTIVE_FOCUS_NOTIFICATION') {
    event.waitUntil(closeActiveFocusNotifications());
    return;
  }

  if (event.data.type === 'SHOW_ACTIVE_FOCUS_NOTIFICATION') {
    const {
      title,
      body,
      taskId,
      taskTitle,
      startHourDisplay,
      targetEndHHmm,
      locale = 'id',
      silent = false,
      actions,
    } = event.data;
    const isSilent = Boolean(silent);
    event.waitUntil(
      showNotificationWithFallback(title, {
        body,
        icon: '/icons/icon-192x192.png',
        badge: '/icons/icon-192x192.png',
        tag: ACTIVE_FOCUS_TAG,
        renotify: false,
        requireInteraction: true,
        silent: isSilent,
        ...(isSilent ? {} : { vibrate: [80, 40, 80] }),
        actions:
          Array.isArray(actions) && actions.length > 0
            ? actions
            : [
                { action: 'complete_task', title: '✓ Selesai' },
                { action: 'snooze_task', title: '+15 Menit' },
              ],
        data: {
          url: '/today',
          taskId: taskId || null,
          taskTitle: taskTitle || '',
          startHourDisplay: startHourDisplay || '',
          targetEndHHmm: targetEndHHmm || '',
          locale,
        },
      })
    );
    return;
  }

  if (event.data.type === 'SHOW_NOTIFICATION') {
    const { title, body, url, tag, icon } = event.data;
    event.waitUntil(
      showNotificationWithFallback(title, {
        body,
        icon: icon || '/icons/icon-192x192.png',
        badge: '/icons/icon-192x192.png',
        tag: tag || `focient-reminder-${Date.now()}`,
        renotify: true,
        data: { url: url || '/today' },
        vibrate: [80, 40, 80],
      })
    );
  }
});
