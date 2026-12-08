import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema, type User } from '@focient/database';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../../../../lib/supabase';
import {
  createSession,
  findLocalUserByEmail,
  saveUserToLocalDb,
  isDbAvailable,
  withDbTimeout,
  handleDbError,
  type LocalUserRecord,
} from '../../../../lib/auth-server';
import {
  checkRateLimit,
  getClearedCookieOptions,
  getClientIp,
  getSecureCookieOptions,
  rateLimitResponse,
} from '../../../../lib/security';

export const dynamic = 'force-dynamic';

const OAUTH_STATE_COOKIE = 'focient_oauth_state';

function extractCookieValue(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get('cookie') || '';
  const regex = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`);
  const match = cookieHeader.match(regex);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1].trim());
  } catch {
    return null;
  }
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

interface VerifiedGoogleIdentity {
  email: string;
  name: string;
  avatarUrl: string;
}

/**
 * Cryptographically verifies a Google Identity Services ID Token via Google's tokeninfo endpoint.
 * Checks signature (server-side by Google), issuer, audience, expiration, and email_verified.
 */
async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleIdentity | null> {
  const allowedAudiences = [
    process.env.GOOGLE_CLIENT_ID,
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
    process.env.GOOGLE_MOBILE_CLIENT_ID,
  ].filter((v): v is string => Boolean(v && v.trim() && !v.includes('YOUR_GOOGLE_CLIENT_ID')));

  if (allowedAudiences.length === 0) {
    return null;
  }

  const res = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    { cache: 'no-store' }
  );
  if (!res.ok) return null;

  const payload = await res.json();
  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  const validIssuer =
    payload.iss === 'accounts.google.com' || payload.iss === 'https://accounts.google.com';
  const validAudience = typeof payload.aud === 'string' && allowedAudiences.includes(payload.aud);
  const expSeconds = Number(payload.exp || 0);
  const notExpired = Number.isFinite(expSeconds) && expSeconds * 1000 > Date.now();

  if (!emailVerified || !validIssuer || !validAudience || !notExpired || !payload.email) {
    return null;
  }

  const cleanEmail = String(payload.email).toLowerCase().trim();
  return {
    email: cleanEmail,
    name: String(payload.name || payload.given_name || cleanEmail.split('@')[0]).trim(),
    avatarUrl: typeof payload.picture === 'string' ? payload.picture : '',
  };
}

/**
 * Verifies a Supabase OAuth access token directly with the Supabase Auth server (/auth/v1/user).
 * Ensures the identity was genuinely issued by Supabase Google OAuth rather than forged client JSON.
 */
async function verifySupabaseAccessToken(accessToken: string): Promise<VerifiedGoogleIdentity | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn('[GoogleAuth] Supabase URL or publishable key is not configured.');
    return null;
  }

  const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: supabaseAnonKey,
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    console.warn(`[GoogleAuth] Supabase /auth/v1/user rejected token (HTTP ${res.status}).`);
    return null;
  }
  const supaUser = await res.json();

  const email = typeof supaUser?.email === 'string' ? supaUser.email.toLowerCase().trim() : '';
  const hasGoogleIdentity =
    Array.isArray(supaUser?.identities) &&
    supaUser.identities.some((ident: { provider?: string } | null) => ident?.provider === 'google');
  const isVerified = Boolean(
    supaUser?.email_confirmed_at ||
      supaUser?.confirmed_at ||
      supaUser?.user_metadata?.email_verified ||
      hasGoogleIdentity
  );
  if (!email || !isVerified) {
    console.warn('[GoogleAuth] Supabase user missing verified email.');
    return null;
  }

  return {
    email,
    name: String(
      supaUser.user_metadata?.full_name ||
        supaUser.user_metadata?.name ||
        email.split('@')[0] ||
        'FoCient Member'
    ).trim(),
    avatarUrl: String(
      supaUser.user_metadata?.avatar_url || supaUser.user_metadata?.picture || ''
    ),
  };
}

async function upsertGoogleUserAndCreateSession(
  identity: VerifiedGoogleIdentity,
  userAgent: string,
  ip: string
) {
  const cleanEmail = identity.email.toLowerCase().trim();
  const cleanName = identity.name.trim() || cleanEmail.split('@')[0] || 'FoCient User';
  const avatarUrl = identity.avatarUrl || '';

  let isNewUser = false;
  let user: User | LocalUserRecord | null = null;
  let lastDbError: unknown = null;

  if (isDbAvailable()) {
    try {
      await ensureDatabaseSchema();
      user = await withDbTimeout(
        prisma.user.findUnique({
          where: { email: cleanEmail },
        }),
        10000
      );

      if (user && avatarUrl && (user.avatarUrl !== avatarUrl || user.provider !== 'google')) {
        try {
          user = await withDbTimeout(
            prisma.user.update({
              where: { id: user.id },
              data: {
                avatarUrl,
                provider: 'google',
              },
            }),
            10000
          );
        } catch (updateErr) {
          console.warn('Could not update avatarUrl on user:', updateErr);
        }
      }
    } catch (dbErr) {
      lastDbError = dbErr;
      handleDbError(dbErr);
    }
  }

  if (!user && process.env.NODE_ENV !== 'production') {
    user = findLocalUserByEmail(cleanEmail);
    if (user && avatarUrl) {
      user.avatarUrl = avatarUrl;
      user.provider = 'google';
      saveUserToLocalDb(user as LocalUserRecord);
    }
  }

  if (!user) {
    isNewUser = true;
    const newUserData = {
      name: cleanName,
      email: cleanEmail,
      passwordHash: 'GOOGLE_OAUTH_ACCOUNT',
      roleArchetype: 'General',
      workHourStart: '09:00',
      workHourEnd: '17:00',
      dailyCapacityMinutes: 480,
      isOnboardingCompleted: false,
      avatarUrl,
      provider: 'google',
    };

    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        user = await withDbTimeout(
          prisma.user.create({
            data: newUserData,
          }),
          10000
        );
      } catch (dbCreateErr) {
        lastDbError = dbCreateErr;
        handleDbError(dbCreateErr);
      }
    }

    if (!user && process.env.NODE_ENV !== 'production') {
      const localCreated: LocalUserRecord = {
        id: `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        ...newUserData,
        username: cleanName,
        occupancy: '',
        workingRhythm: '',
        schedulingStyle: '',
        startWorkTime: '09:00',
        endWorkTime: '17:00',
        restTimePerTask: 10,
        createdAt: new Date().toISOString(),
      };
      saveUserToLocalDb(localCreated);
      user = localCreated;
    }
  }

  if (!user) {
    const dbErrMsg = lastDbError instanceof Error ? lastDbError.message : '';
    console.error('[GoogleAuth] Failed to upsert Google user in PostgreSQL:', dbErrMsg || lastDbError);
    throw new Error('DATABASE_UNAVAILABLE');
  }

  const { token, expiresAt } = await createSession(user.id, userAgent, ip);
  return { user, isNewUser, token, expiresAt, avatarUrl };
}

