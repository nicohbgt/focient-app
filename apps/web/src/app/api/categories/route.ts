import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema } from '@focient/database';
import {
  extractTokenFromRequest,
  verifySession,
  saveCategoriesToLocalDb,
  getCategoriesFromLocalDb,
  updateCategoryInLocalDb,
  deleteCategoryFromLocalDb,
  resolveCategoryFocusTypeByName,
  resolveCategoryScheduleWindowByName,
  isDbAvailable,
  withDbTimeout,
  type CategoryScheduleWindowValue,
} from '@/lib/auth-server';
import { clampString, validateOriginForMutation } from '@/lib/security';

export const dynamic = 'force-dynamic';

function normalizeScheduleWindow(raw: unknown, fallbackName?: string): CategoryScheduleWindowValue {
  if (raw === 'outside_active_hours') return 'outside_active_hours';
  if (raw === 'active_hours') return 'active_hours';
  return resolveCategoryScheduleWindowByName(fallbackName);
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
        const categories = await withDbTimeout(
          prisma.category.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: 'asc' },
          }),
          10000
        );
        if (categories && (categories.length > 0 || process.env.NODE_ENV === 'production')) {
          return NextResponse.json(categories);
        }
      } catch (dbErr) {
        if (process.env.NODE_ENV === 'production') {
          console.error('GET /api/categories DB error:', dbErr);
          return NextResponse.json(
            { error: 'ServiceUnavailable', message: 'Database sementara tidak dapat dijangkau.' },
            { status: 503 }
          );
        }
        // PostgreSQL is offline in dev/local fallback
      }
    }

    // 2. Fall back to local persistent store
    const localCategories = getCategoriesFromLocalDb(user.id);
    if (localCategories && localCategories.length > 0) {
      return NextResponse.json(localCategories);
    }

    // 3. If none exist yet, return empty list (user configures during onboarding)
    return NextResponse.json([]);
  } catch (error) {
    console.error('GET /api/categories error:', error);
    return NextResponse.json(
      { error: 'InternalServerError', message: 'Gagal memuat daftar kategori.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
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

    const body = await request.json().catch(() => ({}));
    const safeName = clampString(body?.name, 64);
    if (!safeName) {
      return NextResponse.json({ error: 'Nama kategori wajib diisi (maks. 64 karakter).' }, { status: 400 });
    }

    const rawColor =
      typeof (body?.colorHex || body?.colorToken) === 'string'
        ? (body.colorHex || body.colorToken).trim()
        : '';
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#0284C7';
    const allowedFocus = new Set(['High', 'Medium', 'Low']);
    const safeFocus =
      typeof body?.focusType === 'string' && allowedFocus.has(body.focusType)
        ? body.focusType
        : resolveCategoryFocusTypeByName(safeName);
    const safeScheduleWindow = normalizeScheduleWindow(body?.scheduleWindow, safeName);
    const safeIsDeepFocus =
      typeof body?.isDeepFocus === 'boolean' ? body.isDeepFocus : safeFocus === 'High';

    const localId = `cat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const catData = {
      id: localId,
      name: safeName,
      colorHex: safeColor,
      focusType: safeFocus,
      isDeepFocus: safeIsDeepFocus,
      scheduleWindow: safeScheduleWindow,
      isDefault: Boolean(body?.isDefault),
    };

    // Attempt PostgreSQL write first so Prisma generates a globally unique UUID primary key
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        const created = await withDbTimeout(
          prisma.category.create({
            data: {
              userId: user.id,
              name: catData.name,
              colorToken: catData.colorHex,
              focusType: catData.focusType,
              isDeepFocus: catData.isDeepFocus,
              scheduleWindow: catData.scheduleWindow,
              isDefault: catData.isDefault,
            },
          }),
          10000
        );
        saveCategoriesToLocalDb(user.id, [{ ...catData, id: created.id }]);
        return NextResponse.json(created, { status: 201 });
      } catch (dbErr) {
        if (process.env.NODE_ENV === 'production') {
          console.error('POST /api/categories DB error:', dbErr);
          return NextResponse.json({ error: 'Gagal menyimpan kategori ke database.' }, { status: 500 });
        }
        saveCategoriesToLocalDb(user.id, [catData]);
        return NextResponse.json(catData, { status: 201 });
      }
    }

    saveCategoriesToLocalDb(user.id, [catData]);
    return NextResponse.json(catData, { status: 201 });
  } catch (error) {
    console.error('POST /api/categories error:', error);
    return NextResponse.json({ error: 'Gagal membuat kategori.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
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

    const body = await request.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const name = typeof body?.name === 'string' ? clampString(body.name, 64) : '';
    const previousName = typeof body?.previousName === 'string' ? clampString(body.previousName, 64) : '';
    if (!id && !name) {
      return NextResponse.json({ error: 'ID atau nama kategori wajib diisi.' }, { status: 400 });
    }

    const nextWindow: CategoryScheduleWindowValue | undefined =
      body?.scheduleWindow === 'outside_active_hours' || body?.scheduleWindow === 'active_hours'
        ? body.scheduleWindow
        : undefined;

    const rawColor =
      typeof (body?.colorHex || body?.colorToken) === 'string'
        ? (body.colorHex || body.colorToken).trim()
        : '';
    const nextColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : undefined;

    const allowedFocus = new Set(['High', 'Medium', 'Low']);
    const nextFocus =
      typeof body?.focusType === 'string' && allowedFocus.has(body.focusType)
        ? body.focusType
        : undefined;

    const nextIsDeepFocus =
      typeof body?.isDeepFocus === 'boolean' ? body.isDeepFocus : undefined;

    if (!nextWindow && !name && !nextColor && !nextFocus && nextIsDeepFocus === undefined) {
      return NextResponse.json(
        { error: 'Minimal satu properti pembaruan kategori diperlukan.' },
        { status: 400 }
      );
    }

    updateCategoryInLocalDb(user.id, id || previousName || name, {
      ...(name ? { name } : {}),
      ...(nextColor ? { colorHex: nextColor } : {}),
      ...(nextFocus ? { focusType: nextFocus } : {}),
      ...(nextIsDeepFocus !== undefined ? { isDeepFocus: nextIsDeepFocus } : {}),
      ...(nextWindow ? { scheduleWindow: nextWindow } : {}),
    });

    const prismaPatchData = {
      ...(name ? { name } : {}),
      ...(nextColor ? { colorToken: nextColor } : {}),
      ...(nextFocus ? { focusType: nextFocus } : {}),
      ...(nextIsDeepFocus !== undefined ? { isDeepFocus: nextIsDeepFocus } : {}),
      ...(nextWindow ? { scheduleWindow: nextWindow } : {}),
    };

    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        let updatedCount = 0;
        if (id) {
          const byId = await withDbTimeout(
            prisma.category.updateMany({
              where: { id, userId: user.id },
              data: prismaPatchData,
            }),
            10000
          );
          updatedCount = byId.count;
        }
        // Fallback: match by case-insensitive name when client uses template ID (e.g. "cat-gen-4") while DB holds UUID
        const lookupName = previousName || name;
        if (updatedCount === 0 && lookupName) {
          const byName = await withDbTimeout(
            prisma.category.updateMany({
              where: { userId: user.id, name: { equals: lookupName, mode: 'insensitive' } },
              data: prismaPatchData,
            }),
            10000
          );
          updatedCount = byName.count;
        }
        // Only create a new DB row if neither id nor name exists yet for this user
        if (updatedCount === 0 && name) {
          const safeColor = nextColor || '#0284C7';
          const safeFocus = nextFocus || resolveCategoryFocusTypeByName(name);
          const safeDeep = nextIsDeepFocus ?? safeFocus === 'High';
          const safeWin = nextWindow || resolveCategoryScheduleWindowByName(name);
          await withDbTimeout(
            prisma.category.create({
              data: {
                ...(id && /^[a-zA-Z0-9_-]{3,64}$/.test(id) ? { id } : {}),
                userId: user.id,
                name,
                colorToken: safeColor,
                focusType: safeFocus,
                isDeepFocus: safeDeep,
                scheduleWindow: safeWin,
                isDefault: Boolean(body?.isDefault),
              },
            }),
            10000
          );
        }
      } catch (dbErr) {
        if (process.env.NODE_ENV === 'production') {
          console.error('PATCH /api/categories DB error:', dbErr);
          return NextResponse.json({ error: 'Gagal memperbarui kategori di database.' }, { status: 500 });
        }
      }
    }

    return NextResponse.json({
      success: true,
      id: id || name,
      ...(name ? { name } : {}),
      ...(nextColor ? { colorHex: nextColor } : {}),
      ...(nextFocus ? { focusType: nextFocus } : {}),
      ...(nextIsDeepFocus !== undefined ? { isDeepFocus: nextIsDeepFocus } : {}),
      ...(nextWindow ? { scheduleWindow: nextWindow } : {}),
    });
  } catch (error) {
    console.error('PATCH /api/categories error:', error);
    return NextResponse.json({ error: 'Gagal memperbarui kategori.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Missing category id' }, { status: 400 });
    }

    // Local delete
    deleteCategoryFromLocalDb(user.id, id);

    // PostgreSQL delete
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        await withDbTimeout(
          prisma.category.deleteMany({
            where: { id, userId: user.id },
          }),
          10000
        );
      } catch (dbErr) {
        if (process.env.NODE_ENV === 'production') {
          console.error('DELETE /api/categories DB error:', dbErr);
          return NextResponse.json({ error: 'Gagal menghapus kategori dari database.' }, { status: 500 });
        }
      }
    }

    return NextResponse.json({ success: true, message: 'Kategori berhasil dihapus.' });
  } catch (error) {
    console.error('DELETE /api/categories error:', error);
    return NextResponse.json({ error: 'Gagal menghapus kategori.' }, { status: 500 });
  }
}
