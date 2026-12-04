import { NextResponse } from 'next/server';
import { prisma } from '@focient/database';
import {
  extractTokenFromRequest,
  verifySession,
  updateTaskInLocalDb,
  deleteTaskFromLocalDb,
} from '@/lib/auth-server';
import { clampString } from '@/lib/security';
import { isValidTime24 } from '@/lib/date-utils';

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

    let task: any = null;
    try {
      task = await prisma.task.findFirst({
        where: { id, userId: user.id },
      });
    } catch {}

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

    const patch: any = {};
    if (body.title !== undefined) {
      const safeTitle = clampString(body.title, 160);
      if (!safeTitle) {
        return NextResponse.json({ error: 'Judul tugas tidak boleh kosong.' }, { status: 400 });
      }
      patch.title = safeTitle;
    }
    if (body.status !== undefined) {
      patch.status = body.status === 'completed' || body.status === 'COMPLETED' ? 'COMPLETED' : 'TODO';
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
    if (body.priority !== undefined) {
      patch.priority = body.priority === 'top3' || body.priority === 'TOP_3' ? 'TOP_3' : 'REGULAR';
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
      if (rawDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        return NextResponse.json(
          { error: 'Format tanggal harus YYYY-MM-DD.' },
          { status: 400 }
        );
      }
      patch.dateDisplay = rawDate;
    }

    // Resilient local update
    updateTaskInLocalDb(user.id, id, patch);

    // Also attempt PostgreSQL update
    try {
      await prisma.task.updateMany({
        where: { id, userId: user.id },
        data: {
          ...patch,
          ...(patch.status === 'COMPLETED' ? { completedAt: new Date() } : patch.status === 'TODO' ? { completedAt: null } : {}),
        },
      });
    } catch {}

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
    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;

    // Resilient local deletion
    deleteTaskFromLocalDb(user.id, id);

    // Also attempt PostgreSQL deletion
    try {
      await prisma.task.deleteMany({
        where: { id, userId: user.id },
      });
    } catch {}

    return NextResponse.json({ success: true, id });
  } catch (error) {
    console.error('DELETE /api/tasks/[id] error:', error);
    return NextResponse.json({ error: 'Gagal menghapus tugas.' }, { status: 500 });
  }
}
