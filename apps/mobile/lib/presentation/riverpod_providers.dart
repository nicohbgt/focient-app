import 'dart:io' show Platform;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/capacity_calculator.dart';
import '../data/auth_state.dart';
import '../data/focient_local_storage.dart';
import '../data/focient_repository.dart';
import '../data/onboarding_state.dart';
import '../data/planning_state.dart';
import '../data/task_state.dart';
import 'focient_copywriting.dart';

/// Application Language State Provider.
/// Defaults to English (en) as primary language.
final languageProvider =
    StateNotifierProvider<LanguageNotifier, FoCientLanguage>((ref) {
  return LanguageNotifier(FoCientLanguage.en);
});

class LanguageNotifier extends StateNotifier<FoCientLanguage> {
  LanguageNotifier([super.initial = FoCientLanguage.en]);

  void setLanguage(FoCientLanguage lang) {
    state = lang;
  }

  void toggleLanguage() {
    state = state == FoCientLanguage.en ? FoCientLanguage.id : FoCientLanguage.en;
  }
}

/// Reactive Copywriting Provider based on current App Language
final copywritingProvider = Provider<FoCientCopywriting>((ref) {
  final lang = ref.watch(languageProvider);
  return FoCientCopywriting.of(lang);
});

/// Data-driven Task List Provider starting in a pure EMPTY STATE.
/// Tasks are dynamically populated during user onboarding or loaded via API/local cache.
final taskListProvider =
    StateNotifierProvider<TaskListNotifier, List<MobileTask>>((ref) {
  final repo = ref.watch(focientRepositoryProvider);
  final initial = (!Platform.environment.containsKey('FLUTTER_TEST') && focientLocalStorage.cachedTasks.isNotEmpty)
      ? focientLocalStorage.cachedTasks
      : <MobileTask>[];
  return TaskListNotifier(initial, repo);
});

class TaskListNotifier extends StateNotifier<List<MobileTask>> {
  final FocientRepository? repository;

  TaskListNotifier([List<MobileTask>? initialTasks, this.repository])
      : super(initialTasks ?? (!Platform.environment.containsKey('FLUTTER_TEST') && focientLocalStorage.cachedTasks.isNotEmpty ? focientLocalStorage.cachedTasks : []));

  Future<void> loadFromStorage() async {
    if (Platform.environment.containsKey('FLUTTER_TEST')) return;
    if (repository != null) {
      try {
        final remote = await repository!.getTasks();
        if (remote.isNotEmpty) {
          state = List.unmodifiable(remote);
          return;
        }
      } catch (e) {
        debugPrint('[TaskListNotifier] getTasks error: $e');
      }
    }
    final loaded = await focientLocalStorage.loadTasks();
    if (loaded.isNotEmpty) {
      state = List.unmodifiable(loaded);
    }
  }

