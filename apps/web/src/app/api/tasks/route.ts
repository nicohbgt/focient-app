import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema, TaskPriority, type Task } from '@focient/database';
import {
  isValidTime24,
  normalizeToISODate,
  parseTime24ToMinutes,
  serializeRecurrenceDateMarkers,
} from '@/lib/date-utils';
import { clampString, validateOriginForMutation } from '@/lib/security';
import { userExecutionContextResolver } from '@/lib/user-context-resolver';
import {
  extractTokenFromRequest,
  verifySession,
  saveTaskToLocalDb,
  getTasksFromLocalDb,
  isDbAvailable,
  withDbTimeout,
  handleDbError,
} from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeStartHour24(raw: unknown): { value: string; valid: boolean } {
  if (raw === undefined || raw === null) return { value: '', valid: true };
  if (typeof raw !== 'string') return { value: '', valid: false };
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', valid: true };
  if (isValidTime24(trimmed)) return { value: trimmed, valid: true };
  const mins = parseTime24ToMinutes(trimmed);
  if (mins === null) return { value: '', valid: false };
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return { value: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, valid: true };
}

function buildScheduleDates(dateIso: string, startHour24: string, durationMinutes: number) {
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
    ? new Date(`${dateIso}T00:00:00.000Z`)
    : null;
  let scheduledStart: Date | null = null;
  let scheduledEnd: Date | null = null;
  if (targetDate && startHour24 && isValidTime24(startHour24)) {
    const start = new Date(`${dateIso}T${startHour24}:00.000Z`);
    if (!Number.isNaN(start.getTime())) {
      scheduledStart = start;
      scheduledEnd = new Date(start.getTime() + durationMinutes * 60 * 1000);
    }
  }
  return { targetDate, scheduledStart, scheduledEnd };
}

