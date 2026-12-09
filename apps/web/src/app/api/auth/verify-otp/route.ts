import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema } from '@focient/database';
import {
  hashPassword,
  createSession,
  saveUserToLocalDb,
  findLocalUserByEmail,
  LocalUserRecord,
  isDbAvailable,
  withDbTimeout,
  handleDbError,
} from '../../../../lib/auth-server';
import { consumeVerifiedOtp, verifyOtpCode } from '../../../../lib/auth-otp-store';
import {
  checkRateLimit,
  clampString,
  getClientIp,
  getSecureCookieOptions,
  isValidEmailFormat,
  rateLimitResponse,
  validatePasswordStrength,
} from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipRate = checkRateLimit(`verify-otp:ip:${ip}`, 5, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      return rateLimitResponse(ipRate.retryAfterSeconds);
    }

    const body = await request.json().catch(() => ({}));
    const { email, code, name = '', password = '', roleArchetype = 'General' } = body;

    if (!isValidEmailFormat(email)) {
      return NextResponse.json(
        { success: false, message: 'Format alamat email tidak valid.' },
        { status: 400 }
      );
    }

    if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
      return NextResponse.json(
        { success: false, message: 'Kode OTP harus berupa 6 digit angka.' },
        { status: 400 }
      );
    }

    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      return NextResponse.json(
        { success: false, message: passwordCheck.message },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = clampString(name, 80) || cleanEmail.split('@')[0];

    const emailRate = checkRateLimit(`verify-otp:email:${cleanEmail}`, 5, 15 * 60 * 1000);
    if (!emailRate.allowed) {
      return rateLimitResponse(emailRate.retryAfterSeconds);
    }

    // 1. Reject if account already exists before consuming OTP
    let existingUser: any = null;
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        existingUser = await withDbTimeout(
          prisma.user.findUnique({
            where: { email: cleanEmail },
            select: { id: true },
          }),
          10000
        );
      } catch (err) {
        handleDbError(err);
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json(
            { success: false, message: 'Database sementara tidak dapat dijangkau. Silakan coba lagi.' },
            { status: 503 }
          );
        }
      }
    }

    if (!existingUser && process.env.NODE_ENV !== 'production') {
      existingUser = findLocalUserByEmail(cleanEmail);
    }

    if (existingUser) {
      return NextResponse.json(
        { success: false, message: 'Email sudah terdaftar. Silakan masuk dengan akun Anda.' },
        { status: 409 }
      );
    }

    // 2. Verify OTP code strictly without consuming until user creation succeeds
    const verification = await verifyOtpCode(cleanEmail, code.trim(), 'REGISTRATION', {
      consume: false,
    });
    if (!verification.valid) {
      return NextResponse.json(
        { success: false, message: verification.reason || 'Kode OTP tidak valid atau telah kedaluwarsa.' },
        { status: 400 }
      );
    }

    const hashedPassword = hashPassword(password);
    let user: any = null;

    if (isDbAvailable()) {
      try {
        user = await withDbTimeout(
          prisma.user.create({
            data: {
              name: cleanName,
              email: cleanEmail,
              passwordHash: hashedPassword,
              roleArchetype: '',
              workHourStart: '',
              workHourEnd: '',
              startWorkTime: '',
              endWorkTime: '',
              dailyCapacityMinutes: 480,
              isOnboardingCompleted: false,
            },
          }),
          10000
        );
      } catch (err) {
        handleDbError(err);
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json(
            { success: false, message: 'Gagal membuat akun. Silakan coba beberapa saat lagi.' },
            { status: 503 }
          );
        }
      }
    }

    await consumeVerifiedOtp(cleanEmail, 'REGISTRATION', verification.recordId);

    const userId = user?.id || `usr_${cleanEmail.replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36)}`;
    const localUser: LocalUserRecord = {
      id: userId,
      email: cleanEmail,
      name: cleanName,
      username: cleanName,
      passwordHash: hashedPassword,
      roleArchetype: '',
      occupancy: '',
      workingRhythm: '',
      schedulingStyle: '',
      workHourStart: '',
      workHourEnd: '',
      startWorkTime: '',
      endWorkTime: '',
      dailyCapacityMinutes: 480,
      restTimePerTask: 10,
      isOnboardingCompleted: false,
      createdAt: new Date().toISOString(),
    };

    saveUserToLocalDb(localUser);

    const finalUser = user || localUser;

    // 3. Create Session & HttpOnly Cookie
    const { token, expiresAt } = await createSession(finalUser.id, request.headers.get('user-agent') || 'Web Browser', ip);

    const userSession = {
      id: finalUser.id,
      name: finalUser.name,
      username: finalUser.username || finalUser.name,
      email: cleanEmail,
      workHourStart: finalUser.startWorkTime || finalUser.workHourStart || '09:00',
      workHourEnd: finalUser.endWorkTime || finalUser.workHourEnd || '17:00',
      startWorkTime: finalUser.startWorkTime || finalUser.workHourStart || '09:00',
      endWorkTime: finalUser.endWorkTime || finalUser.workHourEnd || '17:00',
      dailyCapacityMinutes: finalUser.dailyCapacityMinutes || 480,
      roleArchetype: finalUser.roleArchetype || roleArchetype,
      isOnboardingCompleted: Boolean(finalUser.isOnboardingCompleted),
      provider: 'credentials' as const,
    };

    const response = NextResponse.json({
      success: true,
      message: 'Email berhasil diverifikasi! Selamat datang di FoCient.',
      user: userSession,
      isNewUser: true,
    });

    response.cookies.set('focient_token', token, getSecureCookieOptions(expiresAt));

    return response;
  } catch (error) {
    console.error('Verify OTP API error:', error);
    return NextResponse.json(
      { success: false, message: 'Gagal memverifikasi OTP. Terjadi kesalahan pada server.' },
      { status: 500 }
    );
  }
}
