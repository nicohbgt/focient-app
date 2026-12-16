import {
  prisma,
  ScheduleBlockType,
  TaskStatus,
  CapacityStatus,
  type PrismaClient,
  type Task,
  type RescheduleAuditLog,
} from '@focient/database';
import {
  GeneratePlanResponseDto,
  RippleRescheduleDto,
  ScheduleBlockDto,
  TaskResponseDto,
  TodayPlanDto,
  CapacityProfileDto,
} from '@focient/contracts';
import { calculateEngineDailyCapacityMetrics } from '@focient/engine';
import { adaptiveRescheduleEngine as rescheduleEngine } from '../../engine/adaptive-reschedule.engine.js';
import { workloadEngine } from '../../engine/workload.engine.js';
import { silentPlacementEngine as taskPlacementEngine } from '../../engine/silent-placement.engine.js';
import { top3PrioritiesEngine } from '../../engine/top3-priorities.engine.js';
import { formatTask } from '../task/task.service.js';
import { NotFoundError } from '../../common/errors.js';
import { getLocalDayBoundaries, formatLocalDateString } from '../../common/timezone.util.js';
import { buildMotivationDrafts } from './plan-templates.js';
import { UserExecutionContextResolver } from '../../utils/user-context-resolver.js';

interface RawScheduleBlock {
  id: string;
  userId: string;
  taskId: string | null;
  title: string;
  startTime: Date;
  endTime: Date;
  isLocked: boolean;
  type: string;
}

function mapBlockToDto(block: RawScheduleBlock): ScheduleBlockDto {
  return {
    id: block.id,
    userId: block.userId,
    taskId: block.taskId ?? undefined,
    title: block.title,
    startTime: block.startTime.toISOString(),
    endTime: block.endTime.toISOString(),
    isLocked: block.isLocked,
    type: block.type as ScheduleBlockDto['type'],
  };
}

function formatIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function escapeIcsText(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

type ScheduleDbClient = Pick<
  PrismaClient,
  'user' | 'task' | 'scheduleBlock' | 'workloadDaily' | 'category' | 'rescheduleLog' | 'rescheduleAuditLog' | '$transaction'
>;

export class ScheduleService {
  private readonly userContextResolver: UserExecutionContextResolver;

  constructor(private readonly db: ScheduleDbClient = prisma) {
    this.userContextResolver = new UserExecutionContextResolver(this.db);
  }

  async recalculateCapacity(userId: string, dateStr: string) {
    const [user, executionContext] = await Promise.all([
      this.db.user.findUnique({ where: { id: userId } }),
      this.userContextResolver.resolve(userId),
    ]);
    const boundaries = getLocalDayBoundaries(dateStr, user?.timezone ?? 'Asia/Jakarta');
    const dayStart = boundaries.startOfDay;
    const dayEnd = boundaries.endOfDay;
    const maxDailyMinutes = executionContext.dailyCapacityMinutes;

    const dayTasks = await this.db.task.findMany({
      where: {
        userId,
        status: { not: TaskStatus.COMPLETED },
        OR: [
          { targetDate: { gte: dayStart, lte: dayEnd } },
          { scheduledStart: { gte: dayStart, lte: dayEnd } },
          { startTime: { gte: dayStart, lte: dayEnd } },
        ],
      },
    });

    const allocatedMinutes = dayTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const workload = workloadEngine.calculateWorkload(
      dateStr,
      allocatedMinutes,
      maxDailyMinutes,
      dayTasks.length,
      0
    );

    return this.db.workloadDaily.upsert({
      where: { userId_date: { userId, date: dateStr } },
      update: {
        allocatedMinutes,
        capacityPercentage: workload.percentage,
        status: workload.status as CapacityStatus,
        isOverloaded: workload.isOverloaded,
        targetDate: dayStart,
      },
      create: {
        userId,
        date: dateStr,
        targetDate: dayStart,
        maxDailyMinutes,
        capacityMinutes: maxDailyMinutes,
        allocatedMinutes,
        capacityPercentage: workload.percentage,
        status: workload.status as CapacityStatus,
        isOverloaded: workload.isOverloaded,
      },
    });
  }

  async getTodayPlan(
    userId: string,
    requestedDate?: string
  ): Promise<TodayPlanDto & { timelineBlocks?: TaskResponseDto[] }> {
    const [user, executionContext] = await Promise.all([
      this.db.user.findUnique({ where: { id: userId } }),
      this.userContextResolver.resolve(userId),
    ]);
    const userTz = executionContext.timezone;
    const dateStr = requestedDate || formatLocalDateString(new Date(), userTz);

    const boundaries = getLocalDayBoundaries(dateStr, userTz);
    const dayStart = boundaries.startOfDay;
    const dayEnd = boundaries.endOfDay;
    const maxDailyMinutes = executionContext.dailyCapacityMinutes;

    const [tasks, blocks] = await Promise.all([
      this.db.task.findMany({
        where: {
          userId,
          OR: [
            { targetDate: { gte: dayStart, lte: dayEnd } },
            { scheduledStart: { gte: dayStart, lte: dayEnd } },
            { startTime: { gte: dayStart, lte: dayEnd } },
            { createdAt: { gte: dayStart, lte: dayEnd } },
          ],
        },
        orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
      }),
      this.db.scheduleBlock.findMany({
        where: { userId, startTime: { gte: dayStart, lte: dayEnd } },
        orderBy: { startTime: 'asc' },
      }),
    ]);

    const formattedTasks = tasks.map(formatTask);
    const timelineSchedule = formattedTasks
      .filter((t) => Boolean(t.startTime || t.scheduledStart))
      .sort((a, b) => {
        const timeA = new Date(a.startTime || a.scheduledStart!).getTime();
        const timeB = new Date(b.startTime || b.scheduledStart!).getTime();
        return timeA - timeB;
      });

    const unscheduledTasks = formattedTasks.filter(
      (t) => !t.startTime && !t.scheduledStart && t.status !== TaskStatus.COMPLETED
    );

    const top3Priorities = top3PrioritiesEngine.selectTop3(formattedTasks);
    const activeTasks = tasks.filter((t) => t.status !== TaskStatus.COMPLETED);
    const allocatedMinutes = activeTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const completedCount = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;

    const workload = workloadEngine.calculateWorkload(
      dateStr,
      allocatedMinutes,
      maxDailyMinutes,
      tasks.length,
      completedCount,
      tasks.map((t) => ({
        durationMinutes: t.durationMinutes,
        energyLevel: t.energyLevel,
        status: t.status,
      }))
    );

    const capacityRecord = await this.db.workloadDaily.upsert({
      where: { userId_date: { userId, date: dateStr } },
      update: {
        allocatedMinutes,
        capacityPercentage: workload.percentage,
        status: workload.status as CapacityStatus,
        isOverloaded: workload.isOverloaded,
        targetDate: dayStart,
      },
      create: {
        userId,
        date: dateStr,
        targetDate: dayStart,
        maxDailyMinutes,
        capacityMinutes: maxDailyMinutes,
        allocatedMinutes,
        capacityPercentage: workload.percentage,
        status: workload.status as CapacityStatus,
        isOverloaded: workload.isOverloaded,
      },
    });

    const capacityProfile: CapacityProfileDto = {
      id: capacityRecord.id,
      userId,
      targetDate: dateStr,
      maxDailyMinutes,
      allocatedMinutes,
      capacityPercentage: workload.percentage,
      status: workload.status,
      isOverloaded: workload.isOverloaded,
    };

    const blockDtos = blocks.map(mapBlockToDto);
    const triggerAssessment = rescheduleEngine.evaluateRescheduleTriggers(
      timelineSchedule,
      blockDtos,
      new Date(),
      workload.percentage
    );

    let adaptiveBanner: TodayPlanDto['adaptiveBanner'] = {
      shouldAlert: false,
      severity: 'INFO',
      title: 'Ritme Fokus Terjaga',
      message: 'Jadwal kerja Anda seimbang dan optimal.',
    };

    if (workload.isOverloaded) {
      adaptiveBanner = {
        shouldAlert: true,
        severity: 'WARNING',
        title: 'Kapasitas Hari Ini Hampir Penuh',
        message:
          'Beban kerja melebihi 90% kapasitas ideal Anda. Pertimbangkan untuk memindahkan tugas reguler ke esok hari demi menjaga kualitas fokus.',
      };
    } else if (triggerAssessment.needsAdjustment) {
      adaptiveBanner = {
        shouldAlert: true,
        severity: 'WARNING',
        title: 'Perlu Penyesuaian Jadwal',
        message: triggerAssessment.message,
      };
    }

    return {
      date: dateStr,
      timelineSchedule,
      timelineBlocks: timelineSchedule,
      unscheduledTasks,
      top3Priorities,
      capacityProfile,
      energyBreakdown: workload.energyBreakdown,
      adaptiveBanner,
    };
  }

  async exportIcs(userId: string, dateStr?: string): Promise<string> {
    let dateFilter = {};
    if (dateStr) {
      const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
      const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);
      dateFilter = {
        OR: [
          { scheduledStart: { gte: dayStart, lte: dayEnd } },
          { startTime: { gte: dayStart, lte: dayEnd } },
          { targetDate: { gte: dayStart, lte: dayEnd } },
        ],
      };
    }

    const tasks = await this.db.task.findMany({
      where: { userId, ...dateFilter },
      orderBy: { scheduledStart: 'asc' },
    });

    const icsContent: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//FoCient//Focus Schedule//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:FoCient Focus Schedule',
      'X-WR-TIMEZONE:UTC',
    ];

    const now = new Date();
    for (const t of tasks) {
      const start = t.scheduledStart || t.startTime || t.targetDate || now;
      const end =
        t.scheduledEnd ||
        new Date(new Date(start).getTime() + (t.durationMinutes || 30) * 60000);

      icsContent.push(
        'BEGIN:VEVENT',
        `UID:focient-task-${t.id}@focient.app`,
        `DTSTAMP:${formatIcsDate(now)}`,
        `DTSTART:${formatIcsDate(new Date(start))}`,
        `DTEND:${formatIcsDate(new Date(end))}`,
        `SUMMARY:${escapeIcsText(t.title)}`,
        `DESCRIPTION:${escapeIcsText(
          t.notes || `Focus Session (${t.durationMinutes}m) - FoCient Guilt-Free Productivity`
        )}`,
        `STATUS:${t.status === 'COMPLETED' ? 'COMPLETED' : 'CONFIRMED'}`,
        'END:VEVENT'
      );
    }

    icsContent.push('END:VCALENDAR');
    return icsContent.join('\r\n');
  }

  async getWeeklyPreview(userId: string) {
    const [user, executionContext] = await Promise.all([
      this.db.user.findUnique({ where: { id: userId } }),
      this.userContextResolver.resolve(userId),
    ]);
    const userTz = executionContext.timezone;
    const weekStartDay = (user?.weekStartDay ?? 'monday').toLowerCase() === 'sunday' ? 0 : 1;
    const todayStr = formatLocalDateString(new Date(), userTz);
    const todayDate = new Date(`${todayStr}T12:00:00.000Z`);
    const dayOfWeek = todayDate.getUTCDay();
    const diffToStart = (dayOfWeek - weekStartDay + 7) % 7;

    const weekStartDate = new Date(todayDate);
    weekStartDate.setUTCDate(todayDate.getUTCDate() - diffToStart);
    const weekDates: Array<{ dateISO: string; dayKey: string; fullDayName: string }> = [];
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const shortNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStartDate);
      d.setUTCDate(weekStartDate.getUTCDate() + i);
      const dow = d.getUTCDay();
      weekDates.push({
        dateISO: d.toISOString().split('T')[0],
        dayKey: shortNames[dow],
        fullDayName: dayNames[dow],
      });
    }

    const windowStart = new Date(`${weekDates[0].dateISO}T00:00:00.000Z`);
    const windowEnd = new Date(`${weekDates[6].dateISO}T23:59:59.999Z`);

    const [weekTasks, backlogRows, categories] = await Promise.all([
      this.db.task.findMany({
        where: {
          userId,
          isBacklog: false,
          OR: [
            { targetDate: { gte: windowStart, lte: windowEnd } },
            { scheduledStart: { gte: windowStart, lte: windowEnd } },
            { dateDisplay: { in: weekDates.map((d) => d.dateISO) } },
          ],
        },
      }),
      this.db.task.findMany({
        where: { userId, isBacklog: true, status: { not: TaskStatus.COMPLETED } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.db.category.findMany({ where: { userId } }),
    ]);

    const engineCategories = categories.map((c) => ({
      id: c.id,
      name: c.name,
      scheduleWindow:
        (c as unknown as { scheduleWindow?: string }).scheduleWindow === 'outside_active_hours'
          ? ('outside_active_hours' as const)
          : ('active_hours' as const),
    }));

    const capacityOptions = {
      dailyCapacityMinutes: executionContext.dailyCapacityMinutes,
      workHourStart: executionContext.workHourStart,
      workHourEnd: executionContext.workHourEnd,
      quietHourStart: executionContext.quietHoursStart,
      quietHourEnd: executionContext.quietHoursEnd,
      quietHourEnabled: executionContext.quietHourEnabled,
    };
    const defaultRestMinutes = executionContext.restTimePerTask;

    const distribution: Array<{
      dateISO: string;
      dayKey: string;
      fullDayName: string;
      percentage: number;
    }> = [];
    let totalActiveMinutes = 0;
    let totalBufferMinutes = 0;
    let onScheduledTaskCount = 0;

    for (const wd of weekDates) {
      const dayTasks = weekTasks.filter((t) => {
        const iso =
          t.dateDisplay ||
          (t.targetDate ? t.targetDate.toISOString().split('T')[0] : null) ||
          (t.scheduledStart ? t.scheduledStart.toISOString().split('T')[0] : null);
        return iso === wd.dateISO;
      });
      const metrics = calculateEngineDailyCapacityMetrics(
        dayTasks.map((t) => ({
          durationMinutes: t.durationMinutes,
          restMinutes: t.restMinutes,
          needRestAfter: t.needRestAfter,
          status: t.status,
          isBacklog: t.isBacklog,
          categoryName: t.categoryName ?? t.category,
          startHourDisplay:
            t.startHourDisplay ??
            (t.scheduledStart ? t.scheduledStart.toISOString().substring(11, 16) : null),
        })),
        engineCategories,
        capacityOptions
      );
      totalActiveMinutes += metrics.activeCategoryMinutes;
      totalBufferMinutes += metrics.effectiveRestMinutes;
      onScheduledTaskCount += dayTasks.length;
      distribution.push({
        dateISO: wd.dateISO,
        dayKey: wd.dayKey,
        fullDayName: wd.fullDayName,
        percentage: metrics.effectivePercentage,
      });
    }

    const catMinutes = new Map<string, number>();
    for (const t of weekTasks) {
      const name = t.categoryName || t.category || 'Umum';
      catMinutes.set(name, (catMinutes.get(name) || 0) + t.durationMinutes);
    }

    const totalAllMinutes = weekTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const categorySummary = [
      { name: 'All Task', allocatedMinutes: totalAllMinutes, maxMinutes: null as number | null },
      ...Array.from(catMinutes.entries()).map(([name, allocatedMinutes]) => ({
        name,
        allocatedMinutes,
        maxMinutes: null as number | null,
      })),
    ];

    const overloadedDay = distribution.find((d) => d.percentage > 90);
    const lightestDay = [...distribution]
      .filter((d) => d.dateISO >= todayStr && d.percentage < 75)
      .sort((a, b) => a.percentage - b.percentage)[0];

    const rebalanceSuggestions: Array<{
      id: string;
      title: string;
      previousSchedule: string;
      newSchedule: string;
      taskDurationMinutes: number;
      restDurationMinutes: number;
      categoryName: string;
      categoryColor: string;
    }> = [];

    if (overloadedDay && lightestDay && overloadedDay.dateISO !== lightestDay.dateISO) {
      const candidates = weekTasks
        .filter((t) => {
          const iso =
            t.dateDisplay ||
            (t.targetDate ? t.targetDate.toISOString().split('T')[0] : null) ||
            (t.scheduledStart ? t.scheduledStart.toISOString().split('T')[0] : null);
          return (
            iso === overloadedDay.dateISO &&
            t.status !== TaskStatus.COMPLETED &&
            t.priority !== 'TOP_3'
          );
        })
        .slice(0, 3);

      for (const task of candidates) {
        const hourLabel =
          task.startHourDisplay ||
          (task.scheduledStart ? task.scheduledStart.toISOString().substring(11, 16) : capacityOptions.workHourStart);
        rebalanceSuggestions.push({
          id: task.id,
          title: task.title,
          previousSchedule: `${overloadedDay.fullDayName}, ${hourLabel}`,
          newSchedule: `${lightestDay.fullDayName}, ${capacityOptions.workHourStart}`,
          taskDurationMinutes: task.durationMinutes,
          restDurationMinutes: task.restMinutes ?? defaultRestMinutes,
          categoryName: task.categoryName ?? task.category ?? 'Umum',
          categoryColor: task.categoryColor ?? '#2563EB',
        });
      }
    }

    return {
      weekDate: `${weekDates[0].fullDayName}, ${weekDates[0].dateISO}`,
      distribution,
      metrics: {
        activeHoursAllocated: Math.round((totalActiveMinutes / 60) * 10) / 10,
        bufferHoursAllocated: totalBufferMinutes,
        onScheduledTaskCount,
      },
      categories: categorySummary,
      rebalanceSuggestions,
      backlogTasks: backlogRows.map((t) => ({
        id: t.id,
        title: t.title,
        isScheduled: false,
        categoryName: t.categoryName ?? t.category ?? 'Umum',
        categoryColor: t.categoryColor ?? '#2563EB',
      })),
    };
  }

  async scheduleBacklogTask(userId: string, taskId: string, scheduledTime?: string) {
    const task = await this.db.task.findFirst({ where: { id: taskId, userId } });
    if (!task) {
      throw new NotFoundError('Tugas antrean tidak ditemukan.');
    }

    const user = await this.db.user.findUnique({ where: { id: userId } });
    const executionContext = await this.userContextResolver.resolve(userId);
    const userTz = executionContext.timezone;
    const todayStr = formatLocalDateString(new Date(), userTz);
    const parsedHourMatch =
      typeof scheduledTime === 'string' ? scheduledTime.match(/(\d{2}:\d{2})/) : null;
    const startHourDisplay = parsedHourMatch?.[1] ?? executionContext.workHourStart;
    const startDate = new Date(`${todayStr}T${startHourDisplay}:00.000Z`);
    const endDate = new Date(startDate.getTime() + task.durationMinutes * 60000);

    const updated = await this.db.task.update({
      where: { id: task.id },
      data: {
        isBacklog: false,
        dateDisplay: todayStr,
        startHourDisplay,
        targetDate: new Date(`${todayStr}T00:00:00.000Z`),
        startTime: startDate,
        scheduledStart: startDate,
        scheduledEnd: endDate,
      },
    });

    await this.recalculateCapacity(userId, todayStr);

    return {
      success: true,
      taskId: updated.id,
      scheduledTime: `${todayStr}, ${startHourDisplay}`,
      task: formatTask(updated),
      message: 'Tugas antrean berhasil dijadwalkan ke jadwal aktif.',
    };
  }

  async getBlocksForDate(userId: string, dateStr: string): Promise<ScheduleBlockDto[]> {
    const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);
    const blocks = await this.db.scheduleBlock.findMany({
      where: { userId, startTime: { gte: dayStart, lte: dayEnd } },
      orderBy: { startTime: 'asc' },
    });
    return blocks.map(mapBlockToDto);
  }

  async autoSchedule(
    userId: string,
    date: string,
    preferredBufferMinutes?: number
  ) {
    const executionContext = await this.userContextResolver.resolve(userId);
    const workHourStart = executionContext.workHourStart;
    const workHourEnd = executionContext.workHourEnd;

    const dayStart = new Date(`${date}T00:00:00.000Z`);
    const dayEnd = new Date(`${date}T23:59:59.999Z`);

    const existingBlocks = await this.db.scheduleBlock.findMany({
      where: { userId, startTime: { gte: dayStart, lte: dayEnd } },
      orderBy: { startTime: 'asc' },
    });

    const existingBlockDtos = existingBlocks.map(mapBlockToDto);
    const scheduledTaskIds = existingBlocks
      .map((b) => b.taskId)
      .filter((id): id is string => Boolean(id));

    const tasksToSchedule = await this.db.task.findMany({
      where: {
        userId,
        status: { not: TaskStatus.COMPLETED },
        id: { notIn: scheduledTaskIds },
      },
      orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
    });

    const taskDtos = tasksToSchedule.map(formatTask);
    const placementResult = taskPlacementEngine.batchPlaceTasks(
      taskDtos,
      existingBlockDtos,
      date,
      {
        workHourStart,
        workHourEnd,
        quietHoursStart: executionContext.quietHoursStart,
        quietHoursEnd: executionContext.quietHoursEnd,
        quietHourEnabled: executionContext.quietHourEnabled,
        bufferMinutes: preferredBufferMinutes ?? executionContext.restTimePerTask,
      }
    );

    if (placementResult.placed.length > 0) {
      await this.db.$transaction(async (tx) => {
        for (const item of placementResult.placed) {
          await tx.scheduleBlock.create({
            data: {
              userId,
              taskId: item.task.id,
              title: item.task.title,
              startTime: item.slot.start,
              endTime: item.slot.end,
              type: ScheduleBlockType.TASK,
              isLocked: false,
            },
          });

          await tx.task.update({
            where: { id: item.task.id },
            data: {
              scheduledStart: item.slot.start,
              scheduledEnd: item.slot.end,
            },
          });
        }
      });
    }

    return {
      success: true,
      message:
        placementResult.unplaced.length === 0
          ? 'Seluruh tugas berhasil dijadwalkan secara otomatis ke dalam linimasa.'
          : `Berhasil menempatkan ${placementResult.placed.length} tugas. Sisa ${placementResult.unplaced.length} tugas dialokasikan ke antrean berikutnya tanpa penalti.`,
      date,
      placedCount: placementResult.placed.length,
      unplacedCount: placementResult.unplaced.length,
      totalPlacedMinutes: placementResult.totalPlacedMinutes,
      placedTasks: placementResult.placed.map(
        (p: { task: TaskResponseDto; slot: { start: Date; end: Date } }) => ({
          taskId: p.task.id,
          title: p.task.title,
          startTime: p.slot.start.toISOString(),
          endTime: p.slot.end.toISOString(),
          durationMinutes: p.task.durationMinutes,
        })
      ),
      unplacedTasks: placementResult.unplaced.map((u: TaskResponseDto) => ({
        taskId: u.id,
        title: u.title,
        durationMinutes: u.durationMinutes,
        priority: u.priority,
      })),
    };
  }

  async autoPlaceTask(userId: string, taskId: string, dateStr: string) {
    const task = await this.db.task.findFirst({ where: { id: taskId, userId } });
    if (!task) {
      throw new NotFoundError('Tugas tidak ditemukan.');
    }

    const executionContext = await this.userContextResolver.resolve(userId);
    const workHourStart = executionContext.workHourStart;
    const workHourEnd = executionContext.workHourEnd;
    const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);

    const blocks = await this.db.scheduleBlock.findMany({
      where: { userId, startTime: { gte: dayStart, lte: dayEnd } },
      orderBy: { startTime: 'asc' },
    });

    const slot = taskPlacementEngine.findNextAvailableSlot(
      { durationMinutes: task.durationMinutes },
      blocks.map(mapBlockToDto),
      dateStr,
      workHourStart,
      workHourEnd,
      executionContext.restTimePerTask,
      undefined,
      {
        start: executionContext.quietHoursStart,
        end: executionContext.quietHoursEnd,
        enabled: executionContext.quietHourEnabled,
      }
    );

    if (!slot) {
      return {
        status: 200 as const,
        body: {
          success: false,
          message:
            'Kapasitas jam kerja hari ini telah penuh. Tugas dapat dialokasikan ke esok hari dengan tenang.',
          placed: false,
        },
      };
    }

    const [newBlock, updatedTask] = await this.db.$transaction([
      this.db.scheduleBlock.create({
        data: {
          userId,
          taskId: task.id,
          title: task.title,
          startTime: slot.start,
          endTime: slot.end,
          type: ScheduleBlockType.TASK,
          isLocked: false,
        },
      }),
      this.db.task.update({
        where: { id: task.id },
        data: {
          scheduledStart: slot.start,
          scheduledEnd: slot.end,
        },
      }),
    ]);

    return {
      status: 201 as const,
      body: {
        success: true,
        message: 'Tugas berhasil ditempatkan pada slot waktu terbaik.',
        placed: true,
        block: {
          id: newBlock.id,
          taskId: newBlock.taskId,
          title: newBlock.title,
          startTime: newBlock.startTime.toISOString(),
          endTime: newBlock.endTime.toISOString(),
        },
        task: {
          id: updatedTask.id,
          title: updatedTask.title,
          scheduledStart: updatedTask.scheduledStart?.toISOString(),
          scheduledEnd: updatedTask.scheduledEnd?.toISOString(),
        },
      },
    };
  }

  async evaluateTriggers(userId: string, dateStr: string) {
    const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);

    const [tasks, blocks, executionContext] = await Promise.all([
      this.db.task.findMany({
        where: { userId, scheduledStart: { gte: dayStart, lte: dayEnd } },
      }),
      this.db.scheduleBlock.findMany({
        where: { userId, startTime: { gte: dayStart, lte: dayEnd } },
        orderBy: { startTime: 'asc' },
      }),
      this.userContextResolver.resolve(userId),
    ]);

    const capacityMinutes = executionContext.dailyCapacityMinutes;
    const allocatedMinutes = tasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const workloadPercentage = Math.round((allocatedMinutes / Math.max(1, capacityMinutes)) * 100);

    const assessment = rescheduleEngine.evaluateRescheduleTriggers(
      tasks.map(formatTask),
      blocks.map(mapBlockToDto),
      new Date(),
      workloadPercentage
    );

    if (assessment.breachedTaskIds.length > 0) {
      await this.db.task.updateMany({
        where: {
          userId,
          id: { in: assessment.breachedTaskIds },
          status: TaskStatus.TODO,
        },
        data: { status: TaskStatus.NEEDS_ADJUSTMENT },
      });
    }

    return assessment;
  }

  async rippleReschedule(
    userId: string,
    data: RippleRescheduleDto
  ) {
    const executionContext = await this.userContextResolver.resolve(userId);
    const dayEndHour = executionContext.workHourEnd;
    const today = new Date().toISOString().split('T')[0];

    const [blocks, tasks] = await Promise.all([
      this.db.scheduleBlock.findMany({
        where: {
          userId,
          startTime: {
            gte: new Date(`${today}T00:00:00.000Z`),
            lte: new Date(`${today}T23:59:59.999Z`),
          },
        },
        orderBy: { startTime: 'asc' },
      }),
      this.db.task.findMany({
        where: {
          userId,
          scheduledStart: {
            gte: new Date(`${today}T00:00:00.000Z`),
            lte: new Date(`${today}T23:59:59.999Z`),
          },
        },
      }),
    ]);

    const result = rescheduleEngine.calculateRippleShift(
      data,
      blocks.map(mapBlockToDto),
      dayEndHour,
      tasks.map(formatTask)
    );

    if (result.success && result.shiftedTasks.length > 0) {
      await this.db.$transaction(async (tx) => {
        for (const shift of result.shiftedTasks) {
          const shiftStart = new Date(shift.newStartTime);
          const shiftEnd = new Date(shift.newEndTime);
          const shiftDateISO = shiftStart.toISOString().split('T')[0];
          const shiftHourDisplay = shiftStart.toISOString().substring(11, 16);
          await tx.scheduleBlock.updateMany({
            where: { userId, taskId: shift.taskId },
            data: {
              startTime: shiftStart,
              endTime: shiftEnd,
            },
          });
          await tx.task.update({
            where: { id: shift.taskId },
            data: {
              scheduledStart: shiftStart,
              scheduledEnd: shiftEnd,
              dateDisplay: shiftDateISO,
              startHourDisplay: shiftHourDisplay,
              rescheduleCount: { increment: 1 },
              lastRescheduledAt: new Date(),
            },
          });
        }

        if (result.deferredTasks && result.deferredTasks.length > 0) {
          await tx.task.updateMany({
            where: { id: { in: result.deferredTasks.map((d) => d.taskId) }, userId },
            data: { status: TaskStatus.NEEDS_ADJUSTMENT },
          });
        }

        await tx.rescheduleLog.create({
          data: {
            userId,
            delayedTaskId: data.delayedTaskId,
            delayMinutes: data.delayMinutes,
            tasksShifted: result.shiftedTasks.length,
            reason: data.reason,
          },
        });
      });
    }

    return result;
  }

  async getDailyCapacity(userId: string, dateStr: string) {
    const executionContext = await this.userContextResolver.resolve(userId);
    const capacityMinutes = executionContext.dailyCapacityMinutes;
    const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);

    const tasks = await this.db.task.findMany({
      where: { userId, scheduledStart: { gte: dayStart, lte: dayEnd } },
    });

    const allocatedMinutes = tasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const completedCount = tasks.filter((t) => t.status === 'COMPLETED').length;

    const summary = workloadEngine.calculateWorkload(
      dateStr,
      allocatedMinutes,
      capacityMinutes,
      tasks.length,
      completedCount
    );
    const alert = workloadEngine.getOverloadAlert(summary);

    return { ...summary, alert };
  }

  async applyReschedule(
    userId: string,
    input: { taskId: string; suggestedStartTime: string; reasonMessage?: string }
  ) {
    const task = await this.db.task.findFirst({ where: { id: input.taskId, userId } });
    if (!task) {
      throw new NotFoundError('Tugas tidak ditemukan.');
    }

    const previousStartTime = task.startTime || task.scheduledStart;
    const previousDateStr = previousStartTime
      ? previousStartTime.toISOString().split('T')[0]
      : task.targetDate?.toISOString().split('T')[0];

    const newStartTime = new Date(input.suggestedStartTime);
    const newEndTime = new Date(newStartTime.getTime() + task.durationMinutes * 60000);
    const targetDateStr = input.suggestedStartTime.split('T')[0];
    const newStartHourDisplay = newStartTime.toISOString().substring(11, 16);
    const newTargetDate = new Date(`${targetDateStr}T00:00:00.000Z`);

    const result = await this.db.$transaction(async (tx) => {
      const updatedTask = await tx.task.update({
        where: { id: task.id },
        data: {
          startTime: newStartTime,
          scheduledStart: newStartTime,
          scheduledEnd: newEndTime,
          targetDate: newTargetDate,
          dateDisplay: targetDateStr,
          startHourDisplay: newStartHourDisplay,
          rescheduleCount: { increment: 1 },
          lastRescheduledAt: new Date(),
          status: task.status === TaskStatus.NEEDS_ADJUSTMENT ? TaskStatus.TODO : task.status,
        },
      });

      const existingBlock = await tx.scheduleBlock.findFirst({
        where: { userId, taskId: task.id },
      });

      if (existingBlock) {
        await tx.scheduleBlock.update({
          where: { id: existingBlock.id },
          data: { startTime: newStartTime, endTime: newEndTime },
        });
      } else {
        await tx.scheduleBlock.create({
          data: {
            userId,
            taskId: task.id,
            title: task.title,
            startTime: newStartTime,
            endTime: newEndTime,
            isLocked: false,
            type: ScheduleBlockType.TASK,
          },
        });
      }

      const auditLog = await tx.rescheduleAuditLog.create({
        data: {
          taskId: task.id,
          userId,
          previousStartTime: previousStartTime ?? null,
          newStartTime,
          reasonMessage: input.reasonMessage || 'Penyesuaian adaptif waktu pengerjaan tugas.',
          appliedAt: new Date(),
        },
      });

      return { updatedTask, auditLog };
    });

    await this.recalculateCapacity(userId, targetDateStr);
    if (previousDateStr && previousDateStr !== targetDateStr) {
      await this.recalculateCapacity(userId, previousDateStr);
    }

    return {
      success: true,
      message: 'Jadwal tugas berhasil disesuaikan dengan tenang.',
      task: formatTask(result.updatedTask),
      auditLog: {
        id: result.auditLog.id,
        taskId: result.auditLog.taskId,
        userId: result.auditLog.userId,
        previousStartTime: result.auditLog.previousStartTime?.toISOString(),
        newStartTime: result.auditLog.newStartTime?.toISOString(),
        reasonMessage: result.auditLog.reasonMessage ?? undefined,
        appliedAt: result.auditLog.appliedAt.toISOString(),
        createdAt: result.auditLog.createdAt.toISOString(),
      },
    };
  }

  async batchApplyReschedule(
    userId: string,
    shifts: Array<{ taskId: string; suggestedStartTime: string; reasonMessage?: string }>
  ) {
    const shiftedTaskIds = shifts.map((s) => s.taskId);
    const tasks = await this.db.task.findMany({
      where: { id: { in: shiftedTaskIds }, userId },
    });
    const taskMap = new Map(tasks.map((t) => [t.id, t]));
    const affectedDates = new Set<string>();

    const transactionResults = await this.db.$transaction(async (tx) => {
      const updatedTasks: Task[] = [];
      const auditLogs: RescheduleAuditLog[] = [];

      for (const shift of shifts) {
        const task = taskMap.get(shift.taskId);
        if (!task) continue;

        const previousStartTime = task.startTime || task.scheduledStart;
        const prevDateStr = previousStartTime
          ? previousStartTime.toISOString().split('T')[0]
          : task.targetDate?.toISOString().split('T')[0];
        if (prevDateStr) affectedDates.add(prevDateStr);

        const newStartTime = new Date(shift.suggestedStartTime);
        const newEndTime = new Date(newStartTime.getTime() + task.durationMinutes * 60000);
        const targetDateStr = shift.suggestedStartTime.split('T')[0];
        const newStartHourDisplay = newStartTime.toISOString().substring(11, 16);
        affectedDates.add(targetDateStr);
        const newTargetDate = new Date(`${targetDateStr}T00:00:00.000Z`);

        const updated = await tx.task.update({
          where: { id: task.id },
          data: {
            startTime: newStartTime,
            scheduledStart: newStartTime,
            scheduledEnd: newEndTime,
            targetDate: newTargetDate,
            dateDisplay: targetDateStr,
            startHourDisplay: newStartHourDisplay,
            rescheduleCount: { increment: 1 },
            lastRescheduledAt: new Date(),
            status: task.status === TaskStatus.NEEDS_ADJUSTMENT ? TaskStatus.TODO : task.status,
          },
        });
        updatedTasks.push(updated);

        const existingBlock = await tx.scheduleBlock.findFirst({
          where: { userId, taskId: task.id },
        });

        if (existingBlock) {
          await tx.scheduleBlock.update({
            where: { id: existingBlock.id },
            data: { startTime: newStartTime, endTime: newEndTime },
          });
        } else {
          await tx.scheduleBlock.create({
            data: {
              userId,
              taskId: task.id,
              title: task.title,
              startTime: newStartTime,
              endTime: newEndTime,
              isLocked: false,
              type: ScheduleBlockType.TASK,
            },
          });
        }

        const audit = await tx.rescheduleAuditLog.create({
          data: {
            taskId: task.id,
            userId,
            previousStartTime: previousStartTime ?? null,
            newStartTime,
            reasonMessage: shift.reasonMessage || 'Penyesuaian jadwal beruntun (ripple reschedule).',
            appliedAt: new Date(),
          },
        });
        auditLogs.push(audit);
      }

      return { updatedTasks, auditLogs };
    });

    for (const dStr of affectedDates) {
      await this.recalculateCapacity(userId, dStr);
    }

    return {
      success: true,
      message: `${transactionResults.updatedTasks.length} jadwal tugas berhasil disesuaikan secara adaptif.`,
      tasks: transactionResults.updatedTasks.map(formatTask),
      auditLogs: transactionResults.auditLogs.map((a) => ({
        id: a.id,
        taskId: a.taskId,
        userId: a.userId,
        previousStartTime: a.previousStartTime?.toISOString(),
        newStartTime: a.newStartTime?.toISOString(),
        reasonMessage: a.reasonMessage ?? undefined,
        appliedAt: a.appliedAt.toISOString(),
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  async generatePlan(
    userId: string,
    input: {
      date?: string;
      visualGoals?: string[];
      motivationType?: string;
      preferredCategories?: string[];
      targetTaskCount?: number;
    }
  ): Promise<GeneratePlanResponseDto> {
    const dateStr = input.date || new Date().toISOString().split('T')[0];
    const targetTaskCount = input.targetTaskCount ?? 3;
    const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);

    const [user, executionContext] = await Promise.all([
      this.db.user.findUnique({ where: { id: userId } }),
      this.userContextResolver.resolve(userId),
    ]);
    const userMotivation = input.motivationType || user?.motivationType || 'ACHIEVEMENT_DRIVEN';
    const workHourStart = executionContext.workHourStart;
    const workHourEnd = executionContext.workHourEnd;
    const capacityMinutes = executionContext.dailyCapacityMinutes;

    let categories = await this.db.category.findMany({ where: { userId } });
    if (categories.length === 0) {
      const catNames =
        input.preferredCategories && input.preferredCategories.length > 0
          ? input.preferredCategories
          : ['Fokus Inti', 'Pengembangan', 'Kebugaran & Refleksi'];
      await this.db.category.createMany({
        data: catNames.map((name) => ({
          userId,
          name,
          colorToken: 'blue',
          isDefault: true,
        })),
      });
      categories = await this.db.category.findMany({ where: { userId } });
    }

    const drafts = buildMotivationDrafts(
      userMotivation,
      categories.map((c) => c.name),
      input.visualGoals
    );

    const existingBlocks = await this.db.scheduleBlock.findMany({
      where: { userId, startTime: { gte: dayStart, lte: dayEnd } },
      orderBy: { startTime: 'asc' },
    });
    const blockDtos = existingBlocks.map(mapBlockToDto);

    const createdTasks: Task[] = [];
    const draftsToCreate = drafts.slice(0, targetTaskCount);

    for (let i = 0; i < draftsToCreate.length; i++) {
      const d = draftsToCreate[i];
      const categoryMatch =
        categories.find((c) => c.name.toLowerCase().includes(d.categoryName.toLowerCase())) ||
        categories[0];
      const slot = taskPlacementEngine.findNextAvailableSlot(
        { durationMinutes: d.duration },
        blockDtos,
        dateStr,
        workHourStart,
        workHourEnd,
        executionContext.restTimePerTask,
        undefined,
        {
          start: executionContext.quietHoursStart,
          end: executionContext.quietHoursEnd,
          enabled: executionContext.quietHourEnabled,
        }
      );

      const startTime = slot ? slot.start : null;
      const endTime = slot ? slot.end : null;

      const task = await this.db.task.create({
        data: {
          userId,
          title: d.title,
          notes: d.notes,
          durationMinutes: d.duration,
          priority: i < 3 ? 'TOP_3' : 'REGULAR',
          energyLevel: d.energy,
          categoryId: categoryMatch?.id,
          category: categoryMatch?.name,
          targetDate: dayStart,
          startTime,
          scheduledStart: startTime,
          scheduledEnd: endTime,
        },
      });

      if (startTime && endTime) {
        const block = await this.db.scheduleBlock.create({
          data: {
            userId,
            taskId: task.id,
            title: task.title,
            startTime,
            endTime,
            type: ScheduleBlockType.TASK,
          },
        });
        blockDtos.push({
          id: block.id,
          userId,
          taskId: task.id,
          title: task.title,
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
          isLocked: false,
          type: 'TASK',
        });
      }
      createdTasks.push(task);
    }

    const allocatedMinutes = createdTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const workload = workloadEngine.calculateWorkload(
      dateStr,
      allocatedMinutes,
      capacityMinutes,
      createdTasks.length,
      0,
      createdTasks.map((t) => ({
        durationMinutes: t.durationMinutes,
        energyLevel: t.energyLevel,
        status: t.status,
      }))
    );

    await this.db.workloadDaily.upsert({
      where: { userId_date: { userId, date: dateStr } },
      update: {
        allocatedMinutes,
        capacityPercentage: workload.percentage,
        status: workload.status as CapacityStatus,
        isOverloaded: workload.isOverloaded,
      },
      create: {
        userId,
        date: dateStr,
        targetDate: dayStart,
        maxDailyMinutes: capacityMinutes,
        capacityMinutes,
        allocatedMinutes,
        capacityPercentage: workload.percentage,
        status: workload.status as CapacityStatus,
        isOverloaded: workload.isOverloaded,
      },
    });

    if (!user?.timeToFirstPlanSeconds) {
      await this.db.user.update({
        where: { id: userId },
        data: { timeToFirstPlanSeconds: 45 },
      });
    }

    const formatted = createdTasks.map(formatTask);
    const top3 = top3PrioritiesEngine.selectTop3(formatted);

    return {
      date: dateStr,
      suggestedTasks: formatted,
      top3Tasks: top3,
      allocatedMinutes,
      capacityPercentage: workload.percentage,
      rationale: `Rencana awal disusun berdasarkan gaya motivasi ${userMotivation} dengan pembagian beban kerja optimal (${workload.percentage}% kapasitas) dan penempatan waktu pasif.`,
    };
  }
}

export const scheduleService = new ScheduleService();
