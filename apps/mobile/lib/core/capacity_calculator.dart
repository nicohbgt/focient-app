import '../data/task_state.dart';
import '../data/workspace_category.dart';

enum CapacityTierEnum {
  empty,
  outsideActive,
  light,
  optimal,
  nearCapacity,
  full,
  overCapacity,
}

class DailyCapacityMetrics {
  final int capacityMinutes;
  final int activeCategoryMinutes;
  final int completedActiveCategoryMinutes;
  final int remainingActiveCategoryMinutes;
  final int inProgressMinutes;
  final int effectiveRestMinutes;
  final int outsideCategoryMinutes;
  final int overtimeMinutes;
  final int overtimeTaskCount;
  final int effectivePercentage;
  final CapacityTierEnum statusTier;
  final bool isOverCapacity;
  final bool hasOvertime;

  const DailyCapacityMetrics({
    required this.capacityMinutes,
    required this.activeCategoryMinutes,
    required this.completedActiveCategoryMinutes,
    required this.remainingActiveCategoryMinutes,
    required this.inProgressMinutes,
    required this.effectiveRestMinutes,
    required this.outsideCategoryMinutes,
    required this.overtimeMinutes,
    required this.overtimeTaskCount,
    required this.effectivePercentage,
    required this.statusTier,
    required this.isOverCapacity,
    required this.hasOvertime,
  });

  String get legacyStatusString {
    switch (statusTier) {
      case CapacityTierEnum.empty:
        return 'EMPTY';
      case CapacityTierEnum.outsideActive:
      case CapacityTierEnum.light:
        return 'LIGHT';
      case CapacityTierEnum.optimal:
        return 'OPTIMAL';
      case CapacityTierEnum.nearCapacity:
        return 'NEAR_CAPACITY';
      case CapacityTierEnum.full:
      case CapacityTierEnum.overCapacity:
        return 'OVERLOAD';
    }
  }
}

/// Canonical 3-zone Daily Capacity Calculator for Flutter Mobile,
/// aligned 1:1 with `@focient/engine` (`packages/engine/src/capacity.ts`).
class DailyCapacityCalculator {
  static const List<String> _outsideActiveKeywords = [
    'personal',
    'pribadi',
    'family',
    'keluarga',
    'hobby',
    'hobi',
    'health',
    'kesehatan',
    'sport',
    'olahraga',
    'lifestyle',
    'life',
    'rest',
    'istirahat',
    'errand',
    'rumah',
  ];

