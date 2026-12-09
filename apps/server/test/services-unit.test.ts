import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CreateTaskSchema, UpdateTaskSchema } from '@focient/contracts';
import { CategoryService, STANDARD_CATEGORIES } from '../src/modules/category/category.service.js';
import { TaskService } from '../src/modules/task/task.service.js';
import { ScheduleService } from '../src/modules/schedule/schedule.service.js';
import { GoogleOidcService } from '../src/modules/auth/google-oidc.service.js';
import { SessionService } from '../src/modules/auth/session.service.js';
import { NotFoundError, UnauthorizedError, ValidationError } from '../src/common/errors.js';

describe('Server Service Layer Unit Tests (DI without live PostgreSQL)', () => {
  it('CategoryService seeds default categories in a single batch createMany (no N+1)', async () => {
    let findManyCalls = 0;
    let createManyCalls = 0;
    let stored: Array<{
      id: string;
      userId: string;
      name: string;
      colorToken: string;
      isDefault: boolean;
      createdAt: Date;
    }> = [];

    const mockDb = {
      category: {
        findMany: async () => {
          findManyCalls++;
          return stored;
        },
        createMany: async ({ data }: { data: Array<{ userId: string; name: string; colorToken: string; isDefault: boolean }> }) => {
          createManyCalls++;
          stored = data.map((item, idx) => ({
            id: `cat-${idx + 1}`,
            ...item,
            createdAt: new Date('2026-12-08T00:00:00.000Z'),
          }));
          return { count: stored.length };
        },
        create: async () => {
          throw new Error('Should not call single create when seeding');
        },
        deleteMany: async () => ({ count: 1 }),
      },
    };

    const service = new CategoryService(mockDb as never);
    const categories = await service.listOrSeedCategories('user-1');

    assert.equal(createManyCalls, 1, 'Must seed defaults with a single batch createMany');
    assert.equal(findManyCalls, 2);
    assert.equal(categories.length, STANDARD_CATEGORIES.length);
    assert.equal(categories[0].name, STANDARD_CATEGORIES[0].name);
  });

  it('TaskService rejects a 4th active TOP_3 task without swapWithTaskId', async () => {
    const mockDb = {
      user: {
        findUnique: async () => ({
          id: 'user-1',
          dailyCapacityMinutes: 480,
          startWorkTime: '09:00',
          endWorkTime: '17:00',
          workHourStart: '09:00',
          workHourEnd: '17:00',
        }),
      },
      task: {
        findMany: async () => [
          { id: 't1', title: 'A', durationMinutes: 30, category: 'Focus' },
          { id: 't2', title: 'B', durationMinutes: 30, category: 'Focus' },
          { id: 't3', title: 'C', durationMinutes: 30, category: 'Focus' },
        ],
      },
      scheduleBlock: {},
      workloadDaily: {},
      activityLog: {},
    };

    const service = new TaskService(mockDb as never);

    await assert.rejects(
      () =>
        service.createTask('user-1', {
          title: 'Fourth Top 3 Task',
          durationMinutes: 45,
          priority: 'TOP_3',
        }),
      (err: unknown) => err instanceof ValidationError
    );
  });

  it('TaskService deletes owned task and cascades scheduleBlock cleanup scoped to userId', async () => {
    const calls: string[] = [];
    const mockDb = {
      user: {},
      task: {
        findFirst: async ({ where }: { where: { id: string; userId: string } }) =>
          where.id === 'owned-1' && where.userId === 'user-1' ? { id: 'owned-1', userId: 'user-1' } : null,
        deleteMany: async ({ where }: { where: { id: string; userId: string } }) => {
          calls.push(`task.deleteMany:${where.userId}:${where.id}`);
          return { count: 1 };
        },
      },
      scheduleBlock: {
        deleteMany: async ({ where }: { where: { taskId: string; userId: string } }) => {
          calls.push(`block.deleteMany:${where.userId}:${where.taskId}`);
          return { count: 1 };
        },
      },
      workloadDaily: {},
      activityLog: {},
    };

    const service = new TaskService(mockDb as never);

    await assert.rejects(
      () => service.deleteTask('user-1', 'foreign-task'),
      (err: unknown) => err instanceof NotFoundError
    );

    const res = await service.deleteTask('user-1', 'owned-1');
    assert.equal(res.success, true);
    assert.deepEqual(calls, ['block.deleteMany:user-1:owned-1', 'task.deleteMany:user-1:owned-1']);
  });

  it('ScheduleService exports RFC 5545 iCalendar (.ics) with escaped special characters', async () => {
    const mockDb = {
      user: {},
      task: {
        findMany: async () => [
          {
            id: 'task-ics-1',
            title: 'Sprint Review, Q4; Team',
            notes: 'Line 1\nLine 2',
            durationMinutes: 45,
            status: 'TODO',
            scheduledStart: new Date('2026-12-08T09:00:00.000Z'),
            scheduledEnd: new Date('2026-12-08T09:45:00.000Z'),
            startTime: null,
            targetDate: null,
          },
        ],
      },
      scheduleBlock: {},
      workloadDaily: {},
      category: {},
      rescheduleLog: {},
      rescheduleAuditLog: {},
      $transaction: async () => [],
    };

    const service = new ScheduleService(mockDb as never);
    const ics = await service.exportIcs('user-1', '2026-12-08');

    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.includes('SUMMARY:Sprint Review\\, Q4\\; Team'));
    assert.ok(ics.includes('DESCRIPTION:Line 1\\nLine 2'));
    assert.ok(ics.includes('UID:focient-task-task-ics-1@focient.app'));
    assert.ok(ics.endsWith('END:VCALENDAR'));
  });

  it('ScheduleService computes daily capacity summary and overload alert accurately', async () => {
    const mockDb = {
      user: {
        findUnique: async () => ({ id: 'user-1', dailyCapacityMinutes: 240 }),
      },
      task: {
        findMany: async () => [
          { durationMinutes: 120, status: 'TODO' },
          { durationMinutes: 110, status: 'TODO' },
        ],
      },
      scheduleBlock: {},
      workloadDaily: {},
      category: {},
      rescheduleLog: {},
      rescheduleAuditLog: {},
      $transaction: async () => [],
    };

    const service = new ScheduleService(mockDb as never);
    const summary = await service.getDailyCapacity('user-1', '2026-12-08');

    assert.equal(summary.allocatedMinutes, 230);
    assert.equal(summary.status, 'OVERLOAD');
    assert.equal(summary.isOverloaded, true);
    assert.equal(summary.alert.isAmberBanner, true);
  });

  it('UpdateTaskSchema partial updates never inject default priority or energyLevel (P0-8)', () => {
    const created = CreateTaskSchema.parse({ title: 'Create With Defaults', durationMinutes: 30 });
    assert.equal(created.priority, 'REGULAR');
    assert.equal(created.energyLevel, 'MEDIUM');

    const partial = UpdateTaskSchema.parse({ title: 'Rename Only' });
    assert.equal(partial.title, 'Rename Only');
    assert.equal(partial.priority, undefined, 'Partial update must not silently demote TOP_3 to REGULAR');
    assert.equal(partial.energyLevel, undefined, 'Partial update must not overwrite energyLevel with MEDIUM');
  });

  it('GoogleOidcService fails closed when no Google OAuth audiences are configured (P0-5)', async () => {
    const prevGoogle = process.env.GOOGLE_CLIENT_ID;
    const prevNext = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    try {
      const svc = new GoogleOidcService();
      await assert.rejects(
        () => svc.verifyIdToken('fake.jwt.token'),
        (err: unknown) => err instanceof UnauthorizedError
      );
    } finally {
      if (prevGoogle !== undefined) process.env.GOOGLE_CLIENT_ID = prevGoogle;
      if (prevNext !== undefined) process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = prevNext;
    }
  });

  it('SessionService.revokeSessionByToken ignores unsigned forged JWTs instead of revoking arbitrary sessionIds (P0-7)', async () => {
    const svc = new SessionService();
    const forgedPayload = Buffer.from(JSON.stringify({ sub: 'victim', sid: 'victim-session-123' })).toString('base64url');
    const forgedToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${forgedPayload}.invalidsignature`;

    // Must not throw and must not revoke victim-session-123
    await svc.revokeSessionByToken(forgedToken);
    const revoked = await svc.isSessionRevoked('victim-session-123');
    assert.equal(revoked, false);
  });

  it('TaskService rejects self-dependency cycles and honors explicit lastRescheduledAt: null', async () => {
    let capturedUpdateData: Record<string, unknown> | null = null;
    const mockDb = {
      user: {},
      task: {
        findFirst: async ({ where }: { where: { id: string; userId: string } }) =>
          where.id === 'task-1' && where.userId === 'user-1'
            ? {
                id: 'task-1',
                userId: 'user-1',
                title: 'Original',
                notes: null,
                durationMinutes: 30,
                priority: 'TOP_3',
                energyLevel: 'HIGH',
                status: 'TODO',
                startHourDisplay: '09:00',
                dateDisplay: '2026-12-09',
                rescheduleCount: 1,
                dependsOnTaskId: null,
              }
            : null,
        update: async ({ data }: { data: Record<string, unknown> }) => {
          capturedUpdateData = data;
          return {
            id: 'task-1',
            userId: 'user-1',
            title: 'Original',
            notes: null,
            durationMinutes: 30,
            priority: 'TOP_3',
            energyLevel: 'HIGH',
            status: 'TODO',
            lastRescheduledAt: data.lastRescheduledAt ?? null,
          };
        },
      },
      scheduleBlock: {},
      workloadDaily: {},
      activityLog: {},
    };

    const service = new TaskService(mockDb as never);
    await assert.rejects(
      () => service.updateTask('user-1', 'task-1', { dependsOnTaskId: 'task-1' }),
      (err: unknown) => err instanceof ValidationError
    );

    await service.updateTask('user-1', 'task-1', { lastRescheduledAt: null });
    assert.ok(capturedUpdateData);
    assert.equal((capturedUpdateData as Record<string, unknown>).lastRescheduledAt, null);
  });
});
