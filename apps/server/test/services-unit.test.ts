import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CategoryService, STANDARD_CATEGORIES } from '../src/modules/category/category.service.js';
import { TaskService } from '../src/modules/task/task.service.js';
import { ScheduleService } from '../src/modules/schedule/schedule.service.js';
import { NotFoundError, ValidationError } from '../src/common/errors.js';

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
});
