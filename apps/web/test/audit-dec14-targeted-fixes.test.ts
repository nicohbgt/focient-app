import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  calculateQuietHoursDuration,
  isTaskOnDate,
  isTimeOverlappingQuietHours,
} from '../src/lib/date-utils.ts';
import {
  findOptimalScheduleSlot,
  generateEnergyAlignedSchedule,
  resolveEffectiveQuietHours,
  suggestOptimalSlotForTask,
} from '../src/lib/energy-scheduler.ts';
import {
  ON_PLAN_DURATION_TOLERANCE_MINUTES,
  ON_PLAN_START_TOLERANCE_MINUTES,
  evaluateTaskExecution,
} from '../src/lib/execution-analytics.ts';
import type { MobileTask } from '../src/state/focient-types.ts';

function readWebRel(relPath: string): string {
  return fs.readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), 'utf8');
}

function makeSampleTask(overrides: Partial<MobileTask> = {}): MobileTask {
  return {
    id: 'task-sample-1',
    title: 'Write Product Spec',
    durationMinutes: 60,
    priority: 'normal',
    energyLevel: 'medium',
    status: 'todo',
    categoryName: 'Focus',
    categoryColor: '#2563EB',
    restMinutes: 10,
    dateDisplay: '2026-12-14',
    startHourDisplay: '09:00',
    focusType: 'Medium',
    ...overrides,
  };
}

