import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema, TaskPriority, TaskStatus, type Prisma, type Task } from '@focient/database';
import {
  extractTokenFromRequest,
  verifySession,
  updateTaskInLocalDb,
  deleteTaskFromLocalDb,
  isDbAvailable,
  withDbTimeout,
  handleDbError,
} from '@/lib/auth-server';
import { clampString, validateOriginForMutation } from '@/lib/security';
import { isValidTime24, normalizeToISODate } from '@/lib/date-utils';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;

    let task: Task | null = null;
    try {
      await ensureDatabaseSchema();
      task = await withDbTimeout(
        prisma.task.findFirst({
          where: { id, userId: user.id },
        }),
        10000
      );
    } catch (err) {
      handleDbError(err);
      if (process.env.NODE_ENV === 'production') {
        return NextResponse.json({ error: 'Gagal mengakses database.' }, { status: 503 });
      }
    }

    if (!task) {
      return NextResponse.json({ error: 'Tugas tidak ditemukan.' }, { status: 404 });
    }

    return NextResponse.json({ task });
  } catch (error) {
    console.error('GET /api/tasks/[id] error:', error);
    return NextResponse.json({ error: 'Gagal mengambil tugas.' }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!validateOriginForMutation(request).valid) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));

    const patch: Prisma.TaskUncheckedUpdateManyInput & {
      dateDisplay?: string;
      startHourDisplay?: string;
      durationMinutes?: number;
      status?: TaskStatus;
      priority?: TaskPriority;
    } = {};
    if (body.title !== undefined) {
      const safeTitle = clampString(body.title, 160);
      if (!safeTitle) {
        return NextResponse.json({ error: 'Judul tugas tidak boleh kosong.' }, { status: 400 });
      }
      patch.title = safeTitle;
    }
    if (body.notes !== undefined) {
      patch.notes = body.notes ? clampString(body.notes, 2000) || null : null;
    }
    if (body.status !== undefined) {
      const rawStatus = String(body.status).toUpperCase().replace(/-/g, '_');
      if (rawStatus === 'COMPLETED') {
        patch.status = 'COMPLETED';
      } else if (rawStatus === 'IN_PROGRESS') {
        patch.status = 'IN_PROGRESS';
      } else if (rawStatus === 'NEEDS_ADJUSTMENT' || rawStatus === 'ADJUSTMENT') {
        patch.status = 'NEEDS_ADJUSTMENT';
      } else {
        patch.status = 'TODO';
      }
    }
    if (body.durationMinutes !== undefined) {
      const dur = Number(body.durationMinutes);
      if (!Number.isFinite(dur) || dur < 1 || dur > 720) {
        return NextResponse.json(
          { error: 'Durasi tugas harus antara 1 hingga 720 menit.' },
          { status: 400 }
        );
      }
      patch.durationMinutes = Math.round(dur);
    }
    if (body.restMinutes !== undefined) {
      const rest = Number(body.restMinutes);
      if (Number.isFinite(rest)) {
        patch.restMinutes = Math.min(60, Math.max(0, Math.round(rest)));
      }
    }
    if (body.priority !== undefined) {
      const rawPriority = String(body.priority).toUpperCase();
      patch.priority =
        rawPriority === 'TOP3' || rawPriority === 'TOP_3'
          ? TaskPriority.TOP_3
          : TaskPriority.REGULAR;
    }
    if (body.categoryId !== undefined) {
      if (body.categoryId === null || body.categoryId === '') {
        patch.categoryId = null;
      } else if (typeof body.categoryId === 'string' && isDbAvailable()) {
        const owned = await prisma.category.findFirst({
          where: { id: body.categoryId.trim(), userId: user.id },
          select: { id: true },
        }).catch(() => null);
        if (!owned) {
          return NextResponse.json(
            { error: 'Kategori tidak ditemukan atau bukan milik akun ini.' },
            { status: 400 }
          );
        }
        patch.categoryId = owned.id;
      }
    }
    if (body.isBacklog !== undefined) patch.isBacklog = Boolean(body.isBacklog);
    if (body.isRecurring !== undefined) patch.isRecurring = Boolean(body.isRecurring);
    if (body.recurrencePattern !== undefined) {
      patch.recurrencePattern = body.recurrencePattern ? clampString(String(body.recurrencePattern), 32) || null : null;
    }
    if (body.recurrenceDays !== undefined) {
      patch.recurrenceDays =
        typeof body.recurrenceDays === 'string'
          ? body.recurrenceDays.slice(0, 128)
          : JSON.stringify(body.recurrenceDays).slice(0, 128);
    }
    if (body.startHourDisplay !== undefined) {
      const rawTime = typeof body.startHourDisplay === 'string' ? body.startHourDisplay.trim() : '';
      if (rawTime !== '' && !isValidTime24(rawTime)) {
        return NextResponse.json(
          { error: 'Format jam mulai harus 24 jam (HH:mm).' },
          { status: 400 }
        );
      }
      patch.startHourDisplay = rawTime;
    }
    if (body.dateDisplay !== undefined) {
      const rawDate = typeof body.dateDisplay === 'string' ? body.dateDisplay.trim() : '';
      const isoDate = rawDate ? normalizeToISODate(rawDate) : '';
      if (rawDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        return NextResponse.json(
          { error: 'Format tanggal harus YYYY-MM-DD.' },
          { status: 400 }
        );
      }
      patch.dateDisplay = isoDate;
      patch.targetDate = isoDate ? new Date(`${isoDate}T00:00:00.000Z`) : null;
    }
    if (body.startedAt !== undefined) {
      if (body.startedAt === null || body.startedAt === '') {
        patch.startedAt = null;
      } else {
        const dt = new Date(String(body.startedAt));
        if (!Number.isNaN(dt.getTime())) patch.startedAt = dt;
      }
    }
    if (body.actualDurationMinutes !== undefined) {
      if (body.actualDurationMinutes === null || body.actualDurationMinutes === '') {
        patch.actualDurationMinutes = null;
      } else {
        const actual = Number(body.actualDurationMinutes);
        if (Number.isFinite(actual) && actual >= 1 && actual <= 1440) {
          patch.actualDurationMinutes = Math.round(actual);
        }
      }
    }
    if (body.rescheduleCount !== undefined) {
      const rc = Number(body.rescheduleCount);
      if (Number.isFinite(rc) && rc >= 0) {
        patch.rescheduleCount = Math.min(500, Math.round(rc));
      }
    }
    if (body.lastRescheduledAt !== undefined) {
      if (body.lastRescheduledAt === null || body.lastRescheduledAt === '') {
        patch.lastRescheduledAt = null;
      } else {
        const dt = new Date(String(body.lastRescheduledAt));
        if (!Number.isNaN(dt.getTime())) patch.lastRescheduledAt = dt;
      }
    }
    if (body.linkedGroupId !== undefined) {
      patch.linkedGroupId = body.linkedGroupId ? clampString(String(body.linkedGroupId), 80) || null : null;
    }
    if (body.linkedGroupTitle !== undefined) {
      patch.linkedGroupTitle = body.linkedGroupTitle ? clampString(String(body.linkedGroupTitle), 160) || null : null;
    }
    if (body.dependsOnTaskId !== undefined) {
      patch.dependsOnTaskId = body.dependsOnTaskId ? clampString(String(body.dependsOnTaskId), 80) || null : null;
    }
    if (body.linkedOrder !== undefined) {
      if (body.linkedOrder === null || body.linkedOrder === '') {
        patch.linkedOrder = null;
      } else {
        const ord = Number(body.linkedOrder);
        if (Number.isFinite(ord) && ord >= 1) patch.linkedOrder = Math.min(100, Math.round(ord));
      }
    }

    // Recompute scheduledStart / scheduledEnd whenever schedule fields are updated
    if (
      patch.dateDisplay !== undefined ||
      patch.startHourDisplay !== undefined ||
      patch.durationMinutes !== undefined
    ) {
      let effectiveDate = patch.dateDisplay;
      let effectiveStart = patch.startHourDisplay;
      let effectiveDuration = patch.durationMinutes;

      if (isDbAvailable() && (effectiveDate === undefined || effectiveStart === undefined || effectiveDuration === undefined)) {
        const existing = await prisma.task.findFirst({
          where: { id, userId: user.id },
          select: { dateDisplay: true, startHourDisplay: true, durationMinutes: true },
        }).catch(() => null);
        if (existing) {
          if (effectiveDate === undefined) effectiveDate = existing.dateDisplay || '';
          if (effectiveStart === undefined) effectiveStart = existing.startHourDisplay || '';
          if (effectiveDuration === undefined) effectiveDuration = existing.durationMinutes;
        }
      }

      const isoDate = effectiveDate ? normalizeToISODate(effectiveDate) : '';
      if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && effectiveStart && isValidTime24(effectiveStart)) {
        const start = new Date(`${isoDate}T${effectiveStart}:00.000Z`);
        if (!Number.isNaN(start.getTime())) {
          patch.scheduledStart = start;
          patch.scheduledEnd = new Date(start.getTime() + (effectiveDuration || 25) * 60 * 1000);
        }
      } else if (patch.startHourDisplay === '') {
        patch.scheduledStart = null;
        patch.scheduledEnd = null;
      }
    }

    // Attempt PostgreSQL update first in production
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        await withDbTimeout(
          prisma.task.updateMany({
            where: { id, userId: user.id },
            data: {
              ...patch,
              ...(patch.status === 'COMPLETED'
                ? {
                    completedAt:
                      body.completedAt && !Number.isNaN(new Date(String(body.completedAt)).getTime())
                        ? new Date(String(body.completedAt))
                        : new Date(),
                  }
                : patch.status !== undefined
                  ? { completedAt: null }
                  : {}),
            },
          }),
          10000
        );
      } catch (dbErr) {
        handleDbError(dbErr);
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json({ error: 'Gagal memperbarui tugas di database.' }, { status: 500 });
        }
      }
    }

    // Resilient local update
    updateTaskInLocalDb(user.id, id, patch as Record<string, unknown>);

    return NextResponse.json({ success: true, id });
  } catch (error) {
    console.error('PUT /api/tasks/[id] error:', error);
    return NextResponse.json({ error: 'Gagal memperbarui tugas.' }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return PUT(request, context);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!validateOriginForMutation(request).valid) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;

    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        await withDbTimeout(
          prisma.task.deleteMany({
            where: { id, userId: user.id },
          }),
          10000
        );
      } catch (dbErr) {
        handleDbError(dbErr);
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json({ error: 'Gagal menghapus tugas dari database.' }, { status: 500 });
        }
      }
    }

    // Resilient local deletion
    deleteTaskFromLocalDb(user.id, id);

    return NextResponse.json({ success: true, id });
  } catch (error) {
    console.error('DELETE /api/tasks/[id] error:', error);
    return NextResponse.json({ error: 'Gagal menghapus tugas.' }, { status: 500 });
  }
}
