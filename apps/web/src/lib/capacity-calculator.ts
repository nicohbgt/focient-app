import { calculateCapacityMinutes, parseTime24ToMinutes } from './date-utils.js';
import type {
  CapacityTier,
  CategoryScheduleWindow,
  MobileTask,
  WorkspaceCategory,
} from '../state/focient-types.js';
import { resolveCategoryScheduleWindow, resolveCategoryScheduleWindowByName } from '../state/focient-defaults.js';

export interface DailyCapacityMetrics {
  capacityMinutes: number;
  /**
   * Total focus duration (minutes) of ALL scheduled Active Hours tasks for the day
   * (completed + in-progress + pending). Rest buffers are NEVER added here so the
   * percentage stays realistic and 100% identical across Dashboard, Sidebar, Today's Plan, and Insights.
   */
  activeCategoryMinutes: number;
  /** Completed portion of Active Hours focus minutes on that day. */
  completedActiveCategoryMinutes: number;
  /** Remaining (todo + in-progress) portion of Active Hours focus minutes on that day. */
  remainingActiveCategoryMinutes: number;
  /** Minutes of tasks currently marked as inProgress on that day. */
  inProgressMinutes: number;
  /**
   * Realistic protected rest break minutes for the day, displayed separately from capacity %.
   * Excludes trailing rest after the final task of a multi-task day and caps redundant rest
   * when an existing chronological gap is already larger than the configured break.
   */
  effectiveRestMinutes: number;
  /** Total minutes of tasks belonging to Outside Active Hours categories (flexible zone between Active & Quiet Hours). */
  outsideCategoryMinutes: number;
  /** Minutes of Active Hours category tasks scheduled outside [workHourStart, workHourEnd] (overtime / lembur). */
  overtimeMinutes: number;
  /** Number of Active Hours category tasks scheduled partially or fully outside Active Hours. */
  overtimeTaskCount: number;
  /** Effective capacity percentage (uncapped: exceeds 100% when Active Hours tasks run outside Active Hours or exceed daily capacity). */
  effectivePercentage: number;
  /** Unified status tier shared by Dashboard, Sidebar, Today's Plan, Insights, and API. */
  statusTier: CapacityTier;
  /** True when effectivePercentage > 100%. */
  isOverCapacity: boolean;
  /** True when at least 1 minute of Active Hours work is scheduled outside Active Hours. */
  hasOvertime: boolean;
  /** Available flexible gap minutes outside Active Hours and outside Quiet Hours (per 24h day). */
  flexibleGapMinutes: number;
}

export interface DailyCapacityOptions {
  workHourStart?: string | null;
  workHourEnd?: string | null;
  quietHourStart?: string | null;
  quietHourEnd?: string | null;
  quietHourEnabled?: boolean;
}

export interface UnifiedCapacityVisuals {
  tier: CapacityTier;
  label: string;
  barColorClass: string;
  badgeColorClass: string;
  dotColorHex: string;
}

/**
 * Resolves the scheduleWindow ('active_hours' | 'outside_active_hours') for a given task
 * by matching its categoryName against the user's configured categories (with name-based fallback).
 */
export function resolveTaskScheduleWindow(
  task: Pick<MobileTask, 'categoryName'>,
  categories: readonly Partial<WorkspaceCategory>[]
): CategoryScheduleWindow {
  const matched = categories.find(
    (c) => c.name && task.categoryName && c.name.trim().toLowerCase() === task.categoryName.trim().toLowerCase()
  );
  if (matched) {
    return resolveCategoryScheduleWindow(matched);
  }
  return resolveCategoryScheduleWindowByName(task.categoryName);
}

/**
 * Computes how many minutes of a task interval [startMin, startMin + duration] fall outside [workStart, workEnd].
 */
export function computeOutsideActiveHoursMinutes(
  startHourDisplay: string | undefined | null,
  durationMinutes: number,
  workStartMin: number,
  workEndMin: number
): number {
  const duration = Math.max(0, durationMinutes || 0);
  if (duration === 0) return 0;
  const startMin = parseTime24ToMinutes(startHourDisplay);
  if (startMin === null) return 0;

  const endMin = startMin + duration;
  const overlapStart = Math.max(startMin, workStartMin);
  const overlapEnd = Math.min(endMin, workEndMin);
  const insideMinutes = Math.max(0, overlapEnd - overlapStart);
  return Math.max(0, duration - insideMinutes);
}

/**
 * Computes the total minutes in a 24h day available in the 3rd zone:
 * the gap outside Active Hours and outside Quiet Hours (where `outside_active_hours` tasks fit naturally).
 */
export function calculateFlexibleGapMinutes(options: DailyCapacityOptions): number {
  const activeCapacity = calculateCapacityMinutes(options.workHourStart, options.workHourEnd);
  let quietMinutes = 0;

  if (options.quietHourEnabled !== false && options.quietHourStart && options.quietHourEnd) {
    const qStart = parseTime24ToMinutes(options.quietHourStart);
    const qEnd = parseTime24ToMinutes(options.quietHourEnd);
    if (qStart !== null && qEnd !== null && qStart !== qEnd) {
      quietMinutes = qEnd > qStart ? qEnd - qStart : 1440 - qStart + qEnd;
    }
  }

  return Math.max(0, 1440 - activeCapacity - quietMinutes);
}

