import { createRequire } from 'node:module';
import { prisma } from '@focient/database';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

export const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  process.env.VAPID_PUBLIC_KEY ||
  'BGNRwppE3b8if61Khd3l6KfQm1WAxjS6-IGlpa7Ey_66eZ98xBEnv8PaUtuqsE14kObAv9jZHB-6KLol-7KpIW8';

// Security: Never hardcode a fallback VAPID private key in source code.
export const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';

export const VAPID_SUBJECT =
  process.env.VAPID_SUBJECT || 'mailto:support@focient.dev';

let vapidConfigured = false;
let lastAppliedPrivateKey = '';

/**
 * Non-logging diagnostic check for VAPID server configuration status (used by Settings diagnostics).
 */
export function getVapidDiagnosticStatus(): { configured: boolean; warning: string | null } {
  const publicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    process.env.VAPID_PUBLIC_KEY ||
    VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY || VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || VAPID_SUBJECT;

  if (!publicKey || !privateKey) {
    return {
      configured: false,
      warning:
        'VAPID_PRIVATE_KEY belum dikonfigurasi di server. Tambahkan VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY pada environment server agar Web Push latar belakang aktif.',
    };
  }

  if (!/^(mailto:|https:\/\/)/i.test(subject)) {
    return {
      configured: false,
      warning: `VAPID_SUBJECT belum menggunakan format mailto: atau https://.`,
    };
  }

  return { configured: true, warning: null };
}

/**
 * Validates and initializes VAPID credentials for `web-push`, logging clear diagnostics on missing or malformed keys.
 */
export function ensureVapidConfigured(): { configured: boolean; error?: string } {
  const publicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    process.env.VAPID_PUBLIC_KEY ||
    VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY || VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || VAPID_SUBJECT;

  if (!publicKey || !privateKey) {
    const missingMsg =
      'VAPID_PRIVATE_KEY belum dikonfigurasi di server. Set VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY untuk pengiriman Web Push latar belakang.';
    console.warn(`[WebPush VAPID] ${missingMsg}`);
    vapidConfigured = false;
    return { configured: false, error: missingMsg };
  }

  if (!/^(mailto:|https:\/\/)/i.test(subject)) {
    const subjectMsg = `VAPID_SUBJECT tidak valid ("${subject}"). Gunakan format mailto: atau https://.`;
    console.error(`[WebPush VAPID] ${subjectMsg}`);
    vapidConfigured = false;
    return { configured: false, error: subjectMsg };
  }

  if (vapidConfigured && lastAppliedPrivateKey === privateKey) {
    return { configured: true };
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    lastAppliedPrivateKey = privateKey;
    return { configured: true };
  } catch (e: unknown) {
    const detail = e instanceof Error ? e.message : String(e);
    const errMsg = `Konfigurasi VAPID tidak valid: ${detail}`;
    console.error(`[WebPush VAPID] ${errMsg}`);
    vapidConfigured = false;
    return { configured: false, error: errMsg };
  }
}

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  ensureVapidConfigured();
}

export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userId?: string;
  userAgent?: string;
}

function isLocalPushFallbackEnabled(): boolean {
  if (process.env.NODE_ENV === 'production' && Boolean(process.env.DATABASE_URL)) {
    return false;
  }
  return true;
}

function getLocalPushDbPath(): string {
  return path.join(process.cwd(), '.focient_local_push_db.json');
}

interface LocalPushSubscriptionRecord extends StoredPushSubscription {
  id?: string;
  createdAt?: string;
}

interface LocalPushDb {
  webPushSubscriptions: LocalPushSubscriptionRecord[];
}

function getWebPushErrorDetails(err: unknown): {
  message: string;
  statusCode?: number;
  body?: string;
} {
  if (err && typeof err === 'object') {
    const rec = err as { message?: unknown; statusCode?: unknown; body?: unknown };
    const statusCode = typeof rec.statusCode === 'number' ? rec.statusCode : undefined;
    const body = typeof rec.body === 'string' ? rec.body : undefined;
    const baseMsg = typeof rec.message === 'string' ? rec.message : 'Push delivery failed';
    if (statusCode === 401 || statusCode === 403 || /vapid/i.test(baseMsg) || (body && /vapid/i.test(body))) {
      console.error(
        `[WebPush VAPID] Push service rejected VAPID credentials (HTTP ${statusCode ?? 'unknown'}): ${baseMsg}${
          body ? ` | ${body}` : ''
        }`
      );
    }
    return {
      message: baseMsg,
      statusCode,
      body,
    };
  }
  return { message: 'Push delivery failed' };
}

