import { NextResponse } from 'next/server';
import { extractTokenFromRequest, verifySession } from '../../../../lib/auth-server';
import {
  savePushSubscription,
  getUserPushSubscriptions,
  getVapidDiagnosticStatus,
  removePushSubscription,
} from '../../../../lib/web-push';
import { isSafePushEndpoint, validateOriginForMutation } from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Sesi aktif diperlukan.' },
        { status: 401 }
      );
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' },
        { status: 401 }
      );
    }

    const subscriptions = await getUserPushSubscriptions(user.id);
    const vapidDiagnostic = getVapidDiagnosticStatus();

    return NextResponse.json({
      success: true,
      hasActiveSubscription: subscriptions.length > 0,
      subscriptionCount: subscriptions.length,
      registeredDeviceCount: subscriptions.length,
      vapidConfigured: vapidDiagnostic.configured,
      vapidWarning: vapidDiagnostic.warning,
    });
  } catch (error) {
    console.error('[WebPush Subscribe GET] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to query push subscription status' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!validateOriginForMutation(request).valid) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Permintaan lintas origin tidak diizinkan.' },
        { status: 403 }
      );
    }

    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Sesi aktif diperlukan untuk berlangganan notifikasi.' },
        { status: 401 }
      );
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { endpoint, keys } = body || {};

    if (
      !isSafePushEndpoint(endpoint) ||
      typeof keys?.p256dh !== 'string' ||
      typeof keys?.auth !== 'string' ||
      keys.p256dh.length < 16 ||
      keys.auth.length < 8
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'Format langganan push tidak valid (endpoint HTTPS, p256dh, dan auth diperlukan).',
        },
        { status: 400 }
      );
    }

    const userAgent = (request.headers.get('user-agent') || 'Browser PWA').slice(0, 200);
    const saved = await savePushSubscription(
      user.id,
      { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
      userAgent
    );

    return NextResponse.json({
      success: saved,
      message: saved
        ? 'Langganan Web Push berhasil didaftarkan.'
        : 'Gagal menyimpan langganan Web Push.',
    });
  } catch (error) {
    console.error('[WebPush Subscribe POST] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to process push subscription' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    if (!validateOriginForMutation(request).valid) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Permintaan lintas origin tidak diizinkan.' },
        { status: 403 }
      );
    }

    const token = extractTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Sesi aktif diperlukan.' },
        { status: 401 }
      );
    }

    const { valid, user } = await verifySession(token);
    if (!valid || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const endpoint = searchParams.get('endpoint');

    if (!endpoint || !isSafePushEndpoint(endpoint)) {
      return NextResponse.json(
        { success: false, error: 'Parameter endpoint HTTPS yang valid diperlukan.' },
        { status: 400 }
      );
    }

    // Strictly scope deletion to the authenticated user's own subscription
    await removePushSubscription(endpoint, user.id);
    return NextResponse.json({
      success: true,
      message: 'Langganan Web Push berhasil dihapus.',
    });
  } catch (error) {
    console.error('[WebPush Subscribe DELETE] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete push subscription' },
      { status: 500 }
    );
  }
}
