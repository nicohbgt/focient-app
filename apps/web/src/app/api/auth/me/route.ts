import { NextResponse } from 'next/server';
import { prisma } from '@focient/database';
import {
  extractTokenFromRequest,
  verifySession,
  findLocalUserById,
  getCategoriesFromLocalDb,
} from '../../../../lib/auth-server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const token = extractTokenFromRequest(request);
  if (!token) {
    return NextResponse.json(
      { success: false, message: 'Tidak ada sesi aktif. Header otentikasi diperlukan.' },
      { status: 401 }
    );
  }

  const { valid, user, message } = await verifySession(token);
  if (!valid || !user) {
    return NextResponse.json(
      { success: false, message: message || 'Sesi telah berakhir atau tidak valid.' },
      { status: 401 }
    );
  }

  // 1. Try finding full profile from Prisma
  let fullUser: any = null;
  try {
    fullUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: { categories: true, notificationPreference: true },
    });
  } catch {
    // PostgreSQL is offline
  }

  const localUser = findLocalUserById(user.id);

  // 2. Fall back to local store
  if (!fullUser) {
    fullUser = localUser;
  }

  if (!fullUser) {
    // If not found in either, still return session user
    fullUser = user;
  }

  const isOnboarding = !fullUser.isOnboardingCompleted;
  const start = isOnboarding ? (fullUser.startWorkTime || fullUser.workHourStart || '') : (fullUser.startWorkTime || fullUser.workHourStart || '09:00');
  const end = isOnboarding ? (fullUser.endWorkTime || fullUser.workHourEnd || '') : (fullUser.endWorkTime || fullUser.workHourEnd || '17:00');
  const quietStart =
    fullUser.notificationPreference?.quietHoursStart ||
    localUser?.quietHourStart ||
    fullUser.quietHourStart ||
    '';
  const quietEnd =
    fullUser.notificationPreference?.quietHoursEnd ||
    localUser?.quietHourEnd ||
    fullUser.quietHourEnd ||
    '';
  const resolvedWeekStart =
    fullUser.weekStartDay ||
    localUser?.weekStartDay ||
    (user as any).weekStartDay ||
    'monday';
  const resolvedQuietEnabled =
    typeof fullUser.notificationPreference?.quietHourEnabled === 'boolean'
      ? fullUser.notificationPreference.quietHourEnabled
      : (localUser?.quietHourEnabled ?? Boolean(quietStart && quietEnd));

  return NextResponse.json({
    success: true,
    user: {
      id: fullUser.id,
      name: fullUser.name,
      username: fullUser.username || fullUser.name,
      email: fullUser.email,
      roleArchetype: fullUser.roleArchetype || '',
      occupancy: fullUser.occupancy || fullUser.roleArchetype || '',
      workingRhythm: fullUser.workingRhythm || '',
      schedulingStyle: fullUser.schedulingStyle || '',
      workHoursLimit: fullUser.workHoursLimit || 8.0,
      startWorkTime: start,
      endWorkTime: end,
      workHourStart: start,
      workHourEnd: end,
      dailyCapacityMinutes: fullUser.dailyCapacityMinutes || 480,
      restTimePerTask: fullUser.restTimePerTask ?? 10,
      quietHourStart: quietStart,
      quietHourEnd: quietEnd,
      quietHourEnabled: resolvedQuietEnabled,
      weekStartDay: resolvedWeekStart,
      isOnboardingCompleted: Boolean(fullUser.isOnboardingCompleted),
      categories: Array.isArray(fullUser.categories) && fullUser.categories.length > 0
        ? fullUser.categories.map((c: any) => ({
            id: c.id,
            name: c.name,
            colorToken: c.colorToken || c.colorHex,
            isDefault: c.isDefault,
          }))
        : getCategoriesFromLocalDb(user.id),
      avatarUrl: fullUser.avatarUrl || localUser?.avatarUrl || user.avatarUrl || '',
      provider: fullUser.provider || localUser?.provider || (user as any).provider || 'credentials',
    },
  });
}
