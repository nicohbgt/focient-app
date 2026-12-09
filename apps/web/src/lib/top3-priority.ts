import { isTaskOnDate, normalizeToISODate, parseTime24ToMinutes } from './date-utils';
import { getEnergyRhythmProfile } from './energy-scheduler';

export const MAX_TOP_3_TASKS = 3;

export interface Top3RhythmContext {
  rhythm?: string | null;
  workHourStart?: string | null;
  workHourEnd?: string | null;
  /** Lowercased category names explicitly marked as Deep Focus in Workspace Settings. */
  deepFocusCategoryNames?: ReadonlySet<string>;
}

export const DEEP_FOCUS_KEYWORDS = [
  'deep focus',
  'fokus inti',
  'fokus',
  'focus',
  'coding',
  'refactoring',
  'pengembangan',
  'arsitektur',
  'research',
  'riset',
  'writing',
  'desain',
  'analisis',
  'engineering',
  'project',
  'proyek',
  'strategi',
  'strategy',
  'study',
  'belajar',
  'assignment',
  'tugas',
  'product',
  'produk',
];

export interface Top3CandidateTask {
  id: string;
  title: string;
  durationMinutes: number;
  priority: 'top3' | 'normal' | 'low';
  energyLevel: 'low' | 'medium' | 'high';
  status: 'todo' | 'inProgress' | 'completed';
  categoryName: string;
  focusType: 'Low' | 'Medium' | 'High' | 'Light' | 'Deep Focus';
  dateDisplay: string;
  startHourDisplay: string;
  isBacklog?: boolean;
  isRecurring?: boolean;
  recurrencePattern?: string;
  recurrenceDays?: number[];
}

/**
 * Evaluates whether a task qualifies as Deep Focus / High Cognitive Load
 * per FoCient Algoritma 4 (Resolusi Top 3 Priorities).
 */
export function isDeepFocusTask(
  task: Pick<Top3CandidateTask, 'categoryName' | 'focusType'>,
  deepFocusCategoryNames?: ReadonlySet<string>
): boolean {
  const cat = (task.categoryName || '').trim().toLowerCase();
  if (cat && deepFocusCategoryNames) {
    if (deepFocusCategoryNames.has(cat)) {
      return true;
    }
  }
  if (task.focusType === 'High' || task.focusType === 'Deep Focus') {
    return true;
  }
  if (!cat) return false;
  return DEEP_FOCUS_KEYWORDS.some((kw) => cat === kw || cat.includes(kw));
}

function getPriorityWeight(priority: Top3CandidateTask['priority']): number {
  if (priority === 'top3') return 3;
  if (priority === 'normal') return 2;
  return 1;
}

function getEnergyWeight(level: Top3CandidateTask['energyLevel']): number {
  if (level === 'high') return 3;
  if (level === 'medium') return 2;
  return 1;
}

/**
 * Deterministic multi-tier comparator implementing FoCient Algoritma 4:
 * 1. Explicit Priority Pin ('top3' > 'normal' > 'low')
 * 2. Deep Focus / High Cognitive Load Category & Intensity
 * 3. Energy Level ('high' > 'medium' > 'low')
 * 4. Largest Duration (High Cognitive Effort)
 * 5. Chronological Start Time (earliest first) -> Title tie-breaker
 */
export function compareTop3Precedence<T extends Top3CandidateTask>(
  a: T,
  b: T,
  deepFocusCategoryNames?: ReadonlySet<string>
): number {
  // Precedence 1: Explicit priority pin
  const prioDiff = getPriorityWeight(b.priority) - getPriorityWeight(a.priority);
  if (prioDiff !== 0) return prioDiff;

  // Precedence 2: Deep Focus / High Cognitive Load category or focus intensity
  const aDeep = isDeepFocusTask(a, deepFocusCategoryNames) ? 1 : 0;
  const bDeep = isDeepFocusTask(b, deepFocusCategoryNames) ? 1 : 0;
  if (aDeep !== bDeep) return bDeep - aDeep;

  // Precedence 2.5: Energy Level (High > Medium > Low)
  const energyDiff = getEnergyWeight(b.energyLevel) - getEnergyWeight(a.energyLevel);
  if (energyDiff !== 0) return energyDiff;

  // Precedence 3: Duration (longer focus blocks first)
  if ((b.durationMinutes || 0) !== (a.durationMinutes || 0)) {
    return (b.durationMinutes || 0) - (a.durationMinutes || 0);
  }

  // Precedence 4: Chronological start time (earliest first)
  const aMin = parseTime24ToMinutes(a.startHourDisplay) ?? 9999;
  const bMin = parseTime24ToMinutes(b.startHourDisplay) ?? 9999;
  if (aMin !== bMin) return aMin - bMin;

  return (a.title || '').localeCompare(b.title || '');
}

