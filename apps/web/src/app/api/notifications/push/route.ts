import { NextResponse } from 'next/server';
import {
  extractTokenFromRequest,
  saveNotificationToLocalDb,
  verifySession,
} from '../../../../lib/auth-server';
import {
  getUserPushSubscriptions,
  getVapidDiagnosticStatus,
  sendWebPushToUser,
} from '../../../../lib/web-push';
import {
  checkRateLimit,
  clampString,
  getClientIp,
  rateLimitResponse,
  sanitizeInternalPath,
  validateOriginForMutation,
} from '../../../../lib/security';
import { prisma } from '@focient/database';
import { userExecutionContextResolver } from '@/lib/user-context-resolver';

export const dynamic = 'force-dynamic';

function mapCategoryToPrismaType(
  category?: string
): 'FOCUS_REMINDER' | 'CAPACITY_WARNING' | 'DAILY_SUMMARY' | 'RIPPLE_SUGGESTION' {
  switch (category) {
    case 'task':
      return 'FOCUS_REMINDER';
    case 'workload':
      return 'CAPACITY_WARNING';
    case 'summary':
      return 'DAILY_SUMMARY';
    case 'rest':
    default:
      return 'RIPPLE_SUGGESTION';
  }
}

function isWithinQuietHours(start: string, end: string, timezone: string): boolean {
  const toMinutes = (value: string) => {
    const [hours, minutes] = value.split(':').map(Number);
    return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null;
  };
  const startMinutes = toMinutes(start);
  const endMinutes = toMinutes(end);
  if (startMinutes === null || endMinutes === null || startMinutes === endMinutes) return false;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const nowMinutes = Number(parts.find((part) => part.type === 'hour')?.value) * 60 +
    Number(parts.find((part) => part.type === 'minute')?.value);
  return startMinutes < endMinutes
    ? nowMinutes >= startMinutes && nowMinutes < endMinutes
    : nowMinutes >= startMinutes || nowMinutes < endMinutes;
}

export async function POST(request: Request) {
  try {
    if (!validateOriginForMutation(request).valid) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Permintaan lintas origin tidak diizinkan.' },
        { status: 403 }
      );
    }

    const ip = getClientIp(request);
    const rate = checkRateLimit(`web-push:ip:${ip}`, 30, 15 * 60 * 1000);
    if (!rate.allowed) {
      return rateLimitResponse(rate.retryAfterSeconds);
    }

    // 1. Strictly require valid authenticated session (blocks unauthenticated broadcast & IDOR)
    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Sesi aktif diperlukan untuk mengirim notifikasi.' },
        { status: 401 }
      );
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' },
        { status: 401 }
      );
    }
    const executionContext = await userExecutionContextResolver.resolve(user.id);

    const body = await request.json().catch(() => ({}));
    const title = clampString(body?.title, 120);
    const pushBody = clampString(body?.body, 400);
    const safeUrl = sanitizeInternalPath(body?.url, '/today');
    const safeTag = clampString(body?.tag, 64) || 'focient-alert';
    const safeTaskId = typeof body?.taskId === 'string' ? clampString(body.taskId, 80) || undefined : undefined;
    const allowedCategories = new Set(['task', 'workload', 'summary', 'rest']);
    const safeCategory =
      typeof body?.category === 'string' && allowedCategories.has(body.category)
        ? (body.category as 'task' | 'workload' | 'summary' | 'rest')
        : 'task';

    const categoryEnabled =
      safeCategory === 'task' ? executionContext.notifications.focusReminders :
      safeCategory === 'workload' ? executionContext.notifications.capacityAlerts :
      safeCategory === 'summary' ? executionContext.notifications.dailySummary :
      executionContext.notifications.rippleSuggestions;
    if (!categoryEnabled) {
      return NextResponse.json({ success: true, skipped: true, reason: 'notification_preference_disabled' });
    }

    if (!title || !pushBody) {
      return NextResponse.json(
        { success: false, error: 'Parameter title dan body diperlukan.' },
        { status: 400 }
      );
    }
    if (!executionContext.notifications.pushNotifications) {
      return NextResponse.json({ success: true, skipped: true, reason: 'push_notifications_disabled' });
    }
    if (
      executionContext.quietHourEnabled &&
      isWithinQuietHours(
        executionContext.quietHoursStart,
        executionContext.quietHoursEnd,
        executionContext.timezone
      )
    ) {
      return NextResponse.json({ success: true, skipped: true, reason: 'quiet_hours' });
    }

    const vapidDiagnostic = getVapidDiagnosticStatus();

    // 2. Always scope strictly to authenticated user's own devices (never trust client-supplied user IDs)
    const pushResult = await sendWebPushToUser(user.id, {
      title,
      body: pushBody,
      url: safeUrl,
      tag: safeTag,
      category: safeCategory,
      taskId: safeTaskId,
    });

    if (!pushResult.success && pushResult.errors.length > 0) {
      console.warn('[POST /api/notifications/push] Push dispatch issues:', pushResult.errors);
    }

    const activeSubscriptions = await getUserPushSubscriptions(user.id);

    // 3. Record in in-app notification DB scoped strictly to user.id
    const nowIso = new Date().toISOString();
    try {
      if (process.env.DATABASE_URL) {
        await prisma.notification.create({
          data: {
            userId: user.id,
            title,
            message: pushBody,
            type: mapCategoryToPrismaType(safeCategory),
            isRead: false,
          },
        });
      } else {
        saveNotificationToLocalDb({
          id: `notif_push_${Date.now()}`,
          userId: user.id,
          title,
          message: pushBody,
          type: mapCategoryToPrismaType(safeCategory),
          isRead: false,
          createdAt: nowIso,
        });
      }
    } catch {
      // ignore if DB unavailable in offline dev
    }

    return NextResponse.json({
      success: pushResult.success,
      sentCount: pushResult.sentCount,
      registeredDeviceCount: activeSubscriptions.length,
      removedExpiredCount: pushResult.removedExpiredCount,
      vapidConfigured: vapidDiagnostic.configured,
      vapidWarning: vapidDiagnostic.warning,
      errors: pushResult.errors,
      message: !vapidDiagnostic.configured
        ? vapidDiagnostic.warning
        : pushResult.sentCount > 0
        ? `Notifikasi Web Push terkirim ke ${pushResult.sentCount} perangkat Anda.`
        : 'Belum ada perangkat aktif yang berlangganan notifikasi pada akun Anda.',
    });
  } catch (error) {
    console.error('[WebPush POST] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to dispatch push notification' },
      { status: 500 }
    );
  }
}
