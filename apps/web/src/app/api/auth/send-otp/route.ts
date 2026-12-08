import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { prisma, ensureDatabaseSchema } from '@focient/database';
import { isDbAvailable, withDbTimeout } from '../../../../lib/auth-server';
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
    const ipRate = checkRateLimit(`send-otp:ip:${ip}`, 10, 15 * 60 * 1000);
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

    const cooldown = await checkOtpCooldown(cleanEmail, 'REGISTRATION');
    if (!cooldown.allowed) {
      return rateLimitResponse(
        cooldown.retryAfterSeconds,
        `Mohon tunggu ${cooldown.retryAfterSeconds} detik sebelum meminta kode OTP baru.`
      );
    }

    // Check if user is already registered in DB
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        const existingUser = await withDbTimeout(
          prisma.user.findUnique({
            where: { email: cleanEmail },
            select: { id: true },
          }),
          10000
        );
        if (existingUser) {
          return NextResponse.json(
            { success: false, message: 'Email sudah terdaftar. Silakan masuk atau gunakan email lain.' },
            { status: 409 }
          );
        }
      } catch (err) {
        console.warn('[send-otp] Existing user lookup skipped:', err);
      }
    }

    // Generate cryptographically secure 6-digit OTP code (100000 - 999999 inclusive)
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const expiresInSeconds = 600; // 10 minutes

    await saveOtp(cleanEmail, otpCode, 'REGISTRATION', expiresInSeconds);

    // Dispatch via configured email service (Resend / Brevo / SendGrid / dev console)
    const emailResult = await sendOtpEmail(cleanEmail, otpCode, 'registration');

    // Never expose OTP code in HTTP response in production or staging
    const allowDevCode = process.env.NODE_ENV === 'development' && !emailResult.delivered;

    return NextResponse.json({
      success: true,
      message: emailResult.delivered
        ? 'Kode OTP telah berhasil dikirimkan ke email Anda.'
        : 'Kode OTP telah dibuat. Silakan periksa email Anda.',
      expiresInSeconds,
      email: cleanEmail,
      delivered: emailResult.delivered,
      ...(allowDevCode ? { devCode: otpCode } : {}),
    });
  } catch (error) {
    console.error('Send OTP Error:', error);
    return NextResponse.json(
      { success: false, message: 'Gagal mengirim kode OTP. Silakan coba kembali.' },
      { status: 500 }
    );
  }
}
