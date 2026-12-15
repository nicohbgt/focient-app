import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createSession,
  getTasksFromLocalDb,
  hashPassword,
  saveUserToLocalDb,
} from '../src/lib/auth-server.js';
import { POST as postTask } from '../src/app/api/tasks/route.js';
import {
  PATCH as patchTaskById,
  PUT as putTaskById,
} from '../src/app/api/tasks/[id]/route.js';
import { COMPLETED_TASK_IMMUTABLE_MESSAGE } from '../src/lib/task-form-utils.js';
import { POST as postRebalance } from '../src/app/api/schedule/rebalance/route.js';
import { generateEnergyAlignedSchedule } from '../src/lib/energy-scheduler.js';
import { computeWeeklyExecutionInsights } from '../src/lib/execution-analytics.js';
import type { MobileTask } from '../src/state/focient-types.js';

function readWebRel(rel: string): string {
  return fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
}

function seedTestUser(userId: string) {
  saveUserToLocalDb({
    id: userId,
    name: 'Immutability Tester',
    username: userId,
    email: `${userId}@focient.test`,
    passwordHash: hashPassword('CalmPass2026!'),
    roleArchetype: 'Software Engineer',
    occupancy: 'Software Engineer',
    workingRhythm: 'Steady Pacer',
    schedulingStyle: 'Structured',
    workHourStart: '09:00',
    workHourEnd: '17:00',
    startWorkTime: '09:00',
    endWorkTime: '17:00',
    dailyCapacityMinutes: 480,
    restTimePerTask: 10,
    isOnboardingCompleted: true,
    createdAt: new Date().toISOString(),
  });
}

