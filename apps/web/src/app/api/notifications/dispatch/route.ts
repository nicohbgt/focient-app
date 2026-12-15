import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { extractTokenFromRequest, verifySession } from '../../../../lib/auth-server';
import { runBackgroundPushDispatch } from '../../../../lib/background-push-dispatcher';
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  validateOriginForMutation,
} from '../../../../lib/security';

export const dynamic = 'force-dynamic';

function timingSafeSecretMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const bufA = Buffer.from(provided, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAuthorizedCronRequest(request: Request): {
  isCron: boolean;
  rejectedExplicitSecret: boolean;
} {
  const configuredSecret = (process.env.CRON_SECRET || '').trim();
  const authHeader = (request.headers.get('authorization') || '').trim();
  const headerSecret = (request.headers.get('x-cron-secret') || '').trim();
  const bearerCandidate = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (configuredSecret) {
    const matched =
      timingSafeSecretMatch(bearerCandidate, configuredSecret) ||
      timingSafeSecretMatch(headerSecret, configuredSecret);
    return {
      isCron: matched,
      rejectedExplicitSecret: !matched && Boolean(headerSecret),
    };
  }

  // When CRON_SECRET is not configured yet:
  // - In production, accept Vercel Cron User-Agent on GET ticks
  // - In development/test, allow local GET cron simulation when no session token is present
  const ua = (request.headers.get('user-agent') || '').toLowerCase();
  if (ua.includes('vercel-cron')) {
    return { isCron: true, rejectedExplicitSecret: false };
  }

  if (process.env.NODE_ENV !== 'production' && !extractTokenFromRequest(request)) {
    return { isCron: true, rejectedExplicitSecret: false };
  }

  return { isCron: false, rejectedExplicitSecret: false };
}

async function handleDispatchRequest(request: Request, method: 'GET' | 'POST') {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`notifications-dispatch:${ip}`, 30, 60 * 1000);
    if (!rate.allowed) {
      return rateLimitResponse(rate.retryAfterSeconds);
    }

    const cronAuth = isAuthorizedCronRequest(request);
    if (cronAuth.rejectedExplicitSecret) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Kredensial cron tidak valid.' },
        { status: 401 }
      );
    }

    let targetUserId: string | undefined;

    if (!cronAuth.isCron) {
      if (method === 'POST' && !validateOriginForMutation(request).valid) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: Permintaan lintas origin tidak diizinkan.' },
          { status: 403 }
        );
      }

      const token = extractTokenFromRequest(request);
      if (!token) {
        return NextResponse.json(
          {
            success: false,
            error: 'Unauthorized: CRON_SECRET atau sesi pengguna aktif diperlukan.',
          },
          { status: 401 }
        );
      }

      const session = await verifySession(token);
      if (!session.valid || !session.user) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' },
          { status: 401 }
        );
      }

      targetUserId = session.user.id;
    }

    let dryRun = false;
    let overrideNow: Date | undefined;

    if (method === 'POST') {
      const body = await request.json().catch(() => ({}));
      if (typeof body?.dryRun === 'boolean') {
        dryRun = body.dryRun;
      }
      if (process.env.NODE_ENV !== 'production' && typeof body?.nowISO === 'string') {
        const parsed = new Date(body.nowISO);
        if (!Number.isNaN(parsed.getTime())) {
          overrideNow = parsed;
        }
      }
    } else if (process.env.NODE_ENV !== 'production') {
      const { searchParams } = new URL(request.url);
      const dryParam = searchParams.get('dryRun');
      if (dryParam === 'true' || dryParam === '1') {
        dryRun = true;
      }
      const nowParam = searchParams.get('nowISO');
      if (nowParam) {
        const parsed = new Date(nowParam);
        if (!Number.isNaN(parsed.getTime())) {
          overrideNow = parsed;
        }
      }
    }

    const summary = await runBackgroundPushDispatch({
      now: overrideNow,
      targetUserId,
      dryRun,
    });

    return NextResponse.json({
      ...summary,
      trigger: cronAuth.isCron ? 'cron' : 'user',
    });
  } catch (error) {
    console.error(`[Notifications Dispatch ${method}] Error:`, error);
    return NextResponse.json(
      { success: false, error: 'Tidak dapat memproses pengiriman pengingat latar belakang.' },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleDispatchRequest(request, 'GET');
}

export async function POST(request: Request) {
  return handleDispatchRequest(request, 'POST');
}
