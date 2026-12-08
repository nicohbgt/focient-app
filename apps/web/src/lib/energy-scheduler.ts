import {
  isTimeOverlappingQuietHours,
  parseTime24ToMinutes,
} from './date-utils';

export type EnergyRhythmType = 'Early Bird' | 'Steady Pacer' | 'Night Owl';
export type SchedulingStyleType = 'Structured' | 'Flexible';

/**
 * Pure localized display label for Daily Energy Rhythm.
 * Keeps canonical DB identifiers ('Early Bird' | 'Steady Pacer' | 'Night Owl')
 * while preventing English leakage when UI language is Indonesian.
 */
export function getLocalizedRhythmLabel(
  rhythm?: string | null,
  language: 'id' | 'en' = 'id'
): string {
  const norm = normalizeRhythm(rhythm);
  if (language === 'id') {
    if (norm === 'Early Bird') return 'Ritme Pagi';
    if (norm === 'Night Owl') return 'Ritme Malam';
    return 'Ritme Stabil';
  }
  if (norm === 'Early Bird') return 'Morning Rhythm';
  if (norm === 'Night Owl') return 'Evening Rhythm';
  return 'Steady Rhythm';
}

/**
 * Pure localized display label for Task / Category Focus Intensity.
 */
export function getLocalizedFocusLabel(
  focusType?: string | null,
  language: 'id' | 'en' = 'id'
): string {
  const norm = (focusType || 'Medium').toLowerCase();
  if (norm === 'high' || norm === 'deep focus') {
    return language === 'id' ? 'Tinggi' : 'High';
  }
  if (norm === 'low' || norm === 'light') {
    return language === 'id' ? 'Rendah' : 'Low';
  }
  return language === 'id' ? 'Sedang' : 'Medium';
}

export interface SchedulableTaskInput {
  id: string;
  title: string;
  durationMinutes: number;
  priority: 'top3' | 'normal' | 'low';
  energyLevel: 'low' | 'medium' | 'high';
  status: 'todo' | 'inProgress' | 'completed';
  categoryName: string;
  categoryColor: string;
  restMinutes: number;
  dateDisplay: string;
  startHourDisplay: string;
  focusType: 'Low' | 'Medium' | 'High' | 'Light' | 'Deep Focus';
  isBacklog?: boolean;
  needRestAfter?: boolean;
}

export interface EnergyRhythmProfile {
  rhythm: EnergyRhythmType;
  peakStartMin: number;
  peakEndMin: number;
  peakLabel: string;
  mediumStartMin: number;
  mediumEndMin: number;
  descriptionId: string;
  descriptionEn: string;
}

export interface EnergyScheduleOptions {
  rhythm?: string | null;
  schedulingStyle?: string | null;
  workHourStart?: string | null;
  workHourEnd?: string | null;
  quietHourStart?: string | null;
  quietHourEnd?: string | null;
  quietHourEnabled?: boolean;
  defaultRestMinutes?: number;
  language?: 'id' | 'en';
  /** Optional map of lowercased category name -> 'active_hours' | 'outside_active_hours'. */
  categoryWindows?: Record<string, 'active_hours' | 'outside_active_hours'>;
  /** Current local wall-clock time in minutes from midnight (0-1439) when scheduling for today. */
  currentTimeMinutes?: number | null;
  /** True when the target schedule date is today so past time slots are never proposed. */
  isToday?: boolean;
}

export interface AutoScheduleProposalItem {
  taskId: string;
  title: string;
  categoryName: string;
  categoryColor: string;
  focusType: string;
  categoryWindow?: 'active_hours' | 'outside_active_hours';
  durationMinutes: number;
  restMinutes: number;
  previousStart: string;
  proposedStart: string;
  proposedEnd: string;
  /** 0 = keep on target date (today), 1 = defer to tomorrow because today's window passed or is full. */
  proposedDateOffsetDays?: 0 | 1;
  changed: boolean;
  priorityAction: 'prioritized' | 'balanced' | 'deferred';
  reasonType:
    | 'collision'
    | 'energy_alignment'
    | 'quiet_hours'
    | 'outside_work_hours'
    | 'category_window'
    | 'style_pacing'
    | 'backlog_placement'
    | 'optimal';
  reason: string;
}

export interface EnergyScheduleAnalysis {
  rhythmProfile: EnergyRhythmProfile;
  schedulingStyle: SchedulingStyleType;
  currentAlignmentScore: number;
  projectedAlignmentScore: number;
  collisionCount: number;
  misalignedHighFocusCount: number;
  quietHoursConflictCount: number;
  outsideWorkHoursCount: number;
  misplacedCategoryZoneCount: number;
  styleMismatchCount: number;
  deferredCount: number;
  needsOptimization: boolean;
  proposals: AutoScheduleProposalItem[];
  changedProposals: AutoScheduleProposalItem[];
  summary: string;
}

