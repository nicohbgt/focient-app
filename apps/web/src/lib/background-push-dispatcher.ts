import crypto from 'node:crypto';
import { prisma } from '@focient/database';
import { normalizeTimezone } from '@focient/contracts';
import {
  getNotificationsFromLocalDb,
  isDbAvailable,
  readLocalDb,
  safePrismaQuery,
  saveNotificationToLocalDb,
} from './auth-server';
import {
  isTaskCompletedOnDate,
  isTaskOnDate,
  isTimeOverlappingQuietHours,
  normalizeTime24Input,
  normalizeToISODate,
  parseTime24ToMinutes,
} from './date-utils';
import {
  ensureVapidConfigured,
  sendWebPushToUser,
  type PushNotificationSender,
} from './web-push';

export type DispatchWindowKey = 'upcoming_10m' | 'start_now';

export interface UserLocalClock {
  timezone: string;
  dateISO: string;
  timeHHmm: string;
  currentMinutes: number;
  localDateObj: Date;
}

export interface BackgroundPushDispatchOptions {
  now?: Date;
  targetUserId?: string;
  dryRun?: boolean;
  customPushSender?: PushNotificationSender;
}

export interface BackgroundPushDispatchResult {
  success: boolean;
  timestamp: string;
  scannedUsersCount: number;
  candidateTasksCount: number;
  dispatchedTasksCount: number;
  pushSentCount: number;
  skippedDuplicateCount: number;
  skippedQuietHoursCount: number;
  skippedDisabledPrefsCount: number;
  removedExpiredCount: number;
  vapidConfigured: boolean;
  errors: string[];
}

interface NormalizedCandidateTask {
  id: string;
  userId: string;
  title: string;
  durationMinutes: number;
  status: string;
  isBacklog: boolean;
  dateDisplay: string;
  startHourDisplay: string;
  isRecurring: boolean;
  recurrencePattern?: string | null;
  recurrenceDays?: number[];
  recurrenceExcludedDates?: string | string[] | null;
  completedAt?: string;
}

interface NormalizedCandidateUser {
  id: string;
  timezone: string;
  focusReminders: boolean;
  pushNotifications: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  quietHourEnabled: boolean;
  tasks: NormalizedCandidateTask[];
}

/**
 * Generates a deterministic RFC-4122 UUID string for a `(userId, taskId, dateISO, startHHmm, windowKey)` tuple.
 * Guarantees 100% idempotency across both PostgreSQL (`notifications.id` UUID/TEXT) and the local JSON fallback DB
 * without requiring any Prisma schema alterations.
 */
export function buildDeterministicDispatchNotificationId(
  userId: string,
  taskId: string,
  dateISO: string,
  startHHmm: string,
  windowKey: DispatchWindowKey
): string {
  const seed = `focient-bg-dispatch:${userId}:${taskId}:${dateISO}:${startHHmm}:${windowKey}`;
  const hex = crypto.createHash('sha256').update(seed).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Resolves the user's current calendar date and 24-hour clock in their configured IANA timezone.
 */
export function resolveUserLocalClock(now: Date = new Date(), rawTimezone?: string | null): UserLocalClock {
  const timezone = normalizeTimezone(rawTimezone || undefined, 'Asia/Jakarta');

  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });

    const parts = formatter.formatToParts(now);
    const lookup: Record<string, string> = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        lookup[part.type] = part.value;
      }
    }

    const year = lookup.year || String(now.getFullYear());
    const month = (lookup.month || String(now.getMonth() + 1)).padStart(2, '0');
    const day = (lookup.day || String(now.getDate())).padStart(2, '0');
    const rawHour = lookup.hour === '24' ? '00' : (lookup.hour || '00').padStart(2, '0');
    const minute = (lookup.minute || '00').padStart(2, '0');

    const dateISO = `${year}-${month}-${day}`;
    const timeHHmm = `${rawHour}:${minute}`;
    const currentMinutes = Number(rawHour) * 60 + Number(minute);
    const localDateObj = new Date(Number(year), Number(month) - 1, Number(day), 12, 0, 0, 0);

    return {
      timezone,
      dateISO,
      timeHHmm,
      currentMinutes,
      localDateObj,
    };
  } catch {
    const year = String(now.getFullYear());
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hour = String(now.getHours()).padStart(2, '0');
    const minute = String(now.getMinutes()).padStart(2, '0');

    return {
      timezone: 'Asia/Jakarta',
      dateISO: `${year}-${month}-${day}`,
      timeHHmm: `${hour}:${minute}`,
      currentMinutes: Number(hour) * 60 + Number(minute),
      localDateObj: new Date(Number(year), Number(month) - 1, Number(day), 12, 0, 0, 0),
    };
  }
}

