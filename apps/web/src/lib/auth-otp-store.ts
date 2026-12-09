import crypto from 'node:crypto';
import { prisma } from '@focient/database';

interface MemoryOtpRecord {
  hashedCode: string;
  expiresAt: number;
  createdAt: number;
  attempts: number;
}

// In-memory fallback for local dev/test when PostgreSQL is unavailable (stores ONLY HMAC-SHA256 hashes, never plaintext OTP)
const memoryOtpStore = new Map<string, MemoryOtpRecord>();

let dbRetryAfterMs = 0;

const OTP_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function isDbAvailable(): boolean {
  return !!process.env.DATABASE_URL && Date.now() >= dbRetryAfterMs;
}

function handleDbError(err: unknown) {
  const errorMsg = String(err);
  if (
    errorMsg.includes("Can't reach database server") ||
    errorMsg.includes('P1001') ||
    errorMsg.includes('ECONNREFUSED') ||
    errorMsg.includes('timed out')
  ) {
    dbRetryAfterMs = Date.now() + 30_000;
  }
}

function getOtpSecret(): string {
  const secret = process.env.OTP_SECRET || process.env.JWT_SECRET || process.env.AUTH_SALT;
  if (secret && secret.trim().length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: OTP_SECRET (or JWT_SECRET) must be configured in production.');
  }
  return 'focient_dev_otp_secret_2026_non_prod_only';
}

function hashOtpCode(email: string, code: string): string {
  const secret = getOtpSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`${email.toLowerCase().trim()}:${code.trim()}`)
    .digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

/**
 * Checks whether an OTP was recently issued for this email/type (30-second cooldown).
 */
