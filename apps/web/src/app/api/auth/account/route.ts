import { NextResponse } from 'next/server';
import { prisma } from '@focient/database';
import {
  extractTokenFromRequest,
  verifySession,
  revokeSession,
  deleteUserFromLocalDb,
  safePrismaQuery,
} from '../../../../lib/auth-server';
import { getClearedCookieOptions, validateOriginForMutation } from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request) {
  try {
    if (!validateOriginForMutation(request).valid) {
      return NextResponse.json(
        { success: false, message: 'Permintaan lintas origin tidak diizinkan.' },
        { status: 403 }
      );
    }

    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Header otorisasi diperlukan.' },
        { status: 401 }
      );
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json(
        { success: false, message: 'Sesi tidak valid atau telah berakhir.' },
        { status: 401 }
      );
    }

    await revokeSession(token);
    deleteUserFromLocalDb(user.id, user.email);

    await safePrismaQuery(
      async () => {
        const deletedById = await prisma.user.deleteMany({
          where: { id: user.id },
        });
        if (deletedById.count === 0 && user.email) {
          await prisma.user.deleteMany({
            where: { email: user.email.toLowerCase().trim() },
          });
        }
        return true;
      },
      () => false,
      10000
    );

    const response = NextResponse.json({
      success: true,
      message: 'Akun dan seluruh data kerja Anda telah dihapus permanen.',
    });

    response.cookies.set('focient_token', '', getClearedCookieOptions());
    return response;
  } catch (error) {
    console.error('DELETE /api/auth/account error:', error);
    return NextResponse.json(
      { success: false, message: 'Tidak dapat menghapus akun saat ini. Silakan coba lagi.' },
      { status: 500 }
    );
  }
}
