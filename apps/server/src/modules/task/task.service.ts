import {
  prisma,
  TaskPriority,
  TaskStatus,
  ScheduleBlockType,
  CapacityStatus,
  type PrismaClient,
  type Task,
} from '@focient/database';
import {
  TaskResponseDto,
  VALIDATION_MESSAGES,
} from '@focient/contracts';
import { NotFoundError, ValidationError } from '../../common/errors.js';
import { top3PrioritiesEngine } from '../../engine/top3-priorities.engine.js';
import { workloadEngine } from '../../engine/workload.engine.js';
import { silentPlacementEngine } from '../../engine/silent-placement.engine.js';
import { UserExecutionContextResolver } from '../../utils/user-context-resolver.js';

export interface TaskListFilters {
  status?: TaskStatus;
  priority?: TaskPriority;
  isFocusTop3?: boolean;
  date?: string;
}

export interface CreateTaskInput {
  title: string;
  notes?: string;
  durationMinutes: number;
  priority?: string;
  energyLevel?: Task['energyLevel'] | string;
  categoryId?: string;
  category?: string;
  targetDate?: string;
  startTime?: string;
  scheduledStart?: string;
  deadline?: string;
  swapWithTaskId?: string;
  focusType?: string;
  restMinutes?: number;
  needRestAfter?: boolean;
  isBacklog?: boolean;
  categoryName?: string;
  categoryColor?: string;
  dateDisplay?: string;
  startHourDisplay?: string;
  plannedDateDisplay?: string;
  plannedStartHourDisplay?: string;
  plannedDurationMinutes?: number;
  linkedGroupId?: string | null;
  linkedGroupTitle?: string | null;
  dependsOnTaskId?: string | null;
  linkedOrder?: number | null;
  isRecurring?: boolean;
  recurrencePattern?: string | null;
  recurrenceDays?: string | number[] | null;
}

export interface UpdateTaskInput extends Partial<CreateTaskInput> {
  status?: TaskStatus | string;
  startedAt?: string | null;
  completedAt?: string | null;
  actualDurationMinutes?: number | null;
  rescheduleCount?: number;
  lastRescheduledAt?: string | null;
  energyLevelAtCompletion?: Task['energyLevel'] | string;
  moodRating?: number;
  reflectionNotes?: string;
}

export interface CompleteTaskInput {
  completedAt?: string;
  actualDurationMinutes?: number;
  energyLevelAtCompletion?: Task['energyLevel'] | string;
  moodRating?: number;
  reflectionNotes?: string;
}