export function formatMinutesToTime24(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizeRhythm(rhythm?: string | null): EnergyRhythmType {
  if (!rhythm) return 'Steady Pacer';
  const lower = rhythm.toLowerCase();
  if (lower.includes('early') || lower.includes('morning') || lower.includes('pagi')) return 'Early Bird';
  if (lower.includes('night') || lower.includes('owl') || lower.includes('evening') || lower.includes('malam')) {
    return 'Night Owl';
  }
  return 'Steady Pacer';
}

export function normalizeSchedulingStyle(style?: string | null): SchedulingStyleType {
  if (!style) return 'Structured';
  return style.toLowerCase().includes('flex') ? 'Flexible' : 'Structured';
}

export function isHighFocusTask(task: Pick<SchedulableTaskInput, 'focusType' | 'energyLevel' | 'priority'>): boolean {
  return (
    task.priority === 'top3' ||
    task.focusType === 'High' ||
    task.focusType === 'Deep Focus' ||
    task.energyLevel === 'high'
  );
}

export function isLowFocusTask(task: Pick<SchedulableTaskInput, 'focusType' | 'energyLevel' | 'priority'>): boolean {
  if (isHighFocusTask(task)) return false;
  return task.focusType === 'Low' || task.focusType === 'Light' || task.energyLevel === 'low' || task.priority === 'low';
}

/**
 * Returns the biological focus profile for each Daily Energy Rhythm,
 * clamped safely to the user's active work window.
 */
export function getEnergyRhythmProfile(
  rhythm?: string | null,
  workHourStart?: string | null,
  workHourEnd?: string | null
): EnergyRhythmProfile {
  const norm = normalizeRhythm(rhythm);
  const workStart = parseTime24ToMinutes(workHourStart) ?? 9 * 60;
  const rawWorkEnd = parseTime24ToMinutes(workHourEnd) ?? 17 * 60;
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 45, workStart + 480);

  let rawPeakStart = 9 * 60;
  let rawPeakEnd = 15 * 60;
  let peakLabel = '09:00 - 15:00';
  let descriptionId = 'Energi stabil di jam inti (09:00 - 15:00) dengan jeda teratur.';
  let descriptionEn = 'Consistent energy across core hours (09:00 - 15:00) with steady recovery breaks.';

  if (norm === 'Early Bird') {
    rawPeakStart = 7 * 60;
    rawPeakEnd = 12 * 60;
    peakLabel = '07:00 - 12:00';
    descriptionId = 'Puncak fokus di pagi hari (07:00 - 12:00); tugas berat diprioritaskan di awal hari.';
    descriptionEn = 'Peak focus in the morning (07:00 - 12:00); high-focus tasks are front-loaded early.';
  } else if (norm === 'Night Owl') {
    rawPeakStart = 18 * 60;
    rawPeakEnd = 23 * 60 + 59;
    peakLabel = '18:00 - 00:00';
    descriptionId = 'Puncak fokus di sore/malam hari (18:00 - 00:00); tugas berat diarahkan ke sesi tenang akhir hari.';
    descriptionEn = 'Peak focus in late afternoon & evening (18:00 - 00:00); heavy tasks move to quiet later windows.';
  }

  // Clamp peak window into active work window when possible, otherwise pick best third of work window
  const overlapStart = Math.max(workStart, rawPeakStart);
  const overlapEnd = Math.min(workEnd, rawPeakEnd);

  let peakStartMin: number;
  let peakEndMin: number;

  if (overlapEnd - overlapStart >= 60) {
    peakStartMin = overlapStart;
    peakEndMin = overlapEnd;
  } else {
    const workSpan = Math.max(120, workEnd - workStart);
    if (norm === 'Early Bird') {
      peakStartMin = workStart;
      peakEndMin = Math.min(workEnd, workStart + Math.round(workSpan * 0.5));
    } else if (norm === 'Night Owl') {
      peakStartMin = Math.max(workStart, workEnd - Math.round(workSpan * 0.5));
      peakEndMin = workEnd;
    } else {
      const margin = Math.round(workSpan * 0.15);
      peakStartMin = workStart + margin;
      peakEndMin = workEnd - margin;
    }
  }

  const mediumStartMin = norm === 'Night Owl' ? workStart : Math.min(peakEndMin, workEnd);
  const mediumEndMin = norm === 'Night Owl' ? peakStartMin : workEnd;

  return {
    rhythm: norm,
    peakStartMin,
    peakEndMin,
    peakLabel,
    mediumStartMin,
    mediumEndMin,
    descriptionId,
    descriptionEn,
  };
}

interface OccupiedBlock {
  start: number;
  end: number; // includes rest buffer
}

function isSlotFree(
  candidateStart: number,
  duration: number,
  restBuffer: number,
  occupied: OccupiedBlock[],
  quietHourStart?: string | null,
  quietHourEnd?: string | null,
  quietHourEnabled?: boolean
): boolean {
  const candidateEnd = candidateStart + duration;
  const candidateEndWithBuffer = candidateEnd + restBuffer;
  if (candidateStart < 0 || candidateEnd > 24 * 60) return false;

  if (
    quietHourEnabled &&
    quietHourStart &&
    quietHourEnd &&
    isTimeOverlappingQuietHours(
      formatMinutesToTime24(candidateStart),
      duration,
      quietHourStart,
      quietHourEnd,
      true
    )
  ) {
    return false;
  }

  for (const blk of occupied) {
    // Candidate work interval cannot overlap existing work+buffer,
    // and existing work cannot overlap candidate work+buffer.
    if (candidateStart < blk.end && candidateEndWithBuffer > blk.start) {
      return false;
    }
  }
  return true;
}

function findFirstAvailableSlotInRange(
  rangeStart: number,
  rangeEnd: number,
  duration: number,
  restBuffer: number,
  occupied: OccupiedBlock[],
  quietHourStart?: string | null,
  quietHourEnd?: string | null,
  quietHourEnabled?: boolean,
  stepMinutes = 5
): number | null {
  const alignedStart = Math.ceil(rangeStart / stepMinutes) * stepMinutes;
  for (let cursor = alignedStart; cursor + duration <= rangeEnd; cursor += stepMinutes) {
    if (
      isSlotFree(
        cursor,
        duration,
        restBuffer,
        occupied,
        quietHourStart,
        quietHourEnd,
        quietHourEnabled
      )
    ) {
      return cursor;
    }
  }
  return null;
}

/**
 * Computes an energy-alignment score (0 - 100) for a set of scheduled tasks
 * relative to the user's Daily Energy Rhythm, Quiet Hours, and Rest Buffers.
 */
