import { calculateWorkCapacityMinutes, parseTimeToMinutes } from './time.js';

export type EngineCategoryScheduleWindow = 'active_hours' | 'outside_active_hours';

export type EngineCapacityTier =
  | 'EMPTY'
  | 'OUTSIDE_ACTIVE'
  | 'LIGHT'
  | 'OPTIMAL'
  | 'NEAR_CAPACITY'
  | 'FULL'
  | 'OVER_CAPACITY';

export interface EngineCapacityTaskInput {
  status?: string | null;
  categoryName?: string | null;
  durationMinutes?: number | null;
  restMinutes?: number | null;
  needRestAfter?: boolean | null;
  startHourDisplay?: string | null;
  isBacklog?: boolean | null;
}

export interface EngineCapacityCategoryInput {
  name?: string | null;
  scheduleWindow?: EngineCategoryScheduleWindow | string | null;
}

export interface EngineDailyCapacityOptions {
  dailyCapacityMinutes?: number;
  workHourStart?: string | null;
  workHourEnd?: string | null;
  quietHourStart?: string | null;
  quietHourEnd?: string | null;
  quietHourEnabled?: boolean;
}

export interface EngineDailyCapacityMetrics {
  capacityMinutes: number;
  activeCategoryMinutes: number;
  completedActiveCategoryMinutes: number;
  remainingActiveCategoryMinutes: number;
  inProgressMinutes: number;
  effectiveRestMinutes: number;
  outsideCategoryMinutes: number;
  overtimeMinutes: number;
  overtimeTaskCount: number;
  effectivePercentage: number;
  statusTier: EngineCapacityTier;
  isOverCapacity: boolean;
  hasOvertime: boolean;
  flexibleGapMinutes: number;
}

const OUTSIDE_ACTIVE_NAME_PATTERNS = [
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

export function resolveEngineScheduleWindowByName(
  categoryName?: string | null
): EngineCategoryScheduleWindow {
  const norm = (categoryName || '').trim().toLowerCase();
  if (!norm) return 'active_hours';
  if (OUTSIDE_ACTIVE_NAME_PATTERNS.some((kw) => norm === kw || norm.includes(kw))) {
    return 'outside_active_hours';
  }
  return 'active_hours';
}

export function resolveEngineTaskScheduleWindow(
  task: Pick<EngineCapacityTaskInput, 'categoryName'>,
  categories: readonly EngineCapacityCategoryInput[]
): EngineCategoryScheduleWindow {
  const target = (task.categoryName || '').trim().toLowerCase();
  if (target) {
    const matched = categories.find(
      (c) => c.name && c.name.trim().toLowerCase() === target
    );
    if (matched) {
      if (matched.scheduleWindow === 'outside_active_hours') return 'outside_active_hours';
      if (matched.scheduleWindow === 'active_hours') return 'active_hours';
    }
  }
  return resolveEngineScheduleWindowByName(task.categoryName);
}

export function computeEngineOutsideActiveHoursMinutes(
  startHourDisplay: string | undefined | null,
  durationMinutes: number,
  workStartMin: number,
  workEndMin: number
): number {
  const duration = Math.max(0, durationMinutes || 0);
  if (duration === 0) return 0;
  const startMin = parseTimeToMinutes(startHourDisplay);
  if (startMin === null) return 0;

  const endMin = startMin + duration;
  const overlapStart = Math.max(startMin, workStartMin);
  const overlapEnd = Math.min(endMin, workEndMin);
  const insideMinutes = Math.max(0, overlapEnd - overlapStart);
  return Math.max(0, duration - insideMinutes);
}

export function calculateEngineFlexibleGapMinutes(options: EngineDailyCapacityOptions): number {
  const activeCapacity = calculateWorkCapacityMinutes(options.workHourStart, options.workHourEnd);
  let quietMinutes = 0;

  if (options.quietHourEnabled !== false && options.quietHourStart && options.quietHourEnd) {
    const qStart = parseTimeToMinutes(options.quietHourStart);
    const qEnd = parseTimeToMinutes(options.quietHourEnd);
    if (qStart !== null && qEnd !== null && qStart !== qEnd) {
      quietMinutes = qEnd > qStart ? qEnd - qStart : 1440 - qStart + qEnd;
    }
  }

  return Math.max(0, 1440 - activeCapacity - quietMinutes);
}

export function calculateEngineEffectiveRestMinutes(
  dayTasks: readonly EngineCapacityTaskInput[],
  workEndMin?: number
): number {
  const scheduled = dayTasks
    .filter((t) => !t.isBacklog)
    .map((t) => ({
      startMin: parseTimeToMinutes(t.startHourDisplay),
      duration: Math.max(0, t.durationMinutes || 0),
      rest: t.needRestAfter === false ? 0 : Math.max(0, t.restMinutes || 0),
    }))
    .sort((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999));

  if (scheduled.length === 0) return 0;

  if (scheduled.length === 1) {
    const single = scheduled[0];
    if (single.rest <= 0) return 0;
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
      totalRest += gap > 0 ? Math.min(cur.rest, gap) : cur.rest;
    } else {
      totalRest += cur.rest;
    }
  }
  return totalRest;
}

