import 'dart:convert';
import 'package:flutter/material.dart';
import 'task_state.dart';

class TaskDtoMapper {
  static final Map<String, Color> _defaultColors = {
    'Strategic': const Color(0xFF7C3AED),
    'Execution': const Color(0xFF0284C7),
    'Meeting': const Color(0xFFD97706),
    'Operation': const Color(0xFF0D9488),
    'Personal': const Color(0xFF059669),
  };

  static List<int> _parseRecurrenceDays(dynamic raw) {
    if (raw == null) return const [1, 2, 3, 4, 5];
    if (raw is List) {
      final parsed = raw
          .map((e) => e is num ? e.toInt() : int.tryParse(e.toString()))
          .whereType<int>()
          .toList();
      return parsed.isNotEmpty ? parsed : const [1, 2, 3, 4, 5];
    }
    if (raw is String && raw.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(raw);
        if (decoded is List) {
          final parsed = decoded
              .map((e) => e is num ? e.toInt() : int.tryParse(e.toString()))
              .whereType<int>()
              .toList();
          if (parsed.isNotEmpty) return parsed;
        }
      } catch (_) {
        final csv = raw
            .split(',')
            .map((e) => int.tryParse(e.trim()))
            .whereType<int>()
            .toList();
        if (csv.isNotEmpty) return csv;
      }
    }
    return const [1, 2, 3, 4, 5];
  }

  static MobileTask fromJson(Map<String, dynamic> json) {
    TaskPriorityEnum priority = TaskPriorityEnum.normal;
    if (json['priority'] == 'TOP_3' || json['priority'] == 'top3') {
      priority = TaskPriorityEnum.top3;
    } else if (json['priority'] == 'LOW' || json['priority'] == 'low') {
      priority = TaskPriorityEnum.low;
    }

    TaskStatusEnum status = TaskStatusEnum.todo;
    if (json['status'] == 'IN_PROGRESS') {
      status = TaskStatusEnum.inProgress;
    } else if (json['status'] == 'NEEDS_ADJUSTMENT') {
      status = TaskStatusEnum.needsAdjustment;
    } else if (json['status'] == 'COMPLETED') {
      status = TaskStatusEnum.completed;
    }

    EnergyLevelEnum energyLevel = EnergyLevelEnum.medium;
    if (json['energyLevel'] == 'HIGH') {
      energyLevel = EnergyLevelEnum.high;
    } else if (json['energyLevel'] == 'LOW') {
      energyLevel = EnergyLevelEnum.low;
    }

    final catName = json['categoryName'] as String? ??
        json['category'] as String? ??
        'Strategic';

    Color catColor = _defaultColors[catName] ?? const Color(0xFF7C3AED);
    if (json['categoryColor'] != null) {
      final hex = json['categoryColor'].toString().replaceAll('#', '');
      if (hex.length == 6) {
        final parsedColor = int.tryParse('FF$hex', radix: 16);
        if (parsedColor != null) {
          catColor = Color(parsedColor);
        }
      }
    }

    final todayIso = DateTime.now().toIso8601String().split('T')[0];

    return MobileTask(
      id: json['id'] as String? ?? 'task-${DateTime.now().millisecondsSinceEpoch}',
      title: json['title'] as String? ?? '',
      notes: json['notes'] as String?,
      durationMinutes: (json['durationMinutes'] as num?)?.toInt() ?? 30,
      priority: priority,
      energyLevel: energyLevel,
      status: status,
      scheduledStart: json['scheduledStart'] != null
          ? DateTime.tryParse(json['scheduledStart'] as String)
          : (json['startTime'] != null ? DateTime.tryParse(json['startTime'] as String) : null),
      categoryName: catName,
      categoryColor: catColor,
      restMinutes: (json['restMinutes'] as num?)?.toInt() ?? 10,
      dateDisplay: json['dateDisplay'] as String? ??
          (json['targetDate'] != null ? json['targetDate'].toString().split('T')[0] : todayIso),
      startHourDisplay: json['startHourDisplay'] as String? ?? '',
      focusType: json['focusType'] as String? ??
          (energyLevel == EnergyLevelEnum.high
              ? 'Deep Focus'
              : energyLevel == EnergyLevelEnum.low
                  ? 'Light'
                  : 'Medium'),
      isBacklog: json['isBacklog'] as bool? ?? false,
      needRestAfter: json['needRestAfter'] as bool? ?? true,
      isRecurring: json['isRecurring'] as bool? ?? false,
      recurrencePattern: json['recurrencePattern'] as String? ?? 'daily',
      recurrenceDays: _parseRecurrenceDays(json['recurrenceDays']),
      plannedDateDisplay: json['plannedDateDisplay'] as String?,
      plannedStartHourDisplay: json['plannedStartHourDisplay'] as String?,
      plannedDurationMinutes: (json['plannedDurationMinutes'] as num?)?.toInt(),
      startedAt: json['startedAt'] != null ? DateTime.tryParse(json['startedAt'].toString()) : null,
      completedAt: json['completedAt'] != null ? DateTime.tryParse(json['completedAt'].toString()) : null,
      actualDurationMinutes: (json['actualDurationMinutes'] as num?)?.toInt(),
      accumulatedFocusSeconds: (json['accumulatedFocusSeconds'] as num?)?.toInt() ??
          (status != TaskStatusEnum.completed && json['actualDurationMinutes'] is num
              ? ((json['actualDurationMinutes'] as num).toInt() * 60)
              : 0),
      isFocusPaused: json['isFocusPaused'] as bool? ??
          (status == TaskStatusEnum.inProgress && json['startedAt'] == null),
      rescheduleCount: (json['rescheduleCount'] as num?)?.toInt() ?? 0,
      lastRescheduledAt: json['lastRescheduledAt'] != null
          ? DateTime.tryParse(json['lastRescheduledAt'].toString())
          : null,
      linkedGroupId: json['linkedGroupId'] as String?,
      linkedGroupTitle: json['linkedGroupTitle'] as String?,
      dependsOnTaskId: json['dependsOnTaskId'] as String?,
      linkedOrder: (json['linkedOrder'] as num?)?.toInt(),
    );
  }

  static Map<String, dynamic> toJson(MobileTask task) {
    final String statusString;
    switch (task.status) {
      case TaskStatusEnum.completed:
        statusString = 'COMPLETED';
        break;
      case TaskStatusEnum.inProgress:
        statusString = 'IN_PROGRESS';
        break;
      case TaskStatusEnum.needsAdjustment:
        statusString = 'NEEDS_ADJUSTMENT';
        break;
      case TaskStatusEnum.todo:
        statusString = 'TODO';
        break;
    }

    return {
      'id': task.id,
      'title': task.title,
      'notes': task.notes,
      'durationMinutes': task.durationMinutes,
      'priority': task.priority == TaskPriorityEnum.top3
          ? 'TOP_3'
          : (task.priority == TaskPriorityEnum.low ? 'LOW' : 'REGULAR'),
      'energyLevel': task.energyLevel == EnergyLevelEnum.high
          ? 'HIGH'
          : (task.energyLevel == EnergyLevelEnum.low ? 'LOW' : 'MEDIUM'),
      'status': statusString,
      'scheduledStart': task.scheduledStart?.toIso8601String(),
      'category': task.categoryName,
      'categoryName': task.categoryName,
      'categoryColor': '#${task.categoryColor.toARGB32().toRadixString(16).substring(2)}',
      'restMinutes': task.restMinutes,
      'dateDisplay': task.dateDisplay,
      'startHourDisplay': task.startHourDisplay,
      'focusType': task.focusType,
      'isBacklog': task.isBacklog,
      'needRestAfter': task.needRestAfter,
      'isRecurring': task.isRecurring,
      'recurrencePattern': task.recurrencePattern,
      'recurrenceDays': task.recurrenceDays,
      'plannedDateDisplay': task.plannedDateDisplay,
      'plannedStartHourDisplay': task.plannedStartHourDisplay,
      'plannedDurationMinutes': task.plannedDurationMinutes,
      'startedAt': task.startedAt?.toIso8601String(),
      'completedAt': task.completedAt?.toIso8601String(),
      'actualDurationMinutes': task.actualDurationMinutes,
      'rescheduleCount': task.rescheduleCount,
      'lastRescheduledAt': task.lastRescheduledAt?.toIso8601String(),
      'linkedGroupId': task.linkedGroupId,
      'linkedGroupTitle': task.linkedGroupTitle,
      'dependsOnTaskId': task.dependsOnTaskId,
      'linkedOrder': task.linkedOrder,
    };
  }
}
