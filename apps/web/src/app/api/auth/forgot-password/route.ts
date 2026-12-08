import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema } from '@focient/database';
import { findLocalUserByEmail, isDbAvailable, withDbTimeout } from '../../../../lib/auth-server';
import { saveOtp, checkOtpCooldown } from '../../../../lib/auth-otp-store';
import { sendOtpEmail } from '../../../../lib/email-service';
import {
  checkRateLimit,
  getClientIp,
  isValidEmailFormat,
  rateLimitResponse,
} from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipRate = checkRateLimit(`forgot-password:ip:${ip}`, 10, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      return rateLimitResponse(ipRate.retryAfterSeconds);
    }

    const body = await request.json().catch(() => ({}));
    const { email } = body;

    if (!isValidEmailFormat(email)) {
      return NextResponse.json(
        { success: false, message: 'Format alamat email tidak valid.' },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    const cooldown = await checkOtpCooldown(cleanEmail, 'PASSWORD_RESET');
    if (!cooldown.allowed) {
      return rateLimitResponse(
        cooldown.retryAfterSeconds,
        `Mohon tunggu ${cooldown.retryAfterSeconds} detik sebelum meminta kode pemulihan baru.`
      );
    }

    // Check if user exists in PostgreSQL or local store (never reveal result to prevent user enumeration)
    let userExists = false;
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        const dbUser = await withDbTimeout(
          prisma.user.findUnique({
            where: { email: cleanEmail },
            select: { id: true },
          }),
          10000
        );
        if (dbUser) userExists = true;
      } catch (err) {
        console.warn('[forgot-password] User lookup skipped:', err);
      }
    }
    if (!userExists && process.env.NODE_ENV !== 'production') {
      userExists = Boolean(findLocalUserByEmail(cleanEmail));
    }

    let devCode: string | undefined;
    if (userExists) {
      const otpCode = crypto.randomInt(100000, 1000000).toString();
      await saveOtp(cleanEmail, otpCode, 'PASSWORD_RESET', 600);
      const emailResult = await sendOtpEmail(cleanEmail, otpCode, 'password_reset');
      // Only surface devCode in local development when no real email provider is configured
      if (process.env.NODE_ENV === 'development' && !emailResult.delivered) {
        devCode = otpCode;
      }
    }

    // Anti-User-Enumeration: Always return identical 200 response whether account exists or not
    return NextResponse.json({
      success: true,
      message:
        'Jika alamat email terdaftar, kode verifikasi pemulihan 6 digit telah dikirim ke kotak masuk Anda.',
      email: cleanEmail,
      expiresInSeconds: 600,
      ...(devCode ? { devCode } : {}),
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json(
      { success: false, message: 'Gagal memproses permintaan lupa kata sandi.' },
      { status: 500 }
    );
  }
}
