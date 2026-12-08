import { calculateCapacityMinutes, parseTime24ToMinutes } from './date-utils.js';
import type { CategoryScheduleWindow, MobileTask, WorkspaceCategory } from '../state/focient-types.js';
import { resolveCategoryScheduleWindow, resolveCategoryScheduleWindowByName } from '../state/focient-defaults.js';

export interface DailyCapacityMetrics {
  capacityMinutes: number;
  /** Total minutes of active (non-completed) tasks belonging to Active Hours categories. */
  activeCategoryMinutes: number;
  /** Total minutes of active tasks belonging to Outside Active Hours categories (flexible time between Active & Quiet Hours). */
  outsideCategoryMinutes: number;
  /** Minutes of Active Hours category tasks scheduled outside [workHourStart, workHourEnd] (overtime / lembur). */
  overtimeMinutes: number;
  /** Number of Active Hours category tasks scheduled partially or fully outside Active Hours. */
  overtimeTaskCount: number;
  /** Effective capacity percentage (uncapped: exceeds 100% when Active Hours tasks run outside Active Hours or exceed daily capacity). */
  effectivePercentage: number;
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
 * Calculates daily capacity and overtime metrics for a day's tasks.
 *
 * Rules:
 * - Tasks in `outside_active_hours` categories belong to the flexible zone between Active Hours and Quiet Hours
 *   and NEVER trigger work-overtime (>100%).
 * - Tasks in `active_hours` categories count toward daily active work capacity.
 * - If any `active_hours` task is scheduled outside [workHourStart, workHourEnd], those minutes count as
 *   overtime (`overtimeMinutes`) and push `effectivePercentage` strictly above 100% (`(capacity + overtime) / capacity * 100`, min 101%)
 *   so the user gets immediate, calm feedback that they are working beyond their active hours.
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
  let outsideCategoryMinutes = 0;
  let overtimeMinutes = 0;
  let overtimeTaskCount = 0;

  for (const task of dayTasks) {
    if (task.isBacklog || task.status === 'completed') continue;
    const duration = Math.max(0, task.durationMinutes || 0);
    const windowMode = resolveTaskScheduleWindow(task, categories);

    if (windowMode === 'outside_active_hours') {
      outsideCategoryMinutes += duration;
      continue;
    }

    activeCategoryMinutes += duration;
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

  return {
    capacityMinutes,
    activeCategoryMinutes,
    outsideCategoryMinutes,
    overtimeMinutes,
    overtimeTaskCount,
    effectivePercentage,
    isOverCapacity: effectivePercentage > 100,
    hasOvertime: overtimeMinutes > 0,
    flexibleGapMinutes: calculateFlexibleGapMinutes(options),
  };
}
