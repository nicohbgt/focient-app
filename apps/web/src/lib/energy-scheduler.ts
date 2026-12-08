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
  return norm;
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
}

export interface AutoScheduleProposalItem {
  taskId: string;
  title: string;
  categoryName: string;
  categoryColor: string;
  focusType: string;
  durationMinutes: number;
  restMinutes: number;
  previousStart: string;
  proposedStart: string;
  proposedEnd: string;
  changed: boolean;
  priorityAction: 'prioritized' | 'balanced' | 'deferred';
  reasonType:
    | 'collision'
    | 'energy_alignment'
    | 'quiet_hours'
    | 'outside_work_hours'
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
  if (lower.includes('early')) return 'Early Bird';
  if (lower.includes('night') || lower.includes('owl')) return 'Night Owl';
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
      styleMismatchCount: 0,
    };
  }

  const profile = getEnergyRhythmProfile(options.rhythm, options.workHourStart, options.workHourEnd);
  const style = normalizeSchedulingStyle(options.schedulingStyle);
  const workStart = parseTime24ToMinutes(options.workHourStart) ?? 9 * 60;
  const rawWorkEnd = parseTime24ToMinutes(options.workHourEnd) ?? 17 * 60;
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 45, workStart + 480);

  const parsed = active
    .map((t) => {
      const startMin = parseTime24ToMinutes(t.startHourDisplay);
      return {
        task: t,
        startMin,
        duration: Math.max(5, t.durationMinutes || 25),
        rest: t.needRestAfter === false ? 0 : (t.restMinutes ?? options.defaultRestMinutes ?? 10),
      };
    })
    .filter((item): item is { task: SchedulableTaskInput; startMin: number; duration: number; rest: number } => item.startMin !== null)
    .sort((a, b) => a.startMin - b.startMin);

  let collisionCount = 0;
  let misalignedHighFocusCount = 0;
  let quietHoursConflictCount = 0;
  let outsideWorkHoursCount = 0;
  let styleMismatchCount = 0;
  const invalidTimeCount = active.length - parsed.length;

  for (let i = 0; i < parsed.length; i++) {
    const cur = parsed[i];

    // Check overlap with next task
    if (i < parsed.length - 1) {
      const next = parsed[i + 1];
      if (next.startMin < cur.startMin + cur.duration) {
        collisionCount++;
      }
      // Flexible style check: back-to-back High-focus tasks when low/medium tasks exist
      if (
        style === 'Flexible' &&
        isHighFocusTask(cur.task) &&
        isHighFocusTask(next.task) &&
        parsed.some((p) => !isHighFocusTask(p.task))
      ) {
        styleMismatchCount++;
      }
    }

    // Check Work Hours boundaries (startHour .. endHour) — skip penalty for outside_active_hours categories
    const catWindow = options.categoryWindows?.[cur.task.categoryName?.trim().toLowerCase() || ''];
    if (catWindow !== 'outside_active_hours' && (cur.startMin < workStart || cur.startMin + cur.duration > workEnd)) {
      outsideWorkHoursCount++;
    }

    // Check Quiet Hours violation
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

    // Check Energy Rhythm alignment for High-focus / Top-3 tasks
    if (isHighFocusTask(cur.task)) {
      const inPeak =
        cur.startMin >= profile.peakStartMin - 15 &&
        cur.startMin + cur.duration <= profile.peakEndMin + 30;
      if (!inPeak) {
        misalignedHighFocusCount++;
      }
    } else if (style === 'Structured' && isLowFocusTask(cur.task)) {
      // Structured style check: low-focus task occupying peak window while high-focus tasks exist
      const inPeak = cur.startMin >= profile.peakStartMin && cur.startMin < profile.peakEndMin;
      if (inPeak && parsed.some((p) => isHighFocusTask(p.task))) {
        styleMismatchCount++;
      }
    }
  }

  const penalty =
    collisionCount * 28 +
    quietHoursConflictCount * 25 +
    misalignedHighFocusCount * 18 +
    outsideWorkHoursCount * 16 +
    styleMismatchCount * 10 +
    invalidTimeCount * 25;

  const score = Math.max(15, Math.min(100, 100 - penalty));
  return {
    score,
    collisionCount,
    misalignedHighFocusCount,
    quietHoursConflictCount,
    outsideWorkHoursCount,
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

  // Separate tasks by cognitive intensity
  const highTasks = activeTasks.filter((t) => isHighFocusTask(t));
  const mediumTasks = activeTasks.filter((t) => !isHighFocusTask(t) && !isLowFocusTask(t));
  const lowTasks = activeTasks.filter((t) => isLowFocusTask(t));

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

  // Build ordered queue based on Scheduling Style:
  // - Structured: cluster High tasks first (deep-work peak), then Medium, then Low
  // - Flexible: alternate High and Low/Medium tasks while still honoring peak windows
  const placementQueue: Array<{ task: SchedulableTaskInput; tier: 'high' | 'medium' | 'low' }> = [];
  if (style === 'Structured') {
    sortedHigh.forEach((task) => placementQueue.push({ task, tier: 'high' }));
    sortedMedium.forEach((task) => placementQueue.push({ task, tier: 'medium' }));
    sortedLow.forEach((task) => placementQueue.push({ task, tier: 'low' }));
  } else {
    const lightPool = [...sortedMedium, ...sortedLow];
    const maxLen = Math.max(sortedHigh.length, lightPool.length);
    for (let i = 0; i < maxLen; i++) {
      if (sortedHigh[i]) placementQueue.push({ task: sortedHigh[i], tier: 'high' });
      if (lightPool[i]) {
        placementQueue.push({
          task: lightPool[i],
          tier: isLowFocusTask(lightPool[i]) ? 'low' : 'medium',
        });
      }
    }
  }

  const occupied: OccupiedBlock[] = [];
  const proposals: AutoScheduleProposalItem[] = [];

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

  for (const { task, tier } of placementQueue) {
    const duration = Math.max(5, task.durationMinutes || 25);
    const rest = task.needRestAfter === false ? 0 : (task.restMinutes ?? defaultRest);

    // Preferred search ranges per tier, Daily Energy Rhythm, Scheduling Style, and Work Hours
    const ranges: Array<[number, number]> = [];
    if (tier === 'high') {
      // High focus tasks strictly prefer Peak Energy Window inside Work Hours first
      ranges.push([profile.peakStartMin, profile.peakEndMin]);
      ranges.push([workStart, workEnd]);
      ranges.push([Math.max(6 * 60, workStart - 60), 23 * 60 + 45]);
    } else if (tier === 'medium') {
      if (style === 'Flexible') {
        // Flexible interleaves medium tasks right after peak high blocks within work hours
        ranges.push([profile.peakStartMin, workEnd]);
        ranges.push([workStart, workEnd]);
      } else if (profile.rhythm === 'Night Owl') {
        ranges.push([workStart, profile.peakStartMin]);
        ranges.push([profile.peakStartMin, workEnd]);
      } else {
        ranges.push([profile.peakEndMin, workEnd]);
        ranges.push([workStart, workEnd]);
      }
      ranges.push([Math.max(6 * 60, workStart), 23 * 60 + 45]);
    } else {
      // Low intensity tasks go outside peak hours first so peak energy stays protected
      if (style === 'Flexible') {
        ranges.push([profile.peakStartMin, workEnd]);
        ranges.push([workStart, workEnd]);
      } else if (profile.rhythm === 'Early Bird') {
        ranges.push([profile.peakEndMin, workEnd]);
        ranges.push([workStart, workEnd]);
      } else if (profile.rhythm === 'Night Owl') {
        ranges.push([workStart, profile.peakStartMin]);
        ranges.push([workStart, workEnd]);
      } else {
        ranges.push([profile.peakEndMin, workEnd]);
        ranges.push([workStart, profile.peakStartMin]);
        ranges.push([workStart, workEnd]);
      }
      ranges.push([Math.max(6 * 60, workStart), 23 * 60 + 45]);
    }

    let chosenStart: number | null = null;
    for (const [rStart, rEnd] of ranges) {
      if (rEnd - rStart < duration) continue;
      const slot = findFirstAvailableSlotInRange(
        rStart,
        rEnd,
        duration,
        rest,
        occupied,
        options.quietHourStart,
        options.quietHourEnd,
        options.quietHourEnabled
      );
      if (slot !== null) {
        chosenStart = slot;
        break;
      }
    }

    // Ultimate fallback: place right after last occupied block
    if (chosenStart === null) {
      const latestEnd = occupied.reduce((max, b) => Math.max(max, b.end), workStart);
      chosenStart = Math.min(23 * 60 + 59 - duration, latestEnd);
    }

    occupied.push({ start: chosenStart, end: chosenStart + duration + rest });
    occupied.sort((a, b) => a.start - b.start);

    const prevMin = originalStarts.get(task.id);
    const prevFormatted = prevMin !== null && prevMin !== undefined ? formatMinutesToTime24(prevMin) : (task.startHourDisplay || '-');
    const proposedStart = formatMinutesToTime24(chosenStart);
    const proposedEnd = formatMinutesToTime24(chosenStart + duration);
    const changed = prevMin === null || prevMin === undefined || prevMin !== chosenStart;
    const exceedsWorkWindow = chosenStart < workStart || chosenStart + duration > workEnd;

    const priorityAction: AutoScheduleProposalItem['priorityAction'] =
      exceedsWorkWindow && tier !== 'high'
        ? 'deferred'
        : tier === 'high'
        ? 'prioritized'
        : 'balanced';

    let reasonType: AutoScheduleProposalItem['reasonType'] = 'optimal';
    let reason =
      lang === 'id'
        ? `Sudah selaras dengan ${localizedRhythm}`
        : `Already aligned with your ${localizedRhythm} rhythm`;

    if (changed) {
      const collided = hadCollision(task);
      const quietViolated =
        Boolean(options.quietHourEnabled && options.quietHourStart && options.quietHourEnd && prevMin !== null && prevMin !== undefined) &&
        isTimeOverlappingQuietHours(prevFormatted, duration, options.quietHourStart, options.quietHourEnd, true);
      const wasOutsideWorkHours =
        prevMin !== null &&
        prevMin !== undefined &&
        (prevMin < workStart || prevMin + duration > workEnd);

      if (quietViolated) {
        reasonType = 'quiet_hours';
        reason =
          lang === 'id'
            ? `Dipindah keluar dari Jam Tenang (${options.quietHourStart} - ${options.quietHourEnd}) ke ${proposedStart}`
            : `Moved out of Quiet Hours (${options.quietHourStart} - ${options.quietHourEnd}) to ${proposedStart}`;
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
      durationMinutes: duration,
      restMinutes: rest,
      previousStart: prevFormatted,
      proposedStart,
      proposedEnd,
      changed,
      priorityAction,
      reasonType,
      reason,
    });
  }

  // Sort proposals chronologically by proposed start time
  proposals.sort((a, b) => (parseTime24ToMinutes(a.proposedStart) ?? 0) - (parseTime24ToMinutes(b.proposedStart) ?? 0));

  const simulatedTasks: SchedulableTaskInput[] = activeTasks.map((t) => {
    const p = proposals.find((item) => item.taskId === t.id);
    return p ? { ...t, startHourDisplay: p.proposedStart } : t;
  });

  const projectedStats = computeEnergyAlignmentScore(simulatedTasks, options);
  const changedProposals = proposals.filter((p) => p.changed);
  const deferredCount = proposals.filter((p) => p.priorityAction === 'deferred').length;
  const needsOptimization =
    currentStats.collisionCount > 0 ||
    currentStats.quietHoursConflictCount > 0 ||
    currentStats.outsideWorkHoursCount > 0 ||
    currentStats.misalignedHighFocusCount > 0 ||
    currentStats.styleMismatchCount > 0 ||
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
  } else if (currentStats.outsideWorkHoursCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.outsideWorkHoursCount} tugas berada di luar jam kerja (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}). Optimalkan agar prioritas utama tetap tertangani dalam batas kerja sehat.`
        : `${currentStats.outsideWorkHoursCount} task(s) fall outside your work hours (${formatMinutesToTime24(workStart)} - ${formatMinutesToTime24(workEnd)}). Optimize to keep key priorities inside healthy boundaries.`;
  } else if (currentStats.misalignedHighFocusCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.misalignedHighFocusCount} tugas fokus tinggi berada di luar jam puncak ${localizedRhythm} (${profile.peakLabel}). Optimalkan untuk mencapai keselarasan ${projectedStats.score}%.`
        : `${currentStats.misalignedHighFocusCount} high-focus task(s) fall outside your ${localizedRhythm} peak window (${profile.peakLabel}). Optimize to reach ${projectedStats.score}% alignment.`;
  } else if (changedProposals.length > 0) {
    summary =
      lang === 'id'
        ? `Jadwal dapat ditata lebih selaras dengan gaya ${style === 'Flexible' ? 'Fleksibel' : 'Terstruktur'} dan ${localizedRhythm}.`
        : `Schedule can be tuned closer to your ${style} style and ${localizedRhythm} rhythm.`;
  } else {
    summary =
      lang === 'id'
        ? `Jadwal hari ini sudah selaras penuh (${currentStats.score}%) dengan ${localizedRhythm} dan batas kerja Anda.`
        : `Today's schedule is fully aligned (${currentStats.score}%) with your ${localizedRhythm} rhythm and work boundaries.`;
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

  const ft = candidate.focusType || 'Medium';
  const isHigh = ft === 'High' || ft === 'Deep Focus';
  const isLow = ft === 'Low' || ft === 'Light';

  const ranges: Array<[number, number]> = [];
  if (candidate.scheduleWindow === 'outside_active_hours') {
    // Prefer the flexible zone between Active Hours and Quiet Hours (evening after work, then morning before work)
    if (workEnd + 5 < 23 * 60 + 45) {
      ranges.push([workEnd, 23 * 60 + 45]);
    }
    if (workStart > 6 * 60 + duration) {
      ranges.push([6 * 60, workStart]);
    }
    ranges.push([workStart, workEnd]);
  } else if (isHigh) {
    ranges.push([profile.peakStartMin, profile.peakEndMin]);
    ranges.push([workStart, workEnd]);
  } else if (isLow) {
    if (profile.rhythm === 'Night Owl') {
      ranges.push([workStart, profile.peakStartMin]);
    } else {
      ranges.push([profile.peakEndMin, workEnd]);
    }
    ranges.push([workStart, workEnd]);
  } else {
    ranges.push([workStart, workEnd]);
    ranges.push([profile.peakStartMin, profile.peakEndMin]);
  }
  ranges.push([6 * 60, 23 * 60 + 45]);

  for (const [rStart, rEnd] of ranges) {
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

  return formatMinutesToTime24(profile.peakStartMin);
}