export function classifyEngineCapacityTier(
  effectivePercentage: number,
  activeCategoryMinutes: number,
  outsideCategoryMinutes: number
): EngineCapacityTier {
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
 * Canonical 3-zone daily capacity engine shared across Web, Server, and Mobile specifications.
 * Counts all non-backlog Active Hours focus duration (completed + in-progress + pending)
 * without inflating capacity percentage with rest buffers.
 */
export function calculateEngineDailyCapacityMetrics(
  dayTasks: readonly EngineCapacityTaskInput[],
  categories: readonly EngineCapacityCategoryInput[],
  options: EngineDailyCapacityOptions
): EngineDailyCapacityMetrics {
  const capacityMinutes = Math.max(
    60,
    options.dailyCapacityMinutes ?? calculateWorkCapacityMinutes(options.workHourStart, options.workHourEnd)
  );
  const workStartMin = parseTimeToMinutes(options.workHourStart || '09:00') ?? 540;
  const rawWorkEnd = parseTimeToMinutes(options.workHourEnd || '17:00') ?? 1020;
  const workEndMin = rawWorkEnd > workStartMin ? rawWorkEnd : workStartMin + capacityMinutes;

  let activeCategoryMinutes = 0;
  let completedActiveCategoryMinutes = 0;
  let remainingActiveCategoryMinutes = 0;
  let inProgressMinutes = 0;
  let outsideCategoryMinutes = 0;
  let overtimeMinutes = 0;
  let overtimeTaskCount = 0;

  const nonBacklog = dayTasks.filter((t) => !t.isBacklog);

  for (const task of nonBacklog) {
    const duration = Math.max(0, task.durationMinutes || 0);
    const windowMode = resolveEngineTaskScheduleWindow(task, categories);
    const normStatus = String(task.status || '').toUpperCase();
    const isCompleted = normStatus === 'COMPLETED';
    const isInProgress = normStatus === 'IN_PROGRESS' || normStatus === 'INPROGRESS';

    if (isInProgress) {
      inProgressMinutes += duration;
    }

    if (windowMode === 'outside_active_hours') {
      outsideCategoryMinutes += duration;
      continue;
    }

    activeCategoryMinutes += duration;
    if (isCompleted) {
      completedActiveCategoryMinutes += duration;
    } else {
      remainingActiveCategoryMinutes += duration;
    }

    const taskOvertime = computeEngineOutsideActiveHoursMinutes(
      task.startHourDisplay,
      duration,
      workStartMin,
      workEndMin
    );
    if (taskOvertime > 0) {
      overtimeMinutes += taskOvertime;
      overtimeTaskCount += 1;
    }
  }

  const effectiveRestMinutes = calculateEngineEffectiveRestMinutes(nonBacklog, workEndMin);
  const basePct = capacityMinutes > 0 ? Math.round((activeCategoryMinutes / capacityMinutes) * 100) : 0;

  let effectivePercentage = basePct;
  if (overtimeMinutes > 0) {
    const overtimePct = Math.round(((capacityMinutes + overtimeMinutes) / capacityMinutes) * 100);
    effectivePercentage = Math.max(basePct, overtimePct, 101);
  }

  const statusTier = classifyEngineCapacityTier(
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
    effectiveRestMinutes,
    outsideCategoryMinutes,
    overtimeMinutes,
    overtimeTaskCount,
    effectivePercentage,
    statusTier,
    isOverCapacity: effectivePercentage > 100,
    hasOvertime: overtimeMinutes > 0,
    flexibleGapMinutes: calculateEngineFlexibleGapMinutes(options),
  };
}
