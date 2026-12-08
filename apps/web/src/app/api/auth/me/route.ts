import { NextResponse } from 'next/server';
import { prisma, type Category, type NotificationPreference, type User } from '@focient/database';
import {
  extractTokenFromRequest,
  verifySession,
  findLocalUserById,
  getCategoriesFromLocalDb,
  type LocalUserRecord,
} from '../../../../lib/auth-server';

type CategoryLike = Partial<Category> & {
  id: string;
  name: string;
  colorHex?: string;
  scheduleWindow?: string;
  isDefault?: boolean;
};
interface FullUserSource {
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
  workHoursLimit?: number | null;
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
  isOnboardingCompleted?: boolean | null;
  categories?: CategoryLike[];
  notificationPreference?: NotificationPreference | null;
}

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
  let fullUser: FullUserSource | null = null;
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
    fullUser = user as FullUserSource;
  }

  const sessionUserMeta = user as FullUserSource;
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
    sessionUserMeta.weekStartDay ||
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
        ? fullUser.categories.map((c: CategoryLike) => ({
            id: c.id,
            name: c.name,
            colorToken: c.colorToken || c.colorHex,
            scheduleWindow:
              c.scheduleWindow === 'outside_active_hours' ? 'outside_active_hours' : 'active_hours',
            isDefault: c.isDefault,
          }))
        : getCategoriesFromLocalDb(user.id),
      avatarUrl: fullUser.avatarUrl || localUser?.avatarUrl || user.avatarUrl || '',
      provider: fullUser.provider || localUser?.provider || sessionUserMeta.provider || 'credentials',
    },
  });
}