export function computeEnergyAlignmentScore(
  tasks: SchedulableTaskInput[],
  options: EnergyScheduleOptions
): {
  score: number;
  collisionCount: number;
  misalignedHighFocusCount: number;
  quietHoursConflictCount: number;
  outsideWorkHoursCount: number;
  misplacedCategoryZoneCount: number;
  styleMismatchCount: number;
} {
  const active = tasks.filter((t) => !t.isBacklog && t.status !== 'completed');
  if (active.length === 0) {
    return {
      score: 100,
      collisionCount: 0,
      misalignedHighFocusCount: 0,
      quietHoursConflictCount: 0,
      outsideWorkHoursCount: 0,
      misplacedCategoryZoneCount: 0,
      styleMismatchCount: 0,
    };
  }

  const profile = getEnergyRhythmProfile(options.rhythm, options.workHourStart, options.workHourEnd);
  const style = normalizeSchedulingStyle(options.schedulingStyle);
  const workStart = parseTime24ToMinutes(options.workHourStart) ?? 9 * 60;
  const rawWorkEnd = parseTime24ToMinutes(options.workHourEnd) ?? 17 * 60;
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 45, workStart + 480);

  const getTaskWindow = (task: SchedulableTaskInput): 'active_hours' | 'outside_active_hours' =>
    options.categoryWindows?.[task.categoryName?.trim().toLowerCase() || ''] === 'outside_active_hours'
      ? 'outside_active_hours'
      : 'active_hours';

  const parsed = active
    .map((t) => {
      const startMin = parseTime24ToMinutes(t.startHourDisplay);
      return {
        task: t,
        windowMode: getTaskWindow(t),
        startMin,
        duration: Math.max(5, t.durationMinutes || 25),
        rest: t.needRestAfter === false ? 0 : (t.restMinutes ?? options.defaultRestMinutes ?? 10),
      };
    })
    .filter(
      (
        item
      ): item is {
        task: SchedulableTaskInput;
        windowMode: 'active_hours' | 'outside_active_hours';
        startMin: number;
        duration: number;
        rest: number;
      } => item.startMin !== null
    )
    .sort((a, b) => a.startMin - b.startMin);

  const activeWindowParsed = parsed.filter((p) => p.windowMode === 'active_hours');

  let collisionCount = 0;
  let misalignedHighFocusCount = 0;
  let quietHoursConflictCount = 0;
  let outsideWorkHoursCount = 0;
  let misplacedCategoryZoneCount = 0;
  let styleMismatchCount = 0;
  const invalidTimeCount = active.length - parsed.length;

  for (let i = 0; i < parsed.length; i++) {
    const cur = parsed[i];

    // Check overlap with next task (applies across all zones)
    if (i < parsed.length - 1) {
      const next = parsed[i + 1];
      if (next.startMin < cur.startMin + cur.duration) {
        collisionCount++;
      }
      // Flexible style check: back-to-back High-focus Active-Hours tasks when low/medium Active-Hours tasks exist
      if (
        style === 'Flexible' &&
        cur.windowMode === 'active_hours' &&
        next.windowMode === 'active_hours' &&
        isHighFocusTask(cur.task) &&
        isHighFocusTask(next.task) &&
        activeWindowParsed.some((p) => !isHighFocusTask(p.task))
      ) {
        styleMismatchCount++;
      }
    }

    // Check Quiet Hours violation (applies across all zones)
    if (
      options.quietHourEnabled &&
      options.quietHourStart &&
      options.quietHourEnd &&
      isTimeOverlappingQuietHours(
        formatMinutesToTime24(cur.startMin),
        cur.duration,
        options.quietHourStart,
        options.quietHourEnd,
        true
      )
    ) {
      quietHoursConflictCount++;
    }

    // Zone boundary rules:
    // - outside_active_hours categories belong in the free gap OUTSIDE [workStart, workEnd] and OUTSIDE Quiet Hours.
    // - active_hours categories belong INSIDE [workStart, workEnd] and follow the user's Energy Rhythm.
    if (cur.windowMode === 'outside_active_hours') {
      const overlapsActiveHours = cur.startMin < workEnd && cur.startMin + cur.duration > workStart;
      if (overlapsActiveHours) {
        misplacedCategoryZoneCount++;
      }
      continue;
    }

    if (cur.startMin < workStart || cur.startMin + cur.duration > workEnd) {
      outsideWorkHoursCount++;
    }

    // Check Energy Rhythm alignment for High-focus / Top-3 Active-Hours tasks
    if (isHighFocusTask(cur.task)) {
      const inPeak =
        cur.startMin >= profile.peakStartMin - 15 &&
        cur.startMin + cur.duration <= profile.peakEndMin + 30;
      if (!inPeak) {
        misalignedHighFocusCount++;
      }
    } else if (style === 'Structured' && isLowFocusTask(cur.task)) {
      // Structured style check: low-focus task occupying peak window while high-focus active-hours tasks exist
      const inPeak = cur.startMin >= profile.peakStartMin && cur.startMin < profile.peakEndMin;
      if (inPeak && activeWindowParsed.some((p) => isHighFocusTask(p.task))) {
        styleMismatchCount++;
      }
    }
  }

  const penalty =
    collisionCount * 28 +
    quietHoursConflictCount * 25 +
    misalignedHighFocusCount * 18 +
    outsideWorkHoursCount * 16 +
    misplacedCategoryZoneCount * 16 +
    styleMismatchCount * 10 +
    invalidTimeCount * 25;

  const score = Math.max(15, Math.min(100, 100 - penalty));
  return {
    score,
    collisionCount,
    misalignedHighFocusCount,
    quietHoursConflictCount,
    outsideWorkHoursCount,
    misplacedCategoryZoneCount,
    styleMismatchCount,
  };
}

/**
 * Generates an optimal, guilt-free, conflict-free schedule for a set of tasks
 * powered by the user's Daily Energy Rhythm (Early Bird / Steady Pacer / Night Owl)
 * and Scheduling Style (Structured vs Flexible).
 */
