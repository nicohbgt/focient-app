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
import { adaptiveRescheduleEngine as rescheduleEngine } from '../../engine/adaptive-reschedule.engine.js';
import { workloadEngine } from '../../engine/workload.engine.js';
import { silentPlacementEngine as taskPlacementEngine } from '../../engine/silent-placement.engine.js';
import { top3PrioritiesEngine } from '../../engine/top3-priorities.engine.js';
import { formatTask } from '../task/task.service.js';
import { NotFoundError } from '../../common/errors.js';
import { getLocalDayBoundaries, formatLocalDateString } from '../../common/timezone.util.js';
import { buildMotivationDrafts } from './plan-templates.js';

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
  constructor(private readonly db: ScheduleDbClient = prisma) {}

  async recalculateCapacity(userId: string, dateStr: string) {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    const boundaries = getLocalDayBoundaries(dateStr, user?.timezone ?? 'Asia/Jakarta');
    const dayStart = boundaries.startOfDay;
    const dayEnd = boundaries.endOfDay;
    const maxDailyMinutes = Math.round((user?.workHoursLimit ?? 8) * 60);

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
    const user = await this.db.user.findUnique({ where: { id: userId } });
    const userTz = user?.timezone ?? 'Asia/Jakarta';
    const dateStr = requestedDate || formatLocalDateString(new Date(), userTz);

    const boundaries = getLocalDayBoundaries(dateStr, userTz);
    const dayStart = boundaries.startOfDay;
    const dayEnd = boundaries.endOfDay;
    const maxDailyMinutes = Math.round((user?.workHoursLimit ?? 8) * 60);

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

  getWeeklyPreview() {
    return {
      weekDate: 'Monday, October 5th 2026',
      distribution: [
        { dayKey: 'Mon', fullDayName: 'Monday', percentage: 60 },
        { dayKey: 'Tue', fullDayName: 'Tuesday', percentage: 80 },
        { dayKey: 'Wed', fullDayName: 'Wednesday', percentage: 85 },
        { dayKey: 'Thu', fullDayName: 'Thursday', percentage: 56 },
        { dayKey: 'Fri', fullDayName: 'Friday', percentage: 62 },
        { dayKey: 'Sat', fullDayName: 'Saturday', percentage: 88 },
        { dayKey: 'Sun', fullDayName: 'Sunday', percentage: 41 },
      ],
      metrics: {
        activeHoursAllocated: 5.5,
        bufferHoursAllocated: 45,
        onScheduledTaskCount: 54,
      },
      categories: [
        { name: 'All Task', allocatedMinutes: 600, maxMinutes: null },
        { name: 'Project', allocatedMinutes: 120, maxMinutes: 360 },
        { name: 'Personal', allocatedMinutes: 30, maxMinutes: 120 },
        { name: 'Relationship', allocatedMinutes: 30, maxMinutes: 90 },
      ],
      rebalanceSuggestions: [
        {
          id: 'reb-1',
          title: 'Implement Typography Token',
          previousSchedule: 'Wednesday, 12:00',
          newSchedule: 'Thursday, 10:30',
          taskDurationMinutes: 45,
          restDurationMinutes: 10,
          categoryName: 'Project',
          categoryColor: '#7C3AED',
        },
        {
          id: 'reb-2',
          title: 'Implement Color Palette Token',
          previousSchedule: 'Wednesday, 12:50',
          newSchedule: 'Thursday, 11:20',
          taskDurationMinutes: 45,
          restDurationMinutes: 10,
          categoryName: 'Project',
          categoryColor: '#7C3AED',
        },
      ],
      backlogTasks: [
        {
          id: 'bklg-1',
          title: 'Draw and Visualize the Architecture',
          isScheduled: false,
          categoryName: 'Project',
          categoryColor: '#7C3AED',
        },
        {
          id: 'bklg-2',
          title: 'Make the DFD and ERD',
          isScheduled: false,
          categoryName: 'Project',
          categoryColor: '#7C3AED',
        },
      ],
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
    const user = await this.db.user.findUnique({ where: { id: userId } });
    const workHourStart = user?.workHourStart ?? '09:00';
    const workHourEnd = user?.workHourEnd ?? '17:00';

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
        bufferMinutes: preferredBufferMinutes ?? 10,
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

    const user = await this.db.user.findUnique({ where: { id: userId } });
    const workHourStart = user?.workHourStart ?? '09:00';
    const workHourEnd = user?.workHourEnd ?? '17:00';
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
      10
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

    const [tasks, blocks, user] = await Promise.all([
      this.db.task.findMany({
        where: { userId, scheduledStart: { gte: dayStart, lte: dayEnd } },
      }),
      this.db.scheduleBlock.findMany({
        where: { userId, startTime: { gte: dayStart, lte: dayEnd } },
        orderBy: { startTime: 'asc' },
      }),
      this.db.user.findUnique({ where: { id: userId } }),
    ]);

    const capacityMinutes = user?.dailyCapacityMinutes ?? 480;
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
    const user = await this.db.user.findUnique({ where: { id: userId } });
    const dayEndHour = user?.workHourEnd ?? '17:00';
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
          await tx.scheduleBlock.updateMany({
            where: { userId, taskId: shift.taskId },
            data: {
              startTime: new Date(shift.newStartTime),
              endTime: new Date(shift.newEndTime),
            },
          });
          await tx.task.update({
            where: { id: shift.taskId },
            data: {
              scheduledStart: new Date(shift.newStartTime),
              scheduledEnd: new Date(shift.newEndTime),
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
    const user = await this.db.user.findUnique({ where: { id: userId } });
    const capacityMinutes = user?.dailyCapacityMinutes ?? 480;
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
    const newTargetDate = new Date(`${targetDateStr}T00:00:00.000Z`);

    const result = await this.db.$transaction(async (tx) => {
      const updatedTask = await tx.task.update({
        where: { id: task.id },
        data: {
          startTime: newStartTime,
          scheduledStart: newStartTime,
          scheduledEnd: newEndTime,
          targetDate: newTargetDate,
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
        affectedDates.add(targetDateStr);
        const newTargetDate = new Date(`${targetDateStr}T00:00:00.000Z`);

        const updated = await tx.task.update({
          where: { id: task.id },
          data: {
            startTime: newStartTime,
            scheduledStart: newStartTime,
            scheduledEnd: newEndTime,
            targetDate: newTargetDate,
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

    const user = await this.db.user.findUnique({ where: { id: userId } });
    const userMotivation = input.motivationType || user?.motivationType || 'ACHIEVEMENT_DRIVEN';
    const workHourStart = user?.startWorkTime || user?.workHourStart || '09:00';
    const workHourEnd = user?.endWorkTime || user?.workHourEnd || '17:00';
    const capacityMinutes = user?.dailyCapacityMinutes ?? 480;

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
        10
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
