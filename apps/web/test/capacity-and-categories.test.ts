import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  calculateDailyCapacityMetrics,
  calculateFlexibleGapMinutes,
} from '../src/lib/capacity-calculator.js';
import { suggestOptimalSlotForTask } from '../src/lib/energy-scheduler.js';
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

  it('suggests slots outside Active Hours (and outside Quiet Hours) for outside_active_hours categories', () => {
    const slot = suggestOptimalSlotForTask(
      { durationMinutes: 45, focusType: 'Low', restMinutes: 10, scheduleWindow: 'outside_active_hours' },
      [],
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
    assert.equal(slot, '17:00');
  });

  it('contains zero em-dash AI slop in user-facing web UI files', () => {
    const uiFiles = [
      '../src/screens/dashboard/DashboardScreen.tsx',
      '../src/screens/settings/SettingsScreen.tsx',
      '../src/screens/settings/sections/CategoriesSection.tsx',
      '../src/screens/onboarding/Step1WorkspaceScreen.tsx',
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
});