/**
 * Computes realistic rest break minutes for a day's scheduled tasks:
 * - Only considers non-backlog tasks with `needRestAfter !== false` and `restMinutes > 0`.
 * - For multi-task days, rest breaks belong between consecutive tasks (no redundant trailing break
 *   charged after the final task of the day).
 * - Never counts toward work capacity percentage.
 */
export function calculateEffectiveRestMinutes(
  dayTasks: readonly MobileTask[],
  workEndMin?: number
): number {
  const scheduled = dayTasks
    .filter((t) => !t.isBacklog)
    .map((t) => ({
      startMin: parseTime24ToMinutes(t.startHourDisplay),
      duration: Math.max(0, t.durationMinutes || 0),
      rest: t.needRestAfter === false ? 0 : Math.max(0, t.restMinutes || 0),
    }))
    .sort((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999));

  if (scheduled.length === 0) return 0;

  if (scheduled.length === 1) {
    const single = scheduled[0];
    if (single.rest <= 0) return 0;
    // If single task ends at or after workEnd, trailing rest after workday is unnecessary
    if (
      workEndMin !== undefined &&
      single.startMin !== null &&
      single.startMin + single.duration >= workEndMin
    ) {
      return 0;
    }
    return single.rest;
  }

  let totalRest = 0;
  for (let i = 0; i < scheduled.length - 1; i++) {
    const cur = scheduled[i];
    if (cur.rest <= 0) continue;
    const next = scheduled[i + 1];
    if (cur.startMin !== null && next.startMin !== null) {
      const gap = next.startMin - (cur.startMin + cur.duration);
      // If there is a natural gap between tasks, count up to configured rest; if tasks touch/overlap, count configured rest as needed buffer
      totalRest += gap > 0 ? Math.min(cur.rest, gap) : cur.rest;
    } else {
      totalRest += cur.rest;
    }
  }
  return totalRest;
}

/**
 * Classifies capacity percentage into one canonical tier used across Dashboard,
 * Sidebar Indicator, Today's Plan, Insights, and API responses.
 */
export function classifyCapacityTier(
  effectivePercentage: number,
  activeCategoryMinutes: number,
  outsideCategoryMinutes: number
): CapacityTier {
  if (activeCategoryMinutes === 0 && outsideCategoryMinutes === 0) {
    return 'EMPTY';
  }
  if (effectivePercentage === 0 && outsideCategoryMinutes > 0) {
    return 'OUTSIDE_ACTIVE';
  }
  if (effectivePercentage < 50) return 'LIGHT';
  if (effectivePercentage <= 80) return 'OPTIMAL';
  if (effectivePercentage <= 95) return 'NEAR_CAPACITY';
  if (effectivePercentage <= 100) return 'FULL';
  return 'OVER_CAPACITY';
}

/**
 * Returns unified labels, progress bar classes, badge classes, and sidebar dot hex
 * for a given DailyCapacityMetrics snapshot.
 */
export function getUnifiedCapacityVisuals(
  metrics: Pick<
    DailyCapacityMetrics,
    'statusTier' | 'effectivePercentage' | 'overtimeMinutes' | 'hasOvertime'
  >,
  language: 'id' | 'en' = 'id'
): UnifiedCapacityVisuals {
  switch (metrics.statusTier) {
    case 'EMPTY':
      return {
        tier: 'EMPTY',
        label: language === 'id' ? 'Kosong' : 'Empty Plan',
        barColorClass: 'bg-slate-300',
        badgeColorClass: 'bg-slate-100 text-slate-700 border-slate-200',
        dotColorHex: '#94A3B8',
      };
    case 'OUTSIDE_ACTIVE':
      return {
        tier: 'OUTSIDE_ACTIVE',
        label: language === 'id' ? 'Luar Jam Aktif' : 'Outside Active',
        barColorClass: 'bg-emerald-500',
        badgeColorClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotColorHex: '#10B981',
      };
    case 'LIGHT':
      return {
        tier: 'LIGHT',
        label: language === 'id' ? 'Ringan' : 'Light',
        barColorClass: 'bg-emerald-500',
        badgeColorClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotColorHex: '#14B8A6',
      };
    case 'OPTIMAL':
      return {
        tier: 'OPTIMAL',
        label: 'Optimal',
        barColorClass: 'bg-blue-600',
        badgeColorClass: 'bg-blue-50 text-blue-700 border-blue-200',
        dotColorHex: '#3B82F6',
      };
    case 'NEAR_CAPACITY':
      return {
        tier: 'NEAR_CAPACITY',
        label: language === 'id' ? 'Mendekati Batas' : 'Near Capacity',
        barColorClass: 'bg-amber-500',
        badgeColorClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotColorHex: '#D97706',
      };
    case 'FULL':
      return {
        tier: 'FULL',
        label: language === 'id' ? 'Kapasitas Penuh' : 'Full Capacity',
        barColorClass: 'bg-amber-600',
        badgeColorClass: 'bg-amber-100 text-amber-900 border-amber-300',
        dotColorHex: '#D97706',
      };
    case 'OVER_CAPACITY':
    default:
      return {
        tier: 'OVER_CAPACITY',
        label:
          metrics.hasOvertime || metrics.overtimeMinutes > 0
            ? language === 'id'
              ? 'Melebihi Kapasitas (Lembur)'
              : 'Over Capacity (Overtime)'
            : language === 'id'
            ? 'Melebihi Kapasitas'
            : 'Over Capacity',
        barColorClass: 'bg-amber-700',
        badgeColorClass: 'bg-amber-100 text-amber-950 border-amber-400',
        dotColorHex: '#B45309',
      };
  }
}

