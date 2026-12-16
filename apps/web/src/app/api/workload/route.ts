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
import { userExecutionContextResolver } from '@/lib/user-context-resolver';

export const dynamic = 'force-dynamic';

function mapStatusToUi(status: string): MobileTask['status'] {
  const upper = (status || '').toUpperCase();
  if (upper === 'COMPLETED') return 'completed';
  if (upper === 'IN_PROGRESS') return 'inProgress';
  return 'todo';
}

function parseRecurrenceDays(raw: string | null | undefined): number[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const nums = parsed.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      return nums.length > 0 ? nums : undefined;
    }
  } catch {
    // ignore invalid json
  }
  return undefined;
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
    const executionContext = await userExecutionContextResolver.resolve(user.id);

    const url = new URL(request.url);
    const requestedDate = url.searchParams.get('date');
    const today =
      requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
        ? new Date(`${requestedDate}T12:00:00.000Z`)
        : new Date();

    const weekStart: WeekStartDay =
      (user as { weekStartDay?: string }).weekStartDay === 'sunday' ? 'sunday' : 'monday';
    const dayKeyList = getWeekDayKeys(weekStart);
    const dayKeys = dayKeyList.map((dayKey, index) => ({ dayKey, index }));
    const weekDates = dayKeys.map((d) => getWeekDayDate(d.index, today, weekStart));
    const weekIsoStrings = weekDates.map((d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    });
    const rangeStart = new Date(`${weekIsoStrings[0]}T00:00:00.000Z`);
    const rangeEnd = new Date(`${weekIsoStrings[weekIsoStrings.length - 1]}T23:59:59.999Z`);

    await ensureDatabaseSchema();
    const [dbTasks, dbCategories] = await withDbTimeout(
      Promise.all([
        prisma.task.findMany({
          where: {
            userId: user.id,
            isBacklog: false,
            OR: [
              { isRecurring: true },
              { dateDisplay: { in: weekIsoStrings } },
              { targetDate: { gte: rangeStart, lte: rangeEnd } },
            ],
          },
          select: {
            id: true,
            title: true,
            durationMinutes: true,
            priority: true,
            energyLevel: true,
            status: true,
            categoryId: true,
            categoryName: true,
            category: true,
            categoryColor: true,
            restMinutes: true,
            needRestAfter: true,
            dateDisplay: true,
            targetDate: true,
            startHourDisplay: true,
            focusType: true,
            isBacklog: true,
            isRecurring: true,
            recurrencePattern: true,
            recurrenceDays: true,
          },
        }),
        prisma.category.findMany({
          where: { userId: user.id },
          select: {
            id: true,
            name: true,
            colorToken: true,
            scheduleWindow: true,
            isDefault: true,
          },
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
      categoryId: t.categoryId || undefined,
      categoryName: t.categoryName || t.category || 'Strategic',
      categoryColor: t.categoryColor || '#2563EB',
      restMinutes: t.restMinutes ?? 0,
      needRestAfter: t.needRestAfter ?? true,
      dateDisplay: t.dateDisplay || (t.targetDate ? t.targetDate.toISOString().split('T')[0] : ''),
      startHourDisplay: t.startHourDisplay || '',
      focusType: (t.focusType as MobileTask['focusType']) || 'Medium',
      isBacklog: t.isBacklog,
      isRecurring: t.isRecurring,
      recurrencePattern: (t.recurrencePattern as MobileTask['recurrencePattern']) || undefined,
      recurrenceDays: parseRecurrenceDays(t.recurrenceDays),
    }));

    const capacityOptions = {
      dailyCapacityMinutes: executionContext.dailyCapacityMinutes,
      workHourStart: executionContext.workHourStart,
      workHourEnd: executionContext.workHourEnd,
      quietHourStart: executionContext.quietHoursStart,
      quietHourEnd: executionContext.quietHoursEnd,
      quietHourEnabled: executionContext.quietHourEnabled,
    };

    const todayTasks = uiTasks.filter((t) => isTaskOnDate(t.dateDisplay, today, t));
    const todayMetrics = calculateDailyCapacityMetrics(todayTasks, uiCategories, capacityOptions);

    const weeklyWorkloads = dayKeys.map((d, idx) => {
      const weekDayDate = weekDates[idx];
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

    const mappedStatus =
      todayMetrics.statusTier === 'OVER_CAPACITY' || todayMetrics.statusTier === 'FULL'
        ? 'OVERLOAD'
        : todayMetrics.statusTier === 'NEAR_CAPACITY'
        ? 'NEAR_CAPACITY'
        : todayMetrics.statusTier === 'OPTIMAL'
        ? 'OPTIMAL'
        : 'LIGHT';

    return NextResponse.json({
      allocatedMinutes: todayMetrics.activeCategoryMinutes,
      capacityMinutes: todayMetrics.capacityMinutes,
      percentage: todayMetrics.effectivePercentage,
      outsideCategoryMinutes: todayMetrics.outsideCategoryMinutes,
      overtimeMinutes: todayMetrics.overtimeMinutes,
      effectiveRestMinutes: todayMetrics.effectiveRestMinutes,
      isOverloaded: todayMetrics.isOverCapacity,
      status: mappedStatus,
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
