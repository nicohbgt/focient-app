import { NextResponse } from 'next/server';
import { prisma } from '@focient/database';
import { formatCurrentDate, isValidTime24 } from '@/lib/date-utils';
import {
  extractTokenFromRequest,
  verifySession,
  updateTaskInLocalDb,
  safePrismaQuery,
} from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

interface RebalanceUpdateItem {
  id: string;
  startHourDisplay: string;
  dateDisplay?: string;
}

export async function POST(request: Request) {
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

    if (Array.isArray(updates) && updates.length > 0) {
      for (const item of updates) {
        if (item?.id && item?.startHourDisplay && isValidTime24(item.startHourDisplay)) {
          batchUpdates.push({
            id: String(item.id),
            startHourDisplay: item.startHourDisplay.trim(),
            ...(item.dateDisplay ? { dateDisplay: String(item.dateDisplay) } : {}),
          });
        }
      }
    } else if (taskId && startHourDisplay && isValidTime24(startHourDisplay)) {
      batchUpdates.push({
        id: String(taskId),
        startHourDisplay: startHourDisplay.trim(),
        ...(dateDisplay ? { dateDisplay: String(dateDisplay) } : {}),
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
          startHourDisplay: '15:15',
          dateDisplay: formatCurrentDate(new Date()),
        });
      }
    }

    let persistedCount = 0;
    const nowIso = new Date().toISOString();
    for (const item of batchUpdates) {
      const localPatch: Record<string, unknown> = {
        startHourDisplay: item.startHourDisplay,
        ...(item.dateDisplay ? { dateDisplay: item.dateDisplay } : {}),
        lastRescheduledAt: nowIso,
      };

      // 1. Update local persistent store immediately
      updateTaskInLocalDb(user.id, item.id, localPatch);

      // 2. Persist to PostgreSQL with resilient timeout (increment rescheduleCount atomically)
      await safePrismaQuery(
        () =>
          prisma.task.updateMany({
            where: { id: item.id, userId: user.id },
            data: {
              startHourDisplay: item.startHourDisplay,
              ...(item.dateDisplay ? { dateDisplay: item.dateDisplay } : {}),
              rescheduleCount: { increment: 1 },
              lastRescheduledAt: new Date(),
            },
          }),
        () => null,
        5000
      );

      persistedCount++;
    }

    if (persistedCount > 0) {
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
      updates: batchUpdates,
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