export async function checkOtpCooldown(
  email: string,
  type: 'REGISTRATION' | 'PASSWORD_RESET' = 'REGISTRATION'
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true') {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const cleanEmail = email.toLowerCase().trim();
  const memRecord = memoryOtpStore.get(`${type}:${cleanEmail}`);
  if (memRecord) {
    const elapsed = Date.now() - memRecord.createdAt;
    if (elapsed < OTP_COOLDOWN_MS) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000)),
      };
    }
  }

  if (isDbAvailable()) {
    try {
      const latest = await prisma.otp.findFirst({
        where: { email: cleanEmail, type },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (latest) {
        const elapsed = Date.now() - latest.createdAt.getTime();
        if (elapsed < OTP_COOLDOWN_MS) {
          return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000)),
          };
        }
      }
    } catch (err) {
      handleDbError(err);
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Saves a 6-digit OTP code (HMAC-SHA256 hashed) for registration or password reset.
 */
export async function saveOtp(
  email: string,
  code: string,
  type: 'REGISTRATION' | 'PASSWORD_RESET' = 'REGISTRATION',
  expiresInSeconds = 600
): Promise<void> {
  const cleanEmail = email.toLowerCase().trim();
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
  const hashedCode = hashOtpCode(cleanEmail, code);

  // Store hashed OTP in memory fallback only outside production (never plaintext)
  if (process.env.NODE_ENV !== 'production') {
    memoryOtpStore.set(`${type}:${cleanEmail}`, {
      hashedCode,
      expiresAt: expiresAt.getTime(),
      createdAt: Date.now(),
      attempts: 0,
    });
  }

  // Persist to PostgreSQL if available
  if (isDbAvailable()) {
    try {
      // Invalidate existing unused OTPs of the same type for this email
      await prisma.otp.updateMany({
        where: { email: cleanEmail, type, usedAt: null },
        data: { usedAt: new Date() },
      });

      await prisma.otp.create({
        data: {
          email: cleanEmail,
          type,
          hashedCode,
          expiresAt,
          attempts: 0,
          maxAttempts: OTP_MAX_ATTEMPTS,
        },
      });
    } catch (err) {
      handleDbError(err);
      if (process.env.NODE_ENV === 'production') {
        throw new Error('Layanan verifikasi sementara tidak tersedia. Silakan coba kembali.');
      }
      console.warn('Prisma saveOtp fallback to in-memory store:', err);
    }
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error('Layanan verifikasi sementara tidak tersedia. Silakan coba kembali.');
  }
}

/**
 * Verifies a 6-digit OTP code without consuming it yet (allows consuming after DB write succeeds).
 */
export async function verifyOtpCode(
  email: string,
  candidateCode: string,
  type: 'REGISTRATION' | 'PASSWORD_RESET' = 'REGISTRATION',
  options?: { consume?: boolean }
): Promise<{ valid: boolean; reason?: string; recordId?: string }> {
  const shouldConsume = options?.consume ?? true;
  const cleanEmail = email.toLowerCase().trim();
  const trimmedCode = candidateCode.trim();

  if (!/^\d{6}$/.test(trimmedCode)) {
    return { valid: false, reason: 'Kode OTP harus berupa 6 digit angka.' };
  }

  const expectedHash = hashOtpCode(cleanEmail, trimmedCode);

  // 1. Check DB first if available
  if (isDbAvailable()) {
    try {
      const record = await prisma.otp.findFirst({
        where: {
          email: cleanEmail,
          type,
          usedAt: null,
        },
        orderBy: { createdAt: 'desc' },
      });

      if (record) {
        if (new Date() > record.expiresAt) {
          return { valid: false, reason: 'Kode OTP telah kedaluwarsa. Silakan minta kode baru.' };
        }

        if (record.attempts >= record.maxAttempts) {
          return { valid: false, reason: 'Batas percobaan OTP terlampaui. Silakan minta kode baru.' };
        }

        const isMatch = timingSafeHexEqual(record.hashedCode, expectedHash);
        if (!isMatch) {
          await prisma.otp.update({
            where: { id: record.id },
            data: { attempts: { increment: 1 } },
          });
          return { valid: false, reason: 'Kode OTP tidak cocok. Periksa kembali email Anda.' };
        }

        if (shouldConsume) {
          await prisma.otp.update({
            where: { id: record.id },
            data: { usedAt: new Date() },
          });
          memoryOtpStore.delete(`${type}:${cleanEmail}`);
        }
        return { valid: true, recordId: record.id };
      }

      if (process.env.NODE_ENV === 'production') {
        return { valid: false, reason: 'Kode OTP tidak ditemukan atau telah kedaluwarsa.' };
      }
    } catch (err) {
      handleDbError(err);
      if (process.env.NODE_ENV === 'production') {
        return { valid: false, reason: 'Gagal memverifikasi OTP. Silakan coba kembali.' };
      }
    }
  } else if (process.env.NODE_ENV === 'production') {
    return { valid: false, reason: 'Layanan verifikasi sementara tidak tersedia. Silakan coba kembali.' };
  }

  // 2. Non-production in-memory store fallback (strictly verified against HMAC hash, zero hardcoded bypasses)
  const memRecord = memoryOtpStore.get(`${type}:${cleanEmail}`);
  if (!memRecord) {
    return { valid: false, reason: 'Kode OTP tidak ditemukan atau telah kedaluwarsa.' };
  }

  if (Date.now() > memRecord.expiresAt) {
    memoryOtpStore.delete(`${type}:${cleanEmail}`);
    return { valid: false, reason: 'Kode OTP telah kedaluwarsa. Silakan minta kode baru.' };
  }

  if (memRecord.attempts >= OTP_MAX_ATTEMPTS) {
    memoryOtpStore.delete(`${type}:${cleanEmail}`);
    return { valid: false, reason: 'Batas percobaan OTP terlampaui. Silakan minta kode baru.' };
  }

  if (!timingSafeHexEqual(memRecord.hashedCode, expectedHash)) {
    memRecord.attempts += 1;
    if (memRecord.attempts >= OTP_MAX_ATTEMPTS) {
      memoryOtpStore.delete(`${type}:${cleanEmail}`);
      return { valid: false, reason: 'Batas percobaan OTP terlampaui. Silakan minta kode baru.' };
    }
    return { valid: false, reason: 'Kode OTP tidak cocok. Periksa kembali email Anda.' };
  }

  if (shouldConsume) {
    memoryOtpStore.delete(`${type}:${cleanEmail}`);
  }
  return { valid: true };
}

export async function consumeVerifiedOtp(
  email: string,
  type: 'REGISTRATION' | 'PASSWORD_RESET' = 'REGISTRATION',
  recordId?: string
): Promise<void> {
  const cleanEmail = email.toLowerCase().trim();
  memoryOtpStore.delete(`${type}:${cleanEmail}`);
  if (isDbAvailable()) {
    try {
      if (recordId) {
        await prisma.otp.update({
          where: { id: recordId },
          data: { usedAt: new Date() },
        });
      } else {
        await prisma.otp.updateMany({
          where: { email: cleanEmail, type, usedAt: null },
          data: { usedAt: new Date() },
        });
      }
    } catch (err) {
      handleDbError(err);
    }
  }
}

/**
 * Verifies and consumes a 6-digit OTP code strictly (zero hardcoded magic codes).
 */
export async function verifyAndConsumeOtp(
  email: string,
  candidateCode: string,
  type: 'REGISTRATION' | 'PASSWORD_RESET' = 'REGISTRATION'
): Promise<{ valid: boolean; reason?: string }> {
  const res = await verifyOtpCode(email, candidateCode, type, { consume: true });
  return { valid: res.valid, reason: res.reason };
}