/**
 * GET /api/auth/google
 * Official Google OAuth 2.0 Authorization Code flow with cryptographic CSRF `state` protection.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const ip = getClientIp(request);
  const code = url.searchParams.get('code');
  const returnedState = url.searchParams.get('state');
  const googleClientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

  const isGoogleConfigured =
    Boolean(googleClientId) &&
    googleClientId!.trim() !== '' &&
    !googleClientId!.includes('YOUR_GOOGLE_CLIENT_ID');

  // Step 1: Initiate Google OAuth consent with cryptographic state cookie (prevents Login CSRF)
  if (isGoogleConfigured && !code) {
    const stateNonce = crypto.randomBytes(32).toString('hex');
    const redirectUri = `${url.origin}/api/auth/google`;
    const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
      googleClientId!
    )}&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&response_type=code&scope=openid%20profile%20email&access_type=offline&prompt=select_account&state=${encodeURIComponent(
      stateNonce
    )}`;

    const response = NextResponse.redirect(googleAuthUrl);
    response.cookies.set(OAUTH_STATE_COOKIE, stateNonce, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/auth/google',
      maxAge: 600,
    });
    return response;
  }

  // Step 2: If Google is not configured, fail safely (no unauthenticated auto-login in production/staging)
  if (!isGoogleConfigured || !code || !googleClientSecret) {
    return NextResponse.redirect(new URL('/auth/login?error=google_not_configured', url.origin));
  }

  // Step 3: Verify OAuth CSRF state parameter against HttpOnly state cookie
  const expectedState = extractCookieValue(request, OAUTH_STATE_COOKIE);
  if (!returnedState || !expectedState || !timingSafeEqualString(returnedState, expectedState)) {
    const failRes = NextResponse.redirect(new URL('/auth/login?error=invalid_oauth_state', url.origin));
    failRes.cookies.set(OAUTH_STATE_COOKIE, '', {
      ...getClearedCookieOptions(),
      path: '/api/auth/google',
    });
    return failRes;
  }

  try {
    const redirectUri = `${url.origin}/api/auth/google`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: googleClientId!,
        client_secret: googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      throw new Error('Failed to exchange authorization code with Google');
    }

    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      throw new Error('No access token returned from Google');
    }

    const userinfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userinfoRes.ok) {
      throw new Error('Failed to retrieve user profile from Google');
    }

    const profile = await userinfoRes.json();
    if (!profile.email || profile.email_verified !== true) {
      throw new Error('Google account email is not verified');
    }

    const identity: VerifiedGoogleIdentity = {
      email: String(profile.email).toLowerCase().trim(),
      name: String(profile.name || profile.given_name || profile.email.split('@')[0]),
      avatarUrl: typeof profile.picture === 'string' ? profile.picture : '',
    };

    const { user, isNewUser, token, expiresAt } = await upsertGoogleUserAndCreateSession(
      identity,
      request.headers.get('user-agent') || 'Google OAuth Native Session',
      ip
    );

    const redirectTarget = isNewUser || !user.isOnboardingCompleted ? '/onboarding' : '/dashboard';
    const response = NextResponse.redirect(new URL(redirectTarget, url.origin));
    response.cookies.set('focient_token', token, getSecureCookieOptions(expiresAt));
    response.cookies.set(OAUTH_STATE_COOKIE, '', {
      ...getClearedCookieOptions(),
      path: '/api/auth/google',
    });

    return response;
  } catch (err) {
    console.error('Google Native OAuth callback error:', err);
    const errRes = NextResponse.redirect(new URL('/auth/login?error=google_failed', url.origin));
    errRes.cookies.set(OAUTH_STATE_COOKIE, '', {
      ...getClearedCookieOptions(),
      path: '/api/auth/google',
    });
    return errRes;
  }
}

/**
 * POST /api/auth/google
 * Strictly verifies either:
 * 1. A Supabase Auth OAuth access token (verified server-side against Supabase Auth /auth/v1/user), OR
 * 2. A Google OIDC ID Token (`credential`) verified against Google's tokeninfo endpoint.
 * Unverified raw `googleUser` payloads are unconditionally rejected (401).
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipRate = checkRateLimit(`google-auth:ip:${ip}`, 15, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      return rateLimitResponse(ipRate.retryAfterSeconds);
    }

    const body = await request.json().catch(() => ({}));
    const { credential, supabaseAccessToken } = body || {};

    let verifiedIdentity: VerifiedGoogleIdentity | null = null;

    if (typeof supabaseAccessToken === 'string' && supabaseAccessToken.trim().length > 20) {
      verifiedIdentity = await verifySupabaseAccessToken(supabaseAccessToken.trim());
    } else if (typeof credential === 'string' && credential.split('.').length === 3) {
      verifiedIdentity = await verifyGoogleIdToken(credential.trim());
    }

    if (!verifiedIdentity) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Token autentikasi Google tidak valid atau tidak terverifikasi. Silakan masuk ulang melalui Google.',
        },
        { status: 401 }
      );
    }

    const { user, isNewUser, token, expiresAt, avatarUrl } = await upsertGoogleUserAndCreateSession(
      verifiedIdentity,
      request.headers.get('user-agent') || 'Google OAuth Session',
      ip
    );

    const userSession = {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl,
      workHourStart: user.workHourStart,
      workHourEnd: user.workHourEnd,
      dailyCapacityMinutes: user.dailyCapacityMinutes,
      roleArchetype: user.roleArchetype,
      isOnboardingCompleted: user.isOnboardingCompleted,
      provider: 'google' as const,
    };

    const response = NextResponse.json({
      success: true,
      message: isNewUser
        ? 'Akun Google berhasil didaftarkan! Selamat datang di FoCient.'
        : 'Berhasil masuk dengan akun Google.',
      user: userSession,
      isNewUser,
    });

    response.cookies.set('focient_token', token, getSecureCookieOptions(expiresAt));

    return response;
  } catch (error) {
    console.error('Google Auth API error:', error);
    const isDbError = error instanceof Error && error.message === 'DATABASE_UNAVAILABLE';
    return NextResponse.json(
      {
        success: false,
        message: isDbError
          ? 'Koneksi database sedang mengalami gangguan sementara. Silakan coba masuk kembali beberapa saat lagi.'
          : 'Autentikasi Google gagal diproses. Silakan coba lagi.',
      },
      { status: isDbError ? 503 : 500 }
    );
  }
}