function readLocalDb(): LocalPushDb {
  if (!isLocalPushFallbackEnabled()) {
    return { webPushSubscriptions: [] };
  }
  const p = getLocalPushDbPath();
  if (!fs.existsSync(p)) {
    return { webPushSubscriptions: [] };
  }
  try {
    const data = JSON.parse(fs.readFileSync(p, 'utf-8')) as Partial<LocalPushDb>;
    return {
      webPushSubscriptions: Array.isArray(data.webPushSubscriptions)
        ? data.webPushSubscriptions.filter((s) => Boolean(s?.endpoint))
        : [],
    };
  } catch {
    return { webPushSubscriptions: [] };
  }
}

function writeLocalDb(data: LocalPushDb): void {
  if (!isLocalPushFallbackEnabled()) return;
  try {
    fs.writeFileSync(getLocalPushDbPath(), JSON.stringify(data, null, 2), 'utf-8');
  } catch {
    // ignore read-only filesystem
  }
}

/**
 * Saves a browser Web Push subscription for a user (supporting both Prisma & local JSON fallback)
 */
export async function savePushSubscription(
  userId: string,
  subscription: {
    endpoint: string;
    keys: {
      p256dh: string;
      auth: string;
    };
  },
  userAgent?: string
): Promise<boolean> {
  let savedInPrisma = false;

  try {
    if (process.env.DATABASE_URL) {
      await prisma.deviceToken.upsert({
        where: { token: subscription.endpoint },
        create: {
          userId,
          token: subscription.endpoint,
          platform: 'WEB',
          deviceInfo: JSON.stringify({
            keys: subscription.keys,
            userAgent: userAgent || 'Browser PWA',
          }),
        },
        update: {
          userId,
          platform: 'WEB',
          deviceInfo: JSON.stringify({
            keys: subscription.keys,
            userAgent: userAgent || 'Browser PWA',
          }),
          updatedAt: new Date(),
        },
      });
      savedInPrisma = true;
    }
  } catch (err) {
    // fallback to local file
  }

  if (!isLocalPushFallbackEnabled()) {
    return savedInPrisma;
  }

  // Mirror to dedicated local push DB in dev & test environments
  try {
    const db = readLocalDb();
    if (!Array.isArray(db.webPushSubscriptions)) {
      db.webPushSubscriptions = [];
    }
    const filtered = db.webPushSubscriptions.filter(
      (s) => s.endpoint !== subscription.endpoint
    );
    filtered.push({
      id: `sub_${Date.now()}`,
      userId,
      endpoint: subscription.endpoint,
      keys: subscription.keys,
      userAgent: userAgent || 'Browser PWA',
      createdAt: new Date().toISOString(),
    });
    db.webPushSubscriptions = filtered;
    writeLocalDb(db);
    return true;
  } catch {
    return savedInPrisma;
  }
}

/**
 * Retrieves all valid Web Push subscriptions for a given user
 */
export async function getUserPushSubscriptions(
  userId: string
): Promise<StoredPushSubscription[]> {
  const results: StoredPushSubscription[] = [];
  const seenEndpoints = new Set<string>();

  // 1. Try Prisma DB
  try {
    if (process.env.DATABASE_URL) {
      const records = await prisma.deviceToken.findMany({
        where: { userId, platform: 'WEB' },
      });
      for (const r of records) {
        if (r.deviceInfo) {
          try {
            const parsed = JSON.parse(r.deviceInfo);
            if (parsed.keys?.p256dh && parsed.keys?.auth) {
              results.push({
                endpoint: r.token,
                keys: parsed.keys,
                userId: r.userId,
                userAgent: parsed.userAgent,
              });
              seenEndpoints.add(r.token);
            }
          } catch {
            // invalid JSON
          }
        }
      }
    }
  } catch {
    // fallback
  }

  // 2. Try Local DB
  try {
    const db = readLocalDb();
    if (Array.isArray(db.webPushSubscriptions)) {
      for (const s of db.webPushSubscriptions) {
        if (s.userId === userId && !seenEndpoints.has(s.endpoint)) {
          if (s.keys?.p256dh && s.keys?.auth) {
            results.push({
              endpoint: s.endpoint,
              keys: s.keys,
              userId: s.userId,
              userAgent: s.userAgent,
            });
            seenEndpoints.add(s.endpoint);
          }
        }
      }
    }
  } catch {
    // ignore
  }

  return results;
}