/**
 * Selects strictly at most 3 active (non-completed, non-backlog) Top-3 priority tasks
 * following FoCient Algoritma 4 deterministic precedence, optionally tie-breaking by
 * Daily Energy Rhythm peak-hour alignment when rhythmContext is supplied.
 */
export function resolveTop3Tasks<T extends Top3CandidateTask>(
  tasks: T[],
  rhythmContext?: Top3RhythmContext
): T[] {
  const active = tasks.filter((t) => !t.isBacklog && t.status !== 'completed');
  const deepCats = rhythmContext?.deepFocusCategoryNames;
  if (!rhythmContext?.rhythm) {
    return [...active]
      .sort((a, b) => compareTop3Precedence(a, b, deepCats))
      .slice(0, MAX_TOP_3_TASKS);
  }

  const profile = getEnergyRhythmProfile(
    rhythmContext.rhythm,
    rhythmContext.workHourStart,
    rhythmContext.workHourEnd
  );

  return [...active]
    .sort((a, b) => {
      // Precedence 1..3 remain primary; peak-window alignment breaks ties before raw start time
      const prioDiff = getPriorityWeight(b.priority) - getPriorityWeight(a.priority);
      if (prioDiff !== 0) return prioDiff;

      const aDeep = isDeepFocusTask(a, deepCats) ? 1 : 0;
      const bDeep = isDeepFocusTask(b, deepCats) ? 1 : 0;
      if (aDeep !== bDeep) return bDeep - aDeep;

      const energyDiff = getEnergyWeight(b.energyLevel) - getEnergyWeight(a.energyLevel);
      if (energyDiff !== 0) return energyDiff;

      const aMin = parseTime24ToMinutes(a.startHourDisplay);
      const bMin = parseTime24ToMinutes(b.startHourDisplay);
      const aInPeak = aMin !== null && aMin >= profile.peakStartMin - 15 && aMin <= profile.peakEndMin ? 1 : 0;
      const bInPeak = bMin !== null && bMin >= profile.peakStartMin - 15 && bMin <= profile.peakEndMin ? 1 : 0;
      if (aInPeak !== bInPeak) return bInPeak - aInPeak;

      return compareTop3Precedence(a, b, deepCats);
    })
    .slice(0, MAX_TOP_3_TASKS);
}

/**
 * Returns the Set of task IDs (strictly size <= 3) that qualify for the Top 3 Focus badge.
 */
export function selectTop3TaskIds<T extends Top3CandidateTask>(
  tasks: T[],
  rhythmContext?: Top3RhythmContext
): Set<string> {
  return new Set(resolveTop3Tasks(tasks, rhythmContext).map((t) => t.id));
}

/**
 * Enforces the hard maximum quota of 3 active 'top3' priority tasks on a given target date.
 * Any excess 4th+ task marked 'top3' on the same day is calmly demoted to 'normal'
 * while preserving the highest-precedence 3 tasks.
 */
export function enforceTop3QuotaForDate<T extends Top3CandidateTask>(
  allTasks: T[],
  targetDateStr?: string | null,
  deepFocusCategoryNames?: ReadonlySet<string>
): T[] {
  if (!targetDateStr) return allTasks;
  const targetISO = normalizeToISODate(targetDateStr);
  const parsedDate = targetISO && /^\d{4}-\d{2}-\d{2}$/.test(targetISO)
    ? new Date(`${targetISO}T00:00:00`)
    : null;

  const sameDayActive = allTasks.filter((t) => {
    if (t.isBacklog || t.status === 'completed') return false;
    if (parsedDate && !isNaN(parsedDate.getTime())) {
      return isTaskOnDate(t.dateDisplay, parsedDate, t);
    }
    return normalizeToISODate(t.dateDisplay) === targetISO;
  });

  const activeTop3 = sameDayActive.filter((t) => t.priority === 'top3');
  if (activeTop3.length <= MAX_TOP_3_TASKS) {
    return allTasks;
  }

  const allowedTop3Ids = new Set(
    [...activeTop3]
      .sort((a, b) => compareTop3Precedence(a, b, deepFocusCategoryNames))
      .slice(0, MAX_TOP_3_TASKS)
      .map((t) => t.id)
  );

  return allTasks.map((t) => {
    if (
      !t.isBacklog &&
      t.status !== 'completed' &&
      t.priority === 'top3' &&
      sameDayActive.some((s) => s.id === t.id) &&
      !allowedTop3Ids.has(t.id)
    ) {
      return { ...t, priority: 'normal' as const };
    }
    return t;
  });
}