describe('FoCient Completed Task Immutability Suite (Backend API, Store, UI & Analytics)', () => {
  it('1. PUT & PATCH /api/tasks/[id] reject any field modification on COMPLETED tasks with HTTP 403 and calm message', async () => {
    const userId = `usr_immut_${Date.now()}`;
    seedTestUser(userId);
    const { token } = await createSession(userId);
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    const completedTaskId = `task_done_${Date.now()}`;
    const createRes = await postTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          id: completedTaskId,
          title: 'Deep Architecture Review',
          durationMinutes: 45,
          categoryName: 'Strategic',
          categoryColor: '#2563EB',
          priority: 'TOP_3',
          focusType: 'High',
          dateDisplay: '2026-12-15',
          startHourDisplay: '09:00',
          status: 'COMPLETED',
          completedAt: '2026-12-15T09:45:00.000Z',
          actualDurationMinutes: 44,
        }),
      })
    );
    assert.equal(createRes.status, 201);

    // Attempt PUT modifying title, duration, time, date, priority, category, actualDuration
    const putEditRes = await putTaskById(
      new Request(`http://localhost:3000/api/tasks/${completedTaskId}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          title: 'Mutated Title After Completion',
          durationMinutes: 90,
          startHourDisplay: '14:00',
          dateDisplay: '2026-12-16',
          priority: 'LOW',
          categoryName: 'Personal',
          actualDurationMinutes: 120,
        }),
      }),
      { params: Promise.resolve({ id: completedTaskId }) }
    );
    assert.equal(putEditRes.status, 403);
    const putBody = (await putEditRes.json()) as { error?: string; message?: string };
    assert.equal(putBody.message, COMPLETED_TASK_IMMUTABLE_MESSAGE);
    assert.equal(
      COMPLETED_TASK_IMMUTABLE_MESSAGE,
      'Tugas yang sudah selesai bersifat final dan tidak dapat diubah.'
    );

    // Attempt PATCH modifying startHourDisplay
    const patchRes = await patchTaskById(
      new Request(`http://localhost:3000/api/tasks/${completedTaskId}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ startHourDisplay: '16:30' }),
      }),
      { params: Promise.resolve({ id: completedTaskId }) }
    );
    assert.equal(patchRes.status, 403);

    // Attempt combined reopen + field mutation must ALSO be blocked
    const sneakyReopenEditRes = await putTaskById(
      new Request(`http://localhost:3000/api/tasks/${completedTaskId}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          status: 'TODO',
          title: 'Sneaky Title Overwrite',
        }),
      }),
      { params: Promise.resolve({ id: completedTaskId }) }
    );
    assert.equal(sneakyReopenEditRes.status, 403);

    // Stored record in DB remains 100% untouched
    const savedRecord = getTasksFromLocalDb(userId).find((t) => t.id === completedTaskId);
    assert.ok(savedRecord);
    assert.equal(savedRecord.title, 'Deep Architecture Review');
    assert.equal(savedRecord.durationMinutes, 45);
    assert.equal(savedRecord.startHourDisplay, '09:00');
    assert.equal(savedRecord.dateDisplay, '2026-12-15');
    assert.equal(savedRecord.status, 'COMPLETED');
  });

  it('2. POST /api/schedule/rebalance blocks shifting COMPLETED tasks and skips them in mixed batches', async () => {
    const userId = `usr_rebal_${Date.now()}`;
    seedTestUser(userId);
    const { token } = await createSession(userId);
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    const doneId = `task_rebal_done_${Date.now()}`;
    const todoId = `task_rebal_todo_${Date.now()}`;

    await postTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          id: doneId,
          title: 'Completed Morning Session',
          durationMinutes: 30,
          dateDisplay: '2026-12-15',
          startHourDisplay: '09:00',
          status: 'COMPLETED',
        }),
      })
    );
    await postTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          id: todoId,
          title: 'Active Afternoon Session',
          durationMinutes: 30,
          dateDisplay: '2026-12-15',
          startHourDisplay: '13:00',
          status: 'TODO',
        }),
      })
    );

    // Direct attempt to shift a single COMPLETED task returns HTTP 403
    const singleCompletedShiftRes = await postRebalance(
      new Request('http://localhost:3000/api/schedule/rebalance', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'quick_shift',
          taskId: doneId,
          startHourDisplay: '10:30',
          dateDisplay: '2026-12-15',
        }),
      })
    );
    assert.equal(singleCompletedShiftRes.status, 403);
    const singleErrBody = (await singleCompletedShiftRes.json()) as { message?: string };
    assert.equal(singleErrBody.message, COMPLETED_TASK_IMMUTABLE_MESSAGE);

    // Mixed batch shifts ONLY the active TODO task and leaves the COMPLETED task frozen
    const mixedBatchRes = await postRebalance(
      new Request('http://localhost:3000/api/schedule/rebalance', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'auto_schedule',
          updates: [
            { id: doneId, startHourDisplay: '11:00', dateDisplay: '2026-12-15' },
            { id: todoId, startHourDisplay: '14:15', dateDisplay: '2026-12-15' },
          ],
        }),
      })
    );
    assert.equal(mixedBatchRes.status, 200);
    const mixedBody = (await mixedBatchRes.json()) as { shiftedTasksCount: number };
    assert.equal(mixedBody.shiftedTasksCount, 1);

    const userTasks = getTasksFromLocalDb(userId);
    const storedDone = userTasks.find((t) => t.id === doneId);
    const storedTodo = userTasks.find((t) => t.id === todoId);
    assert.equal(storedDone?.startHourDisplay, '09:00');
    assert.equal(storedTodo?.startHourDisplay, '14:15');
  });

  it('3. Adaptive auto-scheduler excludes COMPLETED tasks while Insights analytics continues counting them accurately', () => {
    const sampleTasks: MobileTask[] = [
      {
        id: 'done-1',
        title: 'Finished Strategy Doc',
        durationMinutes: 60,
        plannedDurationMinutes: 60,
        actualDurationMinutes: 55,
        priority: 'top3',
        energyLevel: 'high',
        status: 'completed',
        categoryName: 'Strategic',
        categoryColor: '#2563EB',
        restMinutes: 10,
        dateDisplay: '2026-12-15',
        plannedDateDisplay: '2026-12-15',
        startHourDisplay: '09:00',
        plannedStartHourDisplay: '09:00',
        completedAt: '2026-12-15T09:55:00.000Z',
        focusType: 'High',
        needRestAfter: true,
      },
      {
        id: 'todo-1',
        title: 'Pending Code Review',
        durationMinutes: 45,
        priority: 'normal',
        energyLevel: 'medium',
        status: 'todo',
        categoryName: 'Execution',
        categoryColor: '#0D9488',
        restMinutes: 10,
        dateDisplay: '2026-12-15',
        startHourDisplay: '09:15',
        focusType: 'Medium',
        needRestAfter: true,
      },
    ];

    const scheduleResult = generateEnergyAlignedSchedule(sampleTasks, {
      rhythm: 'Steady Pacer',
      schedulingStyle: 'Structured',
      workHourStart: '09:00',
      workHourEnd: '17:00',
      quietHourStart: '22:00',
      quietHourEnd: '07:00',
      quietHourEnabled: true,
      defaultRestMinutes: 10,
      language: 'id',
    });

    // Completed task MUST NOT appear in auto-reschedule proposals
    assert.equal(
      scheduleResult.proposals.some((p) => p.taskId === 'done-1'),
      false,
      'Completed tasks must never be proposed for auto-rescheduling'
    );

    // Completed task MUST still count in Weekly Execution Insights
    const insights = computeWeeklyExecutionInsights(sampleTasks, { language: 'id' });
    assert.equal(insights.completedCount, 1);
    assert.equal(insights.totalScheduled, 2);
    assert.equal(insights.completionRate, 50);
  });

  it('4. Store, Modals, and Timeline enforce read-only lock, non-draggable/non-resizable cards, and calm Teal "Selesai • Arsip Final" badge without red warning colors', () => {
    const storeSrc = readWebRel('../src/state/focient-store.tsx');
    const querySrc = readWebRel('../src/hooks/useTasksQuery.ts');
    const detailModalSrc = readWebRel('../src/screens/tasks/TaskDetailModal.tsx');
    const detailPageSrc = readWebRel('../src/app/(app)/tasks/[id]/page.tsx');
    const addModalSrc = readWebRel('../src/screens/tasks/AddTaskModal.tsx');
    const taskCardSrc = readWebRel('../src/components/organism/TaskCard.tsx');
    const todayPlanSrc = readWebRel('../src/screens/plan/TodayPlanScreen.tsx');
    const dashboardSrc = readWebRel('../src/screens/dashboard/DashboardScreen.tsx');
    const taskListSrc = readWebRel('../src/screens/tasks/TaskListScreen.tsx');

    // Store & Query guards
    assert.ok(
      storeSrc.includes("existingBeforeUpdate?.status === 'completed' || updated.status === 'completed'")
    );
    assert.ok(
      storeSrc.includes('Tugas yang sudah selesai bersifat final dan tidak dapat diubah.')
    );
    assert.ok(querySrc.includes("existing?.status === 'COMPLETED'"));

    // Modals: disabled fieldset, hidden Save Changes when completed, calm Teal "Selesai • Arsip Final" badge
    for (const [name, src] of [
      ['TaskDetailModal', detailModalSrc],
      ['TaskDetailPage', detailPageSrc],
      ['AddTaskModal', addModalSrc],
    ] as const) {
      assert.ok(src.includes('Selesai • Arsip Final'), `${name} must render "Selesai • Arsip Final" badge`);
      assert.ok(src.includes('<fieldset disabled={'), `${name} must disable all form inputs when completed`);
      assert.ok(
        src.includes('bg-teal-50 text-teal-700 border border-teal-200'),
        `${name} must style the final archive badge with calm Teal tokens (zero red warning)`
      );
    }

    // Timeline & TaskCard: drag-and-drop and resize disabled on COMPLETED blocks
    assert.ok(taskCardSrc.includes('const canDragCard = draggable && !isImmutableCompleted;'));
    assert.ok(taskCardSrc.includes('Selesai • Arsip Final'));
    assert.ok(todayPlanSrc.includes('draggable={false}') && todayPlanSrc.includes('resize-none'));
    assert.ok(dashboardSrc.includes('draggable={false}') && dashboardSrc.includes('resize-none'));
    assert.ok(taskListSrc.includes('draggable={false}') && taskListSrc.includes('resize-none'));
  });
});