describe('Dec 14 Targeted Audit Refactoring Suite (6 Core Fixes)', () => {
  it('1. Notification system stops workload/CRUD spam, persists dedupe across reloads, renders prominent mobile bell, and ensures visible push fallback', () => {
    const storeSrc = readWebRel('../src/state/focient-store.tsx');
    const shellSrc = readWebRel('../src/screens/components/MainAppShell.tsx');
    const pwaSrc = readWebRel('../src/lib/pwa-notifications.ts');
    const swSrc = readWebRel('../public/sw.js');
    const notifSectionSrc = readWebRel('../src/screens/settings/sections/NotificationsSection.tsx');

    // Background interval must persist fired keys in localStorage and never auto-fire workload spam
    assert.ok(
      storeSrc.includes('focient_fired_reminders_'),
      'Reminder scheduler must persist fired reminder keys in localStorage across page reloads'
    );
    const intervalMatch = storeSrc.match(/const markReminderFired[\s\S]*?\}, 30000\);/);
    assert.ok(intervalMatch, '30s reminder scheduler interval must exist');
    assert.equal(
      intervalMatch[0].includes('triggerWorkloadAlert'),
      false,
      'Background scheduler must never spam automatic high/low workload notifications'
    );
    assert.equal(
      intervalMatch[0].includes('triggerScheduleRecommendation'),
      false,
      'Background scheduler must never spam automatic daily schedule recommendation notifications'
    );
    assert.equal(
      intervalMatch[0].includes('triggerTaskLeadReminder'),
      false,
      'Background scheduler must not spam 6h/3h/1h multi-lead notifications per task'
    );

    // addTask and toggleTaskComplete must use clean Toasts without flooding unread notification center
    const addTaskMatch = storeSrc.match(/const addTask = useCallback\([\s\S]*?\n  \);/);
    assert.ok(addTaskMatch, 'addTask must exist');
    assert.equal(
      addTaskMatch[0].includes('addAppNotification'),
      false,
      'addTask must not push redundant unread bell notifications on top of immediate toast feedback'
    );

    // Mobile sticky header has prominent 40x40 bell icon button
    assert.ok(
      shellSrc.includes('<BellIcon size={20} />') && shellSrc.includes('w-10 h-10 rounded-xl'),
      'Mobile sticky top header must display a clear 40x40 notification bell icon button'
    );

    // PWA push notification checks active service worker, uses manifest-precached 192x192 icon, and falls back to native Notification
    assert.ok(
      pwaSrc.includes('swRegistration?.active') && pwaSrc.includes('/icons/icon-192x192.png'),
      'showPwaNotification must verify swRegistration.active, use /icons/icon-192x192.png, and fall back to Notification constructor'
    );
    assert.ok(
      swSrc.includes('renotify: true') && swSrc.includes('/icons/icon-192x192.png'),
      'Service worker must use precached 192x192 icon and renotify: true for visible mobile/desktop banners'
    );
    assert.ok(
      notifSectionSrc.includes('onRequestPushPermission') && notifSectionSrc.includes('onSendTestPush'),
      'NotificationsSection in Settings must expose device push enablement and test trigger'
    );
  });

  it('2. Auto-scheduling never proposes 00:00 inside Quiet Hours even when quietHourStart/End are empty or midnight-bounded', () => {
    // Unset / empty strings or 00:00/00:00 placeholder with quietHourEnabled=true must enforce 22:00 - 07:00
    const effFromEmpty = resolveEffectiveQuietHours({
      quietHourStart: '',
      quietHourEnd: '',
      quietHourEnabled: true,
    });
    assert.deepEqual(effFromEmpty, { enabled: true, start: '22:00', end: '07:00' });

    const effFromPlaceholder = resolveEffectiveQuietHours({
      quietHourStart: '00:00',
      quietHourEnd: '00:00',
      quietHourEnabled: true,
    });
    assert.deepEqual(effFromPlaceholder, { enabled: true, start: '22:00', end: '07:00' });

    // Midnight-bounded custom windows (00:00 - 06:00 and 22:00 - 07:00) strictly block 00:00 in overlap detection
    assert.equal(calculateQuietHoursDuration('22:00', '07:00'), '9');
    assert.equal(isTimeOverlappingQuietHours('00:00', 30, '00:00', '06:00', true), true);
    assert.equal(isTimeOverlappingQuietHours('00:00', 30, '22:00', '07:00', true), true);

    // Outside-active-hours task with empty quietHourStart/End + quietHourEnabled: true MUST NOT get 00:00
    const scheduleWithEmptyQuiet = generateEnergyAlignedSchedule(
      [
        makeSampleTask({
          id: 'outside-1',
          title: 'Evening Reading',
          categoryName: 'Personal',
          startHourDisplay: '10:00', // misplaced inside active hours
          durationMinutes: 60,
        }),
      ],
      {
        rhythm: 'Steady Pacer',
        schedulingStyle: 'Structured',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        quietHourStart: '',
        quietHourEnd: '',
        quietHourEnabled: true,
        categoryWindows: { personal: 'outside_active_hours' },
      }
    );
    assert.notEqual(
      scheduleWithEmptyQuiet.proposals[0].proposedStart,
      '00:00',
      'Auto-scheduler must never propose 00:00 when quietHourEnabled is true'
    );
    assert.equal(
      isTimeOverlappingQuietHours(
        scheduleWithEmptyQuiet.proposals[0].proposedStart,
        60,
        '22:00',
        '07:00',
        true
      ),
      false,
      `Proposed slot ${scheduleWithEmptyQuiet.proposals[0].proposedStart} must stay outside 22:00 - 07:00 Quiet Hours`
    );

    // Explicit 00:00 - 06:00 Quiet Hours also blocks 00:00 across both findOptimalScheduleSlot & suggestOptimalSlotForTask
    const slotRec = findOptimalScheduleSlot(
      { durationMinutes: 45, focusType: 'Medium', scheduleWindow: 'outside_active_hours' },
      () => [],
      '2026-12-15',
      {
        rhythm: 'Early Bird',
        workHourStart: '08:00',
        workHourEnd: '17:00',
        quietHourStart: '00:00',
        quietHourEnd: '06:00',
        quietHourEnabled: true,
      }
    );
    assert.equal(slotRec.found, true);
    assert.notEqual(slotRec.startTime, '00:00');
    assert.equal(slotRec.startTime, '06:00');

    const singleSlot = suggestOptimalSlotForTask(
      { durationMinutes: 45, focusType: 'Medium', scheduleWindow: 'outside_active_hours' },
      [],
      {
        rhythm: 'Steady Pacer',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        quietHourStart: '',
        quietHourEnd: '',
        quietHourEnabled: true,
      }
    );
    assert.notEqual(singleSlot, '00:00');

    // Even when Quiet Hours are explicitly disabled, outside_active_hours prefers post-work 17:00 over 00:00 midnight
    const slotQuietDisabled = suggestOptimalSlotForTask(
      { durationMinutes: 45, focusType: 'Medium', scheduleWindow: 'outside_active_hours' },
      [],
      {
        rhythm: 'Steady Pacer',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        quietHourStart: '',
        quietHourEnd: '',
        quietHourEnabled: false,
      }
    );
    assert.equal(slotQuietDisabled, '17:00');
  });

  it('3. Completion evaluation applies realistic +15m duration and +/-15m start-time tolerance for On-Plan adherence', () => {
    assert.equal(ON_PLAN_START_TOLERANCE_MINUTES, 15);
    assert.equal(ON_PLAN_DURATION_TOLERANCE_MINUTES, 15);

    // 1 minute late on duration AND 5 minutes shifted on start time MUST still be on_time & onPlan!
    const oneMinuteOver = evaluateTaskExecution(
      makeSampleTask({
        status: 'completed',
        plannedDateDisplay: '2026-12-14',
        dateDisplay: '2026-12-14',
        plannedStartHourDisplay: '09:00',
        startHourDisplay: '09:05',
        plannedDurationMinutes: 30,
        durationMinutes: 30,
        actualDurationMinutes: 31, // +1m over
        rescheduleCount: 1,
      })
    );
    assert.equal(oneMinuteOver.outcome, 'on_time');
    assert.equal(oneMinuteOver.delayMinutes, 0);
    assert.equal(oneMinuteOver.wasRescheduled, false);
    assert.equal(oneMinuteOver.onPlan, true);

    // +15m duration and +15m start nudge on the same day is STILL within grace tolerance
    const fifteenMinutesGrace = evaluateTaskExecution(
      makeSampleTask({
        status: 'completed',
        plannedDateDisplay: '2026-12-14',
        dateDisplay: '2026-12-14',
        plannedStartHourDisplay: '10:00',
        startHourDisplay: '10:15',
        plannedDurationMinutes: 45,
        durationMinutes: 45,
        actualDurationMinutes: 60, // +15m
        rescheduleCount: 1,
      })
    );
    assert.equal(fifteenMinutesGrace.outcome, 'on_time');
    assert.equal(fifteenMinutesGrace.onPlan, true);

    // Same-day checkbox completion later in the afternoon without duration overrun counts as On Plan
    const afternoonCheckoff = evaluateTaskExecution(
      makeSampleTask({
        status: 'completed',
        plannedDateDisplay: '2026-12-14',
        dateDisplay: '2026-12-14',
        plannedStartHourDisplay: '09:00',
        startHourDisplay: '09:00',
        plannedDurationMinutes: 30,
        durationMinutes: 30,
        completedAt: '2026-12-14T15:30:00.000Z',
      })
    );
    assert.equal(afternoonCheckoff.outcome, 'on_time');
    assert.equal(afternoonCheckoff.onPlan, true);

    // UI explains the +15m / +/-15m On-Plan tolerance without punitive "Terlambat" badges
    const insightsSrc = readWebRel('../src/screens/insights/InsightsScreen.tsx');
    const detailModalSrc = readWebRel('../src/screens/tasks/TaskDetailModal.tsx');
    assert.ok(insightsSrc.includes('±15 menit') && insightsSrc.includes('+15m'));
    assert.ok(detailModalSrc.includes('±15 menit') && detailModalSrc.includes('+15m'));
    assert.equal(insightsSrc.includes('Selesai Terlambat'), false);
    assert.equal(detailModalSrc.includes('Terlambat +'), false);
  });

  it('4. Language switching is strictly confined to Settings (absent from main feature headers)', () => {
    const shellSrc = readWebRel('../src/screens/components/MainAppShell.tsx');
    const navBarSrc = readWebRel('../src/components/organism/NavBar.tsx');
    const accountLangSrc = readWebRel('../src/screens/settings/sections/AccountLanguageSection.tsx');

    assert.equal(shellSrc.includes('setLanguage'), false, 'MainAppShell header must not expose language toggle');
    assert.equal(navBarSrc.includes('LanguageSwitcher'), false, 'TopNavBar must not render header LanguageSwitcher');
    assert.ok(
      accountLangSrc.includes("setLanguage('id')") && accountLangSrc.includes("setLanguage('en')"),
      'Settings -> Account & Language must remain the canonical place to switch language'
    );
  });

  it('5. Login and Register pages do not render a Back button pointing to the landing page', () => {
    const loginSrc = readWebRel('../src/screens/auth/LoginScreen.tsx');
    const registerSrc = readWebRel('../src/screens/auth/RegisterScreen.tsx');

    assert.equal(loginSrc.includes('href="/"'), false, 'LoginScreen must not include a Back link to landing page "/"');
    assert.equal(loginSrc.includes('ArrowLeftIcon'), false, 'LoginScreen must not render a top Back arrow');
    assert.equal(registerSrc.includes('href="/"'), false, 'RegisterScreen must not include a Back link to landing page "/"');
    assert.equal(registerSrc.includes('ArrowLeftIcon'), false, 'RegisterScreen must not render a top Back arrow');
  });

  it('6. Recurring task single-day deletion skips only the targeted calendar date while keeping all other occurrences intact', () => {
    const baseToday = new Date(2026, 11, 14); // Mon Dec 14, 2026
    const tueDec15 = new Date(2026, 11, 15); // Tue Dec 15, 2026 (skipped!)
    const wedDec16 = new Date(2026, 11, 16); // Wed Dec 16, 2026

    const recurringDaily = {
      isRecurring: true,
      recurrencePattern: 'daily' as const,
      recurrenceExcludedDates: ['2026-12-15'],
    };

    assert.equal(isTaskOnDate('2026-12-14', baseToday, recurringDaily, baseToday), true);
    assert.equal(
      isTaskOnDate('2026-12-14', tueDec15, recurringDaily, baseToday),
      false,
      'Excluded single date 2026-12-15 must not appear'
    );
    assert.equal(
      isTaskOnDate('2026-12-14', wedDec16, recurringDaily, baseToday),
      true,
      'Subsequent recurring dates must remain active'
    );

    // JSON-serialized string from DB column also works identically
    const recurringFromDb = {
      isRecurring: true,
      recurrencePattern: 'daily' as const,
      recurrenceExcludedDates: JSON.stringify(['2026-12-15']),
    };
    assert.equal(isTaskOnDate('2026-12-14', tueDec15, recurringFromDb, baseToday), false);
    assert.equal(isTaskOnDate('2026-12-14', wedDec16, recurringFromDb, baseToday), true);

    // UI exposes single-day vs full-series choices across TaskDetailModal, AddTaskModal, and TaskDetailPage
    const detailModalSrc = readWebRel('../src/screens/tasks/TaskDetailModal.tsx');
    const addModalSrc = readWebRel('../src/screens/tasks/AddTaskModal.tsx');
    const detailPageSrc = readWebRel('../src/app/(app)/tasks/[id]/page.tsx');

    assert.ok(detailModalSrc.includes('skipRecurringTaskOnDate') && detailModalSrc.includes('Hapus untuk Hari Ini Saja'));
    assert.ok(addModalSrc.includes('skipRecurringTaskOnDate') && addModalSrc.includes('Hapus untuk Hari Ini Saja'));
    assert.ok(detailPageSrc.includes('skipRecurringTaskOnDate') && detailPageSrc.includes('Hapus untuk Hari Ini Saja'));
  });
});