export interface FormattableTask {
  id: string;
  userId: string;
  categoryId?: string | null;
  category?: string | null;
  title: string;
  notes: string | null;
  durationMinutes: number;
  priority: string;
  energyLevel?: string | null;
  status: string;
  targetDate?: Date | null;
  startTime?: Date | null;
  scheduledStart?: Date | null;
  scheduledEnd?: Date | null;
  deadline?: Date | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  actualDurationMinutes?: number | null;
  plannedDateDisplay?: string | null;
  plannedStartHourDisplay?: string | null;
  plannedDurationMinutes?: number | null;
  rescheduleCount?: number | null;
  lastRescheduledAt?: Date | null;
  linkedGroupId?: string | null;
  linkedGroupTitle?: string | null;
  dependsOnTaskId?: string | null;
  linkedOrder?: number | null;
  focusType?: string | null;
  restMinutes?: number | null;
  needRestAfter?: boolean | null;
  isBacklog?: boolean | null;
  categoryName?: string | null;
  categoryColor?: string | null;
  dateDisplay?: string | null;
  startHourDisplay?: string | null;
  isRecurring?: boolean | null;
  recurrencePattern?: string | null;
  recurrenceDays?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export function formatTask(task: FormattableTask): TaskResponseDto {
  const start = task.startTime || task.scheduledStart;
  const end =
    task.scheduledEnd ||
    (start ? new Date(new Date(start).getTime() + task.durationMinutes * 60000) : null);

  return {
    id: task.id,
    userId: task.userId,
    categoryId: task.categoryId ?? undefined,
    category: task.category ?? undefined,
    title: task.title,
    notes: task.notes ?? undefined,
    durationMinutes: task.durationMinutes,
    priority: task.priority as TaskResponseDto['priority'],
    energyLevel: (task.energyLevel as TaskResponseDto['energyLevel']) ?? 'MEDIUM',
    status: task.status as TaskResponseDto['status'],
    targetDate: task.targetDate ? task.targetDate.toISOString().split('T')[0] : undefined,
    startTime: start ? start.toISOString() : undefined,
    endTime: end ? end.toISOString() : undefined,
    deadline: task.deadline ? task.deadline.toISOString() : undefined,
    scheduledStart: task.scheduledStart ? task.scheduledStart.toISOString() : undefined,
    scheduledEnd: task.scheduledEnd ? task.scheduledEnd.toISOString() : undefined,
    startedAt: task.startedAt ? task.startedAt.toISOString() : undefined,
    completedAt: task.completedAt ? task.completedAt.toISOString() : undefined,
    actualDurationMinutes: task.actualDurationMinutes ?? undefined,
    plannedDateDisplay: task.plannedDateDisplay ?? undefined,
    plannedStartHourDisplay: task.plannedStartHourDisplay ?? undefined,
    plannedDurationMinutes: task.plannedDurationMinutes ?? undefined,
    rescheduleCount: task.rescheduleCount ?? 0,
    lastRescheduledAt: task.lastRescheduledAt ? task.lastRescheduledAt.toISOString() : undefined,
    linkedGroupId: task.linkedGroupId ?? undefined,
    linkedGroupTitle: task.linkedGroupTitle ?? undefined,
    dependsOnTaskId: task.dependsOnTaskId ?? undefined,
    linkedOrder: task.linkedOrder ?? undefined,
    focusType:
      task.focusType ??
      (task.energyLevel === 'HIGH'
        ? 'Deep Focus'
        : task.energyLevel === 'LOW'
        ? 'Light'
        : 'Medium'),
    restMinutes: task.restMinutes ?? 10,
    needRestAfter: task.needRestAfter ?? true,
    isBacklog: task.isBacklog ?? false,
    categoryName: task.categoryName ?? task.category ?? 'Strategic',
    categoryColor: task.categoryColor ?? '#7C3AED',
    dateDisplay:
      task.dateDisplay ??
      (task.targetDate ? task.targetDate.toISOString().split('T')[0] : ''),
    startHourDisplay:
      task.startHourDisplay ?? (start ? start.toISOString().substring(11, 16) : ''),
    isRecurring: task.isRecurring ?? false,
    recurrencePattern: task.recurrencePattern ?? null,
    recurrenceDays: task.recurrenceDays ?? null,
    createdAt: task.createdAt ? task.createdAt.toISOString() : new Date().toISOString(),
    updatedAt: task.updatedAt ? task.updatedAt.toISOString() : new Date().toISOString(),
  };
}

function serializeRecurrenceDays(days: string | number[] | null | undefined): string | null {
  if (days === null || days === undefined) return null;
  if (typeof days === 'string') return days;
  return JSON.stringify(days);
}

type TaskDbClient = Pick<
  PrismaClient,
  'task' | 'user' | 'scheduleBlock' | 'workloadDaily' | 'activityLog'
> & {
  category?: Pick<PrismaClient['category'], 'findFirst'>;
};

export class TaskService {
  private readonly userContextResolver: UserExecutionContextResolver;

  constructor(private readonly db: TaskDbClient = prisma) {
    this.userContextResolver = new UserExecutionContextResolver(this.db);
  }