export async function GET(request: Request) {
  try {
    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Token otorisasi diperlukan.' },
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
    // 1. Try PostgreSQL first
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        const tasks = await withDbTimeout(
          prisma.task.findMany({
            where: { userId: user.id },
            orderBy: [{ createdAt: 'desc' }],
            take: 500,
          }),
          10000
        );

        if (tasks.length > 0 || process.env.NODE_ENV === 'production') {
          return NextResponse.json(tasks);
        }
      } catch (err) {
        handleDbError(err);
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json(
            { error: 'ServiceUnavailable', message: 'Database sementara tidak dapat dijangkau.' },
            { status: 503 }
          );
        }
      }
    }

    // 2. Fall back to local persistent store (development / offline mode)
    const localTasks = getTasksFromLocalDb(user.id);
    return NextResponse.json(localTasks);
  } catch (error) {
    console.error('GET /api/tasks error:', error);
    return NextResponse.json(
      { error: 'InternalServerError', message: 'Gagal memuat daftar tugas.' },
      { status: 500 }
    );
  }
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
        { error: 'Unauthorized', message: 'Token otorisasi diperlukan.' },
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

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'BadRequest', message: 'Payload JSON tidak valid.' },
        { status: 400 }
      );
    }

    const rawTitle = body.title !== undefined ? clampString(body.title, 160) : 'Tugas Baru';
    if (!rawTitle) {
      return NextResponse.json(
        { error: 'BadRequest', message: 'Judul tugas wajib diisi (maks. 160 karakter).' },
        { status: 400 }
      );
    }

    const parsedDuration = body.durationMinutes !== undefined ? Number(body.durationMinutes) : 25;
    if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 720) {
      return NextResponse.json(
        { error: 'BadRequest', message: 'Durasi tugas harus antara 1 hingga 720 menit.' },
        { status: 400 }
      );
    }
    const safeDuration = Math.round(parsedDuration);

    const parsedRest = body.restMinutes !== undefined ? Number(body.restMinutes) : executionContext.restTimePerTask;
    const safeRest = Number.isFinite(parsedRest)
      ? Math.min(60, Math.max(0, Math.round(parsedRest)))
      : executionContext.restTimePerTask;

    const normalizedStart = normalizeStartHour24(body.startHourDisplay);
    if (!normalizedStart.valid) {
      return NextResponse.json(
        { error: 'BadRequest', message: 'Format jam mulai harus 24 jam (HH:mm).' },
        { status: 400 }
      );
    }

    const rawDateInput = typeof body.dateDisplay === 'string' ? body.dateDisplay.trim() : '';
    const normalizedDate = rawDateInput ? normalizeToISODate(rawDateInput) : todayIsoDate();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
      return NextResponse.json(
        { error: 'BadRequest', message: 'Format tanggal harus YYYY-MM-DD.' },
        { status: 400 }
      );
    }

    const rawPriority = String(body.priority || 'REGULAR').toUpperCase();
    const safePriority =
      rawPriority === 'TOP3' || rawPriority === 'TOP_3'
        ? 'TOP_3'
        : rawPriority === 'LOW'
          ? 'LOW'
          : rawPriority === 'NORMAL'
            ? 'NORMAL'
            : 'REGULAR';

    const rawEnergy = String(body.energyLevel || 'MEDIUM').toUpperCase();
    const safeEnergy = rawEnergy === 'HIGH' ? 'HIGH' : rawEnergy === 'LOW' ? 'LOW' : 'MEDIUM';

    const allowedFocusTypes = new Set(['High', 'Medium', 'Low']);
    const safeFocusType =
      typeof body.focusType === 'string' && allowedFocusTypes.has(body.focusType)
        ? body.focusType
        : 'High';

    const safeId =
      typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(body.id)
        ? body.id
        : `task_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const safeCategoryName = clampString(body.categoryName, 64) || 'Strategic';
    const rawColor = typeof body.categoryColor === 'string' ? body.categoryColor.trim() : '';
    const safeCategoryColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#7C3AED';
    const safeRecurrencePattern = body.recurrencePattern
      ? clampString(String(body.recurrencePattern), 32) || null
      : null;
    const safeRecurrenceDays = body.recurrenceDays
      ? (typeof body.recurrenceDays === 'string'
          ? body.recurrenceDays.slice(0, 128)
          : JSON.stringify(body.recurrenceDays).slice(0, 128))
      : null;
    const safeRecurrenceExcludedDates = (() => {
      if (!body.recurrenceExcludedDates && !body.recurrenceCompletedDates) return null;
      const merged = serializeRecurrenceDateMarkers(
        body.recurrenceExcludedDates,
        body.recurrenceCompletedDates
      ).slice(0, 365);
      return merged.length > 0 ? JSON.stringify(merged) : null;
    })();
    const safeNotes = body.notes ? clampString(body.notes, 2000) || null : null;
    const safeLinkedGroupId =
      typeof body.linkedGroupId === 'string' && body.linkedGroupId.trim()
        ? clampString(body.linkedGroupId, 80) || null
        : null;
    const safeLinkedGroupTitle =
      typeof body.linkedGroupTitle === 'string' && body.linkedGroupTitle.trim()
        ? clampString(body.linkedGroupTitle, 160) || null
        : null;
    const safeDependsOnTaskId =
      typeof body.dependsOnTaskId === 'string' && body.dependsOnTaskId.trim()
        ? clampString(body.dependsOnTaskId, 80) || null
        : null;
    const parsedLinkedOrder = body.linkedOrder !== undefined && body.linkedOrder !== null ? Number(body.linkedOrder) : null;
    const safeLinkedOrder =
      parsedLinkedOrder !== null && Number.isFinite(parsedLinkedOrder) && parsedLinkedOrder >= 1
        ? Math.min(100, Math.round(parsedLinkedOrder))
        : null;
    const plannedDateDisplay =
      typeof body.plannedDateDisplay === 'string' && body.plannedDateDisplay.trim()
        ? normalizeToISODate(body.plannedDateDisplay.trim()) || normalizedDate
        : normalizedDate;
    const plannedStartHourDisplay =
      typeof body.plannedStartHourDisplay === 'string' && isValidTime24(body.plannedStartHourDisplay.trim())
        ? body.plannedStartHourDisplay.trim()
        : normalizedStart.value;
    const plannedDurationMinutes =
      body.plannedDurationMinutes !== undefined &&
      body.plannedDurationMinutes !== null &&
      body.plannedDurationMinutes !== '' &&
      Number.isFinite(Number(body.plannedDurationMinutes))
        ? Math.max(1, Math.min(720, Math.round(Number(body.plannedDurationMinutes))))
        : safeDuration;

    const { targetDate, scheduledStart, scheduledEnd } = buildScheduleDates(
      normalizedDate,
      normalizedStart.value,
      safeDuration
    );

    // Verify categoryId ownership when supplied (prevents cross-tenant FK attachment)
    let verifiedCategoryId: string | null = null;
    if (typeof body.categoryId === 'string' && body.categoryId.trim()) {
      const candidateCategoryId = body.categoryId.trim();
      if (isDbAvailable()) {
        try {
          await ensureDatabaseSchema();
          const ownedCategory = await withDbTimeout(
            prisma.category.findFirst({
              where: { id: candidateCategoryId, userId: user.id },
              select: { id: true },
            }),
            10000
          );
          if (!ownedCategory) {
            return NextResponse.json(
              { error: 'BadRequest', message: 'Kategori tidak ditemukan atau bukan milik akun ini.' },
              { status: 400 }
            );
          }
          verifiedCategoryId = ownedCategory.id;
        } catch (err) {
          handleDbError(err);
          if (process.env.NODE_ENV === 'production') {
            return NextResponse.json(
              { error: 'ServiceUnavailable', message: 'Gagal memverifikasi kepemilikan kategori.' },
              { status: 503 }
            );
          }
        }
      }
    }

    // Verify dependsOnTaskId ownership & anti-self-loop when supplied
    if (safeDependsOnTaskId) {
      if (safeDependsOnTaskId === safeId) {
        return NextResponse.json(
          { error: 'BadRequest', message: 'Tugas tidak dapat bergantung pada dirinya sendiri.' },
          { status: 400 }
        );
      }
      if (isDbAvailable()) {
        try {
          await ensureDatabaseSchema();
          const ownedParent = await withDbTimeout(
            prisma.task.findFirst({
              where: { id: safeDependsOnTaskId, userId: user.id },
              select: { id: true },
            }),
            10000
          );
          if (!ownedParent) {
            return NextResponse.json(
              { error: 'BadRequest', message: 'Tugas prasyarat tidak ditemukan atau bukan milik akun ini.' },
              { status: 400 }
            );
          }
        } catch (err) {
          handleDbError(err);
          if (process.env.NODE_ENV === 'production') {
            return NextResponse.json(
              { error: 'ServiceUnavailable', message: 'Gagal memverifikasi tugas prasyarat.' },
              { status: 503 }
            );
          }
        }
      }
    }

    const rawStatus = String(body.status || 'TODO').toUpperCase();
    const safeStatus: 'TODO' | 'IN_PROGRESS' | 'COMPLETED' =
      rawStatus === 'COMPLETED'
        ? 'COMPLETED'
        : rawStatus === 'IN_PROGRESS' || rawStatus === 'INPROGRESS'
          ? 'IN_PROGRESS'
          : 'TODO';
    const safeCompletedAt: Date | null = (() => {
      if (safeStatus !== 'COMPLETED') return null;
      if (typeof body.completedAt === 'string' && body.completedAt.trim()) {
        const dt = new Date(body.completedAt.trim());
        if (!Number.isNaN(dt.getTime())) return dt;
      }
      return new Date();
    })();
    const parsedActualDuration =
      body.actualDurationMinutes !== undefined &&
      body.actualDurationMinutes !== null &&
      body.actualDurationMinutes !== ''
        ? Number(body.actualDurationMinutes)
        : null;
    const safeActualDurationMinutes =
      parsedActualDuration !== null &&
      Number.isFinite(parsedActualDuration) &&
      parsedActualDuration >= 1 &&
      parsedActualDuration <= 1440
        ? Math.round(parsedActualDuration)
        : null;

    const taskPayload = {
      id: safeId,
      userId: user.id,
      categoryId: verifiedCategoryId,
      title: rawTitle,
      notes: safeNotes,
      durationMinutes: safeDuration,
      categoryName: safeCategoryName,
      categoryColor: safeCategoryColor,
      priority: safePriority,
      energyLevel: safeEnergy,
      focusType: safeFocusType,
      restMinutes: safeRest,
      needRestAfter: Boolean(body.needRestAfter !== undefined ? body.needRestAfter : true),
      isBacklog: Boolean(body.isBacklog),
      isRecurring: safeStatus === 'COMPLETED' ? false : Boolean(body.isRecurring),
      recurrencePattern: safeStatus === 'COMPLETED' ? null : safeRecurrencePattern,
      recurrenceDays: safeStatus === 'COMPLETED' ? null : safeRecurrenceDays,
      recurrenceExcludedDates: safeStatus === 'COMPLETED' ? null : safeRecurrenceExcludedDates,
      startHourDisplay: normalizedStart.value,
      dateDisplay: normalizedDate,
      plannedDateDisplay,
      plannedStartHourDisplay,
      plannedDurationMinutes,
      startedAt: null,
      completedAt: safeCompletedAt ? safeCompletedAt.toISOString() : null,
      actualDurationMinutes: safeActualDurationMinutes,
      rescheduleCount: 0,
      lastRescheduledAt: null,
      linkedGroupId: safeLinkedGroupId,
      linkedGroupTitle: safeLinkedGroupTitle,
      dependsOnTaskId: safeDependsOnTaskId,
      linkedOrder: safeLinkedOrder,
      targetDate: targetDate ? targetDate.toISOString() : null,
      scheduledStart: scheduledStart ? scheduledStart.toISOString() : null,
      scheduledEnd: scheduledEnd ? scheduledEnd.toISOString() : null,
      status: safeStatus,
      createdAt: new Date().toISOString(),
    };

    // Persist to PostgreSQL when available
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        // Completion snapshots for recurring occurrences use a deterministic ID
        // (series + occurrence date). Return the existing row on retries instead
        // of creating a second completed record.
        const existingTask = await withDbTimeout(
          prisma.task.findFirst({ where: { id: safeId, userId: user.id } }),
          10000
        );
        if (existingTask) {
          return NextResponse.json(existingTask, { status: 200 });
        }
        // Enforce Top-3 daily quota (max 3 active TOP_3 tasks per date; skip for already-COMPLETED detached history snapshots)
        if (safePriority === 'TOP_3' && !taskPayload.isBacklog && safeStatus !== 'COMPLETED') {
          if (typeof body.swapWithTaskId === 'string' && body.swapWithTaskId.trim()) {
            await withDbTimeout(
              prisma.task.updateMany({
                where: { id: body.swapWithTaskId.trim(), userId: user.id, priority: TaskPriority.TOP_3 },
                data: { priority: TaskPriority.REGULAR },
              }),
              10000
            );
          } else {
            const activeTop3 = await withDbTimeout(
              prisma.task.findMany({
                where: {
                  userId: user.id,
                  dateDisplay: normalizedDate,
                  priority: TaskPriority.TOP_3,
                  isBacklog: false,
                  status: { not: 'COMPLETED' },
                },
                orderBy: { createdAt: 'asc' },
                select: { id: true },
              }),
              10000
            );
            if (activeTop3.length >= 3) {
              const demoteIds = activeTop3.slice(0, activeTop3.length - 2).map((t) => t.id);
              await withDbTimeout(
                prisma.task.updateMany({
                  where: { id: { in: demoteIds }, userId: user.id },
                  data: { priority: TaskPriority.REGULAR },
                }),
                10000
              );
            }
          }
        }

        const dbPriority: TaskPriority =
          safePriority === 'TOP_3'
            ? TaskPriority.TOP_3
            : safePriority === 'LOW'
              ? TaskPriority.LOW
              : safePriority === 'NORMAL'
                ? TaskPriority.NORMAL
                : TaskPriority.REGULAR;
        const dbEnergy: Task['energyLevel'] = safeEnergy as Task['energyLevel'];

        const newTask = await withDbTimeout(
          prisma.task.create({
            data: {
              id: taskPayload.id,
              userId: user.id,
              categoryId: verifiedCategoryId,
              title: taskPayload.title,
              notes: taskPayload.notes,
              durationMinutes: taskPayload.durationMinutes,
              targetDate,
              scheduledStart,
              scheduledEnd,
              categoryName: taskPayload.categoryName,
              categoryColor: taskPayload.categoryColor,
              priority: dbPriority,
              energyLevel: dbEnergy,
              focusType: taskPayload.focusType,
              restMinutes: taskPayload.restMinutes,
              needRestAfter: taskPayload.needRestAfter,
              isBacklog: taskPayload.isBacklog,
              isRecurring: taskPayload.isRecurring,
              recurrencePattern: taskPayload.recurrencePattern,
              recurrenceDays: taskPayload.recurrenceDays,
              recurrenceExcludedDates: taskPayload.recurrenceExcludedDates,
              startHourDisplay: taskPayload.startHourDisplay,
              dateDisplay: taskPayload.dateDisplay,
              plannedDateDisplay: taskPayload.plannedDateDisplay,
              plannedStartHourDisplay: taskPayload.plannedStartHourDisplay,
              plannedDurationMinutes: taskPayload.plannedDurationMinutes,
              completedAt: safeCompletedAt,
              actualDurationMinutes: safeActualDurationMinutes,
              rescheduleCount: 0,
              linkedGroupId: taskPayload.linkedGroupId,
              linkedGroupTitle: taskPayload.linkedGroupTitle,
              dependsOnTaskId: taskPayload.dependsOnTaskId,
              linkedOrder: taskPayload.linkedOrder,
              status: safeStatus,
            },
          }),
          10000
        );

        saveTaskToLocalDb(taskPayload);
        return NextResponse.json(newTask, { status: 201 });
      } catch (dbErr) {
        handleDbError(dbErr);
        console.error('[POST /api/tasks] PostgreSQL create failed:', dbErr);
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json(
            {
              error: 'DatabaseError',
              message: 'Gagal menyimpan tugas ke database. Pastikan skema PostgreSQL sudah tersinkronisasi lalu coba lagi.',
            },
            { status: 500 }
          );
        }
      }
    }

    // Development / offline fallback
    saveTaskToLocalDb(taskPayload);
    return NextResponse.json(taskPayload, { status: 201 });
  } catch (error) {
    console.error('POST /api/tasks error:', error);
    return NextResponse.json(
      { error: 'Gagal membuat tugas di database.' },
      { status: 500 }
    );
  }
}