/**
 * Normalizes effective Quiet Hours with safe `22:00` - `07:00` fallback when enabled.
 */
function resolveUserQuietHours(
  quietStart?: string | null,
  quietEnd?: string | null,
  quietEnabled: boolean = true
): { enabled: boolean; start: string; end: string } {
  if (!quietEnabled) {
    return {
      enabled: false,
      start: quietStart || '22:00',
      end: quietEnd || '07:00',
    };
  }

  const normStart = normalizeTime24Input(quietStart);
  const normEnd = normalizeTime24Input(quietEnd);

  if (!normStart || !normEnd || normStart === normEnd) {
    return { enabled: true, start: '22:00', end: '07:00' };
  }

  return { enabled: true, start: normStart, end: normEnd };
}

function parseRecurrenceDaysArray(raw?: number[] | string | null): number[] | undefined {
  if (Array.isArray(raw)) {
    const valid = raw.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    return valid.length > 0 ? valid : undefined;
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const valid = parsed.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
        return valid.length > 0 ? valid : undefined;
      }
    } catch {
      const csv = raw
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      return csv.length > 0 ? csv : undefined;
    }
  }
  return undefined;
}

function formatDateInTimezoneToHHmm(dt: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(dt);
    const h = parts.find((p) => p.type === 'hour')?.value || '00';
    const m = parts.find((p) => p.type === 'minute')?.value || '00';
    return `${h === '24' ? '00' : h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  } catch {
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }
}

function formatDateInTimezoneToISO(dt: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(dt);
    const y = parts.find((p) => p.type === 'year')?.value || String(dt.getFullYear());
    const m = (parts.find((p) => p.type === 'month')?.value || String(dt.getMonth() + 1)).padStart(2, '0');
    const d = (parts.find((p) => p.type === 'day')?.value || String(dt.getDate())).padStart(2, '0');
    return `${y}-${m}-${d}`;
  } catch {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }
}

/**
 * Classifies whether a task start time falls into the upcoming 10-minute window (`1..10` min)
 * or the active start window (`-5..0` min grace window for periodic cron ticks).
 */
export function evaluateDispatchTimeWindow(
  taskStartMinutes: number,
  currentMinutes: number
): { windowKey: DispatchWindowKey; deltaMinutes: number } | null {
  const deltaMinutes = taskStartMinutes - currentMinutes;
  if (deltaMinutes >= 1 && deltaMinutes <= 10) {
    return { windowKey: 'upcoming_10m', deltaMinutes };
  }
  if (deltaMinutes >= -5 && deltaMinutes <= 0) {
    return { windowKey: 'start_now', deltaMinutes };
  }
  return null;
}

/**
 * Builds calm, supportive, guilt-free reminder copy for background Web Push delivery.
 */
export function buildBackgroundDispatchCopy(params: {
  taskTitle: string;
  startHHmm: string;
  durationMinutes: number;
  windowKey: DispatchWindowKey;
  deltaMinutes: number;
}): { title: string; body: string } {
  const cleanTitle = params.taskTitle.trim() || 'Sesi Fokus Terjadwal';
  const duration = Math.max(5, Math.round(params.durationMinutes || 25));

  if (params.windowKey === 'upcoming_10m') {
    return {
      title: cleanTitle,
      body: `Dimulai pukul ${params.startHHmm} (${params.deltaMinutes} menit lagi • ${duration} menit). Siapkan ruang fokus Anda dengan tenang.`,
    };
  }

  return {
    title: cleanTitle,
    body: `Jadwal pukul ${params.startHHmm} (${duration} menit) telah tiba. Mari mulai sesi fokus Anda dengan tenang.`,
  };
}

function isLocalFallbackAllowed(): boolean {
  if (process.env.NODE_ENV === 'production' && Boolean(process.env.DATABASE_URL)) {
    return false;
  }
  return true;
}

async function loadCandidateUsersAndTasks(targetUserId?: string): Promise<NormalizedCandidateUser[]> {
  const userMap = new Map<string, NormalizedCandidateUser>();

  // 1. Query PostgreSQL / Supabase via Prisma when DATABASE_URL is configured
  if (isDbAvailable()) {
    const dbUsers = await safePrismaQuery(
      () =>
        prisma.user.findMany({
          where: targetUserId ? { id: targetUserId } : undefined,
          include: {
            notificationPreference: true,
            tasks: {
              where: {
                status: { not: 'COMPLETED' },
                isBacklog: false,
              },
            },
          },
        }),
      () => null,
      10000
    );

    if (Array.isArray(dbUsers)) {
      for (const u of dbUsers) {
        const tz = normalizeTimezone(u.timezone, 'Asia/Jakarta');
        const pref = u.notificationPreference;
        const quiet = resolveUserQuietHours(
          pref?.quietHoursStart,
          pref?.quietHoursEnd,
          pref?.quietHourEnabled ?? true
        );

        const normalizedTasks: NormalizedCandidateTask[] = u.tasks.map((t) => {
          const fallbackDateISO = t.targetDate
            ? formatDateInTimezoneToISO(t.targetDate, tz)
            : t.scheduledStart
            ? formatDateInTimezoneToISO(t.scheduledStart, tz)
            : '';
          const fallbackStartHHmm = t.scheduledStart
            ? formatDateInTimezoneToHHmm(t.scheduledStart, tz)
            : t.startTime
            ? formatDateInTimezoneToHHmm(t.startTime, tz)
            : '';

          return {
            id: t.id,
            userId: u.id,
            title: t.title,
            durationMinutes: t.durationMinutes || 25,
            status: String(t.status || 'TODO').toUpperCase(),
            isBacklog: Boolean(t.isBacklog),
            dateDisplay: t.dateDisplay || fallbackDateISO,
            startHourDisplay: t.startHourDisplay || fallbackStartHHmm,
            isRecurring: Boolean(t.isRecurring),
            recurrencePattern: t.recurrencePattern,
            recurrenceDays: parseRecurrenceDaysArray(t.recurrenceDays),
            recurrenceExcludedDates: t.recurrenceExcludedDates,
            completedAt: t.completedAt ? t.completedAt.toISOString() : undefined,
          };
        });

        userMap.set(u.id, {
          id: u.id,
          timezone: tz,
          focusReminders: pref?.focusReminders ?? true,
          pushNotifications: pref?.pushNotifications ?? true,
          quietHoursStart: quiet.start,
          quietHoursEnd: quiet.end,
          quietHourEnabled: quiet.enabled,
          tasks: normalizedTasks,
        });
      }
    }
  }

  // 2. Merge / fall back to local JSON DB when offline, in local dev, or in test suites
  if (isLocalFallbackAllowed()) {
    const localDb = readLocalDb();
    const localTasksByUser = new Map<string, NormalizedCandidateTask[]>();

    for (const t of localDb.tasks) {
      if (!t || !t.userId) continue;
      if (targetUserId && t.userId !== targetUserId) continue;
      if (t.isBacklog) continue;
      if (String(t.status || '').toUpperCase() === 'COMPLETED') continue;

      const list = localTasksByUser.get(t.userId) || [];
      list.push({
        id: t.id,
        userId: t.userId,
        title: t.title,
        durationMinutes: t.durationMinutes || 25,
        status: String(t.status || 'TODO').toUpperCase(),
        isBacklog: Boolean(t.isBacklog),
        dateDisplay: t.dateDisplay || '',
        startHourDisplay: t.startHourDisplay || '',
        isRecurring: Boolean(t.isRecurring),
        recurrencePattern: t.recurrencePattern,
        recurrenceDays: parseRecurrenceDaysArray(t.recurrenceDays),
        recurrenceExcludedDates: t.recurrenceExcludedDates,
        completedAt: t.completedAt || undefined,
      });
      localTasksByUser.set(t.userId, list);
    }

    for (const u of localDb.users) {
      if (!u || !u.id) continue;
      if (targetUserId && u.id !== targetUserId) continue;

      const existing = userMap.get(u.id);
      const localTasks = localTasksByUser.get(u.id) || [];

      if (existing) {
        const seenTaskIds = new Set(existing.tasks.map((task) => task.id));
        for (const lt of localTasks) {
          if (!seenTaskIds.has(lt.id)) {
            existing.tasks.push(lt);
            seenTaskIds.add(lt.id);
          }
        }
      } else {
        const quiet = resolveUserQuietHours(
          u.quietHourStart,
          u.quietHourEnd,
          u.quietHourEnabled ?? true
        );
        userMap.set(u.id, {
          id: u.id,
          timezone: normalizeTimezone(u.timezone, 'Asia/Jakarta'),
          focusReminders: u.focusReminders ?? true,
          pushNotifications: u.pushNotifications ?? true,
          quietHoursStart: quiet.start,
          quietHoursEnd: quiet.end,
          quietHourEnabled: quiet.enabled,
          tasks: localTasks,
        });
      }
    }

    // Also include tasks belonging to a local session user who hasn't saved settings yet
    for (const [uid, tasks] of localTasksByUser.entries()) {
      if (!userMap.has(uid)) {
        userMap.set(uid, {
          id: uid,
          timezone: 'Asia/Jakarta',
          focusReminders: true,
          pushNotifications: true,
          quietHoursStart: '22:00',
          quietHoursEnd: '07:00',
          quietHourEnabled: true,
          tasks,
        });
      }
    }
  }

  return Array.from(userMap.values());
}

function doesTaskMatchUserDate(task: NormalizedCandidateTask, clock: UserLocalClock): boolean {
  const rawDate = (task.dateDisplay || '').trim();
  const lower = rawDate.toLowerCase();

  if (!task.isRecurring) {
    if (!rawDate) return false;
    if (
      lower === 'today' ||
      lower === 'hari ini' ||
      lower.includes('(today)') ||
      lower.includes('(hari ini)')
    ) {
      return true;
    }
    const normalizedIso = normalizeToISODate(rawDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedIso)) {
      return normalizedIso === clock.dateISO;
    }
  }

  const mappedStatus: 'todo' | 'inProgress' | 'completed' =
    task.status === 'COMPLETED'
      ? 'completed'
      : task.status === 'IN_PROGRESS' || task.status === 'INPROGRESS'
      ? 'inProgress'
      : 'todo';

  if (
    isTaskCompletedOnDate(
      {
        status: mappedStatus,
        isRecurring: task.isRecurring,
        recurrenceExcludedDates: task.recurrenceExcludedDates,
        completedAt: task.completedAt,
      },
      clock.dateISO
    )
  ) {
    return false;
  }

  return isTaskOnDate(
    rawDate,
    clock.localDateObj,
    {
      isRecurring: task.isRecurring,
      recurrencePattern:
        task.recurrencePattern === 'daily' ||
        task.recurrencePattern === 'weekdays' ||
        task.recurrencePattern === 'weekly' ||
        task.recurrencePattern === 'custom'
          ? task.recurrencePattern
          : undefined,
      recurrenceDays: task.recurrenceDays,
      recurrenceExcludedDates: task.recurrenceExcludedDates,
    },
    clock.localDateObj
  );
}

async function hasNotificationAlreadyDispatched(userId: string, notifId: string): Promise<boolean> {
  if (isLocalFallbackAllowed()) {
    const existsLocally = getNotificationsFromLocalDb(userId).some((n) => n.id === notifId);
    if (existsLocally) return true;
  }

  if (isDbAvailable()) {
    const existingDb = await safePrismaQuery(
      () => prisma.notification.findUnique({ where: { id: notifId }, select: { id: true } }),
      () => null,
      8000
    );
    if (existingDb) return true;
  }

  return false;
}

async function persistDispatchedNotification(params: {
  id: string;
  userId: string;
  title: string;
  message: string;
  createdAt: Date;
}): Promise<{ persisted: boolean; duplicateRace: boolean }> {
  let duplicateRace = false;
  let persistedInDb = false;

  if (isDbAvailable()) {
    try {
      await prisma.notification.create({
        data: {
          id: params.id,
          userId: params.userId,
          title: params.title,
          message: params.message,
          type: 'FOCUS_REMINDER',
          isRead: false,
          createdAt: params.createdAt,
        },
      });
      persistedInDb = true;
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'P2002') {
        duplicateRace = true;
        return { persisted: false, duplicateRace: true };
      }
      // Fall through to local fallback in dev/offline environments
    }
  }

  if (isLocalFallbackAllowed()) {
    const localExisting = getNotificationsFromLocalDb(params.userId).some((n) => n.id === params.id);
    if (localExisting) {
      return { persisted: false, duplicateRace: true };
    }
    saveNotificationToLocalDb({
      id: params.id,
      userId: params.userId,
      title: params.title,
      message: params.message,
      type: 'FOCUS_REMINDER',
      isRead: false,
      createdAt: params.createdAt.toISOString(),
    });
    return { persisted: true, duplicateRace };
  }

  return { persisted: persistedInDb, duplicateRace };
}

/**
 * Scans active tasks starting within the next 10 minutes or just entering their start hour,
 * enforces user notification preferences & Quiet Hours, guarantees per-window idempotency,
 * sends Web Push notifications to all registered user `device_tokens`, and stores in `notifications`.
 */
export async function runBackgroundPushDispatch(
  options: BackgroundPushDispatchOptions = {}
): Promise<BackgroundPushDispatchResult> {
  const now = options.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : new Date();
  const vapidStatus = ensureVapidConfigured();
  const users = await loadCandidateUsersAndTasks(options.targetUserId);

  let candidateTasksCount = 0;
  let dispatchedTasksCount = 0;
  let pushSentCount = 0;
  let skippedDuplicateCount = 0;
  let skippedQuietHoursCount = 0;
  let skippedDisabledPrefsCount = 0;
  let removedExpiredCount = 0;
  const errors: string[] = [];

  for (const user of users) {
    if (!user.focusReminders || !user.pushNotifications) {
      skippedDisabledPrefsCount++;
      continue;
    }

    const clock = resolveUserLocalClock(now, user.timezone);

    // Suppress background pushes when the user's current local clock is inside Quiet Hours
    if (
      isTimeOverlappingQuietHours(
        clock.timeHHmm,
        1,
        user.quietHoursStart,
        user.quietHoursEnd,
        user.quietHourEnabled
      )
    ) {
      skippedQuietHoursCount++;
      continue;
    }

    for (const task of user.tasks) {
      if (task.isBacklog || task.status === 'COMPLETED') {
        continue;
      }

      if (!doesTaskMatchUserDate(task, clock)) {
        continue;
      }

      const normalizedStart = normalizeTime24Input(task.startHourDisplay);
      const startMinutes = parseTime24ToMinutes(normalizedStart);
      if (!normalizedStart || startMinutes === null) {
        continue;
      }

      const windowMatch = evaluateDispatchTimeWindow(startMinutes, clock.currentMinutes);
      if (!windowMatch) {
        continue;
      }

      candidateTasksCount++;

      // Also guard against tasks whose scheduled window overlaps Quiet Hours
      if (
        isTimeOverlappingQuietHours(
          normalizedStart,
          task.durationMinutes || 25,
          user.quietHoursStart,
          user.quietHoursEnd,
          user.quietHourEnabled
        )
      ) {
        skippedQuietHoursCount++;
        continue;
      }

      const notifId = buildDeterministicDispatchNotificationId(
        user.id,
        task.id,
        clock.dateISO,
        normalizedStart,
        windowMatch.windowKey
      );

      const alreadySent = await hasNotificationAlreadyDispatched(user.id, notifId);
      if (alreadySent) {
        skippedDuplicateCount++;
        continue;
      }

      const copy = buildBackgroundDispatchCopy({
        taskTitle: task.title,
        startHHmm: normalizedStart,
        durationMinutes: task.durationMinutes || 25,
        windowKey: windowMatch.windowKey,
        deltaMinutes: windowMatch.deltaMinutes,
      });

      if (options.dryRun) {
        dispatchedTasksCount++;
        continue;
      }

      const persistResult = await persistDispatchedNotification({
        id: notifId,
        userId: user.id,
        title: copy.title,
        message: copy.body,
        createdAt: now,
      });

      if (persistResult.duplicateRace) {
        skippedDuplicateCount++;
        continue;
      }

      dispatchedTasksCount++;

      const pushResult = await sendWebPushToUser(
        user.id,
        {
          title: copy.title,
          body: copy.body,
          url: '/today',
          tag: `focient-reminder-${task.id}-${clock.dateISO}-${windowMatch.windowKey}`,
          category: 'task',
          taskId: task.id,
          taskTitle: task.title,
          startHourDisplay: normalizedStart,
          renotify: true,
        },
        options.customPushSender
      );

      pushSentCount += pushResult.sentCount;
      removedExpiredCount += pushResult.removedExpiredCount;
      if (pushResult.errors.length > 0) {
        for (const errMsg of pushResult.errors) {
          if (!errors.includes(errMsg)) {
            errors.push(errMsg);
          }
        }
      }
    }
  }

  return {
    success: true,
    timestamp: now.toISOString(),
    scannedUsersCount: users.length,
    candidateTasksCount,
    dispatchedTasksCount,
    pushSentCount,
    skippedDuplicateCount,
    skippedQuietHoursCount,
    skippedDisabledPrefsCount,
    removedExpiredCount,
    vapidConfigured: vapidStatus.configured,
    errors,
  };
}