  async listTasks(userId: string, filters: TaskListFilters): Promise<TaskResponseDto[]> {
    let dateFilter = {};
    if (filters.date) {
      const dayStart = new Date(`${filters.date}T00:00:00.000Z`);
      const dayEnd = new Date(`${filters.date}T23:59:59.999Z`);
      dateFilter = {
        OR: [
          { targetDate: { gte: dayStart, lte: dayEnd } },
          { scheduledStart: { gte: dayStart, lte: dayEnd } },
          { startTime: { gte: dayStart, lte: dayEnd } },
        ],
      };
    }

    const tasks = await this.db.task.findMany({
      where: {
        userId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.priority ? { priority: filters.priority } : {}),
        ...dateFilter,
      },
      orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
    });

    const dtos = tasks.map(formatTask);
    return filters.isFocusTop3 ? top3PrioritiesEngine.selectTop3(dtos) : dtos;
  }

  async getTop3Tasks(userId: string): Promise<TaskResponseDto[]> {
    const tasks = await this.db.task.findMany({
      where: { userId, status: { not: TaskStatus.COMPLETED } },
      orderBy: { createdAt: 'desc' },
    });

    return top3PrioritiesEngine.selectTop3(tasks.map(formatTask));
  }

  async getTaskById(userId: string, taskId: string): Promise<TaskResponseDto> {
    const task = await this.db.task.findFirst({
      where: { id: taskId, userId },
      include: { categoryRef: true },
    });

    if (!task) {
      throw new NotFoundError('Tugas tidak ditemukan');
    }

    return formatTask(task);
  }

  private async validateTaskReferences(
    userId: string,
    opts: { categoryId?: string | null; dependsOnTaskId?: string | null; currentTaskId?: string }
  ): Promise<void> {
    if (opts.categoryId && this.db.category && typeof this.db.category.findFirst === 'function') {
      const cat = await this.db.category.findFirst({
        where: { id: opts.categoryId, userId },
        select: { id: true },
      });
      if (!cat) {
        throw new ValidationError('Kategori tidak ditemukan atau bukan milik akun ini.');
      }
    }

    if (opts.dependsOnTaskId) {
      if (opts.currentTaskId && opts.dependsOnTaskId === opts.currentTaskId) {
        throw new ValidationError('Tugas tidak dapat bergantung pada dirinya sendiri.');
      }
      if (typeof this.db.task.findFirst === 'function') {
        let cursorId: string | null = opts.dependsOnTaskId;
        const visited = new Set<string>(opts.currentTaskId ? [opts.currentTaskId] : []);
        let hops = 0;

        while (cursorId && hops < 20) {
          if (visited.has(cursorId)) {
            throw new ValidationError('Dependensi melingkar terdeteksi pada rantai tugas.');
          }
          visited.add(cursorId);
          const parent: { id: string; dependsOnTaskId?: string | null } | null =
            await this.db.task.findFirst({
              where: { id: cursorId, userId },
              select: { id: true, dependsOnTaskId: true },
            });
          if (!parent) {
            if (hops === 0) {
              throw new ValidationError('Tugas prasyarat tidak ditemukan atau bukan milik akun ini.');
            }
            break;
          }
          cursorId = parent.dependsOnTaskId ?? null;
          hops++;
        }
      }
    }
  }

