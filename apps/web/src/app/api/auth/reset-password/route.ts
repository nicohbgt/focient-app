import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema } from '@focient/database';
import {
  findLocalUserByEmail,
  isDbAvailable,
  updateUserPasswordInAllStores,
  withDbTimeout,
} from '../../../../lib/auth-server';
import { verifyAndConsumeOtp } from '../../../../lib/auth-otp-store';
import {
  checkRateLimit,
  getClientIp,
  isValidEmailFormat,
  rateLimitResponse,
  validatePasswordStrength,
} from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipRate = checkRateLimit(`reset-password:ip:${ip}`, 5, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      return rateLimitResponse(ipRate.retryAfterSeconds);
    }

    const body = await request.json().catch(() => ({}));
    const { email, otpCode, code, newPassword } = body;
    const candidateOtp = typeof otpCode === 'string' ? otpCode : typeof code === 'string' ? code : '';

    if (!isValidEmailFormat(email)) {
      return NextResponse.json(
        { success: false, message: 'Format alamat email tidak valid.' },
        { status: 400 }
      );
    }

    if (!/^\d{6}$/.test(candidateOtp.trim())) {
      return NextResponse.json(
        {
          success: false,
          message: 'Kode verifikasi pemulihan 6 digit wajib diisi untuk mengatur ulang kata sandi.',
        },
        { status: 400 }
      );
    }

    const passwordCheck = validatePasswordStrength(newPassword);
    if (!passwordCheck.valid) {
      return NextResponse.json(
        { success: false, message: passwordCheck.message },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    const emailRate = checkRateLimit(`reset-password:email:${cleanEmail}`, 5, 15 * 60 * 1000);
    if (!emailRate.allowed) {
      return rateLimitResponse(emailRate.retryAfterSeconds);
    }

    // 1. Strictly verify & consume single-use PASSWORD_RESET OTP before mutating credentials
    const verification = await verifyAndConsumeOtp(cleanEmail, candidateOtp.trim(), 'PASSWORD_RESET');
    if (!verification.valid) {
      return NextResponse.json(
        {
          success: false,
          message: verification.reason || 'Kode verifikasi tidak valid atau telah kedaluwarsa.',
        },
        { status: 400 }
      );
    }

    // 2. Confirm user exists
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
        console.warn('[reset-password] User lookup skipped:', err);
      }
    }
    if (!userExists && process.env.NODE_ENV !== 'production') {
      userExists = Boolean(findLocalUserByEmail(cleanEmail));
    }

    if (!userExists) {
      return NextResponse.json(
        { success: false, message: 'Kode verifikasi tidak valid atau telah kedaluwarsa.' },
        { status: 400 }
      );
    }

    // 3. Persist updated password hash (OWASP salted PBKDF2) & revoke all active sessions
    await updateUserPasswordInAllStores(cleanEmail, newPassword);

    return NextResponse.json({
      success: true,
      message: 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.',
    });
  } catch (err) {
    console.error('Reset password error:', err);
    return NextResponse.json(
      { success: false, message: 'Gagal mengatur ulang kata sandi.' },
      { status: 500 }
    );
  }
}
