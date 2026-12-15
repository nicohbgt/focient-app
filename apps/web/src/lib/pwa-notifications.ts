/**
 * FoCient PWA & Web Notification Engine
 * Provides cross-platform desktop & mobile PWA notification triggers,
 * service worker registration, and guilt-free cognitive reminders.
 */

export interface PwaNotificationPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  url?: string;
  data?: Record<string, unknown>;
}

export interface NotificationActionOption {
  action: 'complete_task' | 'snooze_task' | string;
  title: string;
}

export const ACTIVE_FOCUS_NOTIFICATION_TAG = 'focient-active-focus';

let swRegistration: ServiceWorkerRegistration | null = null;
let fallbackActiveFocusNotification: Notification | null = null;

/**
 * Registers the FoCient PWA Service Worker automatically in browser tabs and standalone Home Screen PWAs (Android & iOS).
 */
export async function registerPwaServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    swRegistration = registration;
    return registration;
  } catch {
    // Graceful fallback for local or restricted environments
    return null;
  }
}

/**
 * Checks whether native Web Notification API is supported
 */
export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Converts a url-safe base64 string to a Uint8Array for PushManager
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');

  const atobFn =
    typeof window !== 'undefined' && typeof window.atob === 'function'
      ? window.atob.bind(window)
      : typeof atob === 'function'
      ? atob
      : (str: string) => Buffer.from(str, 'base64').toString('binary');

  const rawData = atobFn(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Registers or synchronizes the current PWA PushSubscription with `POST /api/notifications/subscribe`
 * so `device_tokens` stays populated across reloads and standalone Android/iOS Home Screen launches.
 */
export async function subscribeToWebPush(authToken?: string): Promise<{
  success: boolean;
  subscription?: PushSubscription | null;
  error?: string;
}> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { success: false, error: 'Push notifications are not supported in this environment.' };
  }

  try {
    await registerPwaServiceWorker();
    const reg = await navigator.serviceWorker.ready;
    swRegistration = reg;
    if (!reg.pushManager) {
      return { success: false, error: 'PushManager is not available.' };
    }

    // 1. Check existing PushManager subscription first
    let subscription = await reg.pushManager.getSubscription();

    // 2. If not yet subscribed, fetch VAPID public key and create subscription
    if (!subscription) {
      const vapidRes = await fetch('/api/notifications/vapid-key', {
        credentials: 'include',
      });
      const vapidData = (await vapidRes.json()) as { publicKey?: string };
      const publicKey = vapidData?.publicKey;

      if (!publicKey) {
        return { success: false, error: 'Failed to retrieve VAPID public key from server.' };
      }

      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
      });
    }

    // 3. Synchronize subscription to POST /api/notifications/subscribe so device_tokens is always populated
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const subJson = subscription.toJSON();
    const regRes = await fetch('/api/notifications/subscribe', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        endpoint: subJson.endpoint,
        keys: subJson.keys,
      }),
    });

    const regData = (await regRes.json().catch(() => ({ success: false }))) as {
      success?: boolean;
      error?: string;
    };
    return {
      success: regRes.ok && regData.success !== false,
      subscription,
      ...(regRes.ok ? {} : { error: regData.error || `HTTP ${regRes.status}` }),
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Subscription failed';
    return { success: false, error: message };
  }
}

/**
 * Automatically registers `/sw.js` and syncs any active or newly created PushSubscription
 * whenever `Notification.permission === 'granted'`.
 */
export async function syncPushSubscriptionIfGranted(authToken?: string): Promise<boolean> {
  const reg = await registerPwaServiceWorker();
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  if (!reg && typeof window !== 'undefined' && !('serviceWorker' in navigator)) {
    return false;
  }
  const result = await subscribeToWebPush(authToken);
  return result.success;
}

