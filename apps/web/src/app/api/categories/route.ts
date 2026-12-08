import { NextResponse } from 'next/server';
import { prisma } from '@focient/database';
import {
  extractTokenFromRequest,
  verifySession,
  saveCategoriesToLocalDb,
  getCategoriesFromLocalDb,
  deleteCategoryFromLocalDb,
  findLocalUserById,
  resolveCategoryFocusTypeByName,
} from '@/lib/auth-server';
import { clampString, validateOriginForMutation } from '@/lib/security';

export const dynamic = 'force-dynamic';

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
    try {
      const categories = await prisma.category.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'asc' },
      });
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

    const rawColor = typeof (body?.colorHex || body?.colorToken) === 'string' ? (body.colorHex || body.colorToken).trim() : '';
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#0284C7';
    const allowedFocus = new Set(['High', 'Medium', 'Low']);
    const safeFocus =
      typeof body?.focusType === 'string' && allowedFocus.has(body.focusType)
        ? body.focusType
        : resolveCategoryFocusTypeByName(safeName);

    const catData = {
      id:
        typeof body?.id === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(body.id)
          ? body.id
          : `cat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: safeName,
      colorHex: safeColor,
      focusType: safeFocus,
      isDefault: Boolean(body?.isDefault),
    };

    // Save to local store
    saveCategoriesToLocalDb(user.id, [catData]);

    // Also attempt PostgreSQL write
    try {
      const created = await prisma.category.create({
        data: {
          id: catData.id,
          userId: user.id,
          name: catData.name,
          colorToken: catData.colorHex,
          isDefault: catData.isDefault,
        },
      });
      return NextResponse.json(created, { status: 201 });
    } catch (dbErr) {
      if (process.env.NODE_ENV === 'production') {
        console.error('POST /api/categories DB error:', dbErr);
        return NextResponse.json({ error: 'Gagal menyimpan kategori ke database.' }, { status: 500 });
      }
      return NextResponse.json(catData, { status: 201 });
    }
  } catch (error) {
    console.error('POST /api/categories error:', error);
    return NextResponse.json({ error: 'Gagal membuat kategori.' }, { status: 500 });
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
    try {
      await prisma.category.deleteMany({
        where: { id, userId: user.id },
      });
    } catch (dbErr) {
      if (process.env.NODE_ENV === 'production') {
        console.error('DELETE /api/categories DB error:', dbErr);
        return NextResponse.json({ error: 'Gagal menghapus kategori dari database.' }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true, message: 'Kategori berhasil dihapus.' });
  } catch (error) {
    console.error('DELETE /api/categories error:', error);
    return NextResponse.json({ error: 'Gagal menghapus kategori.' }, { status: 500 });
  }
}
