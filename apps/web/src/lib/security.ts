import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();

function pruneExpiredBuckets(now: number) {
  if (rateLimitStore.size < 500) return;
  for (const [key, bucket] of rateLimitStore.entries()) {
    if (now >= bucket.resetAt) {
      rateLimitStore.delete(key);
    }
  }
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local';
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true') {
    return { allowed: true, remaining: maxRequests, retryAfterSeconds: 0 };
  }

  const now = Date.now();
  pruneExpiredBuckets(now);

  const existing = rateLimitStore.get(key);
  if (!existing || now >= existing.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  existing.count += 1;
  return { allowed: true, remaining: Math.max(0, maxRequests - existing.count), retryAfterSeconds: 0 };
}

export function rateLimitResponse(retryAfterSeconds: number, message?: string) {
  return NextResponse.json(
    {
      success: false,
      error: 'TOO_MANY_REQUESTS',
      message:
        message ||
        'Terlalu banyak permintaan dalam waktu singkat. Silakan tunggu sebentar lalu coba kembali.',
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSeconds),
      },
    }
  );
}

/**
 * Standard hardened HttpOnly session cookie options.
 * Prevents XSS theft of session tokens and enforces HTTPS in production.
 */
export function getSecureCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    expires: expiresAt,
  };
}

export function getClearedCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 0,
  };
}

/**
 * Validates that a redirect/notification path is strictly same-origin internal.
 * Blocks protocol-relative ("//evil.com") and absolute external URLs.
 */
export function isSafeInternalPath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/')) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.includes('://') || trimmed.includes('\\')) return false;
  return true;
}

export function sanitizeInternalPath(value: unknown, fallback = '/dashboard'): string {
  return isSafeInternalPath(value) ? value.trim() : fallback;
}

/**
 * Validates that a Web Push subscription endpoint is a public HTTPS URL (mitigates SSRF).
 */
export function isSafePushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string') return false;
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('169.254.') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Dual-gate guard for dangerous dev utility endpoints (/api/dev/* and register overwrite).
 * Strictly disabled in production AND requires explicit opt-in outside tests.
 */
export function isDevEndpointsAllowed(request?: Request): boolean {
  if (process.env.NODE_ENV === 'production') return false;

  const isTestEnv = process.env.NODE_ENV === 'test';
  const isExplicitlyEnabled = process.env.ENABLE_DEV_ENDPOINTS === 'true';
  if (!isTestEnv && !isExplicitlyEnabled) {
    return false;
  }

  const adminSecret = process.env.DEV_ADMIN_SECRET;
  if (adminSecret && request) {
    const provided = request.headers.get('x-dev-secret') || '';
    if (provided.length !== adminSecret.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(adminSecret));
    } catch {
      return false;
    }
  }

  return true;
}

export const MIN_PASSWORD_LENGTH = 8;

export function validatePasswordStrength(password: unknown): { valid: boolean; message?: string } {
  if (typeof password !== 'string' || password.trim().length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Kata sandi minimal harus ${MIN_PASSWORD_LENGTH} karakter.`,
    };
  }
  if (password.length > 128) {
    return {
      valid: false,
      message: 'Kata sandi maksimal 128 karakter.',
    };
  }
  return { valid: true };
}

export function isValidEmailFormat(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function clampString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

/**
 * Defense-in-depth CSRF check for cookie-authenticated mutation routes (POST/PUT/PATCH/DELETE).
 * Verifies Origin (or Referer fallback) matches the request host when present.
 * Requests using explicit Bearer tokens or lacking browser Origin headers (same-origin server/tests) pass.
 */
export function validateOriginForMutation(request: Request): { valid: boolean; reason?: string } {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { valid: true };
  }

  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  if (!origin && !referer) {
    return { valid: true };
  }

  let expectedHost: string;
  try {
    expectedHost = new URL(request.url).host.toLowerCase();
  } catch {
    return { valid: true };
  }

  const candidate = origin || referer!;
  try {
    const candidateHost = new URL(candidate).host.toLowerCase();
    if (candidateHost === expectedHost) {
      return { valid: true };
    }
    return { valid: false, reason: `Cross-origin mutation rejected (${candidateHost} !== ${expectedHost})` };
  } catch {
    return { valid: false, reason: 'Malformed Origin/Referer header' };
  }
}

export function resetRateLimitStoreForTests() {
  rateLimitStore.clear();
}
