import { NextResponse } from 'next/server';
import { VAPID_PUBLIC_KEY } from '../../../../lib/web-push';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!VAPID_PUBLIC_KEY) {
    console.error('[GET /api/notifications/vapid-key] VAPID_PUBLIC_KEY is missing.');
    return NextResponse.json(
      {
        success: false,
        publicKey: '',
        error: 'VAPID public key belum dikonfigurasi.',
      },
      { status: 500 }
    );
  }
  return NextResponse.json({
    success: true,
    publicKey: VAPID_PUBLIC_KEY,
  });
}