export interface WebPushDiagnosticReport {
  success: boolean;
  sentCount?: number;
  registeredDeviceCount?: number;
  browserPermission?: NotificationPermission;
  vapidConfigured?: boolean;
  vapidWarning?: string | null;
  localFallbackShown?: boolean;
  message?: string;
}

/**
 * Queries `GET /api/notifications/subscribe` to retrieve current registered PWA device count
 * and server VAPID configuration status for Settings diagnostics.
 */
export async function fetchPushDiagnosticStatus(authToken?: string): Promise<{
  registeredDeviceCount: number;
  vapidConfigured: boolean;
  vapidWarning: string | null;
}> {
  try {
    const headers: Record<string, string> = {};
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch('/api/notifications/subscribe', {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!res.ok) {
      return { registeredDeviceCount: 0, vapidConfigured: true, vapidWarning: null };
    }
    const data = (await res.json()) as {
      registeredDeviceCount?: number;
      subscriptionCount?: number;
      vapidConfigured?: boolean;
      vapidWarning?: string | null;
    };
    const count =
      typeof data.registeredDeviceCount === 'number'
        ? data.registeredDeviceCount
        : typeof data.subscriptionCount === 'number'
        ? data.subscriptionCount
        : 0;
    return {
      registeredDeviceCount: count,
      vapidConfigured: data.vapidConfigured !== false,
      vapidWarning: data.vapidWarning ?? null,
    };
  } catch {
    return { registeredDeviceCount: 0, vapidConfigured: true, vapidWarning: null };
  }
}

/**
 * Triggers a real server-side Web Push notification to all of the user's active devices
 */
export async function triggerServerWebPush(
  payload: {
    title: string;
    body: string;
    url?: string;
    tag?: string;
    category?: 'task' | 'workload' | 'summary' | 'rest';
  },
  authToken?: string
): Promise<{
  success: boolean;
  sentCount?: number;
  registeredDeviceCount?: number;
  vapidConfigured?: boolean;
  vapidWarning?: string | null;
  errors?: string[];
  message?: string;
}> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const res = await fetch('/api/notifications/push', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Tidak dapat menghubungi endpoint push.';
    return { success: false, message: msg };
  }
}

/**
 * Returns current Notification permission status
 */
export function getNotificationPermission(): NotificationPermission {
  if (!isNotificationSupported()) return 'denied';
  return Notification.permission;
}

/**
 * Requests native notification permission from the user
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isNotificationSupported()) return 'denied';
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      await registerPwaServiceWorker();
      await subscribeToWebPush().catch(() => {});
    }
    return permission;
  } catch {
    return 'denied';
  }
}

/**
 * Triggers a native desktop or mobile PWA push/system notification
 */