/**
 * Removes a dead / expired subscription from both stores (optionally scoped strictly to userId)
 */
export async function removePushSubscription(endpoint: string, userId?: string): Promise<void> {
  try {
    if (process.env.DATABASE_URL) {
      await prisma.deviceToken.deleteMany({
        where: userId ? { token: endpoint, userId } : { token: endpoint },
      });
    }
  } catch {
    // ignore
  }

  try {
    const db = readLocalDb();
    if (Array.isArray(db.webPushSubscriptions)) {
      db.webPushSubscriptions = db.webPushSubscriptions.filter((s) =>
        userId ? !(s.endpoint === endpoint && s.userId === userId) : s.endpoint !== endpoint
      );
      writeLocalDb(db);
    }
  } catch {
    // ignore
  }
}

export interface WebPushNotificationPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  url?: string;
  tag?: string;
  category?: 'task' | 'workload' | 'summary' | 'rest';
  taskId?: string;
  taskTitle?: string;
  startHourDisplay?: string;
  targetEndHHmm?: string;
  locale?: 'id' | 'en';
  requireInteraction?: boolean;
  renotify?: boolean;
  silent?: boolean;
  actions?: Array<{ action: string; title: string }>;
  timestamp?: number;
}

export type PushNotificationSender = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string
) => Promise<unknown>;

/**
 * Retrieves all registered Web Push subscriptions across all users and local guest devices
 */
export async function getAllPushSubscriptions(): Promise<StoredPushSubscription[]> {
  const results: StoredPushSubscription[] = [];
  const seenEndpoints = new Set<string>();

  // 1. Try Prisma DB
  try {
    if (process.env.DATABASE_URL) {
      const records = await prisma.deviceToken.findMany({
        where: { platform: 'WEB' },
      });
      for (const r of records) {
        if (r.deviceInfo) {
          try {
            const parsed = JSON.parse(r.deviceInfo);
            if (parsed.keys?.p256dh && parsed.keys?.auth) {
              results.push({
                endpoint: r.token,
                keys: parsed.keys,
                userId: r.userId,
                userAgent: parsed.userAgent,
              });
              seenEndpoints.add(r.token);
            }
          } catch {
            // invalid JSON
          }
        }
      }
    }
  } catch {
    // fallback
  }

  // 2. Try Local DB
  try {
    const db = readLocalDb();
    if (Array.isArray(db.webPushSubscriptions)) {
      for (const s of db.webPushSubscriptions) {
        if (!seenEndpoints.has(s.endpoint)) {
          if (s.keys?.p256dh && s.keys?.auth) {
            results.push({
              endpoint: s.endpoint,
              keys: s.keys,
              userId: s.userId,
              userAgent: s.userAgent,
            });
            seenEndpoints.add(s.endpoint);
          }
        }
      }
    }
  } catch {
    // ignore
  }

  return results;
}

/**
 * Sends a native Web Push notification to all active devices (broadcast / testing).
 */