  async createTask(userId: string, data: CreateTaskInput) {
    await this.validateTaskReferences(userId, {
      categoryId: data.categoryId,
      dependsOnTaskId: data.dependsOnTaskId,
    });

    const executionContext = await this.userContextResolver.resolve(userId);
    const capacityMinutes = executionContext.dailyCapacityMinutes;
    const workHourStart = executionContext.workHourStart;
    const workHourEnd = executionContext.workHourEnd;

    const targetDateStr =
      data.targetDate ||
      (data.startTime ? data.startTime.split('T')[0] : new Date().toISOString().split('T')[0]);
    const dayStart = new Date(`${targetDateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${targetDateStr}T23:59:59.999Z`);

    if (data.priority === 'TOP_3') {
      await this.enforceOrSwapTop3Quota(userId, data.swapWithTaskId);
    }

    const existingDayTasks = await this.db.task.findMany({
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

    const currentAllocatedMinutes = existingDayTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const newAllocatedMinutes = currentAllocatedMinutes + data.durationMinutes;

    const workload = workloadEngine.calculateWorkload(
      targetDateStr,
      newAllocatedMinutes,
      capacityMinutes,
      existingDayTasks.length + 1,
      0
    );

    let finalStartTime: Date | null = data.startTime
      ? new Date(data.startTime)
      : data.scheduledStart
      ? new Date(data.scheduledStart)
      : null;
    let finalEndTime: Date | null = null;
    let placedAutomatically = false;

    if (!workload.isOverloaded) {
      if (!finalStartTime) {
        const blocks = await this.db.scheduleBlock.findMany({
          where: {
            userId,
            startTime: { gte: dayStart, lte: dayEnd },
          },
          orderBy: { startTime: 'asc' },
        });

        const blockDtos = blocks.map((b) => ({
          id: b.id,
          userId: b.userId,
          taskId: b.taskId ?? undefined,
          title: b.title,
          startTime: b.startTime.toISOString(),
          endTime: b.endTime.toISOString(),
          isLocked: b.isLocked,
          type: b.type as ScheduleBlockType,
        }));

        const slot = silentPlacementEngine.findNextAvailableSlot(
          { durationMinutes: data.durationMinutes },
          blockDtos,
          targetDateStr,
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

        if (slot) {
          finalStartTime = slot.start;
          finalEndTime = slot.end;
          placedAutomatically = true;
        }
      } else {
        finalEndTime = new Date(finalStartTime.getTime() + data.durationMinutes * 60000);
      }
    } else if (finalStartTime) {
      finalEndTime = new Date(finalStartTime.getTime() + data.durationMinutes * 60000);
    }

    const energyLevel = (data.energyLevel as Task['energyLevel'] | undefined) ?? 'MEDIUM';

    const task = await this.db.task.create({
      data: {
        userId,
        title: data.title,
        notes: data.notes,
        durationMinutes: data.durationMinutes,
        priority: (data.priority as TaskPriority) ?? TaskPriority.REGULAR,
        energyLevel,
        categoryId: data.categoryId,
        category: data.category,
        targetDate: dayStart,
        startTime: finalStartTime,
        scheduledStart: finalStartTime,
        scheduledEnd: finalEndTime,
        deadline: data.deadline ? new Date(data.deadline) : undefined,
        focusType:
          data.focusType ??
          (energyLevel === 'HIGH' ? 'Deep Focus' : energyLevel === 'LOW' ? 'Light' : 'Medium'),
        restMinutes: data.restMinutes ?? executionContext.restTimePerTask,
        needRestAfter: data.needRestAfter ?? true,
        isBacklog: data.isBacklog ?? false,
        categoryName: data.categoryName ?? data.category ?? 'Strategic',
        categoryColor: data.categoryColor ?? '#7C3AED',
        dateDisplay: data.dateDisplay,
        startHourDisplay: data.startHourDisplay,
        plannedDateDisplay: data.plannedDateDisplay ?? data.dateDisplay ?? targetDateStr,
        plannedStartHourDisplay: data.plannedStartHourDisplay ?? data.startHourDisplay,
        plannedDurationMinutes: data.plannedDurationMinutes ?? data.durationMinutes,
        linkedGroupId: data.linkedGroupId ?? null,
        linkedGroupTitle: data.linkedGroupTitle ?? null,
        dependsOnTaskId: data.dependsOnTaskId ?? null,
        linkedOrder: data.linkedOrder ?? null,
        ...(data.isRecurring !== undefined ? { isRecurring: data.isRecurring } : {}),
        ...(data.recurrencePattern !== undefined
          ? { recurrencePattern: data.recurrencePattern }
          : {}),
        ...(data.recurrenceDays !== undefined
          ? { recurrenceDays: serializeRecurrenceDays(data.recurrenceDays) }
          : {}),
      },
    });

    if (finalStartTime && finalEndTime) {
      await this.db.scheduleBlock.create({
        data: {
          userId,
          taskId: task.id,
          title: task.title,
          startTime: finalStartTime,
          endTime: finalEndTime,
          isLocked: false,
          type: ScheduleBlockType.TASK,
        },
      });
    }

    await this.db.workloadDaily.upsert({
      where: { userId_date: { userId, date: targetDateStr } },
      update: {
        allocatedMinutes: newAllocatedMinutes,
        capacityPercentage: workload.percentage,
        status: workload.status as CapacityStatus,
        isOverloaded: workload.isOverloaded,
        targetDate: dayStart,
      },
      create: {
        userId,
        date: targetDateStr,
        targetDate: dayStart,
        maxDailyMinutes: capacityMinutes,
        capacityMinutes,
        allocatedMinutes: newAllocatedMinutes,
        capacityPercentage: workload.percentage,
        status: workload.status as CapacityStatus,
        isOverloaded: workload.isOverloaded,
      },
    });

    const amberBanner = workloadEngine.getOverloadAlert(workload);

    return {
      ...formatTask(task),
      placedAutomatically,
      capacity: workload,
      amberBanner: amberBanner.shouldAlert ? amberBanner : undefined,
    };
  }

  async completeTask(userId: string, taskId: string, data: CompleteTaskInput) {
    const task = await this.db.task.findFirst({ where: { id: taskId, userId } });
    if (!task) {
      throw new NotFoundError('Tugas tidak ditemukan');
    }

    const completedAtDate = data.completedAt ? new Date(data.completedAt) : new Date();
    const actualDuration = data.actualDurationMinutes ?? task.durationMinutes;

    const updatedTask = await this.db.task.update({
      where: { id: taskId },
      data: {
        status: TaskStatus.COMPLETED,
        completedAt: completedAtDate,
        actualDurationMinutes: actualDuration,
      },
    });

    const activityLog = await this.db.activityLog.create({
      data: {
        taskId: task.id,
        userId,
        actualDurationMinutes: actualDuration,
        energyLevel:
          (data.energyLevelAtCompletion as Task['energyLevel'] | undefined) ||
          task.energyLevel ||
          undefined,
        moodRating: data.moodRating,
        reflectionNotes: data.reflectionNotes,
        completedAt: completedAtDate,
      },
    });

    const todayStr = completedAtDate.toISOString().split('T')[0];
    const dayStart = new Date(`${todayStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${todayStr}T23:59:59.999Z`);

    const remainingTasks = await this.db.task.findMany({
      where: {
        userId,
        status: { not: TaskStatus.COMPLETED },
        OR: [
          { targetDate: { gte: dayStart, lte: dayEnd } },
          { scheduledStart: { gte: dayStart, lte: dayEnd } },
        ],
      },
    });

    const remainingAllocated = remainingTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const executionContext = await this.userContextResolver.resolve(userId);
    const capacityMinutes = executionContext.dailyCapacityMinutes;

    const updatedWorkload = workloadEngine.calculateWorkload(
      todayStr,
      remainingAllocated,
      capacityMinutes,
      remainingTasks.length,
      1
    );

    await this.db.workloadDaily.upsert({
      where: { userId_date: { userId, date: todayStr } },
      update: {
        allocatedMinutes: remainingAllocated,
        capacityPercentage: updatedWorkload.percentage,
        status: updatedWorkload.status as CapacityStatus,
        isOverloaded: updatedWorkload.isOverloaded,
      },
      create: {
        userId,
        date: todayStr,
        targetDate: dayStart,
        maxDailyMinutes: capacityMinutes,
        capacityMinutes,
        allocatedMinutes: remainingAllocated,
        capacityPercentage: updatedWorkload.percentage,
        status: updatedWorkload.status as CapacityStatus,
        isOverloaded: updatedWorkload.isOverloaded,
      },
    });

    const formatted = formatTask(updatedTask);

    return {
      success: true,
      message: 'Tugas selesai dengan penuh apresiasi!',
      ...formatted,
      task: formatted,
      activityLog: {
        id: activityLog.id,
        actualDurationMinutes: activityLog.actualDurationMinutes,
        completedAt: activityLog.completedAt.toISOString(),
      },
      capacityProfile: updatedWorkload,
    };
  }

  async updateTask(userId: string, taskId: string, data: UpdateTaskInput): Promise<TaskResponseDto> {
    const existing = await this.db.task.findFirst({ where: { id: taskId, userId } });
    if (!existing) {
      throw new NotFoundError('Tugas tidak ditemukan');
    }

    await this.validateTaskReferences(userId, {
      categoryId: data.categoryId,
      dependsOnTaskId: data.dependsOnTaskId,
      currentTaskId: taskId,
    });

    const isTargetingTop3 =
      data.priority === 'TOP_3' ||
      (data.priority === undefined && existing.priority === TaskPriority.TOP_3);
    const isTargetingActive =
      data.status !== undefined
        ? data.status !== TaskStatus.COMPLETED
        : existing.status !== TaskStatus.COMPLETED;
    const wasAlreadyActiveTop3 =
      existing.priority === TaskPriority.TOP_3 && existing.status !== TaskStatus.COMPLETED;

    if (isTargetingTop3 && isTargetingActive && !wasAlreadyActiveTop3) {
      await this.enforceOrSwapTop3Quota(userId, data.swapWithTaskId, taskId);
    }

    const isNowCompleted =
      data.status === TaskStatus.COMPLETED && existing.status !== TaskStatus.COMPLETED;
    const completedAtDate =
      data.completedAt !== undefined
        ? data.completedAt
          ? new Date(data.completedAt)
          : null
        : isNowCompleted
        ? new Date()
        : data.status && data.status !== TaskStatus.COMPLETED
        ? null
        : undefined;

    const scheduleShifted =
      (data.startHourDisplay !== undefined && data.startHourDisplay !== existing.startHourDisplay) ||
      (data.dateDisplay !== undefined && data.dateDisplay !== existing.dateDisplay);
    const nextRescheduleCount =
      data.rescheduleCount !== undefined
        ? data.rescheduleCount
        : scheduleShifted
        ? (existing.rescheduleCount ?? 0) + 1
        : undefined;

    const updated = await this.db.task.update({
      where: { id: taskId },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.durationMinutes !== undefined ? { durationMinutes: data.durationMinutes } : {}),
        ...(data.priority !== undefined ? { priority: data.priority as TaskPriority } : {}),
        ...(data.status !== undefined ? { status: data.status as TaskStatus } : {}),
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.energyLevel !== undefined
          ? { energyLevel: data.energyLevel as Task['energyLevel'] }
          : {}),
        ...(data.deadline !== undefined
          ? { deadline: data.deadline ? new Date(data.deadline) : null }
          : {}),
        ...(data.targetDate !== undefined
          ? { targetDate: data.targetDate ? new Date(data.targetDate) : null }
          : {}),
        ...(data.startTime !== undefined
          ? { startTime: data.startTime ? new Date(data.startTime) : null }
          : {}),
        ...(data.scheduledStart !== undefined
          ? { scheduledStart: data.scheduledStart ? new Date(data.scheduledStart) : null }
          : {}),
        ...(data.focusType !== undefined ? { focusType: data.focusType } : {}),
        ...(data.restMinutes !== undefined ? { restMinutes: data.restMinutes } : {}),
        ...(data.needRestAfter !== undefined ? { needRestAfter: data.needRestAfter } : {}),
        ...(data.isBacklog !== undefined ? { isBacklog: data.isBacklog } : {}),
        ...(data.categoryName !== undefined ? { categoryName: data.categoryName } : {}),
        ...(data.categoryColor !== undefined ? { categoryColor: data.categoryColor } : {}),
        ...(data.dateDisplay !== undefined ? { dateDisplay: data.dateDisplay } : {}),
        ...(data.startHourDisplay !== undefined ? { startHourDisplay: data.startHourDisplay } : {}),
        ...(data.startedAt !== undefined
          ? { startedAt: data.startedAt ? new Date(data.startedAt) : null }
          : {}),
        ...(data.actualDurationMinutes !== undefined
          ? { actualDurationMinutes: data.actualDurationMinutes }
          : {}),
        ...(nextRescheduleCount !== undefined ? { rescheduleCount: nextRescheduleCount } : {}),
        ...(scheduleShifted || data.lastRescheduledAt !== undefined
          ? {
              lastRescheduledAt:
                data.lastRescheduledAt !== undefined
                  ? data.lastRescheduledAt
                    ? new Date(data.lastRescheduledAt)
                    : null
                  : new Date(),
            }
          : {}),
        ...(data.linkedGroupId !== undefined ? { linkedGroupId: data.linkedGroupId } : {}),
        ...(data.linkedGroupTitle !== undefined ? { linkedGroupTitle: data.linkedGroupTitle } : {}),
        ...(data.dependsOnTaskId !== undefined ? { dependsOnTaskId: data.dependsOnTaskId } : {}),
        ...(data.linkedOrder !== undefined ? { linkedOrder: data.linkedOrder } : {}),
        ...(data.isRecurring !== undefined ? { isRecurring: data.isRecurring } : {}),
        ...(data.recurrencePattern !== undefined
          ? { recurrencePattern: data.recurrencePattern }
          : {}),
        ...(data.recurrenceDays !== undefined
          ? { recurrenceDays: serializeRecurrenceDays(data.recurrenceDays) }
          : {}),
        completedAt: completedAtDate,
      },
    });

    if (isNowCompleted) {
      await this.db.activityLog.create({
        data: {
          taskId: updated.id,
          userId,
          actualDurationMinutes: data.actualDurationMinutes ?? updated.durationMinutes,
          energyLevel:
            (data.energyLevelAtCompletion as Task['energyLevel'] | undefined) ||
            updated.energyLevel ||
            undefined,
          moodRating: data.moodRating,
          reflectionNotes: data.reflectionNotes,
          completedAt: new Date(),
        },
      });
    }

    return formatTask(updated);
  }