export function generateEnergyAlignedSchedule(
  tasks: SchedulableTaskInput[],
  options: EnergyScheduleOptions
): EnergyScheduleAnalysis {
  const lang = options.language || 'id';
  const profile = getEnergyRhythmProfile(options.rhythm, options.workHourStart, options.workHourEnd);
  const localizedRhythm = getLocalizedRhythmLabel(profile.rhythm, lang);
  const style = normalizeSchedulingStyle(options.schedulingStyle);
  const defaultRest = options.defaultRestMinutes ?? 10;

  const workStart = parseTime24ToMinutes(options.workHourStart) ?? 9 * 60;
  const rawWorkEnd = parseTime24ToMinutes(options.workHourEnd) ?? 17 * 60;
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 45, workStart + 480);

  const activeTasks = tasks.filter((t) => !t.isBacklog && t.status !== 'completed');
  const currentStats = computeEnergyAlignmentScore(activeTasks, options);

  if (activeTasks.length === 0) {
    return {
      rhythmProfile: profile,
      schedulingStyle: style,
      currentAlignmentScore: 100,
      projectedAlignmentScore: 100,
      collisionCount: 0,
      misalignedHighFocusCount: 0,
      quietHoursConflictCount: 0,
      outsideWorkHoursCount: 0,
      misplacedCategoryZoneCount: 0,
      styleMismatchCount: 0,
      deferredCount: 0,
      needsOptimization: false,
      proposals: [],
      changedProposals: [],
      summary:
        lang === 'id'
          ? 'Belum ada tugas aktif hari ini untuk dijadwalkan otomatis.'
          : 'No active tasks today to auto-schedule yet.',
    };
  }

  const getTaskWindow = (task: SchedulableTaskInput): 'active_hours' | 'outside_active_hours' =>
    options.categoryWindows?.[task.categoryName?.trim().toLowerCase() || ''] === 'outside_active_hours'
      ? 'outside_active_hours'
      : 'active_hours';

  // Split tasks strictly by category time-window mode:
  // 1) Active Hours tasks: governed by Active Hours [workStart, workEnd] + User Energy Rhythm + Scheduling Style
  // 2) Outside Active Hours tasks: allocated to the free gap OUTSIDE Active Hours and OUTSIDE Quiet Hours
  //    (regardless of High / Medium / Low focus intensity)
  const activeWindowTasks = activeTasks.filter((t) => getTaskWindow(t) === 'active_hours');
  const outsideWindowTasks = activeTasks.filter((t) => getTaskWindow(t) === 'outside_active_hours');

  // Separate Active-Hours tasks by cognitive intensity
  const highTasks = activeWindowTasks.filter((t) => isHighFocusTask(t));
  const mediumTasks = activeWindowTasks.filter((t) => !isHighFocusTask(t) && !isLowFocusTask(t));
  const lowTasks = activeWindowTasks.filter((t) => isLowFocusTask(t));

  // Stable sort within each tier: Top3 first, then longer duration, then original start time
  const sortWithinTier = (arr: SchedulableTaskInput[]) =>
    [...arr].sort((a, b) => {
      if (a.priority === 'top3' && b.priority !== 'top3') return -1;
      if (b.priority === 'top3' && a.priority !== 'top3') return 1;
      if (b.durationMinutes !== a.durationMinutes) return b.durationMinutes - a.durationMinutes;
      return (parseTime24ToMinutes(a.startHourDisplay) ?? 9999) - (parseTime24ToMinutes(b.startHourDisplay) ?? 9999);
    });

  const sortedHigh = sortWithinTier(highTasks);
  const sortedMedium = sortWithinTier(mediumTasks);
  const sortedLow = sortWithinTier(lowTasks);
  const sortedOutside = sortWithinTier(outsideWindowTasks);

  // Build ordered queue: Active Hours track (per Scheduling Style), followed by Outside Active Hours track
  const placementQueue: Array<{
    task: SchedulableTaskInput;
    tier: 'high' | 'medium' | 'low';
    windowMode: 'active_hours' | 'outside_active_hours';
  }> = [];
  if (style === 'Structured') {
    sortedHigh.forEach((task) => placementQueue.push({ task, tier: 'high', windowMode: 'active_hours' }));
    sortedMedium.forEach((task) => placementQueue.push({ task, tier: 'medium', windowMode: 'active_hours' }));
    sortedLow.forEach((task) => placementQueue.push({ task, tier: 'low', windowMode: 'active_hours' }));
  } else {
    const lightPool = [...sortedMedium, ...sortedLow];
    const maxLen = Math.max(sortedHigh.length, lightPool.length);
    for (let i = 0; i < maxLen; i++) {
      if (sortedHigh[i]) placementQueue.push({ task: sortedHigh[i], tier: 'high', windowMode: 'active_hours' });
      if (lightPool[i]) {
        placementQueue.push({
          task: lightPool[i],
          tier: isLowFocusTask(lightPool[i]) ? 'low' : 'medium',
          windowMode: 'active_hours',
        });
      }
    }
  }
  sortedOutside.forEach((task) =>
    placementQueue.push({
      task,
      tier: isHighFocusTask(task) ? 'high' : isLowFocusTask(task) ? 'low' : 'medium',
      windowMode: 'outside_active_hours',
    })
  );

  const occupiedToday: OccupiedBlock[] = [];
  const occupiedTomorrow: OccupiedBlock[] = [];
  const proposals: AutoScheduleProposalItem[] = [];

  // Never allocate a slot earlier than the current wall-clock time on TODAY
  const minTodayStart =
    options.isToday && typeof options.currentTimeMinutes === 'number' && Number.isFinite(options.currentTimeMinutes)
      ? Math.min(24 * 60, Math.ceil(Math.max(0, options.currentTimeMinutes) / 5) * 5)
      : 0;

  // Track which original tasks had conflicts
  const originalStarts = new Map<string, number | null>();
  activeTasks.forEach((t) => originalStarts.set(t.id, parseTime24ToMinutes(t.startHourDisplay)));

  const hadCollision = (task: SchedulableTaskInput): boolean => {
    const s = originalStarts.get(task.id);
    if (s === null || s === undefined) return true;
    const e = s + Math.max(5, task.durationMinutes || 25);
    return activeTasks.some((other) => {
      if (other.id === task.id) return false;
      const os = originalStarts.get(other.id);
      if (os === null || os === undefined) return false;
      const oe = os + Math.max(5, other.durationMinutes || 25);
      return s < oe && e > os;
    });
  };

  for (const { task, tier, windowMode } of placementQueue) {
    const duration = Math.max(5, task.durationMinutes || 25);
    const rest = task.needRestAfter === false ? 0 : (task.restMinutes ?? defaultRest);
    const prevMin = originalStarts.get(task.id);
    const prevFormatted = prevMin !== null && prevMin !== undefined ? formatMinutesToTime24(prevMin) : (task.startHourDisplay || '-');
    const collided = hadCollision(task);
    const quietViolated =
      Boolean(options.quietHourEnabled && options.quietHourStart && options.quietHourEnd && prevMin !== null && prevMin !== undefined) &&
      isTimeOverlappingQuietHours(prevFormatted, duration, options.quietHourStart, options.quietHourEnd, true);
    const wasOutsideWorkHours =
      prevMin !== null &&
      prevMin !== undefined &&
      (prevMin < workStart || prevMin + duration > workEnd);
    const wasInsideWorkHours =
      prevMin !== null &&
      prevMin !== undefined &&
      prevMin < workEnd &&
      prevMin + duration > workStart;

    // Build preferred search ranges for TODAY (never earlier than minTodayStart) and TOMORROW (fresh day)
    const buildActiveHoursRanges = (): Array<[number, number]> => {
      const r: Array<[number, number]> = [];
      if (tier === 'high') {
        r.push([profile.peakStartMin, profile.peakEndMin]);
        r.push([workStart, workEnd]);
      } else if (tier === 'medium') {
        if (style === 'Flexible') {
          r.push([profile.peakStartMin, workEnd]);
          r.push([workStart, workEnd]);
        } else if (profile.rhythm === 'Night Owl') {
          r.push([workStart, profile.peakStartMin]);
          r.push([profile.peakStartMin, workEnd]);
        } else {
          r.push([profile.peakEndMin, workEnd]);
          r.push([workStart, workEnd]);
        }
      } else {
        if (style === 'Flexible') {
          r.push([profile.peakStartMin, workEnd]);
          r.push([workStart, workEnd]);
        } else if (profile.rhythm === 'Early Bird') {
          r.push([profile.peakEndMin, workEnd]);
          r.push([workStart, workEnd]);
        } else if (profile.rhythm === 'Night Owl') {
          r.push([workStart, profile.peakStartMin]);
          r.push([workStart, workEnd]);
        } else {
          r.push([profile.peakEndMin, workEnd]);
          r.push([workStart, profile.peakStartMin]);
          r.push([workStart, workEnd]);
        }
      }
      return r;
    };

    // Outside-Active-Hours zone includes BOTH pre-work morning gap ([0, workStart]) and post-work evening gap ([workEnd, 1440])
    // while isSlotFree automatically skips Quiet Hours!
    const buildOutsideActiveRanges = (): Array<[number, number]> => {
      const r: Array<[number, number]> = [];
      if (workStart >= duration) {
        r.push([0, workStart]);
      }
      if (24 * 60 - workEnd >= duration) {
        r.push([workEnd, 24 * 60]);
      }
      return r;
    };

    let chosenStart: number | null = null;
    let proposedDateOffsetDays: 0 | 1 = 0;

    if (windowMode === 'outside_active_hours') {
      // Preserve an existing valid future slot in the outside-active gap TODAY if it is now free in occupiedToday and avoids Quiet Hours
      if (
        prevMin !== null &&
        prevMin !== undefined &&
        prevMin >= minTodayStart &&
        !wasInsideWorkHours &&
        !quietViolated &&
        isSlotFree(
          prevMin,
          duration,
          rest,
          occupiedToday,
          options.quietHourStart,
          options.quietHourEnd,
          options.quietHourEnabled
        )
      ) {
        chosenStart = prevMin;
        proposedDateOffsetDays = 0;
      } else {
        // 1. Try TODAY's remaining outside-active gaps (both pre-work and post-work, strictly >= minTodayStart)
        const outsideRanges = buildOutsideActiveRanges();
        for (const [rStart, rEnd] of outsideRanges) {
          const effectiveStart = Math.max(rStart, minTodayStart);
          if (rEnd - effectiveStart < duration) continue;
          const slot = findFirstAvailableSlotInRange(
            effectiveStart,
            rEnd,
            duration,
            rest,
            occupiedToday,
            options.quietHourStart,
            options.quietHourEnd,
            options.quietHourEnabled
          );
          if (slot !== null) {
            chosenStart = slot;
            proposedDateOffsetDays = 0;
            break;
          }
        }

        // 2. If TODAY's outside-active gaps have passed or are full, defer cleanly to TOMORROW's outside-active gaps
        if (chosenStart === null) {
          for (const [rStart, rEnd] of outsideRanges) {
            if (rEnd - rStart < duration) continue;
            const slot = findFirstAvailableSlotInRange(
              rStart,
              rEnd,
              duration,
              rest,
              occupiedTomorrow,
              options.quietHourStart,
              options.quietHourEnd,
              options.quietHourEnabled
            );
            if (slot !== null) {
              chosenStart = slot;
              proposedDateOffsetDays = 1;
              break;
            }
          }
        }
      }
    } else {
      // Active Hours track: governed by Active Hours [workStart, workEnd] + User Rhythm
      const activeRanges = buildActiveHoursRanges();

      // 1. Try TODAY inside Active Hours (strictly >= minTodayStart so past times like 15:00 at 19:28 are NEVER proposed!)
      for (const [rStart, rEnd] of activeRanges) {
        const effectiveStart = Math.max(rStart, minTodayStart);
        if (rEnd - effectiveStart < duration) continue;
        const slot = findFirstAvailableSlotInRange(
          effectiveStart,
          rEnd,
          duration,
          rest,
          occupiedToday,
          options.quietHourStart,
          options.quietHourEnd,
          options.quietHourEnabled
        );
        if (slot !== null) {
          chosenStart = slot;
          proposedDateOffsetDays = 0;
          break;
        }
      }

      // 2. If today's Active Hours have ended (e.g. now is 19:28 > 17:00) or are full,
      //    defer cleanly to TOMORROW's optimal Active Hours + Rhythm slot!
      if (chosenStart === null) {
        for (const [rStart, rEnd] of activeRanges) {
          if (rEnd - rStart < duration) continue;
          const slot = findFirstAvailableSlotInRange(
            rStart,
            rEnd,
            duration,
            rest,
            occupiedTomorrow,
            options.quietHourStart,
            options.quietHourEnd,
            options.quietHourEnabled
          );
          if (slot !== null) {
            chosenStart = slot;
            proposedDateOffsetDays = 1;
            break;
          }
        }
      }
    }

    // Ultimate fallback if even tomorrow's primary window is full
    if (chosenStart === null) {
      proposedDateOffsetDays = options.isToday && minTodayStart >= workEnd ? 1 : 0;
      const targetOccupied = proposedDateOffsetDays === 1 ? occupiedTomorrow : occupiedToday;
      const fallbackBase =
        windowMode === 'outside_active_hours'
          ? workEnd
          : proposedDateOffsetDays === 1
          ? workStart
          : Math.max(workStart, minTodayStart);
      const latestEnd = targetOccupied.reduce((max, b) => Math.max(max, b.end), fallbackBase);
      chosenStart = Math.min(23 * 60 + 59 - duration, latestEnd);
    }

    if (proposedDateOffsetDays === 1) {
      occupiedTomorrow.push({ start: chosenStart, end: chosenStart + duration + rest });
      occupiedTomorrow.sort((a, b) => a.start - b.start);
    } else {
      occupiedToday.push({ start: chosenStart, end: chosenStart + duration + rest });
      occupiedToday.sort((a, b) => a.start - b.start);
    }

    const proposedStart = formatMinutesToTime24(chosenStart);
    const proposedEnd = formatMinutesToTime24(chosenStart + duration);
    const changed =
      proposedDateOffsetDays === 1 || prevMin === null || prevMin === undefined || prevMin !== chosenStart;
    const exceedsWorkWindow = chosenStart < workStart || chosenStart + duration > workEnd;

    const priorityAction: AutoScheduleProposalItem['priorityAction'] =
      proposedDateOffsetDays === 1
        ? 'deferred'
        : windowMode === 'outside_active_hours'
        ? 'balanced'
        : exceedsWorkWindow && tier !== 'high'
        ? 'deferred'
        : tier === 'high'
        ? 'prioritized'
        : 'balanced';

    let reasonType: AutoScheduleProposalItem['reasonType'] = 'optimal';
    let reason =
      windowMode === 'outside_active_hours'
        ? lang === 'id'
          ? `Sudah berada di luar jam aktif sesuai zona kategori ${task.categoryName}`
          : `Already placed outside active hours for the ${task.categoryName} category`
        : lang === 'id'
        ? `Sudah selaras dengan ${localizedRhythm}`
        : `Already aligned with your ${localizedRhythm}`;

    if (changed) {
      if (proposedDateOffsetDays === 1 && windowMode === 'active_hours') {
        reasonType = 'outside_work_hours';
        reason =
          lang === 'id'
            ? `Jam aktif hari ini (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}) sudah berakhir atau penuh. Dialokasikan ke besok pukul ${proposedStart} sesuai ${localizedRhythm}`
            : `Today's active hours (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}) have ended or are full. Moved to tomorrow at ${proposedStart} aligned with your ${localizedRhythm}`;
      } else if (proposedDateOffsetDays === 1 && windowMode === 'outside_active_hours') {
        reasonType = 'category_window';
        reason =
          lang === 'id'
            ? `Slot di luar jam aktif hari ini sudah penuh atau mendekati Jam Tenang. Dialokasikan ke besok pukul ${proposedStart}`
            : `Today's outside-active slots are full or near Quiet Hours. Moved to tomorrow at ${proposedStart}`;
      } else if (quietViolated) {
        reasonType = 'quiet_hours';
        reason =
          lang === 'id'
            ? `Dipindah keluar dari Jam Tenang (${options.quietHourStart} - ${options.quietHourEnd}) ke ${proposedStart}`
            : `Moved out of Quiet Hours (${options.quietHourStart} - ${options.quietHourEnd}) to ${proposedStart}`;
      } else if (windowMode === 'outside_active_hours') {
        reasonType = 'category_window';
        reason = wasInsideWorkHours
          ? lang === 'id'
            ? `Dipindah ke luar jam aktif (${proposedStart}) sesuai zona waktu kategori ${task.categoryName}`
            : `Moved outside active hours (${proposedStart}) to match the ${task.categoryName} category zone`
          : lang === 'id'
          ? `Dialokasikan ke jam di luar jam aktif (${proposedStart}) di antara Jam Aktif dan Jam Tenang`
          : `Allocated outside active hours (${proposedStart}) between Active Hours and Quiet Hours`;
      } else if (exceedsWorkWindow && priorityAction === 'deferred') {
        reasonType = 'outside_work_hours';
        reason =
          lang === 'id'
            ? `Melebihi batas jam kerja (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}); disarankan dikesampingkan ke esok hari`
            : `Exceeds daily work hours (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}); recommended to defer to tomorrow`;
      } else if (wasOutsideWorkHours && !exceedsWorkWindow) {
        reasonType = 'outside_work_hours';
        reason =
          lang === 'id'
            ? `Ditarik masuk ke rentang jam kerja aktif (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}) pada ${proposedStart}`
            : `Moved inside active work hours (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}) at ${proposedStart}`;
      } else if (collided) {
        reasonType = 'collision';
        reason =
          lang === 'id'
            ? `Digeser ke ${proposedStart} agar tidak bertabrakan, dengan jeda istirahat ${rest} menit`
            : `Shifted to ${proposedStart} to resolve overlap with a ${rest}-min recovery buffer`;
      } else if (tier === 'high') {
        reasonType = 'energy_alignment';
        reason =
          lang === 'id'
            ? `Didahulukan ke jam puncak ${localizedRhythm} (${profile.peakLabel}) untuk fokus tinggi`
            : `Prioritized into your ${localizedRhythm} peak window (${profile.peakLabel}) for high focus`;
      } else {
        reasonType = style === 'Flexible' ? 'style_pacing' : 'energy_alignment';
        reason =
          lang === 'id'
            ? `Ditempatkan pada ${proposedStart} (${style === 'Flexible' ? 'selingan gaya Fleksibel' : 'di luar jam puncak'}) agar energi fokus utama tetap terjaga`
            : `Placed at ${proposedStart} (${style === 'Flexible' ? 'Flexible pacing' : 'outside peak window'}) to protect primary focus energy`;
      }
    }

    proposals.push({
      taskId: task.id,
      title: task.title,
      categoryName: task.categoryName,
      categoryColor: task.categoryColor,
      focusType: task.focusType,
      categoryWindow: windowMode,
      durationMinutes: duration,
      restMinutes: rest,
      previousStart: prevFormatted,
      proposedStart,
      proposedEnd,
      proposedDateOffsetDays,
      changed,
      priorityAction,
      reasonType,
      reason,
    });
  }

  // Sort proposals chronologically: today first, then tomorrow, each sorted by proposed start time
  proposals.sort((a, b) => {
    const dayDiff = (a.proposedDateOffsetDays || 0) - (b.proposedDateOffsetDays || 0);
    if (dayDiff !== 0) return dayDiff;
    return (parseTime24ToMinutes(a.proposedStart) ?? 0) - (parseTime24ToMinutes(b.proposedStart) ?? 0);
  });

  const simulatedTodayTasks: SchedulableTaskInput[] = activeTasks
    .filter((t) => {
      const p = proposals.find((item) => item.taskId === t.id);
      return !p || (p.proposedDateOffsetDays || 0) === 0;
    })
    .map((t) => {
      const p = proposals.find((item) => item.taskId === t.id);
      return p ? { ...t, startHourDisplay: p.proposedStart } : t;
    });

  const projectedStats = computeEnergyAlignmentScore(simulatedTodayTasks, options);
  const changedProposals = proposals.filter((p) => p.changed);
  const deferredCount = proposals.filter((p) => p.priorityAction === 'deferred').length;
  const needsOptimization =
    currentStats.collisionCount > 0 ||
    currentStats.quietHoursConflictCount > 0 ||
    currentStats.outsideWorkHoursCount > 0 ||
    currentStats.misplacedCategoryZoneCount > 0 ||
    currentStats.misalignedHighFocusCount > 0 ||
    currentStats.styleMismatchCount > 0 ||
    deferredCount > 0 ||
    (changedProposals.length > 0 && projectedStats.score > currentStats.score);

  let summary = '';
  if (currentStats.collisionCount > 0) {
    summary =
      lang === 'id'
        ? `Ditemukan ${currentStats.collisionCount} jadwal yang bertabrakan. Sistem ${localizedRhythm} siap menata ulang ${changedProposals.length} tugas secara otomatis.`
        : `Detected ${currentStats.collisionCount} schedule overlap(s). Your ${localizedRhythm} engine can automatically rebalance ${changedProposals.length} task(s).`;
  } else if (currentStats.quietHoursConflictCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.quietHoursConflictCount} tugas masuk ke Jam Tenang (${options.quietHourStart} - ${options.quietHourEnd}). Terapkan penjadwalan otomatis untuk melindungi waktu istirahat Anda.`
        : `${currentStats.quietHoursConflictCount} task(s) overlap with Quiet Hours (${options.quietHourStart} - ${options.quietHourEnd}). Apply auto-schedule to protect your rest window.`;
  } else if (currentStats.misplacedCategoryZoneCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.misplacedCategoryZoneCount} tugas berkategori Di Luar Jam Aktif masih berada di dalam jam kerja (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}). Terapkan penjadwalan otomatis agar dialokasikan ke jam di luar jam aktif.`
        : `${currentStats.misplacedCategoryZoneCount} Outside-Active-Hours task(s) are currently inside work hours (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}). Apply auto-schedule to allocate them outside active hours.`;
  } else if (currentStats.outsideWorkHoursCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.outsideWorkHoursCount} tugas kategori Jam Aktif berada di luar jam kerja (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}). Optimalkan agar prioritas utama tetap tertangani dalam batas kerja sehat.`
        : `${currentStats.outsideWorkHoursCount} Active-Hours task(s) fall outside your work hours (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}). Optimize to keep key priorities inside healthy boundaries.`;
  } else if (currentStats.misalignedHighFocusCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.misalignedHighFocusCount} tugas fokus tinggi berada di luar jam puncak ${localizedRhythm} (${profile.peakLabel}). Optimalkan untuk mencapai keselarasan ${projectedStats.score}%.`
        : `${currentStats.misalignedHighFocusCount} high-focus task(s) fall outside your ${localizedRhythm} peak window (${profile.peakLabel}). Optimize to reach ${projectedStats.score}% alignment.`;
  } else if (changedProposals.length > 0) {
    summary =
      lang === 'id'
        ? `Jadwal dapat ditata lebih selaras dengan gaya ${style === 'Flexible' ? 'Fleksibel' : 'Terstruktur'} dan ${localizedRhythm}.`
        : `Schedule can be tuned closer to your ${style} style and ${localizedRhythm}.`;
  } else {
    summary =
      lang === 'id'
        ? `Jadwal hari ini sudah selaras penuh (${currentStats.score}%) dengan ${localizedRhythm}, kategori, dan batas kerja Anda.`
        : `Today's schedule is fully aligned (${currentStats.score}%) with your ${localizedRhythm}, categories, and work boundaries.`;
  }

  return {
    rhythmProfile: profile,
    schedulingStyle: style,
    currentAlignmentScore: currentStats.score,
    projectedAlignmentScore: projectedStats.score,
    collisionCount: currentStats.collisionCount,
    misalignedHighFocusCount: currentStats.misalignedHighFocusCount,
    quietHoursConflictCount: currentStats.quietHoursConflictCount,
    outsideWorkHoursCount: currentStats.outsideWorkHoursCount,
    misplacedCategoryZoneCount: currentStats.misplacedCategoryZoneCount,
    styleMismatchCount: currentStats.styleMismatchCount,
    deferredCount,
    needsOptimization,
    proposals,
    changedProposals,
    summary,
  };
}

