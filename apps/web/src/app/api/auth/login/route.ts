import { NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema, type Category, type User } from '@focient/database';
import {
  verifyPassword,
  needsPasswordRehash,
  hashPassword,
  createSession,
  findLocalUserByEmail,
  saveUserToLocalDb,
  getCategoriesFromLocalDb,
  isDbAvailable,
  withDbTimeout,
  handleDbError,
  type LocalUserRecord,
} from '../../../../lib/auth-server';
import {
  checkRateLimit,
  getClientIp,
  getSecureCookieOptions,
  isValidEmailFormat,
  rateLimitResponse,
} from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipRate = checkRateLimit(`login:ip:${ip}`, 15, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      return rateLimitResponse(ipRate.retryAfterSeconds);
    }

    const body = await request.json().catch(() => ({}));
    const { email, password = '' } = body;

    if (!isValidEmailFormat(email)) {
      return NextResponse.json(
        { success: false, message: 'Alamat email tidak valid.' },
        { status: 400 }
      );
    }

    if (!password || typeof password !== 'string') {
      return NextResponse.json(
        { success: false, message: 'Kata sandi wajib diisi.' },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    const emailRate = checkRateLimit(`login:email:${cleanEmail}`, 10, 15 * 60 * 1000);
    if (!emailRate.allowed) {
      return rateLimitResponse(emailRate.retryAfterSeconds);
    }

    // 1. Query User from Database or Local Store
    let user: ((User & { categories?: Category[] }) | LocalUserRecord) | null = null;
    let fromPrisma = false;
    let dbFailed = false;
    if (isDbAvailable()) {
      try {
        await ensureDatabaseSchema();
        user = await withDbTimeout(
          prisma.user.findUnique({
            where: { email: cleanEmail },
            include: { categories: true },
          }),
          10000
        );
        if (user) fromPrisma = true;
      } catch (err) {
        dbFailed = true;
        handleDbError(err);
      }
    }

    if (!user && process.env.NODE_ENV !== 'production') {
      user = findLocalUserByEmail(cleanEmail);
    }

    if (!user && dbFailed && process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        {
          success: false,
          message: 'Koneksi database sedang mengalami gangguan sementara. Silakan coba lagi beberapa saat lagi.',
        },
        { status: 503 }
      );
    }

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Email atau kata sandi tidak cocok.' },
        { status: 401 }
      );
    }

    // 2. Validate Password
    const isValid = verifyPassword(password, user.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        { success: false, message: 'Email atau kata sandi tidak cocok.' },
        { status: 401 }
      );
    }

    // 2.5 Transparently upgrade legacy static-salt password hash to per-user salted OWASP PBKDF2-SHA512
    if (needsPasswordRehash(user.passwordHash)) {
      const upgradedHash = hashPassword(password);
      if (fromPrisma) {
        prisma.user
          .update({
            where: { id: user.id },
            data: { passwordHash: upgradedHash },
          })
          .catch(() => {});
      }
      const localRecord = findLocalUserByEmail(cleanEmail);
      if (localRecord) {
        localRecord.passwordHash = upgradedHash;
        saveUserToLocalDb(localRecord);
      }
    }

    // 3. Create Real Session & HttpOnly Cookie
    const { token, expiresAt } = await createSession(
      user.id,
      request.headers.get('user-agent') || 'Web Browser',
      ip
    );

    const isOnboardingCompleted = Boolean(user.isOnboardingCompleted);
    const start = isOnboardingCompleted
      ? user.startWorkTime || user.workHourStart || '09:00'
      : user.startWorkTime || user.workHourStart || '';
    const end = isOnboardingCompleted
      ? user.endWorkTime || user.workHourEnd || '17:00'
      : user.endWorkTime || user.workHourEnd || '';
    const userCategories =
      'categories' in user && Array.isArray(user.categories) && user.categories.length > 0
        ? user.categories
        : getCategoriesFromLocalDb(user.id);

    const userSession = {
      id: user.id,
      name: user.name,
      username: user.username || user.name,
      email: user.email,
      workHourStart: start,
      workHourEnd: end,
      startWorkTime: start,
      endWorkTime: end,
      dailyCapacityMinutes: user.dailyCapacityMinutes || 480,
      roleArchetype: user.roleArchetype || '',
      occupancy: user.occupancy || user.roleArchetype || '',
      workingRhythm: user.workingRhythm || '',
      schedulingStyle: user.schedulingStyle || '',
      restTimePerTask: user.restTimePerTask ?? 10,
      weekStartDay: user.weekStartDay || 'monday',
      isOnboardingCompleted,
      categories: userCategories,
      provider: 'credentials' as const,
    };

    const response = NextResponse.json({
      success: true,
      message: 'Berhasil masuk.',
      user: userSession,
      categories: userCategories,
    });

    response.cookies.set('focient_token', token, getSecureCookieOptions(expiresAt));

    return response;
  } catch (error) {
    console.error('Login API error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan sistem saat proses masuk. Silakan coba beberapa saat lagi.',
      },
      { status: 500 }
    );
  }
}
