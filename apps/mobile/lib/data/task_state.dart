import 'package:flutter/material.dart';
import '../core/capacity_calculator.dart';

enum TaskStatusEnum { todo, inProgress, needsAdjustment, completed }
enum TaskPriorityEnum { top3, normal, low }
enum EnergyLevelEnum { low, medium, high }
enum MotivationTypeEnum { identityDriven, achievementDriven, disciplineDriven, socialDriven }

class MobileTask {
  final String id;
  final String title;
  final String? notes;
  final int durationMinutes;
  final TaskPriorityEnum priority;
  final EnergyLevelEnum energyLevel;
  final TaskStatusEnum status;
  final DateTime? scheduledStart;
  final String categoryName;
  final Color categoryColor;
  final int restMinutes;
  final String dateDisplay;
  final String startHourDisplay;
  final String focusType;
  final bool isBacklog;
  final bool needRestAfter;
  final bool isRecurring;
  final String recurrencePattern; // 'daily', 'weekdays', 'weekly', 'custom'
  final List<int> recurrenceDays; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  // Execution & Plan-vs-Actual tracking (parity with Prisma & Web)
  final String? plannedDateDisplay;
  final String? plannedStartHourDisplay;
  final int? plannedDurationMinutes;
  final DateTime? startedAt;
  final DateTime? completedAt;
  final int? actualDurationMinutes;
  final int accumulatedFocusSeconds;
  final bool isFocusPaused;
  final int rescheduleCount;
  final DateTime? lastRescheduledAt;
  // Linked task sequence metadata
  final String? linkedGroupId;
  final String? linkedGroupTitle;
  final String? dependsOnTaskId;
  final int? linkedOrder;

  MobileTask({
    required this.id,
    required this.title,
    this.notes,
    required this.durationMinutes,
    this.priority = TaskPriorityEnum.normal,
    this.energyLevel = EnergyLevelEnum.medium,
    this.status = TaskStatusEnum.todo,
    this.scheduledStart,
    this.categoryName = 'Strategic',
    this.categoryColor = const Color(0xFF7C3AED),
    this.restMinutes = 10,
    String? dateDisplay,
    this.startHourDisplay = '09:00',
    this.focusType = 'Medium',
    this.isBacklog = false,
    this.needRestAfter = true,
    this.isRecurring = false,
    this.recurrencePattern = 'daily',
    this.recurrenceDays = const [1, 2, 3, 4, 5],
    this.plannedDateDisplay,
    this.plannedStartHourDisplay,
    this.plannedDurationMinutes,
    this.startedAt,
    this.completedAt,
    this.actualDurationMinutes,
    this.accumulatedFocusSeconds = 0,
    this.isFocusPaused = false,
    this.rescheduleCount = 0,
    this.lastRescheduledAt,
    this.linkedGroupId,
    this.linkedGroupTitle,
    this.dependsOnTaskId,
    this.linkedOrder,
  }) : dateDisplay = dateDisplay ?? DailyCapacityCalculator.formatLocalIsoDate(DateTime.now());

  bool get isCompleted => status == TaskStatusEnum.completed;

