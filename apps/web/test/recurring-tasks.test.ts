import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDateToLocalISO,
  healLegacyRecurringTaskState,
  isTaskCompletedOnDate,
  isTaskOnDate,
  parseRecurrenceDateMarkers,
  projectTaskForDate,
  serializeRecurrenceDateMarkers,
} from '../src/lib/date-utils.ts';
import { findScheduleConflictUsingRecurrence } from '../src/lib/task-form-utils.ts';
import type { RecurringTaskStatusShape } from '../src/lib/date-utils.ts';
import {
  detachRecurringOccurrenceForCompletion,
  forkRecurringTaskOnEdit,
  materializeLegacyCompletedOccurrences,
} from '../src/lib/recurring-task-lifecycle.ts';
import type { MobileTask } from '../src/state/focient-types.ts';
import fs from 'node:fs';
import path from 'node:path';

describe('FoCient Recurring & Repetitive Task Feature Suite', () => {
  it('1. Daily recurrence occurs on every calendar date from today onwards and excludes past dates', () => {
    const today = new Date(2026, 10, 13); // Friday Nov 13, 2026 (Today)
    const tomorrow = new Date(2026, 10, 14); // Saturday Nov 14, 2026
    const nextSunday = new Date(2026, 10, 15); // Sunday Nov 15, 2026
    const yesterday = new Date(2026, 10, 12); // Thursday Nov 12, 2026 (Past)

    const dailyTask = {
      isRecurring: true,
      recurrencePattern: 'daily' as const,
    };

    assert.equal(isTaskOnDate('2026-11-13', today, dailyTask, today), true);
    assert.equal(isTaskOnDate('2026-11-13', tomorrow, dailyTask, today), true);
    assert.equal(isTaskOnDate('2026-11-13', nextSunday, dailyTask, today), true);
    // Past dates prior to today must NEVER show recurring tasks
    assert.equal(isTaskOnDate('2026-11-13', yesterday, dailyTask, today), false);
  });

  it('2. Weekdays recurrence occurs Monday to Friday and excludes weekends and past dates', () => {
    const fridayToday = new Date(2026, 10, 13); // Friday (Today)
    const saturday = new Date(2026, 10, 14); // Saturday
    const sunday = new Date(2026, 10, 15); // Sunday
    const nextMonday = new Date(2026, 10, 16); // Monday
    const pastWednesday = new Date(2026, 10, 11); // Past Wednesday

    const weekdaysTask = {
      isRecurring: true,
      recurrencePattern: 'weekdays' as const,
    };

    assert.equal(isTaskOnDate('2026-11-13', fridayToday, weekdaysTask, fridayToday), true);
    assert.equal(isTaskOnDate('2026-11-13', saturday, weekdaysTask, fridayToday), false);
    assert.equal(isTaskOnDate('2026-11-13', sunday, weekdaysTask, fridayToday), false);
    assert.equal(isTaskOnDate('2026-11-13', nextMonday, weekdaysTask, fridayToday), true);
    // Past weekdays must not show recurring schedule
    assert.equal(isTaskOnDate('2026-11-13', pastWednesday, weekdaysTask, fridayToday), false);
  });

  it('3. Weekly recurrence occurs on the same day of week', () => {
    const fridayToday = new Date(2026, 10, 13); // Friday Nov 13
    const nextFriday = new Date(2026, 10, 20); // Friday
    const nextSaturday = new Date(2026, 10, 21); // Saturday
    const pastFriday = new Date(2026, 10, 6); // Past Friday

    const weeklyTask = {
      isRecurring: true,
      recurrencePattern: 'weekly' as const,
    };

    assert.equal(isTaskOnDate('2026-11-13', fridayToday, weeklyTask, fridayToday), true);
    assert.equal(isTaskOnDate('2026-11-13', nextFriday, weeklyTask, fridayToday), true);
    assert.equal(isTaskOnDate('2026-11-13', nextSaturday, weeklyTask, fridayToday), false);
    assert.equal(isTaskOnDate('2026-11-13', pastFriday, weeklyTask, fridayToday), false);
  });

  it('4. Custom recurrence occurs only on specified days of week from today onwards', () => {
    const referenceToday = new Date(2026, 10, 13);
    // Custom: Tue (2) and Thu (4)
    const customTask = {
      isRecurring: true,
      recurrencePattern: 'custom' as const,
      recurrenceDays: [2, 4],
    };

    const nextTuesday = new Date(2026, 10, 17);
    const nextWednesday = new Date(2026, 10, 18);
    const nextThursday = new Date(2026, 10, 19);
    const nextFriday = new Date(2026, 10, 20);
    const pastThursday = new Date(2026, 10, 12);

    assert.equal(isTaskOnDate('2026-11-13', nextTuesday, customTask, referenceToday), true);
    assert.equal(isTaskOnDate('2026-11-13', nextWednesday, customTask, referenceToday), false);
    assert.equal(isTaskOnDate('2026-11-13', nextThursday, customTask, referenceToday), true);
    assert.equal(isTaskOnDate('2026-11-13', nextFriday, customTask, referenceToday), false);
    assert.equal(isTaskOnDate('2026-11-13', pastThursday, customTask, referenceToday), false);
  });

  it('5. Non-recurring tasks follow exact date parsing', () => {
    const today = new Date(2026, 10, 13);
    const tomorrow = new Date(2026, 10, 14);

    const regularTask = {
      isRecurring: false,
    };

    assert.equal(isTaskOnDate('2026-11-13', today, regularTask), true);
    assert.equal(isTaskOnDate('2026-11-13', tomorrow, regularTask), false);
  });

  it('6. Empathetic and cognitive-load reducing copywriting compliance', () => {
    const punitiveForbiddenWords = [
      'terlambat', 'gagal', 'hukuman', 'sanksi', 'overdue', 'failed', 'lazy', 'punish',
      'telat', 'buruk', 'malas', 'denda'
    ];

    const recurringCopywriting = [
      'Tugas Berulang (Repetitif)',
      'Recurring Task (Repetitive)',
      'Otomatis diulang agar tidak perlu input berulang kali, meringankan beban kognitif',
      'Automatically repeats without manual re-entry to reduce cognitive fatigue',
      'Frekuensi Pengulangan',
      'Repetition Frequency',
      'Setiap Hari',
      'Hari Kerja (Sen-Jum)',
      'Setiap Minggu',
      'Pilih Hari',
      'Jadwal Repetitif',
      'Repetitive Schedule',
    ];

    recurringCopywriting.forEach((phrase) => {
      const lower = phrase.toLowerCase();
      punitiveForbiddenWords.forEach((forbidden) => {
        assert.ok(
          !lower.includes(forbidden),
          `Phrase "${phrase}" contains forbidden punitive word: "${forbidden}"`
        );
      });
    });
  });

  it('7. Per-date completion independence: completing today leaves tomorrow pending with distinct state references', () => {
    const today = new Date(2026, 11, 14); // 2026-12-14
    const tomorrow = new Date(2026, 11, 15); // 2026-12-15
    const dayAfter = new Date(2026, 11, 16); // 2026-12-16
    const todayISO = formatDateToLocalISO(today);

    const masterRecurringTask = {
      id: 'rec-1',
      title: 'Daily Standup',
      status: 'todo' as const,
      dateDisplay: todayISO,
      startHourDisplay: '09:00',
      durationMinutes: 30,
      isRecurring: true,
      recurrencePattern: 'daily' as const,
      recurrenceCompletedDates: [todayISO],
      completedAt: '2026-12-14T09:28:00.000Z',
      actualDurationMinutes: 28,
    };

    assert.equal(isTaskCompletedOnDate(masterRecurringTask, today), true);
    assert.equal(isTaskCompletedOnDate(masterRecurringTask, tomorrow), false);
    assert.equal(isTaskCompletedOnDate(masterRecurringTask, dayAfter), false);

    const todayOccurrence = projectTaskForDate(masterRecurringTask, today);
    const tomorrowOccurrence = projectTaskForDate(masterRecurringTask, tomorrow);

    assert.notEqual(todayOccurrence, tomorrowOccurrence);
    assert.notEqual(tomorrowOccurrence, masterRecurringTask);

    assert.equal(todayOccurrence.status, 'completed');
    assert.equal(todayOccurrence.dateDisplay, '2026-12-14');
    assert.equal(todayOccurrence.completedAt, '2026-12-14T09:28:00.000Z');
    assert.equal(todayOccurrence.actualDurationMinutes, 28);

    assert.equal(tomorrowOccurrence.status, 'todo');
    assert.equal(tomorrowOccurrence.dateDisplay, '2026-12-15');
    assert.equal(tomorrowOccurrence.completedAt, undefined);
    assert.equal(tomorrowOccurrence.actualDurationMinutes, undefined);
  });

  it('8. Marker serialization keeps done:YYYY-MM-DD visible on calendar while skipped dates remain hidden', () => {
    const today = new Date(2026, 11, 14);
    const tomorrow = new Date(2026, 11, 15);
    const skippedDay = new Date(2026, 11, 16);

    const serialized = serializeRecurrenceDateMarkers(['2026-12-16'], ['2026-12-14']);
    assert.ok(serialized);

    const parsed = parseRecurrenceDateMarkers(serialized);
    assert.deepEqual(parsed.excludedDates, ['2026-12-16']);
    assert.deepEqual(parsed.completedDates, ['2026-12-14']);

    // Even when combined markers array is passed directly as recurrenceExcludedDates,
    // completed date remains visible on that date while skipped date is hidden.
    const rawDbRecurrenceMeta = {
      isRecurring: true,
      recurrencePattern: 'daily' as const,
      recurrenceExcludedDates: serialized,
    };

    assert.equal(isTaskOnDate('2026-12-14', today, rawDbRecurrenceMeta, today), true);
    assert.equal(isTaskOnDate('2026-12-14', tomorrow, rawDbRecurrenceMeta, today), true);
    assert.equal(isTaskOnDate('2026-12-14', skippedDay, rawDbRecurrenceMeta, today), false);
  });

  it('9. Legacy completed master recurring tasks auto-heal to per-date completion so future days stay pending', () => {
    const legacyTask: RecurringTaskStatusShape = {
      status: 'completed',
      dateDisplay: '2026-12-14',
      isRecurring: true,
      completedAt: '2026-12-14T10:00:00.000Z',
    };
    const healed = healLegacyRecurringTaskState(legacyTask);

    assert.equal(healed.status, 'todo');
    assert.deepEqual(healed.recurrenceCompletedDates, ['2026-12-14']);
    assert.equal(isTaskCompletedOnDate(healed, '2026-12-14'), true);
    assert.equal(isTaskCompletedOnDate(healed, '2026-12-15'), false);
  });

  it('10. Schedule conflict detection frees completed today occurrence while protecting uncompleted tomorrow slot', () => {
    const todayISO = formatDateToLocalISO(new Date());
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowISO = formatDateToLocalISO(tomorrowDate);

    const recurringTasks = [
      {
        id: 'rec-standup',
        title: 'Daily Standup',
        status: 'todo' as const,
        priority: 'normal' as const,
        energyLevel: 'medium' as const,
        categoryName: 'Work',
        categoryColor: '#2563EB',
        dateDisplay: todayISO,
        startHourDisplay: '09:00',
        durationMinutes: 30,
        restMinutes: 10,
        focusType: 'Medium' as const,
        needRestAfter: true,
        isRecurring: true,
        recurrencePattern: 'daily' as const,
        recurrenceCompletedDates: [todayISO],
      },
    ];

    // Completed today -> no conflict today at 09:00
    const conflictToday = findScheduleConflictUsingRecurrence(recurringTasks, {
      dateDisplay: todayISO,
      startHourDisplay: '09:00',
      durationMinutes: 30,
    });
    assert.equal(conflictToday, undefined);

    // Pending tomorrow -> conflict still detected tomorrow at 09:00
    const conflictTomorrow = findScheduleConflictUsingRecurrence(recurringTasks, {
      dateDisplay: tomorrowISO,
      startHourDisplay: '09:00',
      durationMinutes: 30,
    });
    assert.equal(conflictTomorrow?.id, 'rec-standup');
  });

  it('11. Detached Completion Isolation (Monday vs Tuesday): completing Monday detaches a COMPLETED snapshot and leaves Tuesday+ TODO', () => {
    const mon = new Date(2026, 11, 14); // Monday 2026-12-14
    const tue = new Date(2026, 11, 15); // Tuesday 2026-12-15
    const wed = new Date(2026, 11, 16); // Wednesday 2026-12-16

    const baseSeries: MobileTask = {
      id: 'series_daily_1',
      title: 'Daily Standup',
      durationMinutes: 30,
      priority: 'normal',
      energyLevel: 'medium',
      status: 'todo',
      categoryName: 'Communication',
      categoryColor: '#0284C7',
      restMinutes: 10,
      dateDisplay: '2026-12-14',
      startHourDisplay: '09:00',
      focusType: 'Medium',
      needRestAfter: true,
      isRecurring: true,
      recurrencePattern: 'daily',
    };

    const { detachedCompletedTask, updatedSeriesTask } = detachRecurringOccurrenceForCompletion(
      baseSeries,
      {
        occurrenceDateISO: '2026-12-14',
        completedAtIso: '2026-12-14T09:30:00.000Z',
        actualDurationMinutes: 29,
      }
    );

    const allTasks = [detachedCompletedTask, updatedSeriesTask];

    // Monday has distinct task ID, status COMPLETED, and NO duplicate from updatedSeriesTask
    assert.notEqual(detachedCompletedTask.id, updatedSeriesTask.id);
    assert.equal(detachedCompletedTask.isRecurring, false);
    assert.equal(detachedCompletedTask.status, 'completed');
    assert.equal(detachedCompletedTask.completedAt, '2026-12-14T09:30:00.000Z');
    assert.equal(updatedSeriesTask.status, 'todo');
    assert.equal(updatedSeriesTask.completedAt, undefined);

    const mondayRendered = allTasks
      .filter((t) => isTaskOnDate(t.dateDisplay, mon, t, mon))
      .map((t) => projectTaskForDate(t, mon));
    assert.equal(mondayRendered.length, 1);
    assert.equal(mondayRendered[0].id, detachedCompletedTask.id);
    assert.equal(mondayRendered[0].status, 'completed');

    const tuesdayRendered = allTasks
      .filter((t) => isTaskOnDate(t.dateDisplay, tue, t, mon))
      .map((t) => projectTaskForDate(t, tue));
    assert.equal(tuesdayRendered.length, 1);
    assert.equal(tuesdayRendered[0].id, updatedSeriesTask.id);
    assert.equal(tuesdayRendered[0].status, 'todo');
    assert.equal(tuesdayRendered[0].completedAt, undefined);

    const wednesdayRendered = allTasks
      .filter((t) => isTaskOnDate(t.dateDisplay, wed, t, mon))
      .map((t) => projectTaskForDate(t, wed));
    assert.equal(wednesdayRendered.length, 1);
    assert.equal(wednesdayRendered[0].status, 'todo');
  });

  it('12. Edit Isolation ("this_occurrence"): editing Tuesday forks Tuesday only while Monday COMPLETED and Wednesday+ stay untouched', () => {
    const mon = new Date(2026, 11, 14);
    const tue = new Date(2026, 11, 15);
    const wed = new Date(2026, 11, 16);

    const baseSeries: MobileTask = {
      id: 'series_daily_2',
      title: 'Daily Standup',
      durationMinutes: 30,
      priority: 'normal',
      energyLevel: 'medium',
      status: 'todo',
      categoryName: 'Communication',
      categoryColor: '#0284C7',
      restMinutes: 10,
      dateDisplay: '2026-12-14',
      startHourDisplay: '09:00',
      focusType: 'Medium',
      needRestAfter: true,
      isRecurring: true,
      recurrencePattern: 'daily',
    };

    // 1. Monday completed
    const { detachedCompletedTask: mondayCompleted, updatedSeriesTask: seriesAfterMon } =
      detachRecurringOccurrenceForCompletion(baseSeries, {
        occurrenceDateISO: '2026-12-14',
        completedAtIso: '2026-12-14T09:28:00.000Z',
        actualDurationMinutes: 28,
      });

    // 2. On Tuesday, user edits title, duration, start hour, and category with scope 'this_occurrence'
    const forkResult = forkRecurringTaskOnEdit(
      seriesAfterMon,
      {
        ...seriesAfterMon,
        title: 'Architecture Review',
        durationMinutes: 60,
        startHourDisplay: '10:30',
        categoryName: 'Strategic',
        categoryColor: '#2563EB',
        dateDisplay: '2026-12-15',
      },
      {
        scope: 'this_occurrence',
        occurrenceDateISO: '2026-12-15',
        todayISO: '2026-12-15',
        existingTasks: [mondayCompleted, seriesAfterMon],
      }
    );

    const finalTasks = [
      ...forkResult.spawnedDetachedTasks,
      mondayCompleted,
      forkResult.updatedSeries,
    ];

    // Monday COMPLETED record is 100% unchanged
    const monTasks = finalTasks.filter((t) => isTaskOnDate(t.dateDisplay, mon, t, mon));
    assert.equal(monTasks.length, 1);
    assert.equal(monTasks[0].title, 'Daily Standup');
    assert.equal(monTasks[0].durationMinutes, 30);
    assert.equal(monTasks[0].startHourDisplay, '09:00');
    assert.equal(monTasks[0].status, 'completed');

    // Tuesday shows ONLY the forked edited task
    const tueTasks = finalTasks.filter((t) => isTaskOnDate(t.dateDisplay, tue, t, mon));
    assert.equal(tueTasks.length, 1);
    assert.equal(tueTasks[0].title, 'Architecture Review');
    assert.equal(tueTasks[0].durationMinutes, 60);
    assert.equal(tueTasks[0].startHourDisplay, '10:30');
    assert.equal(tueTasks[0].isRecurring, false);
    assert.equal(tueTasks[0].status, 'todo');

    // Wednesday continues with original recurring series untouched
    const wedTasks = finalTasks.filter((t) => isTaskOnDate(t.dateDisplay, wed, t, mon));
    assert.equal(wedTasks.length, 1);
    assert.equal(wedTasks[0].title, 'Daily Standup');
    assert.equal(wedTasks[0].durationMinutes, 30);
    assert.equal(wedTasks[0].startHourDisplay, '09:00');
    assert.equal(wedTasks[0].status, 'todo');
  });

  it('13. Edit Isolation ("this_and_future"): editing Wednesday updates Wednesday+ uncompleted tasks while preserving Monday COMPLETED, Tuesday uncompleted, and Thursday COMPLETED', () => {
    const mon = new Date(2026, 11, 14);
    const tue = new Date(2026, 11, 15);
    const wed = new Date(2026, 11, 16);
    const thu = new Date(2026, 11, 17);
    const fri = new Date(2026, 11, 18);

    const baseSeries: MobileTask = {
      id: 'series_daily_3',
      title: 'Morning Focus Block',
      durationMinutes: 45,
      priority: 'top3',
      energyLevel: 'high',
      status: 'todo',
      categoryName: 'Strategic',
      categoryColor: '#2563EB',
      restMinutes: 10,
      dateDisplay: '2026-12-14',
      startHourDisplay: '08:30',
      focusType: 'High',
      needRestAfter: true,
      isRecurring: true,
      recurrencePattern: 'daily',
    };

    // Monday (past) completed
    const step1 = detachRecurringOccurrenceForCompletion(baseSeries, {
      occurrenceDateISO: '2026-12-14',
      completedAtIso: '2026-12-14T09:15:00.000Z',
    });
    // Thursday (future) pre-completed
    const step2 = detachRecurringOccurrenceForCompletion(step1.updatedSeriesTask, {
      occurrenceDateISO: '2026-12-17',
      completedAtIso: '2026-12-17T09:15:00.000Z',
    });

    // User edits Wednesday (2026-12-16) with scope 'this_and_future'
    const forkResult = forkRecurringTaskOnEdit(
      step2.updatedSeriesTask,
      {
        ...step2.updatedSeriesTask,
        title: 'Afternoon Strategy Block',
        durationMinutes: 90,
        startHourDisplay: '14:00',
        dateDisplay: '2026-12-16',
      },
      {
        scope: 'this_and_future',
        occurrenceDateISO: '2026-12-16',
        todayISO: '2026-12-15',
        existingTasks: [
          step1.detachedCompletedTask,
          step2.detachedCompletedTask,
          step2.updatedSeriesTask,
        ],
      }
    );

    const finalTasks = [
      ...forkResult.spawnedDetachedTasks,
      step1.detachedCompletedTask,
      step2.detachedCompletedTask,
      forkResult.updatedSeries,
    ];

    // Monday (past COMPLETED): unchanged
    const monTasks = finalTasks.filter((t) => isTaskOnDate(t.dateDisplay, mon, t, mon));
    assert.equal(monTasks.length, 1);
    assert.equal(monTasks[0].title, 'Morning Focus Block');
    assert.equal(monTasks[0].durationMinutes, 45);
    assert.equal(monTasks[0].status, 'completed');

    // Tuesday (earlier uncompleted TODO before Wednesday): preserved with original details!
    const tueTasks = finalTasks.filter((t) => isTaskOnDate(t.dateDisplay, tue, t, mon));
    assert.equal(tueTasks.length, 1);
    assert.equal(tueTasks[0].title, 'Morning Focus Block');
    assert.equal(tueTasks[0].durationMinutes, 45);
    assert.equal(tueTasks[0].startHourDisplay, '08:30');
    assert.equal(tueTasks[0].status, 'todo');

    // Wednesday (edited date): updated
    const wedTasks = finalTasks.filter((t) => isTaskOnDate(t.dateDisplay, wed, t, mon));
    assert.equal(wedTasks.length, 1);
    assert.equal(wedTasks[0].title, 'Afternoon Strategy Block');
    assert.equal(wedTasks[0].durationMinutes, 90);
    assert.equal(wedTasks[0].startHourDisplay, '14:00');
    assert.equal(wedTasks[0].status, 'todo');

    // Thursday (already COMPLETED): protected from overwrite and no duplicate!
    const thuTasks = finalTasks.filter((t) => isTaskOnDate(t.dateDisplay, thu, t, mon));
    assert.equal(thuTasks.length, 1);
    assert.equal(thuTasks[0].title, 'Morning Focus Block');
    assert.equal(thuTasks[0].durationMinutes, 45);
    assert.equal(thuTasks[0].status, 'completed');

    // Friday (future uncompleted): updated
    const friTasks = finalTasks.filter((t) => isTaskOnDate(t.dateDisplay, fri, t, mon));
    assert.equal(friTasks.length, 1);
    assert.equal(friTasks[0].title, 'Afternoon Strategy Block');
    assert.equal(friTasks[0].durationMinutes, 90);
    assert.equal(friTasks[0].startHourDisplay, '14:00');
    assert.equal(friTasks[0].status, 'todo');
  });

  it('14. Legacy completed recurring tasks materialize idempotently and edit UI restricts scope to safe non-retroactive options', () => {
    const legacyList: MobileTask[] = [
      {
        id: 'legacy_rec_1',
        title: 'Legacy Review',
        durationMinutes: 25,
        priority: 'normal',
        energyLevel: 'medium',
        status: 'completed',
        categoryName: 'Work',
        categoryColor: '#2563EB',
        restMinutes: 10,
        dateDisplay: '2026-12-14',
        startHourDisplay: '11:00',
        focusType: 'Medium',
        needRestAfter: true,
        isRecurring: true,
        recurrencePattern: 'daily',
        completedAt: '2026-12-14T11:25:00.000Z',
      },
    ];

    const firstPass = materializeLegacyCompletedOccurrences(legacyList);
    assert.equal(firstPass.newlyDetachedTasks.length, 1);
    assert.equal(firstPass.normalizedTasks.length, 2);

    // Re-running on already materialized list spawns 0 duplicates
    const secondPass = materializeLegacyCompletedOccurrences(firstPass.normalizedTasks);
    assert.equal(secondPass.newlyDetachedTasks.length, 0);
    assert.equal(secondPass.normalizedTasks.length, 2);

    const detailModalPath = path.resolve(
      process.cwd(),
      'src/screens/tasks/TaskDetailModal.tsx'
    );
    const resolvedPath = fs.existsSync(detailModalPath)
      ? detailModalPath
      : path.resolve(process.cwd(), 'apps/web/src/screens/tasks/TaskDetailModal.tsx');
    const detailModalSrc = fs.readFileSync(resolvedPath, 'utf8');
    assert.ok(detailModalSrc.includes('Hanya tugas hari ini'));
    assert.ok(detailModalSrc.includes('Tugas ini dan jadwal mendatang (yang belum selesai)'));
  });
});