  void setTasks(List<MobileTask> tasks) {
    state = List.unmodifiable(tasks);
    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      focientLocalStorage.saveTasks(state);
    }
  }

  Future<void> addTask(MobileTask task) async {
    state = [...state, task];
    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      await focientLocalStorage.saveTasks(state);
    }
    if (repository != null) {
      try {
        await repository!.createTask(task);
      } catch (e) {
        debugPrint('[TaskListNotifier] addTask error: $e');
      }
    }
  }

  Future<void> updateTask(MobileTask updatedTask) async {
    state = [
      for (final task in state)
        if (task.id == updatedTask.id) updatedTask else task
    ];
    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      await focientLocalStorage.saveTasks(state);
    }
    if (repository != null) {
      try {
        await repository!.updateTask(updatedTask);
      } catch (e) {
        debugPrint('[TaskListNotifier] updateTask error: $e');
      }
    }
  }

  Future<void> removeTask(String id) async {
    state = state.where((t) => t.id != id).toList();
    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      await focientLocalStorage.saveTasks(state);
    }
    if (repository != null) {
      try {
        await repository!.deleteTask(id);
      } catch (e) {
        debugPrint('[TaskListNotifier] removeTask error: $e');
      }
    }
  }

  int _computeElapsedSeconds(MobileTask task, DateTime now) {
    final baseSec = task.accumulatedFocusSeconds < 0 ? 0 : task.accumulatedFocusSeconds;
    if (task.isFocusPaused || task.startedAt == null) return baseSec;
    final diff = now.difference(task.startedAt!).inSeconds;
    return diff > 0 ? baseSec + diff : baseSec;
  }

  /// Starts or resumes a focus session with single-active-focus enforcement.
  Future<void> startTask(String id) async {
    final now = DateTime.now();
    MobileTask? startedTask;
    final pausedOthers = <MobileTask>[];

    state = [
      for (final task in state)
        if (task.id == id && !task.isCompleted)
          (() {
            startedTask = task.copyWith(
              status: TaskStatusEnum.inProgress,
              startedAt: now,
              isFocusPaused: false,
            );
            return startedTask!;
          })()
        else if (task.status == TaskStatusEnum.inProgress)
          (() {
            final elapsed = _computeElapsedSeconds(task, now);
            final approxMins = elapsed >= 60 ? (elapsed / 60).round() : task.actualDurationMinutes;
            final stopped = task.copyWith(
              status: TaskStatusEnum.todo,
              clearStartedAt: true,
              isFocusPaused: false,
              accumulatedFocusSeconds: elapsed,
              actualDurationMinutes: approxMins,
            );
            pausedOthers.add(stopped);
            return stopped;
          })()
        else
          task
    ];

    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      await focientLocalStorage.saveTasks(state);
    }
    if (repository != null) {
      for (final other in pausedOthers) {
        try {
          await repository!.updateTask(other);
        } catch (e) {
          debugPrint('[TaskListNotifier] auto-pause other focus task error: $e');
        }
      }
      if (startedTask != null) {
        try {
          await repository!.updateTask(startedTask!);
        } catch (e) {
          debugPrint('[TaskListNotifier] startTask error: $e');
        }
      }
    }
  }

  /// Pauses the active focus session while preserving accumulated elapsed seconds.
  Future<void> pauseTask(String id) async {
    final now = DateTime.now();
    MobileTask? pausedTask;

    state = [
      for (final task in state)
        if (task.id == id && task.status == TaskStatusEnum.inProgress && !task.isFocusPaused)
          (() {
            final elapsed = _computeElapsedSeconds(task, now);
            final approxMins = elapsed >= 60 ? (elapsed / 60).round() : task.actualDurationMinutes;
            pausedTask = task.copyWith(
              status: TaskStatusEnum.inProgress,
              clearStartedAt: true,
              isFocusPaused: true,
              accumulatedFocusSeconds: elapsed,
              actualDurationMinutes: approxMins,
            );
            return pausedTask!;
          })()
        else
          task
    ];

    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      await focientLocalStorage.saveTasks(state);
    }
    if (repository != null && pausedTask != null) {
      try {
        await repository!.updateTask(pausedTask!);
      } catch (e) {
        debugPrint('[TaskListNotifier] pauseTask error: $e');
      }
    }
  }

  Future<void> resumeTask(String id) => startTask(id);

  /// Stops an active/paused focus session and keeps elapsed progress saved on the task.
  Future<void> stopFocusSession(String id) async {
    final now = DateTime.now();
    MobileTask? stoppedTask;

    state = [
      for (final task in state)
        if (task.id == id && task.status == TaskStatusEnum.inProgress)
          (() {
            final elapsed = _computeElapsedSeconds(task, now);
            final approxMins = elapsed >= 60 ? (elapsed / 60).round() : task.actualDurationMinutes;
            stoppedTask = task.copyWith(
              status: TaskStatusEnum.todo,
              clearStartedAt: true,
              isFocusPaused: false,
              accumulatedFocusSeconds: elapsed,
              actualDurationMinutes: approxMins,
            );
            return stoppedTask!;
          })()
        else
          task
    ];

    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      await focientLocalStorage.saveTasks(state);
    }
    if (repository != null && stoppedTask != null) {
      try {
        await repository!.updateTask(stoppedTask!);
      } catch (e) {
        debugPrint('[TaskListNotifier] stopFocusSession error: $e');
      }
    }
  }

  Future<void> toggleComplete(String id, {int? actualDurationMinutes}) async {
    final now = DateTime.now();
    MobileTask? updated;
    state = [
      for (final task in state)
        if (task.id == id)
          (() {
            final nextStatus = task.isCompleted ? TaskStatusEnum.todo : TaskStatusEnum.completed;
            int? resolvedActual = actualDurationMinutes;
            if (nextStatus == TaskStatusEnum.completed && resolvedActual == null) {
              final elapsed = _computeElapsedSeconds(task, now);
              if (elapsed > 0 || task.startedAt != null) {
                resolvedActual = (elapsed / 60).round().clamp(1, 1440);
              } else if (task.actualDurationMinutes != null && task.actualDurationMinutes! > 0) {
                resolvedActual = task.actualDurationMinutes;
              }
            }
            updated = task.copyWith(
              status: nextStatus,
              completedAt: nextStatus == TaskStatusEnum.completed ? now : null,
              clearCompletedAt: nextStatus != TaskStatusEnum.completed,
              clearStartedAt: true,
              isFocusPaused: false,
              accumulatedFocusSeconds: 0,
              actualDurationMinutes: nextStatus == TaskStatusEnum.completed ? resolvedActual : null,
              clearActualDurationMinutes: nextStatus != TaskStatusEnum.completed,
            );
            return updated!;
          })()
        else
          task
    ];
    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      await focientLocalStorage.saveTasks(state);
    }
    if (repository != null && updated != null) {
      try {
        await repository!.updateTask(updated!);
      } catch (e) {
        debugPrint('[TaskListNotifier] toggleComplete error: $e');
      }
    }
  }

  void clear() {
    state = const [];
    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      focientLocalStorage.saveTasks(state);
    }
  }

  void seedSampleTasks() {
    final todayIso = DailyCapacityCalculator.formatLocalIsoDate(DateTime.now());
    state = [
      MobileTask(
        id: 't-1',
        title: 'Create the Annual OKR',
        durationMinutes: 45,
        priority: TaskPriorityEnum.top3,
        energyLevel: EnergyLevelEnum.high,
        status: TaskStatusEnum.todo,
        categoryName: 'Strategic',
        categoryColor: const Color(0xFF7C3AED),
        restMinutes: 10,
        dateDisplay: todayIso,
        startHourDisplay: '09:30',
        focusType: 'Deep Focus',
      ),
      MobileTask(
        id: 't-2',
        title: 'Design Architecture Monorepo',
        durationMinutes: 45,
        priority: TaskPriorityEnum.top3,
        energyLevel: EnergyLevelEnum.high,
        status: TaskStatusEnum.todo,
        categoryName: 'Execution',
        categoryColor: const Color(0xFF0284C7),
        restMinutes: 10,
        dateDisplay: todayIso,
        startHourDisplay: '11:00',
        focusType: 'Deep Focus',
      ),
      MobileTask(
        id: 't-3',
        title: 'Meeting Client Sync',
        durationMinutes: 30,
        priority: TaskPriorityEnum.normal,
        energyLevel: EnergyLevelEnum.medium,
        status: TaskStatusEnum.todo,
        categoryName: 'Meeting',
        categoryColor: const Color(0xFFB45309),
        restMinutes: 10,
        dateDisplay: todayIso,
        startHourDisplay: '14:00',
        focusType: 'Medium',
      ),
      MobileTask(
        id: 't-4',
        title: 'Evening Walk & Recovery',
        durationMinutes: 30,
        priority: TaskPriorityEnum.low,
        energyLevel: EnergyLevelEnum.low,
        status: TaskStatusEnum.todo,
        categoryName: 'Personal',
        categoryColor: const Color(0xFF059669),
        restMinutes: 0,
        needRestAfter: false,
        dateDisplay: todayIso,
        startHourDisplay: '18:00',
        focusType: 'Light',
      ),
    ];
  }

  void toggleTask(String id) {
    state = [
      for (final task in state)
        if (task.id == id)
          task.copyWith(
            status: task.status == TaskStatusEnum.completed
                ? TaskStatusEnum.todo
                : TaskStatusEnum.completed,
          )
        else
          task
    ];
  }

  void reorderTasks(int oldIndex, int newIndex) {
    final list = [...state];
    final item = list.removeAt(oldIndex);
    list.insert(newIndex > oldIndex ? newIndex - 1 : newIndex, item);
    state = list;
  }
}

