import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema, type User } from '@focient/database';
import { clampString, validateOriginForMutation } from '../../../../lib/security';
import { isValidTime24 } from '../../../../lib/date-utils';
import {
  extractTokenFromRequest,
  verifySession,
  findLocalUserById,
  saveUserToLocalDb,
  saveCategoriesToLocalDb,
  getCategoriesFromLocalDb,
  resolveCategoryFocusTypeByName,
  resolveCategoryScheduleWindowByName,
  isDbAvailable,
  withDbTimeout,
  handleDbError,
  type CategoryScheduleWindowValue,
} from '../../../../lib/auth-server';

type SelectedCategoryInput =
  | string
  | {
      name: string;
      colorHex?: string;
      focusType?: string;
      scheduleWindow?: CategoryScheduleWindowValue;
      isDefault?: boolean;
    };

function resolveCategoryColorHex(item: SelectedCategoryInput, catName: string): string {
  if (typeof item === 'object' && item.colorHex) return item.colorHex;
  const lower = catName.toLowerCase();
  if (lower.includes('strategic') || lower.includes('fokus')) return '#7C3AED';
  if (lower.includes('communication') || lower.includes('komunikasi')) return '#0284C7';
  if (lower.includes('admin')) return '#64748B';
  return '#059669';
}

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    if (!validateOriginForMutation(request).valid) {
      return NextResponse.json(
        { error: 'Forbidden', message: 'Permintaan lintas origin tidak diizinkan.' },
        { status: 403 }
      );
    }

    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Header otorisasi Bearer diperlukan.' },
        { status: 401 }
      );
    }

    const { valid, user, message } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json(
        { error: 'Unauthorized', message: message || 'Sesi otorisasi telah berakhir atau tidak valid.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawJob = clampString(body?.job, 64);
    const roleArchetype = clampString(body?.roleArchetype, 64) || rawJob || 'General';
    const occupancy = clampString(body?.occupancy, 64) || rawJob || roleArchetype || 'General';

    const parsedWorkHours = Number(body?.workHoursLimit ?? 8.0);
    const workHoursLimit = Number.isFinite(parsedWorkHours)
      ? Math.min(16, Math.max(1, parsedWorkHours))
      : 8.0;

    const startWorkTime =
      typeof body?.startWorkTime === 'string' && isValidTime24(body.startWorkTime.trim())
        ? body.startWorkTime.trim()
        : '09:00';
    const endWorkTime =
      typeof body?.endWorkTime === 'string' && isValidTime24(body.endWorkTime.trim())
        ? body.endWorkTime.trim()
        : '17:00';

    const rawCategories = Array.isArray(body?.selectedCategories)
      ? body.selectedCategories.slice(0, 20)
      : [
          'Deep Focus & Core Work',
          'Team Communication & Sync',
          'Administrative & Daily Planning',
          'Personal Errands & Recovery',
        ];
    const selectedCategories = rawCategories as SelectedCategoryInput[];

    const allowedRhythms = new Set(['Early Bird', 'Steady Pacer', 'Night Owl']);
    const workingRhythm =
      typeof body?.workingRhythm === 'string' && allowedRhythms.has(body.workingRhythm)
        ? body.workingRhythm
        : 'Early Bird';

    const allowedStyles = new Set(['Structured', 'Flexible']);
    const schedulingStyle =
      typeof body?.schedulingStyle === 'string' && allowedStyles.has(body.schedulingStyle)
        ? body.schedulingStyle
        : 'Structured';

    const rawRest = body?.restTimeMinutesPerTask ?? body?.restTimePerTask ?? 10;
    const restTimeMinutesPerTask = Number.isFinite(Number(rawRest))
      ? Math.min(60, Math.max(0, Math.round(Number(rawRest))))
      : 10;

    const quietHourStart =
      typeof body?.quietHourStart === 'string' && isValidTime24(body.quietHourStart.trim())
        ? body.quietHourStart.trim()
        : '';
    const quietHourEnd =
      typeof body?.quietHourEnd === 'string' && isValidTime24(body.quietHourEnd.trim())
        ? body.quietHourEnd.trim()
        : '';
    const quietHourEnabled =
      typeof body?.quietHourEnabled === 'boolean' ? body.quietHourEnabled : true;

    const dailyCapacityMinutes = Math.round(workHoursLimit * 60);

    // 1. Update user profile in PostgreSQL database
    let updatedDbUser: User | null = null;
    let persistedDbCategories: Array<{
      id: string;
      name: string;
      colorHex: string;
      focusType: string;
      scheduleWindow: CategoryScheduleWindowValue;
      isDefault: boolean;
    }> | null = null;

    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        updatedDbUser = await withDbTimeout(
          prisma.user.update({
            where: { id: user.id },
            data: {
              roleArchetype,
              occupancy,
              workingRhythm,
              schedulingStyle,
              workHoursLimit,
              startWorkTime,
              endWorkTime,
              workHourStart: startWorkTime,
              workHourEnd: endWorkTime,
              dailyCapacityMinutes,
              restTimePerTask: restTimeMinutesPerTask,
              isOnboardingCompleted: true,
            },
          }),
          10000
        );

        // 2. Persist initial user categories scoped strictly to user.id in batch
        if (selectedCategories.length > 0) {
          const existingCats = await withDbTimeout(
            prisma.category.findMany({
              where: { userId: user.id },
              select: { name: true },
            }),
            10000
          );
          const existingNames = new Set(existingCats.map((c) => c.name));
          const toInsert = selectedCategories
            .map((item) => {
              const catName = clampString(typeof item === 'string' ? item : item?.name, 64) || '';
              const scheduleWindow =
                typeof item === 'object' &&
                (item.scheduleWindow === 'active_hours' || item.scheduleWindow === 'outside_active_hours')
                  ? item.scheduleWindow
                  : resolveCategoryScheduleWindowByName(catName);
              const rawHex = resolveCategoryColorHex(item, catName);
              const colorToken = /^#[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex : '#059669';
              return {
                userId: user.id,
                name: catName,
                colorToken,
                scheduleWindow,
                isDefault:
                  typeof item === 'object' && item.isDefault !== undefined ? item.isDefault : true,
              };
            })
            .filter((row) => row.name && !existingNames.has(row.name));

          if (toInsert.length > 0) {
            await withDbTimeout(
              prisma.category.createMany({ data: toInsert }),
              10000
            );
          }
        }

        const allDbCats = await withDbTimeout(
          prisma.category.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: 'asc' },
          }),
          10000
        );
        persistedDbCategories = allDbCats.map((c) => ({
          id: c.id,
          name: c.name,
          colorHex: c.colorToken,
          focusType: resolveCategoryFocusTypeByName(c.name),
          scheduleWindow:
            c.scheduleWindow === 'outside_active_hours' ? 'outside_active_hours' : 'active_hours',
          isDefault: c.isDefault,
        }));

        // 3. Persist Quiet Hours in NotificationPreference
        await withDbTimeout(
          prisma.notificationPreference.upsert({
            where: { userId: user.id },
            update: {
              ...(quietHourStart ? { quietHoursStart: quietHourStart } : {}),
              ...(quietHourEnd ? { quietHoursEnd: quietHourEnd } : {}),
              quietHourEnabled,
            },
            create: {
              userId: user.id,
              focusReminders: true,
              capacityAlerts: true,
              rippleSuggestions: true,
              dailySummary: true,
              quietHoursStart: quietHourStart || '22:00',
              quietHoursEnd: quietHourEnd || '07:00',
              quietHourEnabled,
            },
          }),
          10000
        );

        // 4. Upsert user capacity for today
        const today = new Date().toISOString().split('T')[0];
        await withDbTimeout(
          prisma.workloadDaily.upsert({
            where: { userId_date: { userId: user.id, date: today } },
            update: {
              maxDailyMinutes: dailyCapacityMinutes,
              capacityMinutes: dailyCapacityMinutes,
            },
            create: {
              userId: user.id,
              date: today,
              targetDate: new Date(`${today}T00:00:00.000Z`),
              maxDailyMinutes: dailyCapacityMinutes,
              capacityMinutes: dailyCapacityMinutes,
              allocatedMinutes: 0,
              capacityPercentage: 0,
              status: 'LIGHT',
            },
          }),
          10000
        );
      } catch (dbErr) {
        handleDbError(dbErr);
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json(
            {
              success: false,
              error: 'ServiceUnavailable',
              message: 'Gagal menyimpan konfigurasi onboarding ke database. Silakan coba lagi.',
            },
            { status: 503 }
          );
        }
      }
    }

    // 4. Update file-backed persistent local user store & categories
    const localUser = findLocalUserById(user.id);
    if (localUser) {
      localUser.roleArchetype = roleArchetype;
      localUser.occupancy = occupancy;
      localUser.workingRhythm = workingRhythm;
      localUser.schedulingStyle = schedulingStyle;
      localUser.startWorkTime = startWorkTime;
      localUser.endWorkTime = endWorkTime;
      localUser.workHourStart = startWorkTime;
      localUser.workHourEnd = endWorkTime;
      localUser.dailyCapacityMinutes = dailyCapacityMinutes;
      localUser.restTimePerTask = Number(restTimeMinutesPerTask);
      localUser.quietHourStart = quietHourStart;
      localUser.quietHourEnd = quietHourEnd;
      localUser.quietHourEnabled = quietHourEnabled;
      localUser.isOnboardingCompleted = true;
      saveUserToLocalDb(localUser);
    }

    if (Array.isArray(selectedCategories) && selectedCategories.length > 0) {
      const catObjects = (selectedCategories as SelectedCategoryInput[]).map((item) => {
        const catName = typeof item === 'string' ? item : item.name;
        const colorHex = resolveCategoryColorHex(item, catName);
        const focusType =
          typeof item === 'object' && item.focusType
            ? item.focusType
            : resolveCategoryFocusTypeByName(catName);
        const scheduleWindow =
          typeof item === 'object' &&
          (item.scheduleWindow === 'active_hours' || item.scheduleWindow === 'outside_active_hours')
            ? item.scheduleWindow
            : resolveCategoryScheduleWindowByName(catName);
        return {
          name: catName,
          colorHex,
          focusType,
          scheduleWindow,
          isDefault: typeof item === 'object' && item.isDefault !== undefined ? item.isDefault : true,
        };
      });
      saveCategoriesToLocalDb(user.id, catObjects);
    }

    const savedCategories = persistedDbCategories ?? getCategoriesFromLocalDb(user.id);
    const sessionUserMeta = user as Partial<User>;

    const updatedUser = {
      id: user.id,
      name: updatedDbUser?.name || user.name,
      username: updatedDbUser?.username || sessionUserMeta.username || user.name,
      email: updatedDbUser?.email || user.email,
      avatarUrl: updatedDbUser?.avatarUrl || sessionUserMeta.avatarUrl || '',
      provider: updatedDbUser?.provider || sessionUserMeta.provider || 'credentials',
      roleArchetype,
      occupancy,
      workingRhythm,
      schedulingStyle,
      workHoursLimit: Number(workHoursLimit),
      startWorkTime,
      endWorkTime,
      workHourStart: startWorkTime,
      workHourEnd: endWorkTime,
      dailyCapacityMinutes,
      restTimePerTask: Number(restTimeMinutesPerTask),
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      isOnboardingCompleted: true,
      categories: savedCategories,
    };

    return NextResponse.json({
      success: true,
      message: 'Onboarding berhasil diselesaikan.',
      user: updatedUser,
      categories: savedCategories,
    });
  } catch (error) {
    console.error('POST /api/onboarding/complete error:', error);
    return NextResponse.json(
      { error: 'Gagal menyelesaikan onboarding ke database.' },
      { status: 500 }
    );
  }
}