export async function sendWebPushBroadcast(
  payload: WebPushNotificationPayload,
  customSender?: PushNotificationSender
): Promise<{
  success: boolean;
  sentCount: number;
  removedExpiredCount: number;
  errors: string[];
}> {
  if (!customSender) {
    const vapidCheck = ensureVapidConfigured();
    if (!vapidCheck.configured) {
      return {
        success: false,
        sentCount: 0,
        removedExpiredCount: 0,
        errors: [vapidCheck.error || 'VAPID_PRIVATE_KEY belum dikonfigurasi di server.'],
      };
    }
  }

  const subscriptions = await getAllPushSubscriptions();
  if (subscriptions.length === 0) {
    return { success: true, sentCount: 0, removedExpiredCount: 0, errors: [] };
  }

  const payloadString = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/icon-192x192.png',
    url: payload.url || '/today',
    tag: payload.tag || `focient-notification-${Date.now()}`,
    taskId: payload.taskId,
    taskTitle: payload.taskTitle,
    startHourDisplay: payload.startHourDisplay,
    targetEndHHmm: payload.targetEndHHmm,
    locale: payload.locale,
    requireInteraction: payload.requireInteraction,
    renotify: payload.renotify,
    silent: payload.silent,
    actions: payload.actions,
    timestamp: payload.timestamp || Date.now(),
  });

  const dispatch: PushNotificationSender =
    customSender || ((sub, body) => webpush.sendNotification(sub, body));

  let sentCount = 0;
  let removedExpiredCount = 0;
  const errors: string[] = [];

  for (const sub of subscriptions) {
    try {
      await dispatch(
        {
          endpoint: sub.endpoint,
          keys: sub.keys,
        },
        payloadString
      );
      sentCount++;
    } catch (err: unknown) {
      const details = getWebPushErrorDetails(err);
      errors.push(details.message);
      if (details.statusCode === 404 || details.statusCode === 410) {
        console.info(
          `[WebPush] Removing expired push token (HTTP ${details.statusCode}): ${sub.endpoint}`
        );
        await removePushSubscription(sub.endpoint);
        removedExpiredCount++;
      }
    }
  }

  return {
    success: sentCount > 0 || subscriptions.length === removedExpiredCount,
    sentCount,
    removedExpiredCount,
    errors,
  };
}

/**
 * Sends a native Web Push notification to all active devices of a user.
 * Automatically cleans up expired tokens returning HTTP 404 or 410 from `device_tokens`.
 */
export async function sendWebPushToUser(
  userId: string,
  payload: WebPushNotificationPayload,
  customSender?: PushNotificationSender
): Promise<{
  success: boolean;
  sentCount: number;
  removedExpiredCount: number;
  errors: string[];
}> {
  if (!customSender) {
    const vapidCheck = ensureVapidConfigured();
    if (!vapidCheck.configured) {
      return {
        success: false,
        sentCount: 0,
        removedExpiredCount: 0,
        errors: [vapidCheck.error || 'VAPID_PRIVATE_KEY belum dikonfigurasi di server.'],
      };
    }
  }

  const subscriptions = await getUserPushSubscriptions(userId);
  if (subscriptions.length === 0) {
    return { success: true, sentCount: 0, removedExpiredCount: 0, errors: [] };
  }

  const payloadString = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/icon-192x192.png',
    url: payload.url || '/today',
    tag: payload.tag || `focient-notification-${Date.now()}`,
    taskId: payload.taskId,
    taskTitle: payload.taskTitle,
    startHourDisplay: payload.startHourDisplay,
    targetEndHHmm: payload.targetEndHHmm,
    locale: payload.locale,
    requireInteraction: payload.requireInteraction,
    renotify: payload.renotify,
    silent: payload.silent,
    actions: payload.actions,
    timestamp: payload.timestamp || Date.now(),
  });

  const dispatch: PushNotificationSender =
    customSender || ((sub, body) => webpush.sendNotification(sub, body));

  let sentCount = 0;
  let removedExpiredCount = 0;
  const errors: string[] = [];

  for (const sub of subscriptions) {
    try {
      await dispatch(
        {
          endpoint: sub.endpoint,
          keys: sub.keys,
        },
        payloadString
      );
      sentCount++;
    } catch (err: unknown) {
      const details = getWebPushErrorDetails(err);
      errors.push(details.message);
      // 404 or 410 means subscription expired or PWA uninstalled -> purge from device_tokens immediately
      if (details.statusCode === 404 || details.statusCode === 410) {
        console.info(
          `[WebPush] Removing expired user push token (HTTP ${details.statusCode}): ${sub.endpoint}`
        );
        await removePushSubscription(sub.endpoint, userId);
        removedExpiredCount++;
      }
    }
  }

  return {
    success: sentCount > 0 || subscriptions.length === removedExpiredCount,
    sentCount,
    removedExpiredCount,
    errors,
  };
}