final top3TasksProvider = Provider<List<MobileTask>>((ref) {
  final tasks = ref.watch(taskListProvider);
  return tasks
      .where((t) =>
          t.priority == TaskPriorityEnum.top3 &&
          !t.isCompleted &&
          !t.isBacklog)
      .take(3)
      .toList();
});

final dailyCapacityMetricsProvider = Provider<DailyCapacityMetrics>((ref) {
  final allTasks = ref.watch(taskListProvider);
  final auth = ref.watch(authProvider);
  final onboarding = ref.watch(onboardingStateProvider);
  final todayIso = DailyCapacityCalculator.formatLocalIsoDate(DateTime.now());

  final todayTasks = allTasks.where((t) {
    if (t.isBacklog) return false;
    final d = t.dateDisplay.trim();
    return d.isEmpty || d == todayIso || d.toLowerCase() == 'today' || d.toLowerCase() == 'hari ini';
  }).toList();

  return DailyCapacityCalculator.calculate(
    dayTasks: todayTasks,
    categories: onboarding.categories,
    workHourStart: auth.user?.startWorkTime ?? onboarding.startHour24 ?? '09:00',
    workHourEnd: auth.user?.endWorkTime ?? onboarding.endHour24 ?? '17:00',
    fallbackCapacityMinutes: auth.user?.dailyCapacityMinutes ?? 480,
  );
});