/**
 * Single Source of Truth for daily workload & capacity across the entire FoCient app:
 * Dashboard Capacity Meter, Sidebar Capacity Indicator, Today's Plan 7-Day Chart,
 * Insights 7-Day Chart, Task List Interpretation Card, and /api/workload.
 *
 * Rules:
 * - Includes ALL non-backlog tasks scheduled for that day (completed + in-progress + todo)
 *   so capacity reflects the true day's workload consistently from morning to evening.
 * - Tasks in `outside_active_hours` categories belong to the flexible zone between Active Hours
 *   and Quiet Hours and NEVER inflate active work capacity % or trigger work-overtime (>100%).
 * - Rest buffers (`restMinutes`) are NEVER added to capacity %; they are reported separately
 *   as `effectiveRestMinutes` so rest breaks never artificially push work load to 100%.
 * - If any `active_hours` task runs outside [workHourStart, workHourEnd], those minutes count as
 *   overtime (`overtimeMinutes`) and push `effectivePercentage` strictly above 100% (`min 101%`).
 */
export function calculateDailyCapacityMetrics(
  dayTasks: readonly MobileTask[],
  categories: readonly Partial<WorkspaceCategory>[],
  options: DailyCapacityOptions
): DailyCapacityMetrics {
  const workStart = parseTime24ToMinutes(options.workHourStart) ?? 9 * 60;
  const rawWorkEnd = parseTime24ToMinutes(options.workHourEnd) ?? 17 * 60;
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 59, workStart + 480);
  const capacityMinutes = Math.max(1, calculateCapacityMinutes(options.workHourStart, options.workHourEnd));

  let activeCategoryMinutes = 0;
  let completedActiveCategoryMinutes = 0;
  let remainingActiveCategoryMinutes = 0;
  let inProgressMinutes = 0;
  let outsideCategoryMinutes = 0;
  let overtimeMinutes = 0;
  let overtimeTaskCount = 0;

  for (const task of dayTasks) {
    if (task.isBacklog) continue;
    const duration = Math.max(0, task.durationMinutes || 0);
    const windowMode = resolveTaskScheduleWindow(task, categories);

    if (task.status === 'inProgress') {
      inProgressMinutes += duration;
    }

    if (windowMode === 'outside_active_hours') {
      outsideCategoryMinutes += duration;
      continue;
    }

    activeCategoryMinutes += duration;
    if (task.status === 'completed') {
      completedActiveCategoryMinutes += duration;
    } else {
      remainingActiveCategoryMinutes += duration;
    }

    const outsidePortion = computeOutsideActiveHoursMinutes(
      task.startHourDisplay,
      duration,
      workStart,
      workEnd
    );
    if (outsidePortion > 0) {
      overtimeMinutes += outsidePortion;
      overtimeTaskCount += 1;
    }
  }

  const rawDurationPct = Math.round((activeCategoryMinutes / capacityMinutes) * 100);
  let effectivePercentage = rawDurationPct;

  if (overtimeMinutes > 0) {
    const overtimePct = Math.round(((capacityMinutes + overtimeMinutes) / capacityMinutes) * 100);
    effectivePercentage = Math.max(rawDurationPct, overtimePct, 101);
  }

  const statusTier = classifyCapacityTier(
    effectivePercentage,
    activeCategoryMinutes,
    outsideCategoryMinutes
  );

  return {
    capacityMinutes,
    activeCategoryMinutes,
    completedActiveCategoryMinutes,
    remainingActiveCategoryMinutes,
    inProgressMinutes,
    effectiveRestMinutes: calculateEffectiveRestMinutes(dayTasks, workEnd),
    outsideCategoryMinutes,
    overtimeMinutes,
    overtimeTaskCount,
    effectivePercentage,
    statusTier,
    isOverCapacity: effectivePercentage > 100,
    hasOvertime: overtimeMinutes > 0,
    flexibleGapMinutes: calculateFlexibleGapMinutes(options),
  };
}
