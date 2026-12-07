import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hashPassword, verifyPassword, needsPasswordRehash, extractTokenFromRequest } from '../src/lib/auth-server.ts';
import { verifyAndConsumeOtp, saveOtp } from '../src/lib/auth-otp-store.ts';
import {
  checkRateLimit,
  resetRateLimitStoreForTests,
  getSecureCookieOptions,
  isSafeInternalPath,
  isSafePushEndpoint,
  validatePasswordStrength,
  isDevEndpointsAllowed,
} from '../src/lib/security.ts';

function readWebFile(relativePath: string): string {
  return fs.readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

describe('FoCient Security Hardening Suite (P0, P1 & P2 Controls)', () => {
  it('1. [P0-C1] Reset Password requires verified PASSWORD_RESET OTP & Forgot Password avoids user enumeration', () => {
    const resetCode = readWebFile('../src/app/api/auth/reset-password/route.ts');
    const forgotCode = readWebFile('../src/app/api/auth/forgot-password/route.ts');

    assert.ok(
      resetCode.includes("verifyAndConsumeOtp(cleanEmail, candidateOtp.trim(), 'PASSWORD_RESET')"),
      'reset-password must strictly verify & consume PASSWORD_RESET OTP before mutating password'
    );
    assert.ok(
      forgotCode.includes('Jika alamat email terdaftar'),
      'forgot-password must return generic anti-enumeration response'
    );
    assert.equal(
      forgotCode.includes('status: 404'),
      false,
      'forgot-password must not return 404 for unknown emails (prevents user enumeration)'
    );
  });

  it('2. [P0-C2] Google OAuth strictly verifies tokens & CSRF state and blocks raw googleUser impersonation', () => {
    const googleCode = readWebFile('../src/app/api/auth/google/route.ts');
    const callbackCode = readWebFile('../src/app/auth/callback/page.tsx');

    assert.ok(googleCode.includes('verifySupabaseAccessToken'), 'POST /api/auth/google must verify Supabase access tokens server-side');
    assert.ok(googleCode.includes('verifyGoogleIdToken'), 'POST /api/auth/google must cryptographically verify Google ID tokens');
    assert.ok(googleCode.includes('focient_oauth_state'), 'GET /api/auth/google must enforce cryptographic OAuth CSRF state cookie');
    assert.equal(
      googleCode.includes('google.member@focient.dev'),
      false,
      'Hardcoded unauthenticated google.member@focient.dev fallback must be removed'
    );
    assert.equal(
      googleCode.includes('body.googleUser') || googleCode.includes('{ credential, googleUser }'),
      false,
      'POST /api/auth/google must never trust raw unverified googleUser body payloads'
    );
    assert.ok(callbackCode.includes('supabaseAccessToken'), 'Auth callback must send verified supabaseAccessToken to backend');
    assert.equal(
      callbackCode.includes("'focient_token_google'"),
      false,
      'Auth callback must not fabricate unsigned client fallback tokens'
    );
  });

  it('3. [P0-C3] Zero hardcoded magic OTP bypass codes and no production devCode leakage', async () => {
    // Magic demo codes must strictly be rejected when no real OTP was issued
    for (const magic of ['123456', '512890', '123123']) {
      const res = await verifyAndConsumeOtp('security.audit@focient.dev', magic, 'REGISTRATION');
      assert.equal(res.valid, false, `Hardcoded magic OTP "${magic}" must be rejected`);
    }

    // Real issued OTP works once and cannot be replayed
    await saveOtp('security.audit@focient.dev', '482910', 'PASSWORD_RESET', 600);
    const wrong = await verifyAndConsumeOtp('security.audit@focient.dev', '123456', 'PASSWORD_RESET');
    assert.equal(wrong.valid, false, 'Wrong OTP must be rejected even when an OTP is active');
    const ok = await verifyAndConsumeOtp('security.audit@focient.dev', '482910', 'PASSWORD_RESET');
    assert.equal(ok.valid, true, 'Matching OTP must succeed');
    const replay = await verifyAndConsumeOtp('security.audit@focient.dev', '482910', 'PASSWORD_RESET');
    assert.equal(replay.valid, false, 'Consumed OTP must not be reusable');

    const sendOtpCode = readWebFile('../src/app/api/auth/send-otp/route.ts');
    assert.ok(
      sendOtpCode.includes("process.env.NODE_ENV === 'development' && !emailResult.delivered"),
      'send-otp must never expose devCode outside local development'
    );
  });

  it('4. [P0-C4] Zero hardcoded VAPID private key, zero plaintext local passwords, and hardened .gitignore', () => {
    const webPushCode = readWebFile('../src/lib/web-push.ts');
    const authClientCode = readWebFile('../src/lib/auth-client.ts');
    const gitignoreCode = fs.readFileSync(
      fileURLToPath(new URL('../../../.gitignore', import.meta.url)),
      'utf8'
    );

    assert.equal(
      webPushCode.includes('2B_SaZbe3RBFT4yJQzxt0R1IB5o9ZW5Q6eqhpoilAY4'),
      false,
      'Hardcoded VAPID_PRIVATE_KEY fallback must be removed from web-push.ts'
    );
    assert.equal(
      authClientCode.includes('saveLocalAccount'),
      false,
      'auth-client.ts must not cache plaintext passwords in localStorage'
    );
    assert.equal(
      authClientCode.includes('document.cookie ='),
      false,
      'auth-client.ts must not write session cookies from client JavaScript'
    );
    assert.ok(gitignoreCode.includes('\n.env\n') || gitignoreCode.includes('\r\n.env\r\n') || gitignoreCode.includes('.env\n'));
    assert.ok(gitignoreCode.includes('.focient_local_auth_db.json'));
  });

  it('5. [P0-C5] Web Push & Subscribe endpoints enforce auth, block public broadcast/IDOR, and block SSRF URLs', () => {
    const pushCode = readWebFile('../src/app/api/notifications/push/route.ts');
    const subCode = readWebFile('../src/app/api/notifications/subscribe/route.ts');

    assert.equal(pushCode.includes('sendWebPushBroadcast'), false, 'Public push endpoint must never call sendWebPushBroadcast');
    assert.equal(pushCode.includes('targetUserId'), false, 'Push endpoint must ignore body targetUserId (anti-IDOR)');
    assert.equal(subCode.includes('guestUserId'), false, 'Subscribe endpoint must not accept arbitrary guestUserId');
    assert.equal(subCode.includes('getAllPushSubscriptions'), false, 'Subscribe GET must not expose global subscription count');

    assert.equal(isSafePushEndpoint('https://fcm.googleapis.com/fcm/send/abc'), true);
    assert.equal(isSafePushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), false);
    assert.equal(isSafePushEndpoint('https://127.0.0.1/internal'), false);
    assert.equal(isSafePushEndpoint('https://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isSafePushEndpoint('https://localhost:4000/api'), false);

    assert.equal(isSafeInternalPath('/dashboard'), true);
    assert.equal(isSafeInternalPath('//evil.example.com'), false);
    assert.equal(isSafeInternalPath('https://evil.example.com'), false);
  });

  it('6. [P1-H1 & H2] HttpOnly cookies on all auth routes + OWASP per-user salted PBKDF2-SHA512 hashing', () => {
    const cookieOpts = getSecureCookieOptions(new Date(Date.now() + 60000));
    assert.equal(cookieOpts.httpOnly, true, 'Session cookies must strictly be HttpOnly');
    assert.equal(cookieOpts.sameSite, 'lax');

    for (const route of [
      '../src/app/api/auth/login/route.ts',
      '../src/app/api/auth/register/route.ts',
      '../src/app/api/auth/verify-otp/route.ts',
      '../src/app/api/auth/google/route.ts',
      '../src/app/api/auth/logout/route.ts',
    ]) {
      const code = readWebFile(route);
      assert.equal(code.includes('httpOnly: false'), false, `${route} must never set httpOnly: false`);
    }

    // Per-user unique random salt verification
    const h1 = hashPassword('MyCalmPassword2026!');
    const h2 = hashPassword('MyCalmPassword2026!');
    assert.ok(h1.startsWith('pbkdf2_sha512$210000$'), 'Must use OWASP 210,000-iteration salted PBKDF2-SHA512');
    assert.notEqual(h1, h2, 'Identical passwords must produce distinct salted hashes');
    assert.equal(verifyPassword('MyCalmPassword2026!', h1), true);
    assert.equal(verifyPassword('MyCalmPassword2026!', h2), true);
    assert.equal(needsPasswordRehash(h1), false);
    assert.equal(needsPasswordRehash('a'.repeat(128)), true);

    // Demo bypass must be completely eliminated
    assert.equal(verifyPassword('password123', 'focient_demo_hash'), false);
    assert.equal(verifyPassword('password123', 'password123'), false);

    // extractTokenFromRequest ignores client sentinel & reads real HttpOnly cookie
    const fakeReq = new Request('http://localhost:3000/api/tasks', {
      headers: {
        Authorization: 'Bearer httpOnly_cookie_session',
        cookie: 'focient_token=real_crypto_session_token_abc123',
      },
    });
    assert.equal(extractTokenFromRequest(fakeReq), 'real_crypto_session_token_abc123');
  });

  it('7. [P1-H3 & P2] Security headers, rate limiting, password strength, authenticated SSE & dual-gate dev routes', () => {
    const nextConfig = readWebFile('../next.config.mjs');
    assert.ok(nextConfig.includes('poweredByHeader: false'), 'Next.js must disable X-Powered-By header');
    assert.ok(nextConfig.includes('Content-Security-Policy'), 'Next.js must emit Content-Security-Policy header');
    assert.ok(nextConfig.includes('X-Frame-Options'), 'Next.js must emit X-Frame-Options header');
    assert.ok(nextConfig.includes('X-Content-Type-Options'), 'Next.js must emit X-Content-Type-Options header');
    assert.ok(nextConfig.includes('Strict-Transport-Security'), 'Next.js must configure HSTS in production');

    // Rate limiter functional test
    const prevFlag = process.env.ENABLE_RATE_LIMIT_IN_TEST;
    process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
    resetRateLimitStoreForTests();
    try {
      assert.equal(checkRateLimit('test:bucket', 2, 60000).allowed, true);
      assert.equal(checkRateLimit('test:bucket', 2, 60000).allowed, true);
      const blocked = checkRateLimit('test:bucket', 2, 60000);
      assert.equal(blocked.allowed, false, 'Rate limiter must block requests exceeding threshold');
      assert.ok(blocked.retryAfterSeconds >= 1);
    } finally {
      if (prevFlag === undefined) delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
      else process.env.ENABLE_RATE_LIMIT_IN_TEST = prevFlag;
      resetRateLimitStoreForTests();
    }

    // Password strength (min 8 chars)
    assert.equal(validatePasswordStrength('123456').valid, false);
    assert.equal(validatePasswordStrength('StrongPass8').valid, true);

    // Authenticated SSE + stream cap
    const sseCode = readWebFile('../src/app/api/realtime/route.ts');
    assert.ok(sseCode.includes('verifySession'), 'SSE /api/realtime must require valid session');
    assert.ok(sseCode.includes('MAX_CONCURRENT_STREAMS_PER_USER'), 'SSE /api/realtime must cap concurrent connections');
    assert.ok(sseCode.includes("addEventListener('abort'"), 'SSE /api/realtime must clean up interval on disconnect');

    // Dual-gate dev routes
    const devResetCode = readWebFile('../src/app/api/dev/reset-db/route.ts');
    const devCleanCode = readWebFile('../src/app/api/dev/clean-user/route.ts');
    assert.ok(devResetCode.includes('isDevEndpointsAllowed'), 'dev/reset-db must enforce dual-gate guard');
    assert.ok(devCleanCode.includes('isDevEndpointsAllowed'), 'dev/clean-user must enforce dual-gate guard');
    const prevNodeEnv = process.env.NODE_ENV;
    (process.env as any).NODE_ENV = 'production';
    try {
      assert.equal(isDevEndpointsAllowed(), false, 'Dev endpoints must strictly be blocked in production');
    } finally {
      (process.env as any).NODE_ENV = prevNodeEnv;
    }
  });

  it('8. [Audit Remediation Dec 2026] Error boundaries, Tasks API hardening, Prisma schema parity, API client credentials & OTP redaction', () => {
    // Next.js route & root error boundaries exist
    const errorBoundary = readWebFile('../src/app/error.tsx');
    const globalErrorBoundary = readWebFile('../src/app/global-error.tsx');
    assert.ok(errorBoundary.includes('reset()'), 'error.tsx must provide recovery reset action');
    assert.ok(globalErrorBoundary.includes('reset()'), 'global-error.tsx must provide recovery reset action');

    // Web Tasks API enforces categoryId ownership, 24h time (no 10:00 AM default), Top-3 quota, and no silent 200 [] catch
    const tasksRoute = readWebFile('../src/app/api/tasks/route.ts');
    assert.ok(tasksRoute.includes('prisma.category.findFirst'), 'POST /api/tasks must verify categoryId ownership');
    assert.equal(tasksRoute.includes("'10:00 AM'"), false, 'POST /api/tasks must not default startHourDisplay to 12h AM/PM');
    assert.ok(tasksRoute.includes('scheduledStart'), 'POST /api/tasks must compute scheduledStart/scheduledEnd timestamps');
    assert.equal(tasksRoute.includes('NextResponse.json([], { status: 200 })'), false, 'GET /api/tasks must not silently mask errors with 200 []');

    // api-client uses credentials: 'include' and never reads localStorage focient_token
    const apiClientCode = readWebFile('../src/lib/api-client.ts');
    assert.ok(apiClientCode.includes("credentials: 'include'"), 'api-client.ts must send HttpOnly cookies with credentials: include');
    assert.equal(apiClientCode.includes("localStorage.getItem('focient_token')"), false, 'api-client.ts must not read raw JWT from localStorage');

    // email-service redacts OTP & fails closed in production when unconfigured
    const emailServiceCode = readWebFile('../src/lib/email-service.ts');
    assert.ok(emailServiceCode.includes('OTP redacted'), 'email-service.ts must redact OTP and fail closed in production');

    // Prisma schema includes weekStartDay & quietHourEnabled
    const prismaSchema = fs.readFileSync(
      fileURLToPath(new URL('../../../packages/database/schema.prisma', import.meta.url)),
      'utf8'
    );
    assert.ok(prismaSchema.includes('weekStartDay'), 'schema.prisma must persist User.weekStartDay');
    assert.ok(prismaSchema.includes('quietHourEnabled'), 'schema.prisma must persist NotificationPreference.quietHourEnabled');

    // Store syncs document.documentElement.lang and sweeps all user task caches on logout
    const storeCode = readWebFile('../src/state/focient-store.tsx');
    assert.ok(storeCode.includes('document.documentElement.lang = language'), 'Store must sync <html lang> dynamically');
    assert.ok(storeCode.includes("key.startsWith('focient_web_tasks_')"), 'Logout must sweep per-user localStorage task caches');
    assert.ok(storeCode.includes('const todayPlanCount = todayActive;'), 'Today Plan sidebar badge must strictly reflect today active tasks');

    // Settings removes unnecessary PWA push card and avoids "Google SSO" jargon
    const settingsCode = readWebFile('../src/screens/settings/SettingsScreen.tsx');
    assert.equal(settingsCode.includes('PWA & Browser Notifications'), false, 'Settings must not render unnecessary PWA push card');
    assert.equal(settingsCode.includes('Test Background Push'), false, 'Settings must not render Test Background Push button');
    assert.equal(settingsCode.includes('Google SSO'), false, 'Settings must not expose technical Google SSO label');

    // Google OAuth server route aligns Supabase config with client
    const googleRouteCode = readWebFile('../src/app/api/auth/google/route.ts');
    assert.ok(googleRouteCode.includes('SUPABASE_PUBLISHABLE_KEY'), 'POST /api/auth/google must share Supabase project config with client');
  });
});