/**
 * Recommends the best conflict-free HH:mm slot for a single new or backlog task
 * based on existing scheduled tasks, Daily Energy Rhythm, Work Hours, and Quiet Hours.
 */
export function suggestOptimalSlotForTask(
  candidate: {
    durationMinutes: number;
    focusType?: 'Low' | 'Medium' | 'High' | 'Light' | 'Deep Focus' | null;
    restMinutes?: number;
    scheduleWindow?: 'active_hours' | 'outside_active_hours';
  },
  existingSameDayTasks: SchedulableTaskInput[],
  options: EnergyScheduleOptions
): string {
  const profile = getEnergyRhythmProfile(options.rhythm, options.workHourStart, options.workHourEnd);
  const workStart = parseTime24ToMinutes(options.workHourStart) ?? 9 * 60;
  const rawWorkEnd = parseTime24ToMinutes(options.workHourEnd) ?? 17 * 60;
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 45, workStart + 480);

  const duration = Math.max(5, candidate.durationMinutes || 30);
  const rest = candidate.restMinutes ?? options.defaultRestMinutes ?? 10;

  const occupied: OccupiedBlock[] = existingSameDayTasks
    .filter((t) => !t.isBacklog && t.status !== 'completed')
    .map((t) => {
      const s = parseTime24ToMinutes(t.startHourDisplay);
      if (s === null) return null;
      const d = Math.max(5, t.durationMinutes || 25);
      const r = t.needRestAfter === false ? 0 : (t.restMinutes ?? options.defaultRestMinutes ?? 10);
      return { start: s, end: s + d + r };
    })
    .filter((b): b is OccupiedBlock => b !== null)
    .sort((a, b) => a.start - b.start);

  const minStart =
    options.isToday && typeof options.currentTimeMinutes === 'number' && Number.isFinite(options.currentTimeMinutes)
      ? Math.min(24 * 60, Math.ceil(Math.max(0, options.currentTimeMinutes) / 5) * 5)
      : 0;

  const ft = candidate.focusType || 'Medium';
  const isHigh = ft === 'High' || ft === 'Deep Focus';
  const isLow = ft === 'Low' || ft === 'Light';

  // Primary ranges honor BOTH pre-work morning gap (e.g. 06:30-08:00) AND post-work evening gap (e.g. 17:00-22:00)
  // for outside_active_hours categories, while clamping to >= minStart for today.
  const primaryRanges: Array<[number, number]> = [];
  if (candidate.scheduleWindow === 'outside_active_hours') {
    if (workStart >= duration) {
      primaryRanges.push([0, workStart]);
    }
    if (24 * 60 - workEnd >= duration) {
      primaryRanges.push([workEnd, 24 * 60]);
    }
  } else if (isHigh) {
    primaryRanges.push([profile.peakStartMin, profile.peakEndMin]);
    primaryRanges.push([workStart, workEnd]);
  } else if (isLow) {
    if (profile.rhythm === 'Night Owl') {
      primaryRanges.push([workStart, profile.peakStartMin]);
    } else {
      primaryRanges.push([profile.peakEndMin, workEnd]);
    }
    primaryRanges.push([workStart, workEnd]);
  } else {
    primaryRanges.push([workStart, workEnd]);
    primaryRanges.push([profile.peakStartMin, profile.peakEndMin]);
  }

  // Pass 1: Search remaining future slots TODAY (>= minStart) in preferred zone
  for (const [rStart, rEnd] of primaryRanges) {
    const effectiveStart = Math.max(rStart, minStart);
    if (rEnd - effectiveStart < duration) continue;
    const slot = findFirstAvailableSlotInRange(
      effectiveStart,
      rEnd,
      duration,
      rest,
      occupied,
      options.quietHourStart,
      options.quietHourEnd,
      options.quietHourEnabled,
      5
    );
    if (slot !== null) {
      return formatMinutesToTime24(slot);
    }
  }

  // Pass 2: If today's preferred zone already passed (e.g. 19:28 > 17:00), search primary zone from start of day
  // (e.g. pre-work morning gap 06:30 for outside_active_hours or peak window for active_hours)
  if (minStart > 0) {
    for (const [rStart, rEnd] of primaryRanges) {
      if (rEnd - rStart < duration) continue;
      const slot = findFirstAvailableSlotInRange(
        rStart,
        rEnd,
        duration,
        rest,
        occupied,
        options.quietHourStart,
        options.quietHourEnd,
        options.quietHourEnabled,
        5
      );
      if (slot !== null) {
        return formatMinutesToTime24(slot);
      }
    }
  }

  // Pass 3: Broad fallback avoiding Quiet Hours
  const fallbackSlot = findFirstAvailableSlotInRange(
    Math.max(0, minStart),
    24 * 60,
    duration,
    rest,
    occupied,
    options.quietHourStart,
    options.quietHourEnd,
    options.quietHourEnabled,
    5
  );
  if (fallbackSlot !== null) {
    return formatMinutesToTime24(fallbackSlot);
  }

  return formatMinutesToTime24(profile.peakStartMin);
}
