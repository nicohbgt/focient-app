import { NextResponse } from 'next/server';
import { extractTokenFromRequest, revokeSession } from '../../../../lib/auth-server';
import { getClearedCookieOptions, validateOriginForMutation } from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!validateOriginForMutation(request).valid) {
    return NextResponse.json(
      { success: false, message: 'Permintaan lintas origin tidak diizinkan.' },
      { status: 403 }
    );
  }

  const token = extractTokenFromRequest(request);
  if (token) {
    await revokeSession(token);
  }

  const response = NextResponse.json({
    success: true,
    message: 'Berhasil keluar dari akun.',
  });

  response.cookies.set('focient_token', '', getClearedCookieOptions());

  return response;
}
