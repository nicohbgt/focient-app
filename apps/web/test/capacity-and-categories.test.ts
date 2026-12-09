import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  calculateDailyCapacityMetrics,
  calculateFlexibleGapMinutes,
  getUnifiedCapacityVisuals,
} from '../src/lib/capacity-calculator.js';
import {
  buildOrderedTaskChains,
  findOptimalScheduleSlot,
  generateEnergyAlignedSchedule,
  getLocalizedRhythmLabel,
  suggestOptimalSlotForTask,
} from '../src/lib/energy-scheduler.js';
import {
  buildTaskListDayGuidance,
  computeWeeklyExecutionInsights,
  evaluateTaskExecution,
} from '../src/lib/execution-analytics.js';
import {
  computeTotalElapsedSeconds,
  formatElapsedClock,
  getElapsedMinutes,
} from '../src/components/organism/ActiveFocusBar.js';
import type { MobileTask, WorkspaceCategory } from '../src/state/focient-types.js';

const baseCategories: WorkspaceCategory[] = [
  { id: 'c1', name: 'Focus', colorHex: '#2563EB', focusType: 'High', scheduleWindow: 'active_hours', isDefault: true },
  { id: 'c2', name: 'Personal', colorHex: '#059669', focusType: 'Low', scheduleWindow: 'outside_active_hours', isDefault: true },
];

function makeTask(overrides: Partial<MobileTask>): MobileTask {
  return {
    id: 't-1',
    title: 'Sample Task',
    durationMinutes: 60,
    priority: 'normal',
    energyLevel: 'medium',
    status: 'todo',
    categoryName: 'Focus',
    categoryColor: '#2563EB',
    restMinutes: 10,
    dateDisplay: '2026-12-08',
    startHourDisplay: '10:00',
    focusType: 'High',
    ...overrides,
  };
}