  static int? parseTime24ToMinutes(String? timeStr) {
    if (timeStr == null) return null;
    final trimmed = timeStr.trim();
    if (trimmed.isEmpty || !trimmed.contains(':')) return null;
    final parts = trimmed.split(':');
    if (parts.length != 2) return null;
    final h = int.tryParse(parts[0].trim());
    final m = int.tryParse(parts[1].trim());
    if (h == null || m == null || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  static String formatLocalIsoDate(DateTime date) {
    final y = date.year.toString().padLeft(4, '0');
    final m = date.month.toString().padLeft(2, '0');
    final d = date.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  static String formatReadableDate(DateTime date) {
    const weekdays = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ];
    const months = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    final wd = weekdays[(date.weekday - 1).clamp(0, 6)];
    final mo = months[(date.month - 1).clamp(0, 11)];
    return '$wd, $mo ${date.day}, ${date.year}';
  }

  static int calculateWorkCapacityMinutes({
    String? workHourStart,
    String? workHourEnd,
    int fallbackMinutes = 480,
  }) {
    final startMin = parseTime24ToMinutes(workHourStart);
    final endMin = parseTime24ToMinutes(workHourEnd);
    if (startMin == null || endMin == null) {
      return fallbackMinutes.clamp(60, 1440);
    }
    final diff = endMin - startMin;
    if (diff < 60) return fallbackMinutes.clamp(60, 1440);
    return diff.clamp(60, 1440);
  }

  static CategoryScheduleWindow resolveScheduleWindowByName(String? categoryName) {
    final norm = (categoryName ?? '').trim().toLowerCase();
    if (norm.isEmpty) return CategoryScheduleWindow.activeHours;
    for (final kw in _outsideActiveKeywords) {
      if (norm == kw || norm.contains(kw)) {
        return CategoryScheduleWindow.outsideActiveHours;
      }
    }
    return CategoryScheduleWindow.activeHours;
  }

  static CategoryScheduleWindow resolveTaskScheduleWindow(
    MobileTask task,
    List<WorkspaceCategory> categories,
  ) {
    final target = task.categoryName.trim().toLowerCase();
    if (target.isNotEmpty) {
      for (final cat in categories) {
        if (cat.name.trim().toLowerCase() == target) {
          return cat.scheduleWindow;
        }
      }
    }
    return resolveScheduleWindowByName(task.categoryName);
  }

  static int computeOutsideActiveHoursMinutes(
    String? startHourDisplay,
    int durationMinutes,
    int workStartMin,
    int workEndMin,
  ) {
    if (durationMinutes <= 0) return 0;
    final startMin = parseTime24ToMinutes(startHourDisplay);
    if (startMin == null) return 0;
    final endMin = startMin + durationMinutes;
    final overlapStart = startMin > workStartMin ? startMin : workStartMin;
    final overlapEnd = endMin < workEndMin ? endMin : workEndMin;
    final insideMinutes = (overlapEnd - overlapStart).clamp(0, durationMinutes);
    return (durationMinutes - insideMinutes).clamp(0, durationMinutes);
  }

  static int calculateEffectiveRestMinutes(
    List<MobileTask> nonBacklogTasks,
    int workEndMin,
  ) {
    if (nonBacklogTasks.isEmpty) return 0;
    final ordered = List<MobileTask>.from(nonBacklogTasks)
      ..sort((a, b) {
        final sA = parseTime24ToMinutes(a.startHourDisplay) ?? 9999;
        final sB = parseTime24ToMinutes(b.startHourDisplay) ?? 9999;
        return sA.compareTo(sB);
      });

    int totalRest = 0;
    for (int i = 0; i < ordered.length; i++) {
      final t = ordered[i];
      if (!t.needRestAfter || t.restMinutes <= 0) continue;
      final isLastTask = i == ordered.length - 1;
      final startMin = parseTime24ToMinutes(t.startHourDisplay);
      if (isLastTask && startMin != null) {
        final endMin = startMin + t.durationMinutes;
        if (endMin >= workEndMin - 15) {
          continue;
        }
      }
      totalRest += t.restMinutes;
    }
    return totalRest;
  }

  static CapacityTierEnum classifyTier({
    required int effectivePercentage,
    required int activeCategoryMinutes,
    required int outsideCategoryMinutes,
  }) {
    if (activeCategoryMinutes == 0 && outsideCategoryMinutes == 0) {
      return CapacityTierEnum.empty;
    }
    if (effectivePercentage == 0 && outsideCategoryMinutes > 0) {
      return CapacityTierEnum.outsideActive;
    }
    if (effectivePercentage < 50) return CapacityTierEnum.light;
    if (effectivePercentage <= 80) return CapacityTierEnum.optimal;
    if (effectivePercentage <= 95) return CapacityTierEnum.nearCapacity;
    if (effectivePercentage <= 100) return CapacityTierEnum.full;
    return CapacityTierEnum.overCapacity;
  }

  static DailyCapacityMetrics calculate({
    required List<MobileTask> dayTasks,
    List<WorkspaceCategory> categories = const [],
    String? workHourStart,
    String? workHourEnd,
    int fallbackCapacityMinutes = 480,
  }) {
    final capacityMinutes = calculateWorkCapacityMinutes(
      workHourStart: workHourStart,
      workHourEnd: workHourEnd,
      fallbackMinutes: fallbackCapacityMinutes,
    );
    final workStartMin = parseTime24ToMinutes(workHourStart ?? '09:00') ?? 540;
    final rawWorkEnd = parseTime24ToMinutes(workHourEnd ?? '17:00') ?? 1020;
    final workEndMin = rawWorkEnd > workStartMin ? rawWorkEnd : workStartMin + capacityMinutes;

    int activeCategoryMinutes = 0;
    int completedActiveCategoryMinutes = 0;
    int remainingActiveCategoryMinutes = 0;
    int inProgressMinutes = 0;
    int outsideCategoryMinutes = 0;
    int overtimeMinutes = 0;
    int overtimeTaskCount = 0;

    final nonBacklog = dayTasks.where((t) => !t.isBacklog).toList();

    for (final task in nonBacklog) {
      final duration = task.durationMinutes < 0 ? 0 : task.durationMinutes;
      final windowMode = resolveTaskScheduleWindow(task, categories);

      if (task.status == TaskStatusEnum.inProgress) {
        inProgressMinutes += duration;
      }

      if (windowMode == CategoryScheduleWindow.outsideActiveHours) {
        outsideCategoryMinutes += duration;
        continue;
      }

      activeCategoryMinutes += duration;
      if (task.isCompleted) {
        completedActiveCategoryMinutes += duration;
      } else {
        remainingActiveCategoryMinutes += duration;
      }

      final taskOvertime = computeOutsideActiveHoursMinutes(
        task.startHourDisplay,
        duration,
        workStartMin,
        workEndMin,
      );
      if (taskOvertime > 0) {
        overtimeMinutes += taskOvertime;
        overtimeTaskCount += 1;
      }
    }

    final effectiveRestMinutes = calculateEffectiveRestMinutes(nonBacklog, workEndMin);
    final basePct =
        capacityMinutes > 0 ? ((activeCategoryMinutes / capacityMinutes) * 100).round() : 0;

    int effectivePercentage = basePct;
    if (overtimeMinutes > 0) {
      final overtimePct = (((capacityMinutes + overtimeMinutes) / capacityMinutes) * 100).round();
      effectivePercentage = [basePct, overtimePct, 101].reduce((a, b) => a > b ? a : b);
    }

    final statusTier = classifyTier(
      effectivePercentage: effectivePercentage,
      activeCategoryMinutes: activeCategoryMinutes,
      outsideCategoryMinutes: outsideCategoryMinutes,
    );

    return DailyCapacityMetrics(
      capacityMinutes: capacityMinutes,
      activeCategoryMinutes: activeCategoryMinutes,
      completedActiveCategoryMinutes: completedActiveCategoryMinutes,
      remainingActiveCategoryMinutes: remainingActiveCategoryMinutes,
      inProgressMinutes: inProgressMinutes,
      effectiveRestMinutes: effectiveRestMinutes,
      outsideCategoryMinutes: outsideCategoryMinutes,
      overtimeMinutes: overtimeMinutes,
      overtimeTaskCount: overtimeTaskCount,
      effectivePercentage: effectivePercentage,
      statusTier: statusTier,
      isOverCapacity: effectivePercentage > 100,
      hasOvertime: overtimeMinutes > 0,
    );
  }
}