  async deleteTask(userId: string, taskId: string) {
    const existing = await this.db.task.findFirst({ where: { id: taskId, userId } });
    if (!existing) {
      throw new NotFoundError('Tugas tidak ditemukan');
    }

    if (typeof this.db.task.updateMany === 'function') {
      await this.db.task.updateMany({
        where: { userId, dependsOnTaskId: taskId },
        data: { dependsOnTaskId: null },
      });
    }
    await this.db.scheduleBlock.deleteMany({ where: { taskId, userId } });
    await this.db.task.deleteMany({ where: { id: taskId, userId } });
    return {
      success: true,
      message: 'Tugas berhasil dihapus tanpa rasa bersalah',
      taskId,
    };
  }

  private async enforceOrSwapTop3Quota(
    userId: string,
    swapWithTaskId?: string,
    excludeTaskId?: string
  ): Promise<void> {
    if (swapWithTaskId) {
      await this.db.task.updateMany({
        where: { id: swapWithTaskId, userId },
        data: { priority: TaskPriority.REGULAR },
      });
      return;
    }

    const activeTop3Tasks = await this.db.task.findMany({
      where: {
        userId,
        priority: TaskPriority.TOP_3,
        status: { not: TaskStatus.COMPLETED },
        ...(excludeTaskId ? { id: { not: excludeTaskId } } : {}),
      },
      select: { id: true, title: true, durationMinutes: true, category: true },
    });

    if (activeTop3Tasks.length >= 3) {
      throw new ValidationError(VALIDATION_MESSAGES.id.taskTop3Quota, {
        canSwap: true,
        activeTop3Tasks,
      });
    }
  }
}

export const taskService = new TaskService();
