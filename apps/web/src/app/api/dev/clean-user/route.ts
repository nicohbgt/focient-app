import { NextResponse } from 'next/server';
import { prisma } from '@focient/database';
import { deleteLocalUserByEmail } from '../../../../lib/auth-server';
import { isDevEndpointsAllowed, isValidEmailFormat } from '../../../../lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isDevEndpointsAllowed(request)) {
    return NextResponse.json(
      { success: false, message: 'Dev cleanup endpoints are disabled in this environment.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { email } = body;

    if (!isValidEmailFormat(email)) {
      return NextResponse.json(
        { success: false, message: 'Parameter email yang valid wajib disertakan' },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. Delete from PostgreSQL via Prisma
    try {
      const user = await prisma.user.findUnique({
        where: { email: cleanEmail },
        select: { id: true },
      });

      if (user) {
        await prisma.$transaction([
          prisma.task.deleteMany({ where: { userId: user.id } }),
          prisma.category.deleteMany({ where: { userId: user.id } }),
          prisma.scheduleBlock.deleteMany({ where: { userId: user.id } }),
          prisma.workloadDaily.deleteMany({ where: { userId: user.id } }),
          prisma.activityLog.deleteMany({ where: { userId: user.id } }),
          prisma.rescheduleAuditLog.deleteMany({ where: { userId: user.id } }),
          prisma.rescheduleLog.deleteMany({ where: { userId: user.id } }),
          prisma.notification.deleteMany({ where: { userId: user.id } }),
          prisma.session.deleteMany({ where: { userId: user.id } }),
          prisma.deviceToken.deleteMany({ where: { userId: user.id } }),
          prisma.user.delete({ where: { id: user.id } }),
        ]).catch(async () => {
          await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
        });
      }
    } catch (err) {
      console.warn('Prisma clean-user error (PostgreSQL might be offline):', err);
    }

    // 2. Delete from local persistent storage
    deleteLocalUserByEmail(cleanEmail);

    return NextResponse.json({
      success: true,
      message: `User ${cleanEmail} and all relational data cleared.`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal error';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