export async function showPwaNotification(payload: PwaNotificationPayload): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const {
    title,
    body,
    icon = '/icons/icon-192x192.png',
    badge = '/icons/icon-192x192.png',
    tag = `focient-alert-${Date.now()}`,
    url = '/dashboard',
  } = payload;

  // 1. Prefer active Service Worker registration (supports mobile PWA background, vibration & actions)
  try {
    if (!swRegistration && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      swRegistration = reg || null;
    }

    if (swRegistration?.active && 'showNotification' in swRegistration) {
      const swOptions: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
        body,
        icon,
        badge,
        tag,
        renotify: true,
        vibrate: [100, 50, 100],
        data: { url },
      };
      await swRegistration.showNotification(title, swOptions);
      return true;
    }
  } catch {
    // Fall through cleanly to native Notification constructor
  }

  // 2. Direct Notification constructor fallback (standard desktop & mobile browsers when SW is not yet active)
  try {
    const notification = new Notification(title, {
      body,
      icon,
      badge,
      tag,
      data: { url },
    });
    notification.onclick = () => {
      try {
        window.focus();
        if (url && typeof window !== 'undefined') {
          window.location.href = url;
        }
        notification.close();
      } catch {
        // ignore focus errors
      }
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Guilt-free localized notification message builders
 */
export function buildTaskReminderCopy(
  taskTitle: string,
  startHour: string,
  durationMinutes: number,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  const title = taskTitle.trim();
  if (locale === 'id') {
    return {
      title,
      body: `Mulai jam ${startHour} (${durationMinutes} menit). Yuk fokus ke tugas ini dulu.`,
    };
  }
  return {
    title,
    body: `Starts at ${startHour} (${durationMinutes} min). Time to focus on this task.`,
  };
}

/**
 * Builds copy for advance task reminders (1 hour, 3 hours, or 6 hours before)
 */
export function buildTaskLeadReminderCopy(
  taskTitle: string,
  startHour: string,
  leadHours: 1 | 3 | 6,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  const title = taskTitle.trim();
  if (locale === 'id') {
    let body = '';
    if (leadHours === 6) {
      body = `Ada tugas jam ${startHour} (6 jam lagi). Masih banyak waktu santai buat persiapan.`;
    } else if (leadHours === 3) {
      body = `Ada tugas jam ${startHour} (3 jam lagi). Siapkan hal yang kamu butuhkan ya.`;
    } else {
      body = `Tugas dimulai 1 jam lagi (jam ${startHour}). Selesaikan dulu kegiatanmu sekarang ya.`;
    }
    return { title, body };
  }

  let body = '';
  if (leadHours === 6) {
    body = `Task coming up at ${startHour} (in 6 hours). Plenty of time to prepare comfortably.`;
  } else if (leadHours === 3) {
    body = `Task coming up at ${startHour} (in 3 hours). Ready whatever you need ahead of time.`;
  } else {
    body = `Task starts in 1 hour (at ${startHour}). Wrap up what you're doing and get ready.`;
  }
  return { title, body };
}

/**
 * Builds copy for daily morning Top 3 priority tasks
 */
export function buildTop3DailyReminderCopy(
  top3Tasks: Array<{ title: string }>,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  const count = top3Tasks.length;
  const titles = top3Tasks
    .map((t) => `"${t.title}"`)
    .slice(0, 3)
    .join(', ');

  if (locale === 'id') {
    return {
      title: '3 Tugas Utama Hari Ini',
      body: `Hari ini ada ${count} tugas penting (${titles}). Kerjakan pelan-pelan satu per satu ya.`,
    };
  }
  return {
    title: "Today's Top 3 Tasks",
    body: `You have ${count} key tasks today (${titles}). Take them one step at a time.`,
  };
}

/**
 * Builds copy for daily evening summary at quiet time (or 23:59 fallback)
 */
export function buildDailyQuietTimeSummaryCopy(
  completedCount: number,
  restMinutes: number,
  quietHourStart?: string,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  if (locale === 'id') {
    return {
      title: 'Rekap Hari Ini',
      body: quietHourStart
        ? `${completedCount} tugas selesai hari ini dan kamu sempat istirahat ${restMinutes} menit. Jam istirahat (${quietHourStart}) sudah tiba, selamat beristirahat!`
        : `${completedCount} tugas selesai hari ini dan kamu sempat istirahat ${restMinutes} menit. Sudah jam 23:59, selamat beristirahat!`,
    };
  }
  return {
    title: "Today's Recap",
    body: quietHourStart
      ? `${completedCount} tasks completed today with ${restMinutes}m of rest. Quiet hours (${quietHourStart}) have started, enjoy your rest!`
      : `${completedCount} tasks completed today with ${restMinutes}m of rest. It's 23:59, enjoy your rest!`,
  };
}

/**
 * Builds copy for workload calibration alerts (both overload and low workload)
 */
export function buildWorkloadAlertCopy(
  workloadPercent: number,
  allocatedMinutes: number,
  capacityMinutes: number,
  type: 'high' | 'low' = 'high',
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  if (type === 'high') {
    if (locale === 'id') {
      return {
        title: 'Jadwal Hari Ini Cukup Padat',
        body: `Waktu kerja sudah terisi ${workloadPercent}% (${allocatedMinutes}/${capacityMinutes} menit). Kalau terasa berat, geser saja sebagian tugas ke besok tanpa rasa bersalah ya.`,
      };
    }
    return {
      title: 'Busy Schedule Today',
      body: `Workload is at ${workloadPercent}% (${allocatedMinutes}/${capacityMinutes}m). Feel free to move some tasks to tomorrow without guilt.`,
    };
  }

  // type === 'low'
  if (locale === 'id') {
    return {
      title: 'Jadwal Hari Ini Masih Longgar',
      body: `Baru terisi ${workloadPercent}% (${allocatedMinutes}/${capacityMinutes} menit). Kamu bisa santai atau pilih tugas lain dari daftar tugas.`,
    };
  }
  return {
    title: 'Light Schedule Today',
    body: `Only at ${workloadPercent}% (${allocatedMinutes}/${capacityMinutes}m). You can relax or pick tasks from your task list.`,
  };
}

/**
 * Builds simple schedule allocation recommendations according to daily workload
 */
export function buildScheduleRecommendationCopy(
  workloadPercent: number,
  allocatedMinutes: number,
  capacityMinutes: number,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  if (locale === 'id') {
    if (workloadPercent > 85) {
      return {
        title: 'Saran Jadwal Hari Ini',
        body: `Hari ini cukup padat (${allocatedMinutes} menit). Sempatkan istirahat sebentar di sela tugas dan hindari menambah tugas baru ya.`,
      };
    }
    if (workloadPercent >= 45) {
      return {
        title: 'Saran Jadwal Hari Ini',
        body: `Jadwal hari ini pas dan seimbang (${allocatedMinutes} menit). Selesaikan tugas utamamu lebih awal ya.`,
      };
    }
    return {
      title: 'Saran Jadwal Hari Ini',
      body: `Jadwal hari ini cukup santai (${allocatedMinutes} menit). Fokus ke 1 hal penting atau manfaatkan buat istirahat.`,
    };
  }

  // English
  if (workloadPercent > 85) {
    return {
      title: 'Schedule Tip',
      body: `Today is quite busy (${allocatedMinutes}m). Take short breathers between tasks and avoid adding new tasks.`,
    };
  }
  if (workloadPercent >= 45) {
    return {
      title: 'Schedule Tip',
      body: `Nicely balanced schedule (${allocatedMinutes}m). Finish your key tasks earlier in the day.`,
    };
  }
  return {
    title: 'Schedule Tip',
    body: `A light day ahead (${allocatedMinutes}m). Focus on 1 key task or enjoy some relaxing downtime.`,
  };
}

export function buildWorkloadWarningCopy(
  workloadPercent: number,
  allocatedMinutes: number,
  capacityMinutes: number,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  return buildWorkloadAlertCopy(workloadPercent, allocatedMinutes, capacityMinutes, 'high', locale);
}

export function buildDailySummaryCopy(
  completedCount: number,
  restMinutes: number,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  return buildDailyQuietTimeSummaryCopy(completedCount, restMinutes, undefined, locale);
}

export function buildRestBufferCopy(
  restMinutes: number,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  if (locale === 'id') {
    return {
      title: 'Waktunya Istirahat',
      body: `Tugas selesai! Yuk istirahat dulu ${restMinutes} menit biar pikiran segar kembali.`,
    };
  }
  return {
    title: 'Time for a Break',
    body: `Task complete! Take a ${restMinutes}m breather to recharge your mind.`,
  };
}

/**
 * Builds copy for urgent high-priority task completion reminders
 */
export function buildUrgentTaskReminderCopy(
  taskTitle: string,
  startHour?: string,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  if (locale === 'id') {
    return {
      title: 'Pengingat Tugas Penting',
      body: startHour
        ? `Tugas "${taskTitle}" dijadwalkan jam ${startHour}. Yuk kerjakan sekarang!`
        : `Tugas "${taskTitle}" perlu diselesaikan hari ini. Kerjakan pelan-pelan ya.`,
    };
  }
  return {
    title: 'Important Task Reminder',
    body: startHour
      ? `Task "${taskTitle}" is scheduled at ${startHour}. Let's work on it now!`
      : `Task "${taskTitle}" is due today. Take it step by step.`,
  };
}

/**
 * Builds copy when a task is newly added to the schedule
 */
export function buildTaskAddedCopy(
  taskTitle: string,
  dateOrTime?: string,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  if (locale === 'id') {
    return {
      title: 'Tugas Ditambahkan',
      body: dateOrTime
        ? `Tugas "${taskTitle}" dijadwalkan untuk ${dateOrTime}.`
        : `Tugas "${taskTitle}" sudah masuk ke daftar tugasmu.`,
    };
  }
  return {
    title: 'Task Added',
    body: dateOrTime
      ? `Task "${taskTitle}" scheduled for ${dateOrTime}.`
      : `Task "${taskTitle}" added to your task list.`,
  };
}

/**
 * Computes the projected 24-hour target completion time (`HH:mm`) for an active focus session.
 */
export function computeTargetFinishTimeHHmm(
  durationMinutes: number,
  elapsedSeconds: number = 0,
  nowDate: Date = new Date()
): string {
  const plannedSeconds = Math.max(60, Math.round((durationMinutes || 25) * 60));
  const remainingSeconds = Math.max(60, plannedSeconds - Math.max(0, Math.floor(elapsedSeconds)));
  const finishDate = new Date(nowDate.getTime() + remainingSeconds * 1000);
  const hh = String(finishDate.getHours()).padStart(2, '0');
  const mm = String(finishDate.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Builds calm, media-player-style persistent Active Focus notification copy and OS action buttons.
 */
export function buildActiveFocusNotificationCopy(
  taskTitle: string,
  targetEndHHmm: string,
  locale: 'id' | 'en' = 'id'
): {
  title: string;
  body: string;
  actions: NotificationActionOption[];
} {
  const cleanTitle = taskTitle.trim() || (locale === 'en' ? 'Active Task' : 'Tugas Aktif');
  const safeTarget = /^\d{2}:\d{2}$/.test(targetEndHHmm.trim()) ? targetEndHHmm.trim() : '10:00';

  if (locale === 'en') {
    return {
      title: `Focusing: ${cleanTitle}`,
      body: `Target finish at ${safeTarget} • Calm uninterrupted rhythm`,
      actions: [
        { action: 'complete_task', title: '✓ Complete' },
        { action: 'snooze_task', title: '+15 Minutes' },
      ],
    };
  }

  return {
    title: `Sedang Fokus: ${cleanTitle}`,
    body: `Target selesai pukul ${safeTarget} • Ritme tenang tanpa gangguan`,
    actions: [
      { action: 'complete_task', title: '✓ Selesai' },
      { action: 'snooze_task', title: '+15 Menit' },
    ],
  };
}

/**
 * Displays or updates the persistent OS-level Active Focus Session notification (`tag: 'focient-active-focus'`)
 * via Service Worker (`renotify: false`, `requireInteraction: true`, `silent: true` on subsequent updates).
 */
export async function showActiveFocusNotification(params: {
  taskId: string;
  taskTitle: string;
  durationMinutes: number;
  elapsedSeconds?: number;
  startHourDisplay?: string;
  targetEndHHmm?: string;
  isUpdate?: boolean;
  locale?: 'id' | 'en';
}): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const locale = params.locale || 'id';
  const targetEndHHmm =
    params.targetEndHHmm ||
    computeTargetFinishTimeHHmm(params.durationMinutes, params.elapsedSeconds ?? 0);
  const copy = buildActiveFocusNotificationCopy(params.taskTitle, targetEndHHmm, locale);

  try {
    let reg = swRegistration;
    if (!reg && 'serviceWorker' in navigator) {
      reg = (await navigator.serviceWorker.getRegistration()) || (await registerPwaServiceWorker());
      swRegistration = reg;
    }

    if (reg && 'showNotification' in reg) {
      let alreadyVisible = false;
      if (typeof reg.getNotifications === 'function') {
        const existing = await reg.getNotifications({ tag: ACTIVE_FOCUS_NOTIFICATION_TAG });
        alreadyVisible = existing.length > 0;
      }
      const isSilentUpdate = Boolean(params.isUpdate) || alreadyVisible;
      const baseOptions: NotificationOptions & {
        renotify?: boolean;
        requireInteraction?: boolean;
        silent?: boolean;
        vibrate?: number[];
        actions?: NotificationActionOption[];
      } = {
        body: copy.body,
        icon: '/icons/icon-192x192.png',
        badge: '/icons/icon-192x192.png',
        tag: ACTIVE_FOCUS_NOTIFICATION_TAG,
        renotify: false,
        requireInteraction: true,
        silent: isSilentUpdate,
        ...(isSilentUpdate ? {} : { vibrate: [80, 40, 80] }),
        actions: copy.actions,
        data: {
          url: '/today',
          taskId: params.taskId,
          taskTitle: params.taskTitle.trim(),
          startHourDisplay: params.startHourDisplay || '',
          targetEndHHmm,
          locale,
        },
      };

      try {
        await reg.showNotification(copy.title, baseOptions);
      } catch {
        const { actions: _omitActions, ...fallbackWithoutActions } = baseOptions;
        await reg.showNotification(copy.title, fallbackWithoutActions);
      }
      return true;
    }
  } catch {
    // Fall through to foreground Notification constructor
  }

  try {
    if (fallbackActiveFocusNotification) {
      fallbackActiveFocusNotification.close();
    }
    const notif = new Notification(copy.title, {
      body: copy.body,
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-192x192.png',
      tag: ACTIVE_FOCUS_NOTIFICATION_TAG,
      requireInteraction: true,
      silent: Boolean(params.isUpdate),
      data: { url: '/today', taskId: params.taskId },
    });
    notif.onclick = () => {
      try {
        window.focus();
        window.location.href = '/today';
      } catch {
        // ignore
      }
    };
    fallbackActiveFocusNotification = notif;
    return true;
  } catch {
    return false;
  }
}

/**
 * Immediately clears the persistent `'focient-active-focus'` notification from the OS notification shade
 * whenever an active task is completed, paused, stopped, or deleted.
 */
export async function clearActiveFocusNotification(): Promise<void> {
  if (fallbackActiveFocusNotification) {
    try {
      fallbackActiveFocusNotification.close();
    } catch {
      // ignore
    }
    fallbackActiveFocusNotification = null;
  }

  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  try {
    const reg = swRegistration || (await navigator.serviceWorker.getRegistration());
    if (reg) {
      if (typeof reg.getNotifications === 'function') {
        const activeNotifications = await reg.getNotifications({
          tag: ACTIVE_FOCUS_NOTIFICATION_TAG,
        });
        for (const notification of activeNotifications) {
          notification.close();
        }
      }
      if (reg.active) {
        reg.active.postMessage({ type: 'CLEAR_ACTIVE_FOCUS_NOTIFICATION' });
      }
    }
  } catch {
    // ignore cleanup errors in unsupported environments
  }
}

/**
 * Builds copy when a task is completed (calm positive affirmation)
 */
export function buildTaskCompletedCopy(
  taskTitle: string,
  locale: 'id' | 'en' = 'en'
): { title: string; body: string } {
  if (locale === 'id') {
    return {
      title: 'Tugas Selesai!',
      body: `Mantap! "${taskTitle}" sudah beres. Tarik napas dulu sebelum lanjut ya.`,
    };
  }
  return {
    title: 'Task Done!',
    body: `Well done! "${taskTitle}" is finished. Take a quick breather before moving on.`,
  };
}