final dailyCapacityProvider = Provider<Map<String, dynamic>>((ref) {
  final metrics = ref.watch(dailyCapacityMetricsProvider);

  return {
    'allocatedMinutes': metrics.activeCategoryMinutes,
    'capacityMinutes': metrics.capacityMinutes,
    'outsideCategoryMinutes': metrics.outsideCategoryMinutes,
    'overtimeMinutes': metrics.overtimeMinutes,
    'effectiveRestMinutes': metrics.effectiveRestMinutes,
    'percentage': metrics.effectivePercentage,
    'status': metrics.legacyStatusString,
  };
});

/// Data-driven Workload State representing real-time account task capacity and load.
class CurrentWorkloadState {
  final int percent;
  final int allocatedMinutes;
  final int capacityMinutes;
  final int outsideCategoryMinutes;
  final int overtimeMinutes;
  final String status;

  const CurrentWorkloadState({
    required this.percent,
    required this.allocatedMinutes,
    required this.capacityMinutes,
    this.outsideCategoryMinutes = 0,
    this.overtimeMinutes = 0,
    required this.status,
  });
}

/// Dynamic reactive Workload Provider aligned with canonical 3-zone capacity engine.
final currentWorkloadProvider = Provider<CurrentWorkloadState>((ref) {
  final metrics = ref.watch(dailyCapacityMetricsProvider);

  return CurrentWorkloadState(
    percent: metrics.effectivePercentage,
    allocatedMinutes: metrics.activeCategoryMinutes,
    capacityMinutes: metrics.capacityMinutes,
    outsideCategoryMinutes: metrics.outsideCategoryMinutes,
    overtimeMinutes: metrics.overtimeMinutes,
    status: metrics.legacyStatusString,
  );
});

/// Data-driven Planning Provider managing "Your Planning" screen state.
/// Starts in empty state by default; supports seeding populated state for mockups.
final planningProvider =
    StateNotifierProvider<PlanningNotifier, PlanningState>((ref) {
  return PlanningNotifier(PlanningState.empty());
});

class PlanningNotifier extends StateNotifier<PlanningState> {
  PlanningNotifier([PlanningState? initialState])
      : super(initialState ?? PlanningState.empty());

  void setPlanningState(PlanningState newState) {
    state = newState;
  }

  void toggleRebalancerDetail() {
    state = state.copyWith(
      showDetailedRebalancer: !state.showDetailedRebalancer,
    );
  }

  void rescheduleOverloadedTasks() {
    if (state.isRebalanced || state.weeklyDistribution.isEmpty) return;

    int heaviestIdx = -1;
    int lightestIdx = -1;
    for (int i = 0; i < state.weeklyDistribution.length; i++) {
      final d = state.weeklyDistribution[i];
      if (d.percentage > 80 &&
          (heaviestIdx == -1 || d.percentage > state.weeklyDistribution[heaviestIdx].percentage)) {
        heaviestIdx = i;
      }
      if (lightestIdx == -1 || d.percentage < state.weeklyDistribution[lightestIdx].percentage) {
        lightestIdx = i;
      }
    }

    if (heaviestIdx == -1 || lightestIdx == -1 || heaviestIdx == lightestIdx) {
      state = state.copyWith(isRebalanced: true, isScheduleKept: false);
      return;
    }

    final shiftPct = ((state.weeklyDistribution[heaviestIdx].percentage - 75).clamp(5, 25));
    final updatedDistribution = <DailyWorkloadItem>[];
    for (int i = 0; i < state.weeklyDistribution.length; i++) {
      final d = state.weeklyDistribution[i];
      if (i == heaviestIdx) {
        updatedDistribution.add(d.copyWith(percentage: (d.percentage - shiftPct).clamp(0, 100)));
      } else if (i == lightestIdx) {
        updatedDistribution.add(d.copyWith(percentage: (d.percentage + shiftPct).clamp(0, 100)));
      } else {
        updatedDistribution.add(d);
      }
    }

    state = state.copyWith(
      weeklyDistribution: updatedDistribution,
      isRebalanced: true,
      isScheduleKept: false,
    );
  }

  void keepCurrentSchedule() {
    state = state.copyWith(
      isScheduleKept: true,
      isRebalanced: false,
    );
  }

  void scheduleBacklogTask(String id, String targetTime) {
    final updated = state.backlogTasks.map((t) {
      if (t.id == id) {
        return t.copyWith(isScheduled: true, scheduledTime: targetTime);
      }
      return t;
    }).toList();

    state = state.copyWith(
      backlogTasks: updated,
      metrics: state.metrics.copyWith(
        onScheduledTaskCount: state.metrics.onScheduledTaskCount + 1,
      ),
    );
  }

  void addBacklogTask(BacklogTaskItem item) {
    state = state.copyWith(
      backlogTasks: [...state.backlogTasks, item],
    );
  }

  void seedSamplePlanning() {
    state = PlanningState.populatedSample();
  }

  void resetToEmpty() {
    state = PlanningState.empty();
  }
}

