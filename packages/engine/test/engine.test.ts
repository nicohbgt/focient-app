import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTimeToMinutes,
  formatMinutesToTime24,
  calculateWorkCapacityMinutes,
  classifyCapacityStatus,
  workloadEngine,
  top3PrioritiesEngine,
  MAX_TOP_3_TASKS,
} from '../src/index.js';
import type { TaskResponseDto } from '@focient/contracts';

describe('@focient/engine Shared Domain Algorithms', () => {
  it('parses 24h and 12h time strings accurately and rejects invalid inputs', () => {
    assert.equal(parseTimeToMinutes('09:30'), 570);
    assert.equal(parseTimeToMinutes('17:00'), 1020);
    assert.equal(parseTimeToMinutes('12:00 AM'), 0);
    assert.equal(parseTimeToMinutes('12:30 PM'), 750);
    assert.equal(parseTimeToMinutes('5:15 PM'), 1035);
    assert.equal(parseTimeToMinutes('25:00'), null);
    assert.equal(parseTimeToMinutes('09:75'), null);
    assert.equal(parseTimeToMinutes(''), null);
    assert.equal(parseTimeToMinutes(null), null);
  });

  it('formats minutes to canonical 24h HH:MM notation', () => {
    assert.equal(formatMinutesToTime24(0), '00:00');
    assert.equal(formatMinutesToTime24(570), '09:30');
    assert.equal(formatMinutesToTime24(1439), '23:59');
    assert.equal(formatMinutesToTime24(1440), '00:00');
  });

  it('computes daily work capacity and falls back cleanly on invalid ranges', () => {
    assert.equal(calculateWorkCapacityMinutes('09:00', '17:00'), 480);
    assert.equal(calculateWorkCapacityMinutes('08:30', '16:00'), 450);
    assert.equal(calculateWorkCapacityMinutes('17:00', '09:00'), 480);
    assert.equal(calculateWorkCapacityMinutes(null, '17:00'), 480);
  });

  it('classifies all 4 capacity tiers and detects high-energy overload', () => {
    assert.equal(classifyCapacityStatus(30), 'LIGHT');
    assert.equal(classifyCapacityStatus(65), 'OPTIMAL');
    assert.equal(classifyCapacityStatus(85), 'NEAR_CAPACITY');
    assert.equal(classifyCapacityStatus(95), 'OVERLOAD');

    const summary = workloadEngine.calculateWorkload('2026-12-08', 450, 480, 4, 0, [
      { durationMinutes: 90, energyLevel: 'HIGH', status: 'TODO' },
      { durationMinutes: 60, energyLevel: 'HIGH', status: 'TODO' },
      { durationMinutes: 60, energyLevel: 'HIGH', status: 'TODO' },
      { durationMinutes: 45, energyLevel: 'LOW', status: 'COMPLETED' },
    ]);

    assert.equal(summary.status, 'OVERLOAD');
    assert.equal(summary.isOverloaded, true);
    assert.equal(summary.energyBreakdown?.highEnergyCount, 3);
    assert.equal(summary.energyBreakdown?.isHighEnergyOverload, true);
    assert.equal(summary.energyBreakdown?.lowMinutes, 0);

    const alert = workloadEngine.getOverloadAlert(summary);
    assert.equal(alert.shouldAlert, true);
    assert.equal(alert.isAmberBanner, true);
    assert.equal(alert.recommendedAction, 'REBALANCE');
  });

  it('selects Top-3 priorities deterministically and supports swapping', () => {
    const base = {
      userId: 'u1',
      status: 'TODO' as const,
      createdAt: '2026-12-08T08:00:00.000Z',
      updatedAt: '2026-12-08T08:00:00.000Z',
    };
    const tasks: TaskResponseDto[] = [
      { ...base, id: 't1', title: 'Done Top 3', durationMinutes: 60, priority: 'TOP_3', status: 'COMPLETED', energyLevel: 'HIGH' },
      { ...base, id: 't2', title: 'Admin Task', durationMinutes: 30, priority: 'REGULAR', category: 'Admin', energyLevel: 'LOW' },
      { ...base, id: 't3', title: 'Pinned Task', durationMinutes: 25, priority: 'TOP_3', category: 'Admin', energyLevel: 'LOW' },
      { ...base, id: 't4', title: 'Deep Work Long', durationMinutes: 90, priority: 'REGULAR', category: 'Deep Focus', energyLevel: 'HIGH' },
      { ...base, id: 't5', title: 'Deep Work Short', durationMinutes: 45, priority: 'REGULAR', category: 'Engineering', energyLevel: 'HIGH' },
    ];

    const selected = top3PrioritiesEngine.selectTop3(tasks);
    assert.equal(selected.length, MAX_TOP_3_TASKS);
    assert.deepEqual(
      selected.map((t) => t.id),
      ['t3', 't4', 't5']
    );

    const swapped = top3PrioritiesEngine.swapTop3Priority('t2', 't3', tasks);
    assert.ok(swapped);
    assert.equal(swapped.candidate.priority, 'TOP_3');
    assert.equal(swapped.demoted.priority, 'REGULAR');
  });
});
