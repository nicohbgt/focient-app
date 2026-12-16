import { NextResponse } from 'next/server';
import { prisma, type NotificationPreference, type User } from '@focient/database';
import { isValidTimezone, normalizeTimezone, type AdaptiveRescheduleMode } from '@focient/contracts';
import {
  extractTokenFromRequest,
  verifySession,
  findLocalUserById,
  saveUserToLocalDb,
  getCategoriesFromLocalDb,
  LocalUserRecord,
  safePrismaQuery,
} from '../../../lib/auth-server';
import { clampString, validateOriginForMutation } from '../../../lib/security';
import { isValidTime24 } from '../../../lib/date-utils';
import { userExecutionContextResolver } from '../../../lib/user-context-resolver';

interface SettingsUserSource {
  id: string;
  name?: string | null;
  username?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  provider?: string | null;
  roleArchetype?: string | null;
  occupancy?: string | null;
  workingRhythm?: string | null;
  schedulingStyle?: string | null;
  startWorkTime?: string | null;
  endWorkTime?: string | null;
  workHourStart?: string | null;
  workHourEnd?: string | null;
  dailyCapacityMinutes?: number | null;
  restTimePerTask?: number | null;
  quietHourStart?: string | null;
  quietHourEnd?: string | null;
  quietHourEnabled?: boolean | null;
  weekStartDay?: string | null;
  timezone?: string | null;
  adaptiveRescheduleMode?: string | null;
  isOnboardingCompleted?: boolean | null;
  notificationPreference?: NotificationPreference | null;
  categories?: unknown[];
}

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Header otorisasi diperlukan.' },
        { status: 401 }
      );
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json(
        { success: false, message: 'Sesi tidak valid atau telah berakhir.' },
        { status: 401 }
      );
    }

    // 1. Try PostgreSQL first with resilient timeout (10000ms for remote pooler)
    let dbUser: SettingsUserSource | null = await safePrismaQuery(
      () =>
        prisma.user.findUnique({
          where: { id: user.id },
          include: { notificationPreference: true, categories: true },
        }),
      () => null,
      10000
    );

    const localUser = findLocalUserById(user.id);

    // 2. Fall back to local store if DB unreachable
    if (!dbUser && localUser) {
      const localCats = getCategoriesFromLocalDb(user.id);
      dbUser = {
        ...localUser,
        categories: localCats,
        notificationPreference: null,
      };
    }

    if (!dbUser) {
      dbUser = user as SettingsUserSource;
    }

    const executionContext = await userExecutionContextResolver.resolve(user.id);
    const sessionUserMeta = user as SettingsUserSource;
    const start = executionContext.workHourStart;
    const end = executionContext.workHourEnd;
    const quietStart = dbUser.notificationPreference?.quietHoursStart ?? executionContext.quietHoursStart;
    const quietEnd = dbUser.notificationPreference?.quietHoursEnd ?? executionContext.quietHoursEnd;
    const resolvedWeekStart =
      dbUser.weekStartDay ||
      localUser?.weekStartDay ||
      sessionUserMeta.weekStartDay ||
      'monday';
    const resolvedTimezone = normalizeTimezone(
      dbUser.timezone || localUser?.timezone || sessionUserMeta.timezone,
      'Asia/Jakarta'
    );
    const rawAdaptiveMode =
      dbUser.adaptiveRescheduleMode ||
      localUser?.adaptiveRescheduleMode ||
      sessionUserMeta.adaptiveRescheduleMode;
    const resolvedAdaptiveMode: AdaptiveRescheduleMode =
      rawAdaptiveMode === 'auto_shift_non_top3' ? 'auto_shift_non_top3' : 'ask_confirmation';

    return NextResponse.json({
      success: true,
      user: {
        id: dbUser.id,
        name: dbUser.name,
        username: dbUser.username || dbUser.name,
        email: dbUser.email,
        avatarUrl: dbUser.avatarUrl || localUser?.avatarUrl || sessionUserMeta.avatarUrl || '',
        provider: dbUser.provider || localUser?.provider || sessionUserMeta.provider || 'credentials',
        roleArchetype: dbUser.roleArchetype || 'General',
        occupancy: dbUser.occupancy || dbUser.roleArchetype || 'General',
        workingRhythm: executionContext.workingRhythm,
        schedulingStyle: executionContext.schedulingStyle,
        adaptiveRescheduleMode: resolvedAdaptiveMode,
        timezone: resolvedTimezone,
        startWorkTime: start,
        endWorkTime: end,
        workHourStart: start,
        workHourEnd: end,
        dailyCapacityMinutes: executionContext.dailyCapacityMinutes,
        restTimePerTask: executionContext.restTimePerTask,
        quietHourStart: quietStart,
        quietHourEnd: quietEnd,
        quietHourEnabled: executionContext.quietHourEnabled,
        weekStartDay: resolvedWeekStart,
        isOnboardingCompleted: Boolean(dbUser.isOnboardingCompleted),
      },
      preferences: dbUser.notificationPreference ? {
        ...dbUser.notificationPreference,
        quietHoursStart: quietStart,
        quietHoursEnd: quietEnd,
      } : {
        focusReminders: executionContext.notifications.focusReminders,
        capacityAlerts: executionContext.notifications.capacityAlerts,
        rippleSuggestions: executionContext.notifications.rippleSuggestions,
        dailySummary: executionContext.notifications.dailySummary,
        pushNotifications: localUser?.pushNotifications ?? true,
        quietHoursStart: quietStart,
        quietHoursEnd: quietEnd,
        quietHourEnabled: executionContext.quietHourEnabled,
      },
      categories: dbUser.categories || getCategoriesFromLocalDb(user.id) || [],
    });
  } catch (error) {
    console.error('GET /api/settings error:', error);
    return NextResponse.json(
      { success: false, message: 'Gagal memuat pengaturan pengguna.' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    if (!validateOriginForMutation(request).valid) {
      return NextResponse.json(
        { success: false, message: 'Permintaan lintas origin tidak diizinkan.' },
        { status: 403 }
      );
    }

    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Header otorisasi diperlukan.' },
        { status: 401 }
      );
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json(
        { success: false, message: 'Sesi tidak valid atau telah berakhir.' },
        { status: 401 }
      );
    }
    const existingExecutionContext = await userExecutionContextResolver.resolve(user.id);

    const body = await request.json().catch(() => ({}));
    const allowedRhythms = new Set(['Early Bird', 'Steady Pacer', 'Night Owl']);
    const allowedStyles = new Set(['Structured', 'Flexible']);

    const name = clampString(body?.name, 80);
    const username = clampString(body?.username, 64);
    const roleArchetype = clampString(body?.roleArchetype, 64);
    const occupancy = clampString(body?.occupancy, 64) || roleArchetype;
    const workingRhythm =
      typeof body?.workingRhythm === 'string' && allowedRhythms.has(body.workingRhythm)
        ? body.workingRhythm
        : undefined;
    const schedulingStyle =
      typeof body?.schedulingStyle === 'string' && allowedStyles.has(body.schedulingStyle)
        ? body.schedulingStyle
        : undefined;

    const startWorkTime =
      typeof body?.startWorkTime === 'string' && isValidTime24(body.startWorkTime.trim())
        ? body.startWorkTime.trim()
        : undefined;
    const endWorkTime =
      typeof body?.endWorkTime === 'string' && isValidTime24(body.endWorkTime.trim())
        ? body.endWorkTime.trim()
        : undefined;

    const rawCapacity = body?.dailyCapacityMinutes;
    const dailyCapacityMinutes =
      rawCapacity !== undefined && Number.isFinite(Number(rawCapacity))
        ? Math.min(480, Math.max(60, Math.round(Number(rawCapacity))))
        : undefined;

    const timezone =
      typeof body?.timezone === 'string' && isValidTimezone(body.timezone.trim())
        ? body.timezone.trim()
        : undefined;

    const adaptiveRescheduleMode: AdaptiveRescheduleMode | undefined =
      body?.adaptiveRescheduleMode === 'ask_confirmation' ||
      body?.adaptiveRescheduleMode === 'auto_shift_non_top3'
        ? body.adaptiveRescheduleMode
        : undefined;

    const rawRest = body?.restTimePerTask;
    const restTimePerTask =
      rawRest !== undefined && Number.isFinite(Number(rawRest))
        ? Math.min(60, Math.max(0, Math.round(Number(rawRest))))
        : undefined;

    const weekStartDay =
      body?.weekStartDay === 'sunday' || body?.weekStartDay === 'monday'
        ? body.weekStartDay
        : undefined;
    const preferences = body?.preferences && typeof body.preferences === 'object' ? body.preferences : undefined;

    const rawQuietStart = body?.quietHourStart || preferences?.quietHoursStart;
    const safeQuietStart =
      typeof rawQuietStart === 'string' && isValidTime24(rawQuietStart.trim())
        ? rawQuietStart.trim()
        : undefined;
    const rawQuietEnd = body?.quietHourEnd || preferences?.quietHoursEnd;
    const safeQuietEnd =
      typeof rawQuietEnd === 'string' && isValidTime24(rawQuietEnd.trim())
        ? rawQuietEnd.trim()
        : undefined;
    const quietHourEnabled =
      typeof body?.quietHourEnabled === 'boolean'
        ? body.quietHourEnabled
        : typeof preferences?.quietHourEnabled === 'boolean'
          ? preferences.quietHourEnabled
          : undefined;

    // Resilient local user store update
    let localUser = findLocalUserById(user.id);
    if (localUser) {
      if (name) localUser.name = name.trim();
      if (username) localUser.username = username.trim();
      if (roleArchetype) localUser.roleArchetype = roleArchetype;
      if (occupancy) localUser.occupancy = occupancy;
      if (workingRhythm) localUser.workingRhythm = workingRhythm;
      if (schedulingStyle) localUser.schedulingStyle = schedulingStyle;
      if (startWorkTime) {
        localUser.startWorkTime = startWorkTime;
        localUser.workHourStart = startWorkTime;
      }
      if (endWorkTime) {
        localUser.endWorkTime = endWorkTime;
        localUser.workHourEnd = endWorkTime;
      }
      if (dailyCapacityMinutes) localUser.dailyCapacityMinutes = Number(dailyCapacityMinutes);
      if (restTimePerTask !== undefined) localUser.restTimePerTask = Number(restTimePerTask);
      if (weekStartDay === 'sunday' || weekStartDay === 'monday') {
        localUser.weekStartDay = weekStartDay;
      }
      if (timezone) {
        localUser.timezone = timezone;
      }
      if (adaptiveRescheduleMode) {
        localUser.adaptiveRescheduleMode = adaptiveRescheduleMode;
      }
      if (safeQuietStart) {
        localUser.quietHourStart = safeQuietStart;
      }
      if (safeQuietEnd) {
        localUser.quietHourEnd = safeQuietEnd;
      }
      if (quietHourEnabled !== undefined) {
        localUser.quietHourEnabled = quietHourEnabled;
      }
      if (typeof preferences?.focusReminders === 'boolean') {
        localUser.focusReminders = preferences.focusReminders;
      }
      if (typeof preferences?.pushNotifications === 'boolean') {
        localUser.pushNotifications = preferences.pushNotifications;
      }
      saveUserToLocalDb(localUser);
    } else {
      const sessionUserMeta = user as SettingsUserSource;
      const createdRecord: LocalUserRecord = {
        id: user.id,
        email: user.email || `${user.id}@focient.local`,
        name: name ? name.trim() : user.name || 'User',
        username: username ? username.trim() : user.name || 'user',
        passwordHash: '',
        roleArchetype: roleArchetype || user.roleArchetype || 'General',
        occupancy: occupancy || user.occupancy || 'General',
        workingRhythm: workingRhythm ?? user.workingRhythm ?? existingExecutionContext.workingRhythm,
        schedulingStyle: schedulingStyle ?? user.schedulingStyle ?? existingExecutionContext.schedulingStyle,
        workHourStart: startWorkTime ?? user.workHourStart ?? existingExecutionContext.workHourStart,
        workHourEnd: endWorkTime ?? user.workHourEnd ?? existingExecutionContext.workHourEnd,
        startWorkTime: startWorkTime ?? user.workHourStart ?? existingExecutionContext.workHourStart,
        endWorkTime: endWorkTime ?? user.workHourEnd ?? existingExecutionContext.workHourEnd,
        dailyCapacityMinutes: dailyCapacityMinutes !== undefined ? Number(dailyCapacityMinutes) : existingExecutionContext.dailyCapacityMinutes,
        restTimePerTask: restTimePerTask !== undefined ? Number(restTimePerTask) : existingExecutionContext.restTimePerTask,
        quietHourStart: safeQuietStart ?? sessionUserMeta.quietHourStart ?? existingExecutionContext.quietHoursStart,
        quietHourEnd: safeQuietEnd ?? sessionUserMeta.quietHourEnd ?? existingExecutionContext.quietHoursEnd,
        quietHourEnabled: quietHourEnabled ?? sessionUserMeta.quietHourEnabled ?? existingExecutionContext.quietHourEnabled,
        weekStartDay: weekStartDay || sessionUserMeta.weekStartDay || 'monday',
        timezone: timezone || normalizeTimezone(sessionUserMeta.timezone, 'Asia/Jakarta'),
        adaptiveRescheduleMode:
          adaptiveRescheduleMode ||
          (sessionUserMeta.adaptiveRescheduleMode === 'auto_shift_non_top3'
            ? 'auto_shift_non_top3'
            : 'ask_confirmation'),
        isOnboardingCompleted: true,
        createdAt: new Date().toISOString(),
      };
      saveUserToLocalDb(createdRecord);
      localUser = createdRecord;
    }

    // Update user profile in PostgreSQL with resilient timeout (10000ms)
    const prismaUpdateData = {
      ...(name && { name: name.trim() }),
      ...(username && { username: username.trim() }),
      ...(roleArchetype && { roleArchetype }),
      ...(occupancy && { occupancy }),
      ...(workingRhythm && { workingRhythm }),
      ...(schedulingStyle && { schedulingStyle }),
      ...(startWorkTime && { startWorkTime, workHourStart: startWorkTime }),
      ...(endWorkTime && { endWorkTime, workHourEnd: endWorkTime }),
      ...(dailyCapacityMinutes !== undefined && {
        dailyCapacityMinutes: Number(dailyCapacityMinutes),
        workHoursLimit: Number(dailyCapacityMinutes) / 60,
      }),
      ...(restTimePerTask !== undefined && { restTimePerTask: Number(restTimePerTask) }),
      ...(weekStartDay && { weekStartDay }),
      ...(timezone && { timezone }),
      ...(adaptiveRescheduleMode && { adaptiveRescheduleMode }),
    };

    let updatedUser: User | null = await safePrismaQuery(
      () =>
        prisma.user.update({
          where: { id: user.id },
          data: prismaUpdateData,
        }),
      () => null,
      10000
    );

    // Fallback: if session user ID differs from DB primary key (e.g. synced Google/local account), update by email
    if (!updatedUser && user.email) {
      updatedUser = await safePrismaQuery(
        () =>
          prisma.user.update({
            where: { email: user.email.toLowerCase().trim() },
            data: prismaUpdateData,
          }),
        () => null,
        10000
      );
    }

    if (!updatedUser && process.env.NODE_ENV === 'production' && Boolean(process.env.DATABASE_URL)) {
      return NextResponse.json(
        { success: false, message: 'Gagal menyimpan pengaturan ke database. Silakan coba lagi.' },
        { status: 503 }
      );
    }

    const dbTargetUserId = updatedUser?.id || user.id;

    // Upsert notification preferences if preferences or quiet-hour fields are provided
    let updatedPreferences: NotificationPreference | null = null;
    if (preferences || safeQuietStart || safeQuietEnd || quietHourEnabled !== undefined) {
      updatedPreferences = await safePrismaQuery(
        () =>
          prisma.notificationPreference.upsert({
            where: { userId: dbTargetUserId },
            update: {
              ...(typeof preferences?.focusReminders === 'boolean' && { focusReminders: preferences.focusReminders }),
              ...(typeof preferences?.capacityAlerts === 'boolean' && { capacityAlerts: preferences.capacityAlerts }),
              ...(typeof preferences?.rippleSuggestions === 'boolean' && { rippleSuggestions: preferences.rippleSuggestions }),
              ...(typeof preferences?.dailySummary === 'boolean' && { dailySummary: preferences.dailySummary }),
              ...(safeQuietStart && { quietHoursStart: safeQuietStart }),
              ...(safeQuietEnd && { quietHoursEnd: safeQuietEnd }),
              ...(quietHourEnabled !== undefined && { quietHourEnabled }),
            },
            create: {
              userId: dbTargetUserId,
              focusReminders: preferences?.focusReminders ?? true,
              capacityAlerts: preferences?.capacityAlerts ?? true,
              rippleSuggestions: preferences?.rippleSuggestions ?? true,
              dailySummary: preferences?.dailySummary ?? true,
              quietHoursStart: safeQuietStart ?? existingExecutionContext.quietHoursStart,
              quietHoursEnd: safeQuietEnd ?? existingExecutionContext.quietHoursEnd,
              quietHourEnabled: quietHourEnabled ?? existingExecutionContext.quietHourEnabled,
            },
          }),
        () => null,
        5000
      );
    }

    const finalUser: SettingsUserSource = (updatedUser || localUser || user) as SettingsUserSource;
    const executionContext = await userExecutionContextResolver.resolve(finalUser.id);
    const sessionUserMeta = user as SettingsUserSource;
    return NextResponse.json({
      success: true,
      message: 'Pengaturan berhasil diperbarui.',
      persistedToDb: Boolean(updatedUser),
      user: {
        id: finalUser.id,
        name: finalUser.name,
        username: finalUser.username || finalUser.name,
        email: finalUser.email,
        avatarUrl: finalUser.avatarUrl || localUser?.avatarUrl || sessionUserMeta.avatarUrl || '',
        provider: finalUser.provider || localUser?.provider || sessionUserMeta.provider || 'credentials',
        roleArchetype: finalUser.roleArchetype,
        occupancy: finalUser.occupancy || finalUser.roleArchetype,
        workingRhythm: executionContext.workingRhythm,
        schedulingStyle: executionContext.schedulingStyle,
        adaptiveRescheduleMode:
          finalUser.adaptiveRescheduleMode === 'auto_shift_non_top3' ||
          adaptiveRescheduleMode === 'auto_shift_non_top3' ||
          localUser?.adaptiveRescheduleMode === 'auto_shift_non_top3'
            ? 'auto_shift_non_top3'
            : 'ask_confirmation',
        timezone: normalizeTimezone(
          finalUser.timezone || timezone || localUser?.timezone || sessionUserMeta.timezone,
          'Asia/Jakarta'
        ),
        startWorkTime: executionContext.workHourStart,
        endWorkTime: executionContext.workHourEnd,
        workHourStart: executionContext.workHourStart,
        workHourEnd: executionContext.workHourEnd,
        dailyCapacityMinutes: executionContext.dailyCapacityMinutes,
        restTimePerTask: executionContext.restTimePerTask,
        quietHourStart: executionContext.quietHoursStart,
        quietHourEnd: executionContext.quietHoursEnd,
        quietHourEnabled: executionContext.quietHourEnabled,
        weekStartDay: finalUser.weekStartDay || weekStartDay || localUser?.weekStartDay || 'monday',
        isOnboardingCompleted: Boolean(finalUser.isOnboardingCompleted),
      },
      preferences: updatedPreferences || preferences || null,
    });
  } catch (error) {
    console.error('PUT /api/settings error:', error);
    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui pengaturan ke database.' },
      { status: 500 }
    );
  }
}
