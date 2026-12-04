import { NextResponse } from 'next/server';
import { extractTokenFromRequest, revokeSession } from '../../../../lib/auth-server';
import { getClearedCookieOptions } from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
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