  MobileTask copyWith({
    String? title,
    String? notes,
    int? durationMinutes,
    TaskPriorityEnum? priority,
    EnergyLevelEnum? energyLevel,
    TaskStatusEnum? status,
    DateTime? scheduledStart,
    String? categoryName,
    Color? categoryColor,
    int? restMinutes,
    String? dateDisplay,
    String? startHourDisplay,
    String? focusType,
    bool? isBacklog,
    bool? needRestAfter,
    bool? isRecurring,
    String? recurrencePattern,
    List<int>? recurrenceDays,
    String? plannedDateDisplay,
    String? plannedStartHourDisplay,
    int? plannedDurationMinutes,
    DateTime? startedAt,
    bool clearStartedAt = false,
    DateTime? completedAt,
    bool clearCompletedAt = false,
    int? actualDurationMinutes,
    bool clearActualDurationMinutes = false,
    int? accumulatedFocusSeconds,
    bool? isFocusPaused,
    int? rescheduleCount,
    DateTime? lastRescheduledAt,
    String? linkedGroupId,
    String? linkedGroupTitle,
    String? dependsOnTaskId,
    int? linkedOrder,
    bool clearLinkedGroup = false,
    bool clearDependsOnTaskId = false,
  }) {
    return MobileTask(
      id: id,
      title: title ?? this.title,
      notes: notes ?? this.notes,
      durationMinutes: durationMinutes ?? this.durationMinutes,
      priority: priority ?? this.priority,
      energyLevel: energyLevel ?? this.energyLevel,
      status: status ?? this.status,
      scheduledStart: scheduledStart ?? this.scheduledStart,
      categoryName: categoryName ?? this.categoryName,
      categoryColor: categoryColor ?? this.categoryColor,
      restMinutes: restMinutes ?? this.restMinutes,
      dateDisplay: dateDisplay ?? this.dateDisplay,
      startHourDisplay: startHourDisplay ?? this.startHourDisplay,
      focusType: focusType ?? this.focusType,
      isBacklog: isBacklog ?? this.isBacklog,
      needRestAfter: needRestAfter ?? this.needRestAfter,
      isRecurring: isRecurring ?? this.isRecurring,
      recurrencePattern: recurrencePattern ?? this.recurrencePattern,
      recurrenceDays: recurrenceDays ?? this.recurrenceDays,
      plannedDateDisplay: plannedDateDisplay ?? this.plannedDateDisplay,
      plannedStartHourDisplay: plannedStartHourDisplay ?? this.plannedStartHourDisplay,
      plannedDurationMinutes: plannedDurationMinutes ?? this.plannedDurationMinutes,
      startedAt: clearStartedAt ? null : (startedAt ?? this.startedAt),
      completedAt: clearCompletedAt ? null : (completedAt ?? this.completedAt),
      actualDurationMinutes: clearActualDurationMinutes
          ? null
          : (actualDurationMinutes ?? this.actualDurationMinutes),
      accumulatedFocusSeconds: accumulatedFocusSeconds ?? this.accumulatedFocusSeconds,
      isFocusPaused: isFocusPaused ?? this.isFocusPaused,
      rescheduleCount: rescheduleCount ?? this.rescheduleCount,
      lastRescheduledAt: lastRescheduledAt ?? this.lastRescheduledAt,
      linkedGroupId: clearLinkedGroup ? null : (linkedGroupId ?? this.linkedGroupId),
      linkedGroupTitle: clearLinkedGroup ? null : (linkedGroupTitle ?? this.linkedGroupTitle),
      dependsOnTaskId: clearDependsOnTaskId ? null : (dependsOnTaskId ?? this.dependsOnTaskId),
      linkedOrder: clearLinkedGroup ? null : (linkedOrder ?? this.linkedOrder),
    );
  }
}

/// FoCient Mobile Task & Capacity State Manager
class TaskState extends ChangeNotifier {
  final dynamic repository;
  final List<MobileTask> _tasks = [];
  int _dailyCapacityMinutes = 480;

  TaskState({this.repository});

  List<MobileTask> get tasks => List.unmodifiable(_tasks);

  List<MobileTask> get top3Tasks =>
      _tasks.where((t) => !t.isCompleted && t.priority == TaskPriorityEnum.top3).take(3).toList();

  DailyCapacityMetrics get capacityMetrics => DailyCapacityCalculator.calculate(
        dayTasks: _tasks,
        fallbackCapacityMinutes: _dailyCapacityMinutes,
      );

  int get allocatedMinutes => capacityMetrics.activeCategoryMinutes;

  int get dailyCapacityMinutes => _dailyCapacityMinutes;

  int get capacityPercentage => capacityMetrics.effectivePercentage;

  bool get isOverloaded => capacityMetrics.isOverCapacity || capacityPercentage > 95;

  void addTask(MobileTask task) {
    _tasks.add(task);
    if (repository != null) {
      try {
        repository.createTask(task);
      } catch (_) {}
    }
    notifyListeners();
  }

  void toggleTaskComplete(String taskId, bool isCompleted) {
    final index = _tasks.indexWhere((t) => t.id == taskId);
    if (index != -1) {
      _tasks[index] = _tasks[index].copyWith(
        status: isCompleted ? TaskStatusEnum.completed : TaskStatusEnum.todo,
        completedAt: isCompleted ? DateTime.now() : null,
        clearCompletedAt: !isCompleted,
        isFocusPaused: false,
      );
      if (repository != null) {
        try {
          repository.updateTask(_tasks[index]);
        } catch (_) {}
      }
      notifyListeners();
    }
  }

  void setDailyCapacity(int minutes) {
    _dailyCapacityMinutes = minutes;
    notifyListeners();
  }
}
