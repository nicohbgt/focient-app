import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema } from '@focient/database';
import {
  hashPassword,
  createSession,
  saveUserToLocalDb,
  findLocalUserByEmail,
  deleteLocalUserByEmail,
  LocalUserRecord,
  isDbAvailable,
  withDbTimeout,
  handleDbError,
} from '../../../../lib/auth-server';
import {
  checkRateLimit,
  clampString,
  getClientIp,
  getSecureCookieOptions,
  isDevEndpointsAllowed,
  isValidEmailFormat,
  rateLimitResponse,
  validatePasswordStrength,
} from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipRate = checkRateLimit(`register:ip:${ip}`, 10, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      return rateLimitResponse(ipRate.retryAfterSeconds);
    }

    const body = await request.json().catch(() => ({}));
    const { name, email, password = '', roleArchetype = '' } = body;

    // 1. Strict Validation Contracts
    const cleanName = clampString(name, 80);
    if (!cleanName || cleanName.length < 2) {
      return NextResponse.json(
        { success: false, message: 'Nama minimal harus 2 karakter.' },
        { status: 400 }
      );
    }

    if (!isValidEmailFormat(email)) {
      return NextResponse.json(
        { success: false, message: 'Format alamat email tidak valid.' },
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
    const cleanRole = clampString(roleArchetype, 64) || '';

    const url = new URL(request.url);
    const isOverwriteRequested = Boolean(body.overwrite) || url.searchParams.get('overwrite') === 'true';
    const canOverwrite = isDevEndpointsAllowed(request);

    // 2. Check if user already exists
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
      }
    }
    if (!existingUser && process.env.NODE_ENV !== 'production') {
      existingUser = findLocalUserByEmail(cleanEmail);
    }

    if (existingUser) {
      if (canOverwrite && isOverwriteRequested) {
        try {
          const targetId = existingUser.id;
          if (targetId && isDbAvailable()) {
            await prisma.$transaction([
              prisma.task.deleteMany({ where: { userId: targetId } }),
              prisma.category.deleteMany({ where: { userId: targetId } }),
              prisma.scheduleBlock.deleteMany({ where: { userId: targetId } }),
              prisma.workloadDaily.deleteMany({ where: { userId: targetId } }),
              prisma.activityLog.deleteMany({ where: { userId: targetId } }),
              prisma.rescheduleAuditLog.deleteMany({ where: { userId: targetId } }),
              prisma.rescheduleLog.deleteMany({ where: { userId: targetId } }),
              prisma.notification.deleteMany({ where: { userId: targetId } }),
              prisma.session.deleteMany({ where: { userId: targetId } }),
              prisma.deviceToken.deleteMany({ where: { userId: targetId } }),
              prisma.user.delete({ where: { id: targetId } }),
            ]).catch(async () => {
              await prisma.user.delete({ where: { id: targetId } }).catch(() => {});
            });
          }
        } catch (err) {
          console.warn('[auth/register] Failed to purge previous user record before overwrite:', err);
        }
        deleteLocalUserByEmail(cleanEmail);
      } else {
        return NextResponse.json(
          {
            success: false,
            message: 'Email sudah terdaftar. Silakan masuk atau gunakan email lain.',
            canOverwrite,
          },
          { status: 409 }
        );
      }
    }

    // 3. Create Real User with per-user salted OWASP PBKDF2-SHA512 hash
    const hashedPassword = hashPassword(password);
    const userId = `usr_${cleanEmail.replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36)}`;

    let finalId = userId;
    if (isDbAvailable()) {
      try {
        const dbUser = await withDbTimeout(
          prisma.user.create({
            data: {
              name: cleanName,
              email: cleanEmail,
              passwordHash: hashedPassword,
              roleArchetype: cleanRole,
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
        finalId = dbUser.id;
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

    const localUser: LocalUserRecord = {
      id: finalId,
      email: cleanEmail,
      name: cleanName,
      username: cleanName,
      passwordHash: hashedPassword,
      roleArchetype: cleanRole,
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

    // 4. Create Real Session & HttpOnly Cookie
    const { token, expiresAt } = await createSession(
      finalId,
      request.headers.get('user-agent') || 'Web Browser',
      ip
    );

    const userSession = {
      id: finalId,
      name: cleanName,
      username: cleanName,
      email: cleanEmail,
      workHourStart: '',
      workHourEnd: '',
      startWorkTime: '',
      endWorkTime: '',
      dailyCapacityMinutes: 480,
      roleArchetype: cleanRole,
      occupancy: '',
      workingRhythm: '',
      schedulingStyle: '',
      restTimePerTask: 10,
      isOnboardingCompleted: false,
      provider: 'credentials' as const,
    };

    const response = NextResponse.json({
      success: true,
      message: 'Registrasi berhasil! Selamat datang di FoCient.',
      user: userSession,
      isNewUser: true,
    });

    response.cookies.set('focient_token', token, getSecureCookieOptions(expiresAt));

    return response;
  } catch (error) {
    console.error('Registration API unexpected error:', error);
    return NextResponse.json(
      { success: false, message: 'Gagal memproses pendaftaran. Silakan periksa kembali data Anda.' },
      { status: 400 }
    );
  }
}