describe('3-Zone Capacity Meter, Category Window Modes, and UX Writing Guard', () => {
  it('calculates flexible gap minutes cleanly between Active Hours and Quiet Hours', () => {
    // Active: 09:00-17:00 (480m), Quiet: 22:00-07:00 (540m) -> Flexible gap: 420m (7h)
    const gap = calculateFlexibleGapMinutes({
      workHourStart: '09:00',
      workHourEnd: '17:00',
      quietHourStart: '22:00',
      quietHourEnd: '07:00',
      quietHourEnabled: true,
    });
    assert.equal(gap, 420);
  });

  it('pushes capacity meter above 100% (overtime) when an Active-Hours category task runs outside Active Hours', () => {
    const metrics = calculateDailyCapacityMetrics(
      [
        makeTask({ id: 't1', categoryName: 'Focus', startHourDisplay: '10:00', durationMinutes: 120 }),
        makeTask({ id: 't2', categoryName: 'Focus', startHourDisplay: '19:00', durationMinutes: 60 }),
      ],
      baseCategories,
      { workHourStart: '09:00', workHourEnd: '17:00', quietHourStart: '22:00', quietHourEnd: '07:00', quietHourEnabled: true }
    );

    assert.equal(metrics.activeCategoryMinutes, 180);
    assert.equal(metrics.overtimeMinutes, 60);
    assert.equal(metrics.overtimeTaskCount, 1);
    assert.equal(metrics.hasOvertime, true);
    assert.equal(metrics.isOverCapacity, true);
    assert.ok(metrics.effectivePercentage > 100, `Expected >100% overtime, got ${metrics.effectivePercentage}%`);
    assert.equal(metrics.effectivePercentage, 113); // (480 + 60) / 480 = 112.5 -> 113%
  });

  it('does NOT count Outside-Active-Hours category tasks as overtime when scheduled between Active Hours and Quiet Hours', () => {
    const metrics = calculateDailyCapacityMetrics(
      [
        makeTask({ id: 't1', categoryName: 'Focus', startHourDisplay: '10:00', durationMinutes: 120 }),
        makeTask({ id: 't2', categoryName: 'Personal', startHourDisplay: '18:30', durationMinutes: 90 }),
      ],
      baseCategories,
      { workHourStart: '09:00', workHourEnd: '17:00', quietHourStart: '22:00', quietHourEnd: '07:00', quietHourEnabled: true }
    );

    assert.equal(metrics.activeCategoryMinutes, 120);
    assert.equal(metrics.outsideCategoryMinutes, 90);
    assert.equal(metrics.overtimeMinutes, 0);
    assert.equal(metrics.hasOvertime, false);
    assert.equal(metrics.isOverCapacity, false);
    assert.equal(metrics.effectivePercentage, 25); // 120 / 480 = 25%
  });

  it('suggests BOTH pre-work (06:30-08:00) and post-work (17:00-22:00) outside-active gaps for outside_active_hours categories while respecting current time', () => {
    // 1. Pre-work gap available (Active: 08:00-17:00, Quiet: 22:00-06:30 -> 90m pre-work gap 06:30-08:00)
    const preWorkSlot = suggestOptimalSlotForTask(
      { durationMinutes: 60, focusType: 'Medium', restMinutes: 10, scheduleWindow: 'outside_active_hours' },
      [],
      {
        rhythm: 'Steady Pacer',
        schedulingStyle: 'Structured',
        workHourStart: '08:00',
        workHourEnd: '17:00',
        quietHourStart: '22:00',
        quietHourEnd: '06:30',
        quietHourEnabled: true,
        language: 'id',
      }
    );
    assert.equal(preWorkSlot, '06:30');

    // 2. When it is already 19:28 today, pre-work gap has passed -> picks upcoming evening outside-active slot (19:30, avoiding Quiet Hours 22:00)
    const eveningSlot = suggestOptimalSlotForTask(
      { durationMinutes: 60, focusType: 'Medium', restMinutes: 10, scheduleWindow: 'outside_active_hours' },
      [],
      {
        rhythm: 'Steady Pacer',
        schedulingStyle: 'Structured',
        workHourStart: '08:00',
        workHourEnd: '17:00',
        quietHourStart: '22:00',
        quietHourEnd: '06:30',
        quietHourEnabled: true,
        language: 'id',
        isToday: true,
        currentTimeMinutes: 19 * 60 + 28,
      }
    );
    assert.equal(eveningSlot, '19:30');
  });

  it('auto-reschedules a Medium outside_active_hours task out of Active Hours into pre-work or post-work outside-active gaps while keeping Active-Hours tasks governed by Rhythm', () => {
    const analysis = generateEnergyAlignedSchedule(
      [
        makeTask({
          id: 't-active-high',
          title: 'Deep Strategy',
          categoryName: 'Focus',
          focusType: 'High',
          priority: 'top3',
          energyLevel: 'high',
          startHourDisplay: '14:00',
          durationMinutes: 60,
        }),
        makeTask({
          id: 't-outside-med',
          title: 'Personal Errand',
          categoryName: 'Personal',
          focusType: 'Medium',
          priority: 'normal',
          energyLevel: 'medium',
          startHourDisplay: '11:00',
          durationMinutes: 45,
        }),
      ],
      {
        rhythm: 'Early Bird',
        schedulingStyle: 'Structured',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        quietHourStart: '22:00',
        quietHourEnd: '07:00',
        quietHourEnabled: true,
        language: 'id',
        isToday: true,
        currentTimeMinutes: 9 * 60, // 09:00 -> pre-work gap 07:00-09:00 has passed, post-work 17:00 is upcoming
        categoryWindows: {
          focus: 'active_hours',
          personal: 'outside_active_hours',
        },
      }
    );

    assert.equal(analysis.misplacedCategoryZoneCount, 1);
    assert.equal(analysis.needsOptimization, true);

    const activeProposal = analysis.proposals.find((p) => p.taskId === 't-active-high');
    const outsideProposal = analysis.proposals.find((p) => p.taskId === 't-outside-med');
    assert.ok(activeProposal, 'Active-hours task must have a proposal');
    assert.ok(outsideProposal, 'Outside-active-hours task must have a proposal');

    // Active-hours High task moves to Morning Rhythm peak inside Active Hours (09:00)
    assert.equal(activeProposal.proposedStart, '09:00');
    assert.equal(activeProposal.proposedDateOffsetDays, 0);
    // Outside-active-hours Medium task moves OUTSIDE Active Hours (17:00), away from Quiet Hours (22:00-07:00)
    assert.equal(outsideProposal.proposedStart, '17:00');
    assert.equal(outsideProposal.proposedDateOffsetDays, 0);
    assert.equal(outsideProposal.reasonType, 'category_window');
  });

  it('never proposes past time slots at 19:28 today: defers Active-Hours tasks to TOMORROW while keeping outside_active_hours tasks in tonight gap', () => {
    const analysis = generateEnergyAlignedSchedule(
      [
        makeTask({
          id: 't-active-late',
          title: 'Active Work At 20:00',
          categoryName: 'Focus',
          focusType: 'High',
          priority: 'top3',
          energyLevel: 'high',
          startHourDisplay: '20:00',
          durationMinutes: 60,
        }),
        makeTask({
          id: 't-outside-ok',
          title: 'Evening Personal Habit',
          categoryName: 'Personal',
          focusType: 'Medium',
          priority: 'normal',
          energyLevel: 'medium',
          startHourDisplay: '20:00',
          durationMinutes: 45,
        }),
      ],
      {
        rhythm: 'Steady Pacer',
        schedulingStyle: 'Structured',
        workHourStart: '08:00',
        workHourEnd: '17:00',
        quietHourStart: '22:00',
        quietHourEnd: '06:30',
        quietHourEnabled: true,
        language: 'id',
        isToday: true,
        currentTimeMinutes: 19 * 60 + 28, // 19:28
        categoryWindows: {
          focus: 'active_hours',
          personal: 'outside_active_hours',
        },
      }
    );

    const activeProposal = analysis.proposals.find((p) => p.taskId === 't-active-late');
    const outsideProposal = analysis.proposals.find((p) => p.taskId === 't-outside-ok');
    assert.ok(activeProposal, 'Active-hours task at 20:00 must have a proposal');
    assert.ok(outsideProposal, 'Outside-active-hours task at 20:00 must have a proposal');

    // Active-hours task at 20:00 MUST NOT move to past 15:00 today — it must defer to TOMORROW inside Active Hours
    assert.equal(activeProposal.proposedDateOffsetDays, 1);
    assert.equal(activeProposal.priorityAction, 'deferred');
    assert.equal(activeProposal.changed, true);
    assert.equal(activeProposal.proposedStart, '09:00'); // Steady Pacer peak tomorrow inside 08:00-17:00

    // Outside-active-hours Medium task at 20:00 is already in tonight's valid 17:00-22:00 gap and in the future (>19:28)
    assert.equal(outsideProposal.proposedDateOffsetDays, 0);
    assert.equal(outsideProposal.proposedStart, '20:00');
    assert.equal(outsideProposal.changed, false);
  });

  it('prevents infinite refetch loop that reverted custom task duration and category scheduleWindow edits', () => {
    const storeSource = fs.readFileSync(
      fileURLToPath(new URL('../src/state/focient-store.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(
      storeSource.includes('[isAuthenticated, user?.id, user?.provider, refreshTasksFromDb, loadSettingsFromDb]'),
      'Store sync effect must depend on stable user?.id / user?.provider instead of user object reference'
    );

    const addModalSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/tasks/AddTaskModal.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(
      addModalSource.includes('[isAddTaskModalOpen, taskToEdit?.id, initialTaskDate]'),
      'AddTaskModal form initialization must not reset on background categories refresh'
    );
    assert.ok(
      addModalSource.includes('resolveCategoryScheduleWindow(catObj)'),
      'AddTaskModal Pick Best Time must pass category scheduleWindow'
    );

    const categoriesApiSource = fs.readFileSync(
      fileURLToPath(new URL('../src/app/api/categories/route.ts', import.meta.url)),
      'utf8'
    );
    assert.ok(
      categoriesApiSource.includes("mode: 'insensitive'"),
      'PATCH /api/categories must fallback to case-insensitive name match when client holds template IDs'
    );
  });

  it('uses clean Morning/Steady/Evening Rhythm English labels without AI slop and guards all Settings sections', () => {
    assert.equal(getLocalizedRhythmLabel('Early Bird', 'en'), 'Morning Rhythm');
    assert.equal(getLocalizedRhythmLabel('Steady Pacer', 'en'), 'Steady Rhythm');
    assert.equal(getLocalizedRhythmLabel('Night Owl', 'en'), 'Evening Rhythm');
    assert.equal(getLocalizedRhythmLabel('Early Bird', 'id'), 'Ritme Pagi');
    assert.equal(getLocalizedRhythmLabel('Steady Pacer', 'id'), 'Ritme Stabil');
    assert.equal(getLocalizedRhythmLabel('Night Owl', 'id'), 'Ritme Malam');

    const settingsSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(settingsSource.includes("titleEn: 'Morning Rhythm'"));
    assert.ok(settingsSource.includes("titleEn: 'Steady Rhythm'"));
    assert.ok(settingsSource.includes("titleEn: 'Evening Rhythm'"));
    assert.ok(settingsSource.includes('draftCategories'), 'Categories must be staged for confirmation');
    assert.ok(settingsSource.includes('handleSectionSelect'), 'Switching Settings sections must guard unsaved edits');
    assert.ok(settingsSource.includes('ContextPreservationDialog'), 'Settings must display confirmation dialog on unsaved section switches');
  });

  it('keeps an already in-progress outside_active_hours task at its start time instead of shifting it forward by 10 minutes', () => {
    const analysis = generateEnergyAlignedSchedule(
      [
        makeTask({
          id: 't-in-progress',
          title: 'Main Software Inc',
          categoryName: 'Personal',
          focusType: 'Medium',
          priority: 'normal',
          energyLevel: 'medium',
          startHourDisplay: '20:00',
          durationMinutes: 120,
        }),
      ],
      {
        rhythm: 'Steady Pacer',
        schedulingStyle: 'Structured',
        workHourStart: '08:00',
        workHourEnd: '17:00',
        quietHourStart: '',
        quietHourEnd: '',
        quietHourEnabled: false,
        language: 'id',
        isToday: true,
        currentTimeMinutes: 20 * 60 + 8, // 20:08 — task 20:00-22:00 is currently in progress
        categoryWindows: {
          personal: 'outside_active_hours',
        },
      }
    );

    assert.equal(analysis.proposals.length, 1);
    assert.equal(analysis.proposals[0].proposedStart, '20:00');
    assert.equal(analysis.proposals[0].changed, false);
    assert.equal(analysis.changedProposals.length, 0);
  });

  it('findOptimalScheduleSlot strictly avoids Quiet Hours, respects existing schedules, honors 3-zone boundaries, and rolls to tomorrow when today is full', () => {
    // Active: 08:00-17:00, Quiet: 22:00-06:30, Current time: 21:28
    // Existing task today: 20:00-22:00 (120m outside_active_hours)
    // Candidate: 60m outside_active_hours -> today has ZERO free future slot (21:30-22:00 occupied, 22:00-06:30 quiet)
    // Must NOT return Quiet Hours (22:00+), must NOT return Active Hours (09:00), must roll to TOMORROW 06:30!
    const existingToday = [
      makeTask({
        id: 't-existing-tonight',
        title: 'Main Software Inc',
        categoryName: 'Personal',
        startHourDisplay: '20:00',
        durationMinutes: 120,
        restMinutes: 10,
      }),
    ];
    const existingTomorrow = [
      makeTask({
        id: 't-existing-tomorrow-am',
        title: 'Morning Walk',
        categoryName: 'Personal',
        dateDisplay: '2026-12-09',
        startHourDisplay: '06:30',
        durationMinutes: 60,
        restMinutes: 10,
      }),
    ];

    const rec = findOptimalScheduleSlot(
      {
        durationMinutes: 60,
        focusType: 'Medium',
        restMinutes: 10,
        scheduleWindow: 'outside_active_hours',
      },
      (date) => {
        const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        if (iso === '2026-12-08') return existingToday;
        if (iso === '2026-12-09') return existingTomorrow;
        return [];
      },
      '2026-12-08',
      {
        rhythm: 'Steady Pacer',
        schedulingStyle: 'Structured',
        workHourStart: '08:00',
        workHourEnd: '17:00',
        quietHourStart: '22:00',
        quietHourEnd: '06:30',
        quietHourEnabled: true,
        language: 'id',
        isToday: true,
        currentTimeMinutes: 21 * 60 + 28,
      }
    );

    assert.equal(rec.found, true);
    assert.equal(rec.shiftedDays, 1);
    assert.equal(rec.dateISO, '2026-12-09');
    // Tomorrow 06:30-07:40 is occupied by Morning Walk (only 20m left before 08:00), so a 60m outside-active task picks 17:00 (post-work gap, avoiding Active 08:00-17:00 and Quiet 22:00-06:30)!
    assert.equal(rec.startTime, '17:00');
  });

  it('enforces 5-tab mobile bottom navigation, Instagram-style profile avatar tab, static Settings header, 1-row mobile inputs, and compact 3-zone cards', () => {
    const shellSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/components/MainAppShell.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(shellSource.includes('grid grid-cols-5 md:hidden'), 'Mobile bottom navigation must use standard 5-column grid and stay hidden on desktop (md:hidden)');
    assert.equal(shellSource.includes('focient-bottom-nav'), false, 'MainAppShell must not use .focient-bottom-nav display:flex rule that overrides md:hidden on desktop');
    assert.ok(shellSource.includes('flex md:hidden'), 'Mobile Add Task FAB must stay strictly hidden on desktop');
    assert.ok(shellSource.includes('overflow-x-clip'), 'MainAppShell must clip accidental horizontal overflow');
    const componentsCss = fs.readFileSync(
      fileURLToPath(new URL('../src/components/components.css', import.meta.url)),
      'utf8'
    );
    assert.ok(componentsCss.includes('@media (min-width: 768px)'), 'components.css must guard .focient-bottom-nav from appearing on desktop viewports');
    assert.ok(shellSource.includes('bottom-[84px]'), 'Mobile Add Task CTA must float cleanly above the 5-tab navigation bar');
    const navMatch = shellSource.match(/<nav[\s\S]*?aria-label="Mobile Navigation"[\s\S]*?<\/nav>/);
    assert.ok(navMatch, 'Mobile Navigation element must exist');
    const navLinkCount = (navMatch[0].match(/<Link\b/g) || []).length;
    const navButtonCount = (navMatch[0].match(/<button\b/g) || []).length;
    assert.equal(navLinkCount, 5, 'Mobile bottom navigation bar must have exactly 5 destination tabs');
    assert.equal(navButtonCount, 0, 'Mobile bottom navigation bar must not cram a 6th button inside the tab row');
    assert.ok(navMatch[0].includes('getAvatarInitial'), 'Mobile bottom nav Settings tab must display user profile picture / avatar (Instagram pattern)');

    const settingsSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/settings/SettingsScreen.tsx', import.meta.url)),
      'utf8'
    );
    assert.equal(settingsSource.includes('sticky top-14'), false, 'Workspace Settings header card must scroll statically with the page');

    const rhythmSectionSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/settings/sections/RhythmCapacitySection.tsx', import.meta.url)),
      'utf8'
    );
    assert.equal(rhythmSectionSource.includes('grid-cols-4 sm:grid-cols-7'), false, 'Default Rest Break options must scroll horizontally instead of stacking');
    assert.ok(rhythmSectionSource.includes('grid-cols-1 sm:grid-cols-2'), 'Work & Quiet time pickers must stack 1 per row on mobile');

    const categoriesSectionSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/settings/sections/CategoriesSection.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(categoriesSectionSource.includes('w-[228px] max-w-[72vw]'), '3-zone cards in Settings must use bounded compact mobile width');

    const addModalSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/tasks/AddTaskModal.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(addModalSource.includes('grid-cols-1 sm:grid-cols-2'), 'AddTaskModal date & start hour must stack 1 box per row on mobile');
    assert.ok(addModalSource.includes('suggestOptimalScheduleSlot'), 'AddTaskModal Pick Best Time must use full conflict/quiet-hour/zone-aware slot finder');

    const step1Source = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/onboarding/Step1WorkspaceScreen.tsx', import.meta.url)),
      'utf8'
    );
    assert.equal(step1Source.includes('flex flex-wrap items-center gap-2'), false, 'Step1 categories must scroll horizontally instead of wrapping unevenly');
    assert.ok(step1Source.includes('overflow-x-auto pb-2 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap'));

    const dashSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/dashboard/DashboardScreen.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(dashSource.includes('Riwayat ('), 'Dashboard must surface completed task history visibility cleanly');
    assert.ok(dashSource.includes('timelineTab'), 'Dashboard timeline must provide Today / Completed History switcher');

    const insightsSource = fs.readFileSync(
      fileURLToPath(new URL('../src/screens/insights/InsightsScreen.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(insightsSource.includes('Ritme Energi Mingguan'), 'Insights must include Weekly Energy Rhythm visualization');
    assert.ok(insightsSource.includes('Alokasi per Kategori'), 'Insights must include Weekly Category Allocation visualization');
    assert.ok(insightsSource.includes('Riwayat Tugas Selesai'), 'Insights must include Weekly Completed Task History');
  });

  it('contains zero em-dash AI slop in user-facing web UI files', () => {
    const uiFiles = [
      '../src/screens/components/MainAppShell.tsx',
      '../src/screens/dashboard/DashboardScreen.tsx',
      '../src/screens/plan/TodayPlanScreen.tsx',
      '../src/screens/insights/InsightsScreen.tsx',
      '../src/screens/tasks/TaskListScreen.tsx',
      '../src/screens/tasks/AddTaskModal.tsx',
      '../src/screens/tasks/TaskDetailModal.tsx',
      '../src/app/(app)/tasks/[id]/page.tsx',
      '../src/components/organism/ActiveFocusBar.tsx',
      '../src/components/organism/GlobalToastHost.tsx',
      '../src/screens/settings/SettingsScreen.tsx',
      '../src/screens/settings/sections/CategoriesSection.tsx',
      '../src/screens/settings/sections/RhythmCapacitySection.tsx',
      '../src/screens/settings/sections/AppearanceSection.tsx',
      '../src/screens/onboarding/Step1WorkspaceScreen.tsx',
      '../src/screens/onboarding/Step2RhythmScreen.tsx',
      '../src/screens/onboarding/Step3TimeScreen.tsx',
      '../src/screens/onboarding/Step4TaskScreen.tsx',
      '../src/screens/onboarding/Step5ReviewScreen.tsx',
      '../src/screens/onboarding/AddCategoryModal.tsx',
      '../src/screens/landing/MarketingFooter.tsx',
      '../src/app/(marketing)/about/page.tsx',
      '../src/app/error.tsx',
    ];
    for (const rel of uiFiles) {
      const content = fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
      assert.equal(
        content.includes('\u2014'),
        false,
        `User-facing UI file ${rel} must not contain em-dash AI slop`
      );
    }

    const storeSource = fs.readFileSync(
      fileURLToPath(new URL('../src/state/focient-store.tsx', import.meta.url)),
      'utf8'
    );
    assert.ok(
      storeSource.includes('const tasksCount = activeUpcomingScheduled;'),
      'Task List sidebar badge must only count active scheduled tasks and exclude backlog items'
    );
    assert.ok(
      storeSource.includes('if (prev.length <= 1) return prev;'),
      'removeCategory must enforce keeping at least 1 category'
    );
  });

  it('harmonizes Light and Dark color palettes across Landing, Marketing, Auth, Onboarding, Error, and Core App pages', () => {
    const readRel = (rel: string) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

    const globalsCss = readRel('../src/app/globals.css');
    const requiredDarkSelectors = [
      'section.bg-white',
      '.bg-blue-50\\/50',
      '.bg-rose-100\\/60',
      '.bg-rose-200',
      '.bg-red-100',
      '.bg-slate-100\\/90',
      '.bg-white\\/60',
      '.bg-slate-300',
      '.text-amber-600',
      '.text-amber-950',
      '.text-red-900',
      '.ring-\\[\\#F8FAFC\\]',
      '.ring-white',
      '.before\\:bg-slate-200::before',
      '.active\\:bg-slate-100:active',
      '.focient-command-palette-search',
      '.focient-tooltip-bubble',
      '.focient-marketing-footer',
      '.focient-cta-banner',
      '--tw-ring-offset-color',
    ];
    for (const selector of requiredDarkSelectors) {
      assert.ok(
        globalsCss.includes(selector),
        `globals.css must harmonize ${selector} for cohesive Light & Dark mode rendering`
      );
    }

    const marketingFooter = readRel('../src/screens/landing/MarketingFooter.tsx');
    const landingFooter = readRel('../src/screens/landing/sections/LandingFooter.tsx');
    for (const [label, src] of [
      ['MarketingFooter', marketingFooter],
      ['LandingFooter', landingFooter],
    ] as const) {
      assert.ok(src.includes('focient-marketing-footer'), `${label} must use adaptive .focient-marketing-footer`);
      assert.equal(src.includes('bg-slate-950'), false, `${label} must not hardcode pitch-black bg-slate-950`);
      assert.equal(src.includes('bg-slate-900'), false, `${label} must not hardcode inverted bg-slate-900`);
      assert.equal(src.includes('brightness-0 invert'), false, `${label} must not force-invert wordmark`);
    }

    const marketingHeader = readRel('../src/screens/landing/MarketingHeader.tsx');
    const landingScreen = readRel('../src/screens/landing/LandingPageScreen.tsx');
    assert.equal(marketingHeader.includes('setThemeMode'), false, 'MarketingHeader must not expose a Light/Dark theme toggle');
    assert.equal(landingScreen.includes('setThemeMode'), false, 'LandingPageScreen must not expose a Light/Dark theme toggle');

    const aboutPage = readRel('../src/app/(marketing)/about/page.tsx');
    const guidancePage = readRel('../src/app/(marketing)/guidance/page.tsx');
    for (const [label, src] of [
      ['AboutPage', aboutPage],
      ['GuidancePage', guidancePage],
    ] as const) {
      assert.ok(src.includes('focient-cta-banner'), `${label} must use theme-adaptive .focient-cta-banner`);
      assert.ok(src.includes('focient-cta-primary-btn'), `${label} must use theme-adaptive .focient-cta-primary-btn`);
      assert.equal(src.includes('from-blue-600 to-indigo-700'), false, `${label} must not hardcode light-only gradient banner`);
    }

    const authLayout = readRel('../src/app/(auth)/layout.tsx');
    const appLayout = readRel('../src/app/(app)/layout.tsx');
    assert.ok(authLayout.includes('bg-slate-50'), 'Auth layout must use bg-slate-50 so dark cards elevate cleanly above canvas');
    assert.equal(authLayout.includes('bg-slate-100'), false, 'Auth layout must not invert dark elevation with bg-slate-100');
    assert.equal(appLayout.includes('bg-slate-100'), false, 'Onboarding layout must not invert dark elevation with bg-slate-100');

    const rootLayout = readRel('../src/app/layout.tsx');
    const storeSource = readRel('../src/state/focient-store.tsx');
    const globalError = readRel('../src/app/global-error.tsx');
    assert.ok(rootLayout.includes('meta[name="theme-color"]'), 'RootLayout boot script must sync theme-color meta tag');
    assert.ok(storeSource.includes('meta[name="theme-color"]'), 'applyThemeToDom must sync theme-color meta tag');
    assert.ok(globalError.includes("localStorage.getItem('focient-theme')"), 'global-error.tsx must honor saved theme preference');

    const skeletonSrc = readRel('../src/components/organism/CapacityMeterSkeleton.tsx');
    const taskCardSrc = readRel('../src/components/organism/TaskCard.tsx');
    const navBarSrc = readRel('../src/components/organism/NavBar.tsx');
    assert.ok(skeletonSrc.includes('var(--color-surface'), 'CapacityMeterSkeleton must use CSS surface variable');
    assert.ok(taskCardSrc.includes('var(--color-primary-text-bold'), 'TaskCard must use CSS text variables');
    assert.ok(navBarSrc.includes('var(--color-warning-text-bold'), 'NavBar overtime label must use CSS warning text variable');
  });

  it('unifies realistic capacity calculation across Dashboard, Sidebar, TodayPlan, Insights, and API without rest-break inflation', () => {
    // Active Hours: 09:00-17:00 (480m)
    // 3 Active-Hours tasks (completed 120m + inProgress 60m + todo 60m = 240m -> 50%), each with 15m rest
    // Capacity % MUST be 50% (NOT (240+45)/480 = 59% and NOT dropping completed tasks to 25%!)
    const dayTasks: MobileTask[] = [
      makeTask({ id: 'c1', status: 'completed', categoryName: 'Focus', startHourDisplay: '09:00', durationMinutes: 120, restMinutes: 15 }),
      makeTask({ id: 'c2', status: 'inProgress', categoryName: 'Focus', startHourDisplay: '11:15', durationMinutes: 60, restMinutes: 15 }),
      makeTask({ id: 'c3', status: 'todo', categoryName: 'Focus', startHourDisplay: '13:00', durationMinutes: 60, restMinutes: 15 }),
    ];
    const metrics = calculateDailyCapacityMetrics(dayTasks, baseCategories, {
      workHourStart: '09:00',
      workHourEnd: '17:00',
      quietHourStart: '22:00',
      quietHourEnd: '07:00',
      quietHourEnabled: true,
    });

    assert.equal(metrics.activeCategoryMinutes, 240);
    assert.equal(metrics.completedActiveCategoryMinutes, 120);
    assert.equal(metrics.remainingActiveCategoryMinutes, 120);
    assert.equal(metrics.inProgressMinutes, 60);
    assert.equal(metrics.effectivePercentage, 50);
    assert.equal(metrics.statusTier, 'OPTIMAL');
    // Effective rest excludes trailing rest after the final task (15m between c1->c2 + 15m between c2->c3 = 30m, not 45m)
    assert.equal(metrics.effectiveRestMinutes, 30);

    const visuals = getUnifiedCapacityVisuals(metrics, 'id');
    assert.equal(visuals.label, 'Optimal');
    assert.equal(visuals.barColorClass, 'bg-blue-600');

    const readRel = (rel: string) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
    assert.ok(readRel('../src/app/api/workload/route.ts').includes('calculateDailyCapacityMetrics'));
    assert.ok(readRel('../src/screens/insights/InsightsScreen.tsx').includes('calculateDailyCapacityMetrics'));
    assert.ok(readRel('../src/screens/dashboard/DashboardScreen.tsx').includes('getUnifiedCapacityVisuals'));
    assert.ok(readRel('../src/screens/plan/TodayPlanScreen.tsx').includes('getUnifiedCapacityVisuals'));
  });

  it('tracks plan vs. actual task execution, real time saved (zero dummy completed*15), completion rate, and guilt-free feedback', () => {
    const tasks: MobileTask[] = [
      makeTask({
        id: 'ex-early',
        title: 'Write Proposal',
        categoryName: 'Focus',
        status: 'completed',
        durationMinutes: 60,
        plannedDurationMinutes: 60,
        actualDurationMinutes: 45, // saved 15m
        plannedStartHourDisplay: '09:00',
        startHourDisplay: '09:00',
      }),
      makeTask({
        id: 'ex-ontime',
        title: 'Standup Sync',
        categoryName: 'Focus',
        status: 'completed',
        durationMinutes: 30,
        plannedDurationMinutes: 30,
        actualDurationMinutes: 30,
        plannedStartHourDisplay: '10:30',
        startHourDisplay: '10:30',
      }),
      makeTask({
        id: 'ex-late',
        title: 'Deep Refactor',
        categoryName: 'Focus',
        status: 'completed',
        durationMinutes: 60,
        plannedDurationMinutes: 60,
        actualDurationMinutes: 85, // +25m late
        plannedStartHourDisplay: '11:00',
        startHourDisplay: '13:00', // shifted start time
        rescheduleCount: 1,
      }),
      makeTask({
        id: 'ex-todo',
        title: 'Review PR',
        categoryName: 'Focus',
        status: 'todo',
        durationMinutes: 30,
        startHourDisplay: '15:00',
      }),
    ];

    const earlyEval = evaluateTaskExecution(tasks[0]);
    assert.equal(earlyEval.outcome, 'early');
    assert.equal(earlyEval.savedMinutes, 15);
    assert.equal(earlyEval.onPlan, true);

    const lateEval = evaluateTaskExecution(tasks[2]);
    assert.equal(lateEval.outcome, 'late');
    assert.equal(lateEval.delayMinutes, 25);
    assert.equal(lateEval.wasRescheduled, true);
    assert.equal(lateEval.onPlan, false);

    const insights = computeWeeklyExecutionInsights(tasks, {
      userAutoRescheduleSavedMinutes: 5,
      language: 'id',
    });

    assert.equal(insights.totalScheduled, 4);
    assert.equal(insights.completedCount, 3);
    assert.equal(insights.completionRate, 75);
    assert.equal(insights.earlyCount, 1);
    assert.equal(insights.onTimeCount, 1);
    assert.equal(insights.lateCount, 1);
    assert.equal(insights.onPlanCount, 2);
    assert.equal(insights.onPlanRate, 67);
    assert.equal(insights.executionTimeSavedMinutes, 15);
    assert.equal(insights.autoRescheduleTimeSavedMinutes, 5);
    assert.equal(insights.totalTimeSavedMinutes, 20); // 15m early + 5m auto-reschedule (NOT dummy 3*15=45)
    assert.ok(insights.lateCategoryHotspot && insights.lateCategoryHotspot.name === 'Focus');
    assert.ok(insights.feedbackItems.length >= 2);
  });

  it('focuses sidebar/mobile badges strictly on TodayPlan & TaskList (zero Insights badge) and provides TaskList day interpretation & next-step guidance', () => {
    const readRel = (rel: string) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
    const storeSource = readRel('../src/state/focient-store.tsx');
    const shellSource = readRel('../src/screens/components/MainAppShell.tsx');
    const taskListSource = readRel('../src/screens/tasks/TaskListScreen.tsx');

    assert.ok(storeSource.includes('insights: 0'), 'badgeCounts.insights must remain strictly 0');
    assert.equal(shellSource.includes('badgeCounts.todayPlan + badgeCounts.reschedule'), false, 'TodayPlan badge must not double-count reschedule alerts');
    assert.equal(shellSource.includes('badgeCounts.insights'), false, 'MainAppShell must not display a numeric badge on Insights');
    assert.ok(taskListSource.includes('buildTaskListDayGuidance'), 'TaskListScreen must render day interpretation & next-step guidance card');

    const today = new Date(2026, 11, 9);
    const step1 = makeTask({
      id: 'g-1',
      title: 'Step 1 Draft',
      status: 'todo',
      startHourDisplay: '10:00',
      durationMinutes: 45,
      linkedGroupId: 'grp-g1',
      linkedOrder: 1,
    });
    const step2 = makeTask({
      id: 'g-2',
      title: 'Step 2 Review',
      status: 'todo',
      startHourDisplay: '09:00', // scheduled earlier, but depends on g-1!
      durationMinutes: 30,
      linkedGroupId: 'grp-g1',
      dependsOnTaskId: 'g-1',
      linkedOrder: 2,
    });
    const guidance = buildTaskListDayGuidance([step2, step1], today, baseCategories, {
      workHourStart: '09:00',
      workHourEnd: '17:00',
      language: 'id',
      now: today,
    });

    // Guidance must recommend unblocked predecessor step 1 before step 2!
    assert.equal(guidance.ctaAction, 'start_task');
    assert.equal(guidance.targetTaskId, 'g-1');
    assert.equal(guidance.linkedGroupCount, 1);
  });

  it('preserves linked sequential task order and moves linked tasks together as one contiguous block during auto-rescheduling and Pick Best Time', () => {
    // 3 linked steps intentionally given out-of-order start times and mixed focus intensities (High -> Low -> Medium)
    const step1 = makeTask({
      id: 'chain-1',
      title: 'Riset Bahan',
      categoryName: 'Focus',
      focusType: 'High',
      priority: 'top3',
      energyLevel: 'high',
      startHourDisplay: '14:00',
      durationMinutes: 45,
      restMinutes: 10,
      linkedGroupId: 'grp-report',
      linkedOrder: 1,
    });
    const step2 = makeTask({
      id: 'chain-2',
      title: 'Susun Kerangka',
      categoryName: 'Focus',
      focusType: 'Low',
      priority: 'low',
      energyLevel: 'low',
      startHourDisplay: '11:00', // broken order: earlier than step 1!
      durationMinutes: 30,
      restMinutes: 10,
      linkedGroupId: 'grp-report',
      dependsOnTaskId: 'chain-1',
      linkedOrder: 2,
    });
    const step3 = makeTask({
      id: 'chain-3',
      title: 'Finalisasi Presentasi',
      categoryName: 'Focus',
      focusType: 'Medium',
      priority: 'normal',
      energyLevel: 'medium',
      startHourDisplay: '15:30',
      durationMinutes: 45,
      restMinutes: 10,
      linkedGroupId: 'grp-report',
      dependsOnTaskId: 'chain-2',
      linkedOrder: 3,
    });

    const chains = buildOrderedTaskChains([step3, step2, step1]);
    assert.equal(chains.length, 1);
    assert.deepEqual(
      chains[0].map((t) => t.id),
      ['chain-1', 'chain-2', 'chain-3']
    );

    const analysis = generateEnergyAlignedSchedule([step3, step2, step1], {
      rhythm: 'Steady Pacer',
      schedulingStyle: 'Structured',
      workHourStart: '09:00',
      workHourEnd: '17:00',
      quietHourStart: '22:00',
      quietHourEnd: '07:00',
      quietHourEnabled: true,
      language: 'id',
      isToday: true,
      currentTimeMinutes: 8 * 60,
      categoryWindows: { focus: 'active_hours' },
    });

    assert.ok(analysis.brokenLinkOrderCount >= 1, 'Must detect broken chronological order in linked sequence');

    const p1 = analysis.proposals.find((p) => p.taskId === 'chain-1');
    const p2 = analysis.proposals.find((p) => p.taskId === 'chain-2');
    const p3 = analysis.proposals.find((p) => p.taskId === 'chain-3');
    assert.ok(p1 && p2 && p3, 'All 3 linked steps must receive proposals');
    assert.equal(p1.proposedDateOffsetDays, p2.proposedDateOffsetDays);
    assert.equal(p2.proposedDateOffsetDays, p3.proposedDateOffsetDays);
    assert.equal(p1.linkedChainLength, 3);
    assert.equal(p1.linkedOrder, 1);
    assert.equal(p2.linkedOrder, 2);
    assert.equal(p3.linkedOrder, 3);

    // Step 1 -> 09:00-09:45 (+10m rest) -> Step 2 -> 09:55-10:25 (+10m rest) -> Step 3 -> 10:35-11:20
    assert.equal(p1.proposedStart, '09:00');
    assert.equal(p2.proposedStart, '09:55');
    assert.equal(p3.proposedStart, '10:35');

    // Pick Best Time for a follow-up step must never schedule earlier than predecessor's end + rest!
    const followUpRec = findOptimalScheduleSlot(
      {
        durationMinutes: 30,
        focusType: 'High',
        restMinutes: 10,
        scheduleWindow: 'active_hours',
        earliestDateISO: '2026-12-09',
        earliestStartAfterMinutes: 11 * 60 + 30, // after 11:30
      },
      () => [],
      '2026-12-09',
      {
        rhythm: 'Steady Pacer',
        schedulingStyle: 'Structured',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        quietHourStart: '22:00',
        quietHourEnd: '07:00',
        quietHourEnabled: true,
        language: 'id',
      }
    );
    assert.equal(followUpRec.found, true);
    assert.equal(followUpRec.startTime, '11:30');
  });

  it('streamlines Start/End focus lifecycle (ActiveFocusBar, pauseTask, single active focus, post-completion Adjust Duration toast) and unifies TaskDetailModal into a single Task Sheet', () => {
    const baseMs = new Date('2026-12-09T10:00:00.000Z').getTime();
    assert.equal(formatElapsedClock('2026-12-09T10:00:00.000Z', baseMs + 125_000), '02:05');
    assert.equal(formatElapsedClock('2026-12-09T10:00:00.000Z', baseMs + 3_725_000), '1:02:05');
    assert.equal(formatElapsedClock(undefined, baseMs), '00:00');
    assert.equal(Math.round(getElapsedMinutes('2026-12-09T10:00:00.000Z', baseMs + 900_000)), 15);
    // Pause & Resume elapsed accumulation: paused at 125s freezes at 02:05; resuming adds new delta on top (never restarts at 00:00!)
    assert.equal(computeTotalElapsedSeconds(undefined, 125, true, baseMs + 600_000), 125);
    assert.equal(formatElapsedClock(undefined, baseMs + 600_000, 125, true), '02:05');
    assert.equal(computeTotalElapsedSeconds('2026-12-09T10:00:00.000Z', 125, false, baseMs + 60_000), 185);
    assert.equal(formatElapsedClock('2026-12-09T10:00:00.000Z', baseMs + 60_000, 125, false), '03:05');

    const readRel = (rel: string) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
    const storeSource = readRel('../src/state/focient-store.tsx');
    const shellSource = readRel('../src/screens/components/MainAppShell.tsx');
    const detailModalSource = readRel('../src/screens/tasks/TaskDetailModal.tsx');
    const detailPageSource = readRel('../src/app/(app)/tasks/[id]/page.tsx');
    const dashSource = readRel('../src/screens/dashboard/DashboardScreen.tsx');
    const planSource = readRel('../src/screens/plan/TodayPlanScreen.tsx');
    const tasksSource = readRel('../src/screens/tasks/TaskListScreen.tsx');

    // Paket 1: Single active focus, pause/resume accumulation, ActiveFocusBar + GlobalToastHost, Dashboard active card
    assert.ok(storeSource.includes('const pauseTask = useCallback('), 'Store must expose pauseTask');
    assert.ok(storeSource.includes('const resumeTask = useCallback('), 'Store must expose resumeTask');
    assert.ok(storeSource.includes('accumulatedFocusSeconds'), 'Store must preserve elapsed seconds across pause/resume cycles');
    assert.ok(storeSource.includes('otherActiveTasks'), 'startTask must auto-pause any other inProgress task (Single Active Focus)');
    assert.ok(storeSource.includes('Sesuaikan Durasi'), 'Post-completion toast must include 1-click Adjust Duration action');
    assert.ok(shellSource.includes('<ActiveFocusBar />'), 'MainAppShell must mount global ActiveFocusBar');
    assert.ok(shellSource.includes('<GlobalToastHost />'), 'MainAppShell must mount GlobalToastHost');
    assert.ok(dashSource.includes('Tugas Sedang Berjalan'), 'Dashboard must render prominent Active Focus card for running/paused task');
    assert.ok(dashSource.includes('ActiveTaskElapsedText'), 'Dashboard must show live elapsed timer on running task pills');
    assert.ok(planSource.includes('ActiveTaskElapsedText'), 'TodayPlan must show live elapsed timer on running task pills');
    assert.ok(tasksSource.includes('ActiveTaskElapsedText'), 'TaskList must show live elapsed timer on running task pills');

    // Paket 3: Unified single Task Sheet (in-place edit, quick shift +15m/tomorrow, 1-click undoable delete)
    assert.ok(storeSource.includes('const quickShiftTask = useCallback('), 'Store must expose quickShiftTask (+15m / tomorrow)');
    assert.ok(detailModalSource.includes('handleOpenInPlaceEdit'), 'TaskDetailModal must edit in-place without double modal hop');
    assert.equal(detailModalSource.includes('openAddTaskModal(task'), false, 'TaskDetailModal must no longer hop to AddTaskModal for editing');
    assert.ok(detailModalSource.includes("quickShiftTask(task.id, 'plus15m')"), 'TaskDetailModal must offer 1-click +15m quick shift');
    assert.ok(detailModalSource.includes("quickShiftTask(task.id, 'tomorrow')"), 'TaskDetailModal must offer 1-click Move to Tomorrow shift');
    assert.ok(detailModalSource.includes('needsDeleteConfirm'), 'TaskDetailModal must delete standalone tasks in 1 click with Undo Toast');
    assert.ok(detailPageSource.includes('pauseTask(task.id)'), 'Standalone /tasks/[id] page must align with unified focus & edit controls');
  });
});
