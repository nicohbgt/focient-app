import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema, type User } from '@focient/database';
import { validateOriginForMutation } from '../../../../lib/security';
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
    const {
      job,
      roleArchetype = job || 'General',
      occupancy = job || roleArchetype || 'General',
      workHoursLimit = 8.0,
      startWorkTime = '09:00',
      endWorkTime = '17:00',
      selectedCategories = [
        'Deep Focus & Core Work',
        'Team Communication & Sync',
        'Administrative & Daily Planning',
        'Personal Errands & Recovery',
      ],
      workingRhythm = 'Early Bird',
      schedulingStyle = 'Structured',
      restTimePerTask = 10,
      restTimeMinutesPerTask = restTimePerTask ?? 10,
      quietHourStart = '',
      quietHourEnd = '',
      quietHourEnabled = true,
    } = body;

    const dailyCapacityMinutes = Math.round(Number(workHoursLimit) * 60);

    // 1. Update user profile in PostgreSQL database
    let updatedDbUser: User | null = null;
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
              workHoursLimit: Number(workHoursLimit),
              startWorkTime,
              endWorkTime,
              workHourStart: startWorkTime,
              workHourEnd: endWorkTime,
              dailyCapacityMinutes,
              restTimePerTask: Number(restTimeMinutesPerTask),
              isOnboardingCompleted: true,
            },
          }),
          10000
        );

        // 2. Persist initial user categories scoped strictly to user.id in batch (avoids N+1 queries)
        if (Array.isArray(selectedCategories) && selectedCategories.length > 0) {
          const existingCats = await withDbTimeout(
            prisma.category.findMany({
              where: { userId: user.id },
              select: { name: true },
            }),
            10000
          );
          const existingNames = new Set(existingCats.map((c) => c.name));
          const toInsert = (selectedCategories as SelectedCategoryInput[])
            .map((item) => {
              const catName = typeof item === 'string' ? item : item.name;
              const scheduleWindow =
                typeof item === 'object' &&
                (item.scheduleWindow === 'active_hours' || item.scheduleWindow === 'outside_active_hours')
                  ? item.scheduleWindow
                  : resolveCategoryScheduleWindowByName(catName);
              return {
                userId: user.id,
                name: catName,
                colorToken: resolveCategoryColorHex(item, catName),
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

        // 3. Upsert user capacity for today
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

    const savedCategories = getCategoriesFromLocalDb(user.id);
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
