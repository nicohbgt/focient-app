import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema, TaskPriority, TaskStatus, type Prisma, type Task } from '@focient/database';
import {
  extractTokenFromRequest,
  verifySession,
  getTasksFromLocalDb,
  updateTaskInLocalDb,
  deleteTaskFromLocalDb,
  isDbAvailable,
  withDbTimeout,
  handleDbError,
} from '@/lib/auth-server';
import { clampString, validateOriginForMutation } from '@/lib/security';
import { userExecutionContextResolver } from '@/lib/user-context-resolver';
import { isValidTime24, normalizeToISODate, serializeRecurrenceDateMarkers } from '@/lib/date-utils';
import {
  COMPLETED_TASK_IMMUTABLE_MESSAGE,
  isMutationBlockedForCompletedTask,
} from '@/lib/task-form-utils';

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
    const executionContext = await userExecutionContextResolver.resolve(user.id);

    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const safeBody: Record<string, unknown> =
      body && typeof body === 'object' ? (body as Record<string, unknown>) : {};

    // Completed Task Immutability Guard:
    // Inspect existing task status in PostgreSQL (or local persistent fallback store) before allowing any field mutation.
    let existingTaskStatus: string | null = null;
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        const existingRow = await withDbTimeout(
          prisma.task.findFirst({
            where: { id, userId: user.id },
            select: { status: true },
          }),
          10000
        );
        existingTaskStatus = existingRow?.status ?? null;
      } catch (dbLookupErr) {
        handleDbError(dbLookupErr);
      }
    }
    if (!existingTaskStatus) {
      const localMatch = getTasksFromLocalDb(user.id).find((t) => t.id === id);
      if (localMatch?.status) {
        existingTaskStatus = String(localMatch.status);
      }
    }

    if (isMutationBlockedForCompletedTask(existingTaskStatus, safeBody)) {
      return NextResponse.json(
        {
          error: COMPLETED_TASK_IMMUTABLE_MESSAGE,
          message: COMPLETED_TASK_IMMUTABLE_MESSAGE,
        },
        { status: 403 }
      );
    }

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
      } else if (rawStatus === 'IN_PROGRESS' || rawStatus === 'INPROGRESS') {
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
    } else if (body.needRestAfter === true) {
      patch.restMinutes = executionContext.restTimePerTask;
    }
    if (body.priority !== undefined) {
      const rawPriority = String(body.priority).toUpperCase();
      patch.priority =
        rawPriority === 'TOP3' || rawPriority === 'TOP_3'
          ? TaskPriority.TOP_3
          : rawPriority === 'LOW'
            ? TaskPriority.LOW
            : rawPriority === 'NORMAL'
              ? TaskPriority.NORMAL
              : TaskPriority.REGULAR;
    }
    if (body.categoryName !== undefined) {
      const safeCatName = clampString(body.categoryName, 64);
      if (safeCatName) {
        patch.categoryName = safeCatName;
      }
    }
    if (body.categoryColor !== undefined) {
      const rawColor = typeof body.categoryColor === 'string' ? body.categoryColor.trim() : '';
      if (/^#[0-9a-fA-F]{6}$/.test(rawColor)) {
        patch.categoryColor = rawColor;
      }
    }
    if (body.focusType !== undefined) {
      const allowedFocus = new Set(['High', 'Medium', 'Low']);
      if (typeof body.focusType === 'string' && allowedFocus.has(body.focusType)) {
        patch.focusType = body.focusType;
      }
    }
    if (body.energyLevel !== undefined) {
      const rawEnergy = String(body.energyLevel).toUpperCase();
      patch.energyLevel =
        rawEnergy === 'HIGH' ? 'HIGH' : rawEnergy === 'LOW' ? 'LOW' : 'MEDIUM';
    }
    if (body.needRestAfter !== undefined) {
      patch.needRestAfter = Boolean(body.needRestAfter);
    }
    if (body.categoryId !== undefined) {
      if (body.categoryId === null || body.categoryId === '') {
        patch.categoryId = null;
      } else if (typeof body.categoryId === 'string' && isDbAvailable()) {
        await ensureDatabaseSchema();
        const owned = await withDbTimeout(
          prisma.category.findFirst({
            where: { id: body.categoryId.trim(), userId: user.id },
            select: { id: true },
          }),
          10000
        ).catch(() => null);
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
      if (body.recurrenceDays === null || body.recurrenceDays === '') {
        patch.recurrenceDays = null;
      } else {
        patch.recurrenceDays =
          typeof body.recurrenceDays === 'string'
            ? body.recurrenceDays.slice(0, 128)
            : JSON.stringify(body.recurrenceDays).slice(0, 128);
      }
    }
    if (body.recurrenceExcludedDates !== undefined || body.recurrenceCompletedDates !== undefined) {
      if (
        (body.recurrenceExcludedDates === null || body.recurrenceExcludedDates === '') &&
        !body.recurrenceCompletedDates
      ) {
        patch.recurrenceExcludedDates = null;
      } else {
        const merged = serializeRecurrenceDateMarkers(
          body.recurrenceExcludedDates,
          body.recurrenceCompletedDates
        ).slice(0, 365);
        patch.recurrenceExcludedDates = merged.length > 0 ? JSON.stringify(merged) : null;
      }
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
      const nextDepId = body.dependsOnTaskId
        ? clampString(String(body.dependsOnTaskId), 80) || null
        : null;
      if (nextDepId === id) {
        return NextResponse.json(
          { error: 'Tugas tidak dapat bergantung pada dirinya sendiri.' },
          { status: 400 }
        );
      }
      if (nextDepId && isDbAvailable()) {
        await ensureDatabaseSchema();
        let cursorId: string | null = nextDepId;
        const visited = new Set<string>([id]);
        let hops = 0;
        while (cursorId && hops < 20) {
          if (visited.has(cursorId)) {
            return NextResponse.json(
              { error: 'Dependensi melingkar terdeteksi pada rantai tugas.' },
              { status: 400 }
            );
          }
          visited.add(cursorId);
          const parent: { id: string; dependsOnTaskId: string | null } | null = await withDbTimeout(
            prisma.task.findFirst({
              where: { id: cursorId, userId: user.id },
              select: { id: true, dependsOnTaskId: true },
            }),
            10000
          ).catch(() => null);
          if (!parent) {
            if (hops === 0) {
              return NextResponse.json(
                { error: 'Tugas prasyarat tidak ditemukan atau bukan milik akun ini.' },
                { status: 400 }
              );
            }
            break;
          }
          cursorId = parent.dependsOnTaskId;
          hops++;
        }
      }
      patch.dependsOnTaskId = nextDepId;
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
      patch.durationMinutes !== undefined ||
      patch.isBacklog === true
    ) {
      if (patch.isBacklog === true || patch.dateDisplay === '' || patch.startHourDisplay === '') {
        patch.scheduledStart = null;
        patch.scheduledEnd = null;
      } else {
        let effectiveDate = patch.dateDisplay;
        let effectiveStart = patch.startHourDisplay;
        let effectiveDuration = patch.durationMinutes;

        if (isDbAvailable() && (effectiveDate === undefined || effectiveStart === undefined || effectiveDuration === undefined)) {
          await ensureDatabaseSchema();
          const existing = await withDbTimeout(
            prisma.task.findFirst({
              where: { id, userId: user.id },
              select: { dateDisplay: true, startHourDisplay: true, durationMinutes: true },
            }),
            10000
          ).catch(() => null);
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
        }
      }
    }

    const completedAtPatch: { completedAt?: Date | null } =
      patch.status === 'COMPLETED'
        ? {
            completedAt:
              body.completedAt && !Number.isNaN(new Date(String(body.completedAt)).getTime())
                ? new Date(String(body.completedAt))
                : new Date(),
          }
        : patch.status !== undefined
          ? { completedAt: null }
          : {};

    // Attempt PostgreSQL update first
    const isExplicitReopen = patch.status === 'TODO';
    let dbUpdatedCount: number | null = null;
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        const result = await withDbTimeout(
          prisma.task.updateMany({
            where: {
              id,
              userId: user.id,
              ...(!isExplicitReopen ? { status: { not: 'COMPLETED' } } : {}),
            },
            data: {
              ...patch,
              ...completedAtPatch,
            },
          }),
          10000
        );
        dbUpdatedCount = result.count;
      } catch (dbErr) {
        handleDbError(dbErr);
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json({ error: 'Gagal memperbarui tugas di database.' }, { status: 500 });
        }
      }
    }

    if (dbUpdatedCount === 0 && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Tugas tidak ditemukan.' }, { status: 404 });
    }

    // Resilient local update (including completedAt)
    const localPatch: Record<string, unknown> = {
      ...patch,
      ...(completedAtPatch.completedAt !== undefined
        ? {
            completedAt: completedAtPatch.completedAt
              ? completedAtPatch.completedAt.toISOString()
              : null,
          }
        : {}),
    };
    updateTaskInLocalDb(user.id, id, localPatch);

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
          prisma.task.updateMany({
            where: { userId: user.id, dependsOnTaskId: id },
            data: { dependsOnTaskId: null },
          }),
          10000
        );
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
