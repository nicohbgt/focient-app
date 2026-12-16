import {
  calculateEngineDailyCapacityMetrics,
  calculateEngineEffectiveRestMinutes,
  calculateEngineFlexibleGapMinutes,
  classifyEngineCapacityTier,
  computeEngineOutsideActiveHoursMinutes,
} from '@focient/engine';
import type {
  CapacityTier,
  CategoryScheduleWindow,
  MobileTask,
  WorkspaceCategory,
} from '../state/focient-types.js';
import { resolveCategoryScheduleWindow, resolveCategoryScheduleWindowByName } from '../state/focient-defaults.js';

export interface DailyCapacityMetrics {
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
  statusTier: CapacityTier;
  isOverCapacity: boolean;
  hasOvertime: boolean;
  flexibleGapMinutes: number;
}

export interface DailyCapacityOptions {
  dailyCapacityMinutes?: number;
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

export function computeOutsideActiveHoursMinutes(
  startHourDisplay: string | undefined | null,
  durationMinutes: number,
  workStartMin: number,
  workEndMin: number
): number {
  return computeEngineOutsideActiveHoursMinutes(startHourDisplay, durationMinutes, workStartMin, workEndMin);
}

export function calculateFlexibleGapMinutes(options: DailyCapacityOptions): number {
  return calculateEngineFlexibleGapMinutes(options);
}

export function calculateEffectiveRestMinutes(
  dayTasks: readonly MobileTask[],
  workEndMin?: number
): number {
  return calculateEngineEffectiveRestMinutes(dayTasks, workEndMin);
}

export function classifyCapacityTier(
  effectivePercentage: number,
  activeCategoryMinutes: number,
  outsideCategoryMinutes: number
): CapacityTier {
  return classifyEngineCapacityTier(effectivePercentage, activeCategoryMinutes, outsideCategoryMinutes);
}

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
 * Delegates directly to @focient/engine's canonical 3-zone capacity calculator
 * so Web, Server, and API routes always produce identical capacity metrics.
 */
export function calculateDailyCapacityMetrics(
  dayTasks: readonly MobileTask[],
  categories: readonly Partial<WorkspaceCategory>[],
  options: DailyCapacityOptions
): DailyCapacityMetrics {
  const normalizedCategories = categories.map((c) => ({
    name: c.name,
    scheduleWindow: resolveCategoryScheduleWindow(c),
  }));
  return calculateEngineDailyCapacityMetrics(dayTasks, normalizedCategories, options);
}
