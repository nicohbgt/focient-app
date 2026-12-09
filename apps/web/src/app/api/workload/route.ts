import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema } from '@focient/database';
import {
  getDayOfWeekName,
  getWeekDayDate,
  getWeekDayKeys,
  isTaskOnDate,
  WeekStartDay,
} from '@/lib/date-utils';
import { calculateDailyCapacityMetrics } from '@/lib/capacity-calculator';
import { extractTokenFromRequest, verifySession, withDbTimeout } from '@/lib/auth-server';
import type { MobileTask, WorkspaceCategory } from '@/state/focient-types';

export const dynamic = 'force-dynamic';

function mapStatusToUi(status: string): MobileTask['status'] {
  const upper = (status || '').toUpperCase();
  if (upper === 'COMPLETED') return 'completed';
  if (upper === 'IN_PROGRESS') return 'inProgress';
  return 'todo';
}

export async function GET(request: Request) {
  try {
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
        { error: 'Unauthorized', message: message || 'Sesi otorisasi telah berakhir.' },
        { status: 401 }
      );
    }

    await ensureDatabaseSchema();
    const [dbTasks, dbCategories, notifPref] = await withDbTimeout(
      Promise.all([
        prisma.task.findMany({
          where: { userId: user.id, isBacklog: false },
        }),
        prisma.category.findMany({
          where: { userId: user.id },
        }),
        prisma.notificationPreference.findUnique({
          where: { userId: user.id },
        }),
      ]),
      10000
    );

    const uiCategories: Partial<WorkspaceCategory>[] = dbCategories.map((c) => ({
      id: c.id,
      name: c.name,
      colorHex: c.colorToken,
      scheduleWindow:
        c.scheduleWindow === 'outside_active_hours' ? 'outside_active_hours' : 'active_hours',
      isDefault: c.isDefault,
    }));

    const uiTasks: MobileTask[] = dbTasks.map((t) => ({
      id: t.id,
      title: t.title,
      durationMinutes: t.durationMinutes,
      priority: t.priority === 'TOP_3' ? 'top3' : t.priority === 'LOW' ? 'low' : 'normal',
      energyLevel:
        t.energyLevel === 'HIGH' ? 'high' : t.energyLevel === 'LOW' ? 'low' : 'medium',
      status: mapStatusToUi(t.status),
      categoryName: t.categoryName || t.category || 'Strategic',
      categoryColor: t.categoryColor || '#2563EB',
      restMinutes: t.restMinutes ?? 0,
      needRestAfter: t.needRestAfter ?? true,
      dateDisplay: t.dateDisplay || '',
      startHourDisplay: t.startHourDisplay || '',
      focusType: (t.focusType as MobileTask['focusType']) || 'Medium',
      isBacklog: t.isBacklog,
      isRecurring: t.isRecurring,
      recurrencePattern: (t.recurrencePattern as MobileTask['recurrencePattern']) || undefined,
    }));

    const capacityOptions = {
      workHourStart: user.workHourStart || user.startWorkTime || '09:00',
      workHourEnd: user.workHourEnd || user.endWorkTime || '17:00',
      quietHourStart: notifPref?.quietHoursStart || '',
      quietHourEnd: notifPref?.quietHoursEnd || '',
      quietHourEnabled: notifPref?.quietHourEnabled ?? true,
    };

    const today = new Date();
    const todayTasks = uiTasks.filter((t) => isTaskOnDate(t.dateDisplay, today, t));
    const todayMetrics = calculateDailyCapacityMetrics(todayTasks, uiCategories, capacityOptions);

    const weekStart: WeekStartDay =
      (user as { weekStartDay?: string }).weekStartDay === 'sunday' ? 'sunday' : 'monday';
    const dayKeyList = getWeekDayKeys(weekStart);
    const dayKeys = dayKeyList.map((dayKey, index) => ({ dayKey, index }));

    const weeklyWorkloads = dayKeys.map((d) => {
      const weekDayDate = getWeekDayDate(d.index, undefined, weekStart);
      const dayTasks = uiTasks.filter((t) => isTaskOnDate(t.dateDisplay, weekDayDate, t));
      const metrics = calculateDailyCapacityMetrics(dayTasks, uiCategories, capacityOptions);
      return {
        dayKey: d.dayKey,
        fullDayName: getDayOfWeekName(d.index, 'en', weekStart),
        percentage: metrics.effectivePercentage,
        activeCategoryMinutes: metrics.activeCategoryMinutes,
        outsideCategoryMinutes: metrics.outsideCategoryMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        effectiveRestMinutes: metrics.effectiveRestMinutes,
        statusTier: metrics.statusTier,
      };
    });

    return NextResponse.json({
      allocatedMinutes: todayMetrics.activeCategoryMinutes,
      capacityMinutes: todayMetrics.capacityMinutes,
      percentage: todayMetrics.effectivePercentage,
      outsideCategoryMinutes: todayMetrics.outsideCategoryMinutes,
      overtimeMinutes: todayMetrics.overtimeMinutes,
      effectiveRestMinutes: todayMetrics.effectiveRestMinutes,
      isOverloaded: todayMetrics.effectivePercentage > 90,
      status:
        todayMetrics.isOverCapacity
          ? 'OVERLOAD'
          : todayMetrics.effectivePercentage > 80
          ? 'NEAR_CAPACITY'
          : todayMetrics.effectivePercentage >= 50
          ? 'OPTIMAL'
          : 'LIGHT',
      statusTier: todayMetrics.statusTier,
      weeklyWorkloads,
    });
  } catch (error) {
    console.error('GET /api/workload error:', error);
    return NextResponse.json(
      { error: 'Gagal memuat beban kerja.' },
      { status: 500 }
    );
  }
}
