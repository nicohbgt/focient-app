import { NextResponse } from 'next/server';
import { prisma } from '@focient/database';
import { formatCurrentDate, isValidTime24, normalizeToISODate } from '@/lib/date-utils';
import { validateOriginForMutation } from '@/lib/security';
import {
  extractTokenFromRequest,
  verifySession,
  getTasksFromLocalDb,
  updateTaskInLocalDb,
  safePrismaQuery,
  isDbAvailable,
} from '@/lib/auth-server';
import { COMPLETED_TASK_IMMUTABLE_MESSAGE } from '@/lib/task-form-utils';
import { userExecutionContextResolver } from '@/lib/user-context-resolver';

export const dynamic = 'force-dynamic';

interface RebalanceUpdateItem {
  id: string;
  startHourDisplay: string;
  dateDisplay?: string;
}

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
        { error: 'Unauthorized', message: message || 'Sesi otorisasi telah berakhir.' },
        { status: 401 }
      );
    }
    const executionContext = await userExecutionContextResolver.resolve(user.id);

    const body = await request.json().catch(() => ({}));
    const {
      action = 'rebalance',
      updates,
      taskId,
      startHourDisplay,
      dateDisplay,
    }: {
      action?: string;
      updates?: RebalanceUpdateItem[];
      taskId?: string;
      startHourDisplay?: string;
      dateDisplay?: string;
    } = body;

    const batchUpdates: RebalanceUpdateItem[] = [];

    const isUndoAction = action === 'undo_auto_schedule' || action === 'undo';

    if (Array.isArray(updates) && updates.length > 0) {
      for (const item of updates.slice(0, 100)) {
        if (item?.id && item?.startHourDisplay && isValidTime24(item.startHourDisplay)) {
          const normalizedDate = item.dateDisplay ? normalizeToISODate(String(item.dateDisplay)) : undefined;
          batchUpdates.push({
            id: String(item.id),
            startHourDisplay: item.startHourDisplay.trim(),
            ...(normalizedDate && /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)
              ? { dateDisplay: normalizedDate }
              : {}),
          });
        }
      }
    } else if (taskId && startHourDisplay && isValidTime24(startHourDisplay)) {
      const normalizedDate = dateDisplay ? normalizeToISODate(String(dateDisplay)) : undefined;
      batchUpdates.push({
        id: String(taskId),
        startHourDisplay: startHourDisplay.trim(),
        ...(normalizedDate && /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)
          ? { dateDisplay: normalizedDate }
          : {}),
      });
    } else if (action === 'rebalance') {
      // Legacy fallback: find first active task for user
      const taskToShift = await safePrismaQuery(
        () =>
          prisma.task.findFirst({
            where: {
              userId: user.id,
              isBacklog: false,
              status: 'TODO',
            },
          }),
        () => null,
        5000
      );

      if (taskToShift) {
        batchUpdates.push({
          id: taskToShift.id,
          startHourDisplay: executionContext.workHourEnd,
          dateDisplay: formatCurrentDate(new Date()),
        });
      }
    }

    let persistedCount = 0;
    let skippedCompletedCount = 0;
    const effectiveAppliedUpdates: RebalanceUpdateItem[] = [];
    const nowIso = new Date().toISOString();
    const dbOnline = isDbAvailable();
    const localUserTasks = getTasksFromLocalDb(user.id);

    for (const item of batchUpdates) {
      let existingRow: { status?: string | null; dateDisplay: string | null; durationMinutes: number } | null = null;
      if (dbOnline) {
        existingRow = await safePrismaQuery(
          () =>
            prisma.task.findFirst({
              where: { id: item.id, userId: user.id },
              select: { status: true, dateDisplay: true, durationMinutes: true },
            }),
          () => null,
          5000
        );
      }
      if (!existingRow) {
        const localRow = localUserTasks.find((t) => t.id === item.id);
        if (localRow) {
          existingRow = {
            status: localRow.status,
            dateDisplay: localRow.dateDisplay ?? null,
            durationMinutes: localRow.durationMinutes ?? 30,
          };
        }
      }

      // Completed Task Immutability: never move, shift, or reschedule a COMPLETED task
      if (String(existingRow?.status || '').toUpperCase() === 'COMPLETED') {
        skippedCompletedCount++;
        continue;
      }

      effectiveAppliedUpdates.push(item);

      const effectiveDate = item.dateDisplay || existingRow?.dateDisplay || '';
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)
        ? new Date(`${effectiveDate}T00:00:00.000Z`)
        : undefined;
      let scheduledStart: Date | undefined;
      let scheduledEnd: Date | undefined;
      if (effectiveDate && /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
        const start = new Date(`${effectiveDate}T${item.startHourDisplay}:00.000Z`);
        if (!Number.isNaN(start.getTime())) {
          scheduledStart = start;
          scheduledEnd = new Date(start.getTime() + (existingRow?.durationMinutes || 30) * 60000);
        }
      }

      const localPatch: Record<string, unknown> = {
        startHourDisplay: item.startHourDisplay,
        ...(item.dateDisplay ? { dateDisplay: item.dateDisplay } : {}),
        ...(scheduledStart ? { scheduledStart: scheduledStart.toISOString() } : {}),
        ...(scheduledEnd ? { scheduledEnd: scheduledEnd.toISOString() } : {}),
        ...(!isUndoAction ? { lastRescheduledAt: nowIso } : {}),
      };

      // 1. Update local persistent store immediately
      updateTaskInLocalDb(user.id, item.id, localPatch);

      // 2. Persist to PostgreSQL with resilient timeout (strictly excluding COMPLETED tasks)
      if (dbOnline) {
        const res = await safePrismaQuery(
          () =>
            prisma.task.updateMany({
              where: { id: item.id, userId: user.id, status: { not: 'COMPLETED' } },
              data: {
                startHourDisplay: item.startHourDisplay,
                ...(item.dateDisplay ? { dateDisplay: item.dateDisplay } : {}),
                ...(targetDate ? { targetDate } : {}),
                ...(scheduledStart ? { scheduledStart } : {}),
                ...(scheduledEnd ? { scheduledEnd } : {}),
                ...(!isUndoAction
                  ? {
                      rescheduleCount: { increment: 1 },
                      lastRescheduledAt: new Date(),
                    }
                  : {}),
              },
            }),
          () => null,
          5000
        );
        if (res && res.count > 0) {
          persistedCount++;
        }
      } else {
        persistedCount++;
      }
    }

    if (batchUpdates.length > 0 && skippedCompletedCount === batchUpdates.length) {
      return NextResponse.json(
        {
          success: false,
          error: COMPLETED_TASK_IMMUTABLE_MESSAGE,
          message: COMPLETED_TASK_IMMUTABLE_MESSAGE,
        },
        { status: 403 }
      );
    }

    if (persistedCount > 0 && !isUndoAction) {
      await safePrismaQuery(
        () =>
          prisma.user.update({
            where: { id: user.id },
            data: {
              rescheduleTimeSavedMinutes: { increment: persistedCount * 5 },
              manualAdjustmentsReducedCount: { increment: persistedCount },
            },
          }),
        () => null,
        5000
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Adaptive energy-rhythm schedule applied without penalty',
      shiftedTasksCount: persistedCount,
      updates: effectiveAppliedUpdates,
    });
  } catch (error) {
    console.error('POST /api/schedule/rebalance error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menyimpan penjadwalan ulang.',
      },
      { status: 500 }
    );
  }
}
