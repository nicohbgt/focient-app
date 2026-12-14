import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isSafePushEndpoint, validateOriginForMutation } from '../src/lib/security';
import {
  computeEnergyAlignmentScore,
  findOptimalScheduleSlot,
  type SchedulableTaskInput,
} from '../src/lib/energy-scheduler';
import {
  findScheduleConflictUsingRecurrence,
  getLinkablePredecessorTasks,
  resolveLinkedFieldsForSubmit,
} from '../src/lib/task-form-utils';
import type { MobileTask } from '../src/state/focient-types';

describe('Wave 1-3 Behavioral Remediation Regressions', () => {
  it('isSafePushEndpoint blocks IPv6 loopback, IPv4-mapped metadata, ULA, link-local, and CGNAT SSRF targets', () => {
    const blockedUrls = [
      'https://[::1]/push',
      'https://[::ffff:127.0.0.1]/push',
      'https://[::ffff:169.254.169.254]/latest/meta-data',
      'https://[fd00::1]/internal',
      'https://[fe80::1]/link-local',
      'https://100.64.0.1/cgnat',
      'https://169.254.169.254/latest/meta-data',
      'https://2130706433/decimal-loopback',
      'https://user:pass@fcm.googleapis.com/fcm/send/abc',
      'http://fcm.googleapis.com/fcm/send/abc',
    ];
    for (const url of blockedUrls) {
      assert.equal(isSafePushEndpoint(url), false, `Expected SSRF block for ${url}`);
    }

    assert.equal(isSafePushEndpoint('https://fcm.googleapis.com/fcm/send/sample-token'), true);
    assert.equal(isSafePushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/sample'), true);
  });

  it('validateOriginForMutation rejects Sec-Fetch-Site: cross-site even when Origin/Referer are absent', () => {
    const req = new Request('https://focient.app/api/tasks', {
      method: 'POST',
      headers: {
        'Sec-Fetch-Site': 'cross-site',
      },
    });
    const result = validateOriginForMutation(req);
    assert.equal(result.valid, false);

    const sameOriginReq = new Request('https://focient.app/api/tasks', {
      method: 'POST',
      headers: {
        'Sec-Fetch-Site': 'same-origin',
        Origin: 'https://focient.app',
      },
    });
    assert.equal(validateOriginForMutation(sameOriginReq).valid, true);
  });

  it('findOptimalScheduleSlot does not clamp tomorrow predecessor anchor to today evening wall-clock time', () => {
    const rec = findOptimalScheduleSlot(
      {
        durationMinutes: 45,
        focusType: 'High',
        restMinutes: 10,
        scheduleWindow: 'active_hours',
        earliestDateISO: '2026-12-10',
        earliestStartAfterMinutes: 10 * 60,
      },
      () => [],
      '2026-12-09',
      {
        rhythm: 'Early Bird',
        schedulingStyle: 'Structured',
        workHourStart: '09:00',
        workHourEnd: '17:00',
        quietHourStart: '22:00',
        quietHourEnd: '06:00',
        quietHourEnabled: true,
        isToday: true,
        currentTimeMinutes: 19 * 60 + 30,
      },
      7
    );

    assert.equal(rec.found, true);
    assert.equal(rec.dateISO, '2026-12-10');
    assert.equal(rec.startTime, '10:00');
    assert.equal(rec.shiftedDays, 1);
  });

  it('computeEnergyAlignmentScore evaluates completed tasks when includeCompleted is true', () => {
    const completedQuietHourTask: SchedulableTaskInput = {
      id: 'c1',
      title: 'Late Night Sprint',
      durationMinutes: 60,
      priority: 'top3',
      energyLevel: 'high',
      status: 'completed',
      categoryName: 'Focus',
      categoryColor: '#2563EB',
      restMinutes: 10,
      dateDisplay: '2026-12-09',
      startHourDisplay: '23:00',
      focusType: 'High',
    };

    const activeOnly = computeEnergyAlignmentScore([completedQuietHourTask], {
      rhythm: 'Early Bird',
      workHourStart: '09:00',
      workHourEnd: '17:00',
      quietHourStart: '22:00',
      quietHourEnd: '06:00',
      quietHourEnabled: true,
    });
    assert.equal(activeOnly.score, 100);

    const withCompleted = computeEnergyAlignmentScore([completedQuietHourTask], {
      rhythm: 'Early Bird',
      workHourStart: '09:00',
      workHourEnd: '17:00',
      quietHourStart: '22:00',
      quietHourEnd: '06:00',
      quietHourEnabled: true,
      includeCompleted: true,
    });
    assert.ok(withCompleted.score < 100, `Expected penalty for quiet-hour completed task, got ${withCompleted.score}`);
    assert.equal(withCompleted.quietHoursConflictCount, 1);
  });

  it('task-form-utils detects recurring schedule collisions and excludes cyclic link descendants', () => {
    const tomorrow = new Date(Date.now() + 86400000);
    const tomorrowISO = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    const baseTask: MobileTask = {
      id: 'rec-1',
      title: 'Daily Standup',
      durationMinutes: 30,
      priority: 'normal',
      energyLevel: 'medium',
      status: 'todo',
      categoryName: 'Sync',
      categoryColor: '#0284C7',
      restMinutes: 10,
      dateDisplay: '2026-12-01',
      startHourDisplay: '09:00',
      focusType: 'Medium',
      isRecurring: true,
      recurrencePattern: 'daily',
    };
    const childTask: MobileTask = {
      ...baseTask,
      id: 'child-1',
      title: 'Follow-up Spec',
      isRecurring: false,
      dateDisplay: tomorrowISO,
      startHourDisplay: '10:00',
      dependsOnTaskId: 'rec-1',
      linkedGroupId: 'grp_rec-1',
      linkedOrder: 2,
    };
    const grandChild: MobileTask = {
      ...childTask,
      id: 'grandchild-1',
      title: 'Review Spec',
      startHourDisplay: '11:00',
      dependsOnTaskId: 'child-1',
      linkedOrder: 3,
    };

    const conflict = findScheduleConflictUsingRecurrence([baseTask, childTask, grandChild], {
      dateDisplay: tomorrowISO,
      startHourDisplay: '09:15',
      durationMinutes: 30,
    });
    assert.equal(conflict?.id, 'rec-1', 'Must collide with daily recurring task started earlier');

    const linkableForRoot = getLinkablePredecessorTasks([baseTask, childTask, grandChild], 'rec-1');
    assert.deepEqual(
      linkableForRoot.map((t) => t.id),
      [],
      'Must exclude self, direct children, and grandchildren to prevent cycles'
    );

    const linkedFields = resolveLinkedFieldsForSubmit([baseTask, childTask], {
      dependsOnTaskId: 'rec-1',
      isBacklog: false,
    });
    assert.equal(linkedFields.dependsOnTaskId, 'rec-1');
    assert.equal(linkedFields.linkedGroupId, 'grp_rec-1');
  });
});
