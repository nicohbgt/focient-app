import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:focient_mobile/core/capacity_calculator.dart';
import 'package:focient_mobile/data/dto_mappers.dart';
import 'package:focient_mobile/data/task_state.dart';
import 'package:focient_mobile/data/workspace_category.dart';
import 'package:focient_mobile/presentation/riverpod_providers.dart';

void main() {
  group('Wave 4 Parity: DailyCapacityCalculator (3-Zone Canonical Formula)', () {
    final categories = [
      const WorkspaceCategory(
        id: 'cat-focus',
        name: 'Focus',
        color: Color(0xFF2563EB),
        colorHex: '#2563EB',
        focusType: FocusType.deepFocus,
        scheduleWindow: CategoryScheduleWindow.activeHours,
      ),
      const WorkspaceCategory(
        id: 'cat-personal',
        name: 'Personal',
        color: Color(0xFF059669),
        colorHex: '#059669',
        focusType: FocusType.light,
        scheduleWindow: CategoryScheduleWindow.outsideActiveHours,
      ),
    ];

    test('returns 0% EMPTY tier when there are no tasks (never fabricated 60%)', () {
      final metrics = DailyCapacityCalculator.calculate(
        dayTasks: const [],
        categories: categories,
        workHourStart: '09:00',
        workHourEnd: '17:00',
      );
      expect(metrics.effectivePercentage, 0);
      expect(metrics.statusTier, CapacityTierEnum.empty);
      expect(metrics.legacyStatusString, 'EMPTY');
      expect(metrics.isOverCapacity, false);
    });

    test('excludes outside-active-hours tasks from overtime and does not inflate % with rest buffers', () {
      final tasks = [
        MobileTask(
          id: 't1',
          title: 'Architecture Spec',
          durationMinutes: 120,
          status: TaskStatusEnum.completed,
          categoryName: 'Focus',
          startHourDisplay: '09:00',
          restMinutes: 15,
          needRestAfter: true,
        ),
        MobileTask(
          id: 't2',
          title: 'Core Refactor',
          durationMinutes: 180,
          status: TaskStatusEnum.todo,
          categoryName: 'Focus',
          startHourDisplay: '13:00',
          restMinutes: 10,
          needRestAfter: true,
        ),
        MobileTask(
          id: 't3',
          title: 'Gym & Recovery',
          durationMinutes: 90,
          status: TaskStatusEnum.todo,
          categoryName: 'Personal',
          startHourDisplay: '19:00',
          restMinutes: 0,
          needRestAfter: false,
        ),
      ];

      final metrics = DailyCapacityCalculator.calculate(
        dayTasks: tasks,
        categories: categories,
        workHourStart: '09:00',
        workHourEnd: '17:00',
      );

      expect(metrics.capacityMinutes, 480);
      expect(metrics.activeCategoryMinutes, 300);
      expect(metrics.completedActiveCategoryMinutes, 120);
      expect(metrics.remainingActiveCategoryMinutes, 180);
      expect(metrics.outsideCategoryMinutes, 90);
      expect(metrics.overtimeMinutes, 0);
      expect(metrics.effectivePercentage, 63);
      expect(metrics.statusTier, CapacityTierEnum.optimal);
      expect(metrics.isOverCapacity, false);
    });
  });

  group('Wave 4 Parity: TaskDtoMapper & Execution/Linked Fields', () {
    test('round-trips all 11 execution and linked task fields cleanly', () {
      final json = {
        'id': 'task-exec-1',
        'title': 'Finalize Release',
        'durationMinutes': 45,
        'priority': 'TOP_3',
        'energyLevel': 'HIGH',
        'status': 'COMPLETED',
        'categoryName': 'Focus',
        'categoryColor': '#2563EB',
        'restMinutes': 10,
        'dateDisplay': '2026-12-09',
        'startHourDisplay': '10:00',
        'focusType': 'Deep Focus',
        'plannedDateDisplay': '2026-12-09',
        'plannedStartHourDisplay': '09:30',
        'plannedDurationMinutes': 45,
        'startedAt': '2026-12-09T10:00:00.000Z',
        'completedAt': '2026-12-09T10:40:00.000Z',
        'actualDurationMinutes': 40,
        'rescheduleCount': 1,
        'lastRescheduledAt': '2026-12-09T09:15:00.000Z',
        'linkedGroupId': 'grp-release',
        'linkedGroupTitle': 'Release Train',
        'dependsOnTaskId': 'task-prev-1',
        'linkedOrder': 2,
      };

      final model = TaskDtoMapper.fromJson(json);
      expect(model.plannedDateDisplay, '2026-12-09');
      expect(model.plannedStartHourDisplay, '09:30');
      expect(model.plannedDurationMinutes, 45);
      expect(model.actualDurationMinutes, 40);
      expect(model.rescheduleCount, 1);
      expect(model.linkedGroupId, 'grp-release');
      expect(model.linkedGroupTitle, 'Release Train');
      expect(model.dependsOnTaskId, 'task-prev-1');
      expect(model.linkedOrder, 2);
      expect(model.startedAt, isNotNull);
      expect(model.completedAt, isNotNull);

      final out = TaskDtoMapper.toJson(model);
      expect(out['linkedGroupId'], 'grp-release');
      expect(out['dependsOnTaskId'], 'task-prev-1');
      expect(out['actualDurationMinutes'], 40);
      expect(out['rescheduleCount'], 1);
      expect(out['plannedDurationMinutes'], 45);
    });
  });

  group('Wave 4 Parity: TaskListNotifier Focus Pause/Resume & Single-Active-Focus', () {
    test('preserves elapsed time on pause, resumes without restart, and pauses other active tasks', () async {
      final t1 = MobileTask(id: 'f1', title: 'Task A', durationMinutes: 30);
      final t2 = MobileTask(id: 'f2', title: 'Task B', durationMinutes: 30);
      final notifier = TaskListNotifier([t1, t2]);

      await notifier.startTask('f1');
      expect(notifier.state[0].status, TaskStatusEnum.inProgress);
      expect(notifier.state[0].isFocusPaused, false);
      expect(notifier.state[0].startedAt, isNotNull);

      // Simulate 90 seconds elapsed, then pause
      notifier.setTasks([
        notifier.state[0].copyWith(
          startedAt: DateTime.now().subtract(const Duration(seconds: 90)),
        ),
        notifier.state[1],
      ]);

      await notifier.pauseTask('f1');
      expect(notifier.state[0].status, TaskStatusEnum.inProgress);
      expect(notifier.state[0].isFocusPaused, true);
      expect(notifier.state[0].startedAt, isNull);
      expect(notifier.state[0].accumulatedFocusSeconds, greaterThanOrEqualTo(89));

      // Resume f1: accumulatedFocusSeconds stays preserved
      final beforeResume = notifier.state[0].accumulatedFocusSeconds;
      await notifier.resumeTask('f1');
      expect(notifier.state[0].isFocusPaused, false);
      expect(notifier.state[0].startedAt, isNotNull);
      expect(notifier.state[0].accumulatedFocusSeconds, beforeResume);

      // Starting f2 stops f1 cleanly (Single Active Focus) while keeping f1's progress
      await notifier.startTask('f2');
      expect(notifier.state[1].status, TaskStatusEnum.inProgress);
      expect(notifier.state[0].status, TaskStatusEnum.todo);
      expect(notifier.state[0].accumulatedFocusSeconds, greaterThanOrEqualTo(beforeResume));
    });
  });
}
