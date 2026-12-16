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
  linkedGroupId?: string | null;
  linkedGroupTitle?: string | null;
  dependsOnTaskId?: string | null;
  linkedOrder?: number | null;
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
  /** When true (e.g. weekly/daily Insights reflection), evaluate completed tasks alongside active tasks. */
  includeCompleted?: boolean;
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
  linkedGroupId?: string;
  linkedGroupTitle?: string;
  linkedOrder?: number;
  linkedChainLength?: number;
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
    | 'linked_sequence'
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
  brokenLinkOrderCount: number;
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

function formatEndMinutesToTime24(endMinutes: number): string {
  if (Math.round(endMinutes) >= 1440) {
    return '23:59';
  }
  return formatMinutesToTime24(endMinutes);
}

/**
 * Resolves effective Quiet Hours cleanly across all scheduling engines.
 * When `quietHourEnabled` is true and explicit hours were left empty or at the '00:00'/'00:00'
 * unset placeholder, defaults to the canonical '22:00' - '07:00' protection window so 00:00
 * midnight is never leaked as an open slot.
 */
export function resolveEffectiveQuietHours(
  options: Pick<EnergyScheduleOptions, 'quietHourStart' | 'quietHourEnd' | 'quietHourEnabled'>
): { enabled: boolean; start: string; end: string } {
  if (!options.quietHourEnabled) {
    return { enabled: false, start: '', end: '' };
  }
  const rawStart = options.quietHourStart?.trim() || '';
  const rawEnd = options.quietHourEnd?.trim() || '';
  const hasExplicitWindow =
    Boolean(rawStart && rawEnd) &&
    rawStart !== rawEnd &&
    !(rawStart === '00:00' && rawEnd === '00:00');
  return {
    enabled: true,
    start: hasExplicitWindow ? rawStart : '22:00',
    end: hasExplicitWindow ? rawEnd : '07:00',
  };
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
 * Groups tasks that belong to the same linked unit (shared `linkedGroupId` or `dependsOnTaskId` edges)
 * into topologically ordered chains so auto-rescheduling preserves sequence and keeps them contiguous.
 */
export function buildOrderedTaskChains(tasks: readonly SchedulableTaskInput[]): SchedulableTaskInput[][] {
  if (tasks.length === 0) return [];
  const byId = new Map<string, SchedulableTaskInput>();
  const adjacency = new Map<string, Set<string>>();

  for (const t of tasks) {
    byId.set(t.id, t);
    adjacency.set(t.id, new Set());
  }

  // Connect tasks sharing the same linkedGroupId
  const groupBuckets = new Map<string, string[]>();
  for (const t of tasks) {
    const gid = t.linkedGroupId?.trim();
    if (gid) {
      const arr = groupBuckets.get(gid) || [];
      arr.push(t.id);
      groupBuckets.set(gid, arr);
    }
  }
  for (const ids of groupBuckets.values()) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        adjacency.get(ids[i])?.add(ids[j]);
        adjacency.get(ids[j])?.add(ids[i]);
      }
    }
  }

  // Connect direct dependsOnTaskId edges within the active set
  for (const t of tasks) {
    const dep = t.dependsOnTaskId?.trim();
    if (dep && dep !== t.id && byId.has(dep)) {
      adjacency.get(t.id)?.add(dep);
      adjacency.get(dep)?.add(t.id);
    }
  }

  // Extract connected components and order each component topologically
  const visited = new Set<string>();
  const chains: SchedulableTaskInput[][] = [];

  for (const t of tasks) {
    if (visited.has(t.id)) continue;
    const compIds: string[] = [];
    const queue = [t.id];
    visited.add(t.id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      compIds.push(cur);
      for (const nxt of adjacency.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    if (compIds.length === 1) {
      chains.push([byId.get(compIds[0])!]);
      continue;
    }

    const compSet = new Set(compIds);
    const compTasks = compIds.map((id) => byId.get(id)!);

    // Deterministic tie-breaker: linkedOrder -> original start -> title
    const baseCompare = (a: SchedulableTaskInput, b: SchedulableTaskInput) => {
      const ordA = a.linkedOrder ?? 9999;
      const ordB = b.linkedOrder ?? 9999;
      if (ordA !== ordB) return ordA - ordB;
      const startA = parseTime24ToMinutes(a.startHourDisplay) ?? 9999;
      const startB = parseTime24ToMinutes(b.startHourDisplay) ?? 9999;
      if (startA !== startB) return startA - startB;
      return (a.title || '').localeCompare(b.title || '');
    };

    // Kahn topological sort honoring dependsOnTaskId inside this component
    const inDegree = new Map<string, number>();
    const children = new Map<string, string[]>();
    for (const ct of compTasks) {
      inDegree.set(ct.id, 0);
      children.set(ct.id, []);
    }
    for (const ct of compTasks) {
      const dep = ct.dependsOnTaskId?.trim();
      if (dep && dep !== ct.id && compSet.has(dep)) {
        inDegree.set(ct.id, (inDegree.get(ct.id) || 0) + 1);
        children.get(dep)?.push(ct.id);
      }
    }

    const ready = compTasks.filter((ct) => (inDegree.get(ct.id) || 0) === 0).sort(baseCompare);
    const ordered: SchedulableTaskInput[] = [];
    const placed = new Set<string>();

    while (ready.length > 0) {
      const cur = ready.shift()!;
      ordered.push(cur);
      placed.add(cur.id);
      for (const childId of children.get(cur.id) || []) {
        const nextDeg = (inDegree.get(childId) || 1) - 1;
        inDegree.set(childId, nextDeg);
        if (nextDeg === 0) {
          ready.push(byId.get(childId)!);
          ready.sort(baseCompare);
        }
      }
    }

    // Cycle safety: append any cyclic leftovers in deterministic order
    if (ordered.length < compTasks.length) {
      const leftovers = compTasks.filter((ct) => !placed.has(ct.id)).sort(baseCompare);
      ordered.push(...leftovers);
    }

    chains.push(ordered);
  }

  return chains;
}

function isChainBlockFree(
  chainStart: number,
  steps: ReadonlyArray<{ duration: number; rest: number }>,
  rangeEnd: number,
  occupied: OccupiedBlock[],
  quietHourStart?: string | null,
  quietHourEnd?: string | null,
  quietHourEnabled?: boolean
): number[] | null {
  const starts: number[] = [];
  let cursor = chainStart;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (cursor + step.duration > rangeEnd) return null;
    if (
      !isSlotFree(
        cursor,
        step.duration,
        step.rest,
        occupied,
        quietHourStart,
        quietHourEnd,
        quietHourEnabled
      )
    ) {
      return null;
    }
    starts.push(cursor);
    cursor += step.duration + step.rest;
  }
  return starts;
}

function findFirstAvailableChainInRange(
  rangeStart: number,
  rangeEnd: number,
  steps: ReadonlyArray<{ duration: number; rest: number }>,
  occupied: OccupiedBlock[],
  quietHourStart?: string | null,
  quietHourEnd?: string | null,
  quietHourEnabled?: boolean,
  stepMinutes = 5
): number[] | null {
  const totalSpan = steps.reduce(
    (sum, s, idx) => sum + s.duration + (idx < steps.length - 1 ? s.rest : 0),
    0
  );
  const alignedStart = Math.ceil(rangeStart / stepMinutes) * stepMinutes;
  for (let cursor = alignedStart; cursor + totalSpan <= rangeEnd; cursor += stepMinutes) {
    const starts = isChainBlockFree(
      cursor,
      steps,
      rangeEnd,
      occupied,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled
    );
    if (starts) return starts;
  }
  return null;
}

/**
 * Computes an energy-alignment score (0 - 100) for a set of scheduled tasks
 * relative to the user's Daily Energy Rhythm, Quiet Hours, Linked Sequence Order, and Rest Buffers.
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
  brokenLinkOrderCount: number;
} {
  const active = tasks.filter(
    (t) => !t.isBacklog && (options.includeCompleted ? true : t.status !== 'completed')
  );
  if (active.length === 0) {
    return {
      score: 100,
      collisionCount: 0,
      misalignedHighFocusCount: 0,
      quietHoursConflictCount: 0,
      outsideWorkHoursCount: 0,
      misplacedCategoryZoneCount: 0,
      styleMismatchCount: 0,
      brokenLinkOrderCount: 0,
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
    const effectiveQuiet = resolveEffectiveQuietHours(options);
    if (
      effectiveQuiet.enabled &&
      isTimeOverlappingQuietHours(
        formatMinutesToTime24(cur.startMin),
        cur.duration,
        effectiveQuiet.start,
        effectiveQuiet.end,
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

  let brokenLinkOrderCount = 0;
  const chains = buildOrderedTaskChains(active);
  for (const chain of chains) {
    if (chain.length < 2) continue;
    for (let i = 0; i < chain.length - 1; i++) {
      const curStart = parseTime24ToMinutes(chain[i].startHourDisplay);
      const nextStart = parseTime24ToMinutes(chain[i + 1].startHourDisplay);
      if (curStart !== null && nextStart !== null) {
        const curEnd = curStart + Math.max(5, chain[i].durationMinutes || 25);
        if (nextStart < curEnd) {
          brokenLinkOrderCount++;
        }
      }
    }
  }

  const penalty =
    collisionCount * 28 +
    quietHoursConflictCount * 25 +
    brokenLinkOrderCount * 24 +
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
    brokenLinkOrderCount,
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

  const effectiveQuiet = resolveEffectiveQuietHours(options);
  const normalizedOptions: EnergyScheduleOptions = {
    ...options,
    quietHourStart: effectiveQuiet.start,
    quietHourEnd: effectiveQuiet.end,
    quietHourEnabled: effectiveQuiet.enabled,
  };

  const activeTasks = tasks.filter((t) => !t.isBacklog && t.status !== 'completed');
  const currentStats = computeEnergyAlignmentScore(activeTasks, normalizedOptions);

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
      brokenLinkOrderCount: 0,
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

  // Build ordered task units: standalone tasks stay singletons, while linked/related tasks
  // become atomic ordered chains so auto-rescheduling NEVER shuffles their order or splits them unnecessarily.
  interface ChainUnit {
    tasks: SchedulableTaskInput[];
    isLinkedChain: boolean;
    tier: 'high' | 'medium' | 'low';
    windowMode: 'active_hours' | 'outside_active_hours';
    hasTop3: boolean;
    totalDuration: number;
    earliestOriginalStart: number;
  }

  const rawChains = buildOrderedTaskChains(activeTasks);
  const chainUnits: ChainUnit[] = rawChains.map((chain) => {
    const allOutside = chain.every((t) => getTaskWindow(t) === 'outside_active_hours');
    const windowMode: 'active_hours' | 'outside_active_hours' = allOutside
      ? 'outside_active_hours'
      : 'active_hours';
    const hasHigh = chain.some((t) => isHighFocusTask(t));
    const allLow = chain.every((t) => isLowFocusTask(t));
    const tier: 'high' | 'medium' | 'low' = hasHigh ? 'high' : allLow ? 'low' : 'medium';
    const hasTop3 = chain.some((t) => t.priority === 'top3');
    const totalDuration = chain.reduce((sum, t) => sum + Math.max(5, t.durationMinutes || 25), 0);
    const earliestOriginalStart = chain.reduce(
      (min, t) => Math.min(min, parseTime24ToMinutes(t.startHourDisplay) ?? 9999),
      9999
    );
    return {
      tasks: chain,
      isLinkedChain: chain.length > 1,
      tier,
      windowMode,
      hasTop3,
      totalDuration,
      earliestOriginalStart,
    };
  });

  const activeWindowUnits = chainUnits.filter((u) => u.windowMode === 'active_hours');
  const outsideWindowUnits = chainUnits.filter((u) => u.windowMode === 'outside_active_hours');

  const highUnits = activeWindowUnits.filter((u) => u.tier === 'high');
  const mediumUnits = activeWindowUnits.filter((u) => u.tier === 'medium');
  const lowUnits = activeWindowUnits.filter((u) => u.tier === 'low');

  const sortUnitsWithinTier = (arr: ChainUnit[]) =>
    [...arr].sort((a, b) => {
      if (a.hasTop3 && !b.hasTop3) return -1;
      if (b.hasTop3 && !a.hasTop3) return 1;
      if (b.totalDuration !== a.totalDuration) return b.totalDuration - a.totalDuration;
      return a.earliestOriginalStart - b.earliestOriginalStart;
    });

  const sortedHigh = sortUnitsWithinTier(highUnits);
  const sortedMedium = sortUnitsWithinTier(mediumUnits);
  const sortedLow = sortUnitsWithinTier(lowUnits);
  const sortedOutside = sortUnitsWithinTier(outsideWindowUnits);

  const placementQueue: ChainUnit[] = [];
  if (style === 'Structured') {
    placementQueue.push(...sortedHigh, ...sortedMedium, ...sortedLow);
  } else {
    const lightPool = [...sortedMedium, ...sortedLow];
    const maxLen = Math.max(sortedHigh.length, lightPool.length);
    for (let i = 0; i < maxLen; i++) {
      if (sortedHigh[i]) placementQueue.push(sortedHigh[i]);
      if (lightPool[i]) placementQueue.push(lightPool[i]);
    }
  }
  placementQueue.push(...sortedOutside);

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

  const buildActiveHoursRangesForTier = (tier: 'high' | 'medium' | 'low'): Array<[number, number]> => {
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

  const buildOutsideActiveRangesForSpan = (spanMinutes: number): Array<[number, number]> => {
    const r: Array<[number, number]> = [];
    if (effectiveQuiet.enabled) {
      if (workStart >= spanMinutes) {
        r.push([0, workStart]);
      }
      if (24 * 60 - workEnd >= spanMinutes) {
        r.push([workEnd, 24 * 60]);
      }
    } else {
      // When Quiet Hours are turned off, prefer post-work evening slots before pre-dawn 00:00
      if (24 * 60 - workEnd >= spanMinutes) {
        r.push([workEnd, 24 * 60]);
      }
      if (workStart >= spanMinutes) {
        r.push([0, workStart]);
      }
    }
    return r;
  };

  for (const unit of placementQueue) {
    // Atomic linked chain placement: strictly preserve step order and move as a contiguous block
    if (unit.isLinkedChain) {
      const chainTasks = unit.tasks;
      const steps = chainTasks.map((t) => ({
        task: t,
        duration: Math.max(5, t.durationMinutes || 25),
        rest: t.needRestAfter === false ? 0 : (t.restMinutes ?? defaultRest),
      }));
      const chainTotalSpan = steps.reduce(
        (sum, s, idx) => sum + s.duration + (idx < steps.length - 1 ? s.rest : 0),
        0
      );

      let chosenStarts: number[] | null = null;
      let proposedDateOffsetDays: 0 | 1 = 0;

      // 1. Check if the chain's existing schedule today is already strictly ordered, conflict-free, and valid in its zone
      const existingStarts = steps.map((s) => originalStarts.get(s.task.id));
      const allHaveStarts = existingStarts.every((s): s is number => s !== null && s !== undefined);
      if (allHaveStarts) {
        const startsNums = existingStarts as number[];
        let orderValid = true;
        let zoneAndQuietValid = true;
        let allFree = true;
        for (let i = 0; i < steps.length; i++) {
          const st = startsNums[i];
          const dur = steps[i].duration;
          const rest = steps[i].rest;
          if (i > 0 && st < startsNums[i - 1] + steps[i - 1].duration) {
            orderValid = false;
          }
          const isOngoing =
            Boolean(options.isToday) &&
            typeof options.currentTimeMinutes === 'number' &&
            st <= options.currentTimeMinutes &&
            st + dur > options.currentTimeMinutes;
          if (st < minTodayStart && !isOngoing) {
            zoneAndQuietValid = false;
          }
          if (unit.windowMode === 'outside_active_hours') {
            if (st < workEnd && st + dur > workStart) zoneAndQuietValid = false;
          } else {
            if (st < workStart || st + dur > workEnd) zoneAndQuietValid = false;
          }
          if (
            !isSlotFree(
              st,
              dur,
              rest,
              occupiedToday,
              effectiveQuiet.start,
              effectiveQuiet.end,
              effectiveQuiet.enabled
            )
          ) {
            allFree = false;
          }
        }
        if (orderValid && zoneAndQuietValid && allFree) {
          chosenStarts = startsNums;
          proposedDateOffsetDays = 0;
        }
      }

      // 2. Otherwise search for a contiguous ordered block in preferred ranges TODAY, then TOMORROW
      if (!chosenStarts) {
        const candidateRanges =
          unit.windowMode === 'outside_active_hours'
            ? buildOutsideActiveRangesForSpan(chainTotalSpan)
            : buildActiveHoursRangesForTier(unit.tier);

        // Try TODAY first (>= minTodayStart)
        for (const [rStart, rEnd] of candidateRanges) {
          const effectiveStart = Math.max(rStart, minTodayStart);
          if (rEnd - effectiveStart < chainTotalSpan) continue;
          const found = findFirstAvailableChainInRange(
            effectiveStart,
            rEnd,
            steps,
            occupiedToday,
            effectiveQuiet.start,
            effectiveQuiet.end,
            effectiveQuiet.enabled
          );
          if (found) {
            chosenStarts = found;
            proposedDateOffsetDays = 0;
            break;
          }
        }

        // Try TOMORROW as one intact chain block if TODAY cannot hold the full chain
        if (!chosenStarts) {
          for (const [rStart, rEnd] of candidateRanges) {
            if (rEnd - rStart < chainTotalSpan) continue;
            const found = findFirstAvailableChainInRange(
              rStart,
              rEnd,
              steps,
              occupiedTomorrow,
              effectiveQuiet.start,
              effectiveQuiet.end,
              effectiveQuiet.enabled
            );
            if (found) {
              chosenStarts = found;
              proposedDateOffsetDays = 1;
              break;
            }
          }
        }

        // Fallback: place steps strictly sequentially outside Quiet Hours so 00:00 / Quiet Hours is never leaked
        if (!chosenStarts) {
          const nonQuietToday = findFirstAvailableChainInRange(
            minTodayStart,
            24 * 60,
            steps,
            occupiedToday,
            effectiveQuiet.start,
            effectiveQuiet.end,
            effectiveQuiet.enabled
          );
          if (nonQuietToday) {
            chosenStarts = nonQuietToday;
            proposedDateOffsetDays = 0;
          } else {
            const nonQuietTomorrow =
              findFirstAvailableChainInRange(
                0,
                24 * 60,
                steps,
                occupiedTomorrow,
                effectiveQuiet.start,
                effectiveQuiet.end,
                effectiveQuiet.enabled
              ) ??
              findFirstAvailableChainInRange(
                workStart,
                24 * 60,
                steps,
                [],
                effectiveQuiet.start,
                effectiveQuiet.end,
                effectiveQuiet.enabled
              );
            proposedDateOffsetDays = 1;
            if (nonQuietTomorrow) {
              chosenStarts = nonQuietTomorrow;
            } else {
              let cursor = workStart;
              chosenStarts = [];
              for (const step of steps) {
                const safeStart =
                  findFirstAvailableSlotInRange(
                    cursor,
                    24 * 60,
                    step.duration,
                    0,
                    [],
                    effectiveQuiet.start,
                    effectiveQuiet.end,
                    effectiveQuiet.enabled
                  ) ?? Math.min(Math.max(0, 23 * 60 + 55 - step.duration), cursor);
                chosenStarts.push(safeStart);
                cursor = safeStart + step.duration + step.rest;
              }
            }
          }
        }
      }

      const targetOccupied = proposedDateOffsetDays === 1 ? occupiedTomorrow : occupiedToday;
      const groupTitle =
        chainTasks.find((t) => t.linkedGroupTitle)?.linkedGroupTitle || chainTasks[0].title;
      const groupId = chainTasks.find((t) => t.linkedGroupId)?.linkedGroupId || `chain_${chainTasks[0].id}`;

      for (let i = 0; i < steps.length; i++) {
        const { task, duration, rest } = steps[i];
        const chosenStart = chosenStarts[i];
        targetOccupied.push({ start: chosenStart, end: chosenStart + duration + rest });

        const prevMin = originalStarts.get(task.id);
        const prevFormatted =
          prevMin !== null && prevMin !== undefined
            ? formatMinutesToTime24(prevMin)
            : task.startHourDisplay || '-';
        const proposedStart = formatMinutesToTime24(chosenStart);
        const proposedEnd = formatEndMinutesToTime24(chosenStart + duration);
        const changed =
          proposedDateOffsetDays === 1 ||
          prevMin === null ||
          prevMin === undefined ||
          prevMin !== chosenStart;

        const priorityAction: AutoScheduleProposalItem['priorityAction'] =
          proposedDateOffsetDays === 1
            ? 'deferred'
            : unit.tier === 'high'
            ? 'prioritized'
            : 'balanced';

        const reason = changed
          ? proposedDateOffsetDays === 1
            ? lang === 'id'
              ? `Rangkaian tugas (${i + 1}/${steps.length}) dipindahkan berurutan ke besok pukul ${proposedStart}.`
              : `Linked sequence (${i + 1}/${steps.length}) moved contiguously to tomorrow at ${proposedStart}.`
            : lang === 'id'
            ? `Rangkaian tugas (${i + 1}/${steps.length}) ditata berurutan di ${proposedStart} agar urutan tetap terjaga.`
            : `Linked sequence (${i + 1}/${steps.length}) aligned contiguously at ${proposedStart} to preserve order.`
          : lang === 'id'
          ? `Urutan rangkaian tugas (${i + 1}/${steps.length}) sudah selaras dan terjaga.`
          : `Linked sequence (${i + 1}/${steps.length}) order is already aligned.`;

        proposals.push({
          taskId: task.id,
          title: task.title,
          categoryName: task.categoryName,
          categoryColor: task.categoryColor,
          focusType: task.focusType,
          categoryWindow: unit.windowMode,
          durationMinutes: duration,
          restMinutes: rest,
          previousStart: prevFormatted,
          proposedStart,
          proposedEnd,
          proposedDateOffsetDays,
          linkedGroupId: groupId,
          linkedGroupTitle: groupTitle,
          linkedOrder: i + 1,
          linkedChainLength: steps.length,
          changed,
          priorityAction,
          reasonType: changed ? 'linked_sequence' : 'optimal',
          reason,
        });
      }
      targetOccupied.sort((a, b) => a.start - b.start);
      continue;
    }

    // Standalone task placement (identical behavior for non-linked tasks)
    const task = unit.tasks[0];
    const tier = unit.tier;
    const windowMode = unit.windowMode;
    const duration = Math.max(5, task.durationMinutes || 25);
    const rest = task.needRestAfter === false ? 0 : (task.restMinutes ?? defaultRest);
    const prevMin = originalStarts.get(task.id);
    const prevFormatted = prevMin !== null && prevMin !== undefined ? formatMinutesToTime24(prevMin) : (task.startHourDisplay || '-');
    const collided = hadCollision(task);
    const quietViolated =
      Boolean(effectiveQuiet.enabled && prevMin !== null && prevMin !== undefined) &&
      isTimeOverlappingQuietHours(prevFormatted, duration, effectiveQuiet.start, effectiveQuiet.end, true);
    const wasOutsideWorkHours =
      prevMin !== null &&
      prevMin !== undefined &&
      (prevMin < workStart || prevMin + duration > workEnd);
    const wasInsideWorkHours =
      prevMin !== null &&
      prevMin !== undefined &&
      prevMin < workEnd &&
      prevMin + duration > workStart;

    const buildActiveHoursRanges = (): Array<[number, number]> => buildActiveHoursRangesForTier(tier);
    const buildOutsideActiveRanges = (): Array<[number, number]> => buildOutsideActiveRangesForSpan(duration);

    let chosenStart: number | null = null;
    let proposedDateOffsetDays: 0 | 1 = 0;

    const isOngoingOrUpcoming =
      prevMin !== null &&
      prevMin !== undefined &&
      (prevMin >= minTodayStart ||
        (Boolean(options.isToday) &&
          typeof options.currentTimeMinutes === 'number' &&
          prevMin <= options.currentTimeMinutes &&
          prevMin + duration > options.currentTimeMinutes));

    if (windowMode === 'outside_active_hours') {
      // Preserve an existing valid ongoing/upcoming slot in the outside-active gap TODAY if it is free and avoids Quiet Hours
      if (
        prevMin !== null &&
        prevMin !== undefined &&
        isOngoingOrUpcoming &&
        !wasInsideWorkHours &&
        !quietViolated &&
        isSlotFree(
          prevMin,
          duration,
          rest,
          occupiedToday,
          effectiveQuiet.start,
          effectiveQuiet.end,
          effectiveQuiet.enabled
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
            effectiveQuiet.start,
            effectiveQuiet.end,
            effectiveQuiet.enabled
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
              effectiveQuiet.start,
              effectiveQuiet.end,
              effectiveQuiet.enabled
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
          effectiveQuiet.start,
          effectiveQuiet.end,
          effectiveQuiet.enabled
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
            effectiveQuiet.start,
            effectiveQuiet.end,
            effectiveQuiet.enabled
          );
          if (slot !== null) {
            chosenStart = slot;
            proposedDateOffsetDays = 1;
            break;
          }
        }
      }
    }

    // Ultimate fallback if even tomorrow's primary window is full: strictly honor Quiet Hours (never leak 00:00 in Quiet Hours!)
    if (chosenStart === null) {
      const safeToday = findFirstAvailableSlotInRange(
        Math.max(workStart, minTodayStart),
        24 * 60,
        duration,
        0,
        occupiedToday,
        effectiveQuiet.start,
        effectiveQuiet.end,
        effectiveQuiet.enabled
      );
      if (safeToday !== null) {
        chosenStart = safeToday;
        proposedDateOffsetDays = 0;
      } else {
        proposedDateOffsetDays = 1;
        const safeTomorrow =
          findFirstAvailableSlotInRange(
            workStart,
            24 * 60,
            duration,
            0,
            occupiedTomorrow,
            effectiveQuiet.start,
            effectiveQuiet.end,
            effectiveQuiet.enabled
          ) ??
          findFirstAvailableSlotInRange(
            0,
            24 * 60,
            duration,
            0,
            occupiedTomorrow,
            effectiveQuiet.start,
            effectiveQuiet.end,
            effectiveQuiet.enabled
          ) ??
          findFirstAvailableSlotInRange(
            workStart,
            24 * 60,
            duration,
            0,
            [],
            effectiveQuiet.start,
            effectiveQuiet.end,
            effectiveQuiet.enabled
          );
        chosenStart = safeTomorrow ?? workStart;
      }
    }

    if (proposedDateOffsetDays === 1) {
      occupiedTomorrow.push({ start: chosenStart, end: chosenStart + duration + rest });
      occupiedTomorrow.sort((a, b) => a.start - b.start);
    } else {
      occupiedToday.push({ start: chosenStart, end: chosenStart + duration + rest });
      occupiedToday.sort((a, b) => a.start - b.start);
    }

    const proposedStart = formatMinutesToTime24(chosenStart);
    const proposedEnd = formatEndMinutesToTime24(chosenStart + duration);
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
          ? `Sesuai zona luar jam aktif (${task.categoryName}).`
          : `Fits outside active hours (${task.categoryName}).`
        : lang === 'id'
        ? `Selaras dengan ${localizedRhythm}.`
        : `Aligned with ${localizedRhythm}.`;

    if (changed) {
      if (proposedDateOffsetDays === 1 && windowMode === 'active_hours') {
        reasonType = 'outside_work_hours';
        reason =
          lang === 'id'
            ? `Jam aktif hari ini telah berakhir atau penuh. Digeser ke besok ${proposedStart}.`
            : `Today's active hours ended or are full. Moved to tomorrow at ${proposedStart}.`;
      } else if (proposedDateOffsetDays === 1 && windowMode === 'outside_active_hours') {
        reasonType = 'category_window';
        reason =
          lang === 'id'
            ? `Celah luar jam aktif hari ini penuh. Digeser ke besok ${proposedStart}.`
            : `Today's outside-active slots are full. Moved to tomorrow at ${proposedStart}.`;
      } else if (quietViolated) {
        reasonType = 'quiet_hours';
        reason =
          lang === 'id'
            ? `Dipindah keluar dari Jam Tenang ke ${proposedStart}.`
            : `Moved out of Quiet Hours to ${proposedStart}.`;
      } else if (windowMode === 'outside_active_hours') {
        reasonType = 'category_window';
        reason = wasInsideWorkHours
          ? lang === 'id'
            ? `Dipindah ke luar jam aktif (${proposedStart}) sesuai kategori ${task.categoryName}.`
            : `Moved outside active hours (${proposedStart}) for ${task.categoryName}.`
          : lang === 'id'
          ? `Dialokasikan ke celah luar jam aktif (${proposedStart}).`
          : `Placed in an outside-active slot (${proposedStart}).`;
      } else if (exceedsWorkWindow && priorityAction === 'deferred') {
        reasonType = 'outside_work_hours';
        reason =
          lang === 'id'
            ? `Melebihi batas jam aktif, disarankan geser ke besok.`
            : `Exceeds active hours, recommended for tomorrow.`;
      } else if (wasOutsideWorkHours && !exceedsWorkWindow) {
        reasonType = 'outside_work_hours';
        reason =
          lang === 'id'
            ? `Dipindah masuk ke Jam Aktif pukul ${proposedStart}.`
            : `Moved inside Active Hours at ${proposedStart}.`;
      } else if (collided) {
        reasonType = 'collision';
        reason =
          lang === 'id'
            ? `Digeser ke ${proposedStart} agar bebas bentrok (+${rest}m jeda).`
            : `Shifted to ${proposedStart} to clear overlap (+${rest}m break).`;
      } else if (tier === 'high') {
        reasonType = 'energy_alignment';
        reason =
          lang === 'id'
            ? `Didahulukan ke jam puncak ${localizedRhythm} (${profile.peakLabel}).`
            : `Prioritized into ${localizedRhythm} peak (${profile.peakLabel}).`;
      } else {
        reasonType = style === 'Flexible' ? 'style_pacing' : 'energy_alignment';
        reason =
          lang === 'id'
            ? `Ditempatkan di ${proposedStart} agar fokus utama tetap terjaga.`
            : `Placed at ${proposedStart} to protect peak focus.`;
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
    currentStats.brokenLinkOrderCount > 0 ||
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
        ? `${currentStats.collisionCount} jadwal bentrok siap dirapikan otomatis.`
        : `${currentStats.collisionCount} overlap(s) ready to rebalance.`;
  } else if (currentStats.brokenLinkOrderCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.brokenLinkOrderCount} urutan rangkaian tugas berkaitan perlu diselaraskan.`
        : `${currentStats.brokenLinkOrderCount} linked task sequence order(s) need alignment.`;
  } else if (currentStats.quietHoursConflictCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.quietHoursConflictCount} tugas masuk Jam Tenang dan siap dipindahkan.`
        : `${currentStats.quietHoursConflictCount} task(s) overlap Quiet Hours and can be shifted.`;
  } else if (currentStats.misplacedCategoryZoneCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.misplacedCategoryZoneCount} tugas Luar Jam Aktif berada di Jam Aktif.`
        : `${currentStats.misplacedCategoryZoneCount} Outside-Active task(s) are inside Active Hours.`;
  } else if (currentStats.outsideWorkHoursCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.outsideWorkHoursCount} tugas Jam Aktif berada di luar jam kerja.`
        : `${currentStats.outsideWorkHoursCount} Active-Hours task(s) fall outside work hours.`;
  } else if (currentStats.misalignedHighFocusCount > 0) {
    summary =
      lang === 'id'
        ? `${currentStats.misalignedHighFocusCount} tugas fokus tinggi berada di luar jam puncak.`
        : `${currentStats.misalignedHighFocusCount} high-focus task(s) sit outside peak hours.`;
  } else if (changedProposals.length > 0) {
    summary =
      lang === 'id'
        ? `${changedProposals.length} tugas dapat dioptimalkan mengikuti ${localizedRhythm}.`
        : `${changedProposals.length} task(s) can be tuned to your ${localizedRhythm}.`;
  } else {
    summary =
      lang === 'id'
        ? `Jadwal hari ini sudah selaras dengan ritme dan zona waktu Anda.`
        : `Today's schedule aligns cleanly with your rhythm and time zones.`;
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
    brokenLinkOrderCount: currentStats.brokenLinkOrderCount,
    deferredCount,
    needsOptimization,
    proposals,
    changedProposals,
    summary,
  };
}

export interface OptimalSlotRecommendation {
  startTime: string;
  dateISO: string;
  shiftedDays: number;
  found: boolean;
}

export interface BestTimeResolverParams {
  targetDate: string;
  durationMinutes: number;
  bufferMinutes?: number;
  allowOutsideActiveHours?: boolean;
  workHourStart?: string | null;
  workHourEnd?: string | null;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  quietHourEnabled?: boolean;
  currentTimeMinutes?: number | null;
  isToday?: boolean;
  earliestStartMinutes?: number | null;
  existingTasks?: ReadonlyArray<{
    startTime: string;
    durationMinutes: number;
    bufferMinutes?: number;
  }>;
}

/** Pure first-fit slot resolver with separate Quiet Hours and standard-day paths. */
export class BestTimeResolver {
  resolveBestStartTime(params: BestTimeResolverParams): string | null {
    const quietStart = this.#parseValidTime(params.quietHoursStart);
    const quietEnd = this.#parseValidTime(params.quietHoursEnd);
    const quietHoursValid =
      params.quietHourEnabled === true &&
      quietStart !== null &&
      quietEnd !== null &&
      quietStart !== quietEnd &&
      !(quietStart === 0 && quietEnd === 0);

    return quietHoursValid
      ? this.#resolveWithQuietHours(params, quietStart!, quietEnd!)
      : this.#resolveWithoutQuietHours(params);
  }

  #resolveWithoutQuietHours(params: BestTimeResolverParams): string | null {
    const workStart = this.#parseValidTime(params.workHourStart) ?? 9 * 60;
    const rawWorkEnd = this.#parseValidTime(params.workHourEnd) ?? 17 * 60;
    const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 45, workStart + 480);
    const windows: Array<[number, number]> = params.allowOutsideActiveHours
      ? [[7 * 60, 21 * 60]]
      : [[workStart, workEnd]];
    return this.#findFirstFit(params, windows);
  }

  #resolveWithQuietHours(
    params: BestTimeResolverParams,
    quietStart: number,
    quietEnd: number
  ): string | null {
    const awakeWindows: Array<[number, number]> =
      quietStart > quietEnd
        ? [[quietEnd, quietStart]]
        : [[0, quietStart], [quietEnd, 24 * 60]];

    if (params.allowOutsideActiveHours) {
      return this.#findFirstFit(params, awakeWindows);
    }

    const workStart = this.#parseValidTime(params.workHourStart) ?? 9 * 60;
    const rawWorkEnd = this.#parseValidTime(params.workHourEnd) ?? 17 * 60;
    const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 45, workStart + 480);
    const activeWindows = awakeWindows
      .map(([awakeStart, awakeEnd]) => [Math.max(workStart, awakeStart), Math.min(workEnd, awakeEnd)] as [number, number])
      .filter(([start, end]) => end > start);
    return this.#findFirstFit(params, activeWindows, params.quietHoursStart, params.quietHoursEnd);
  }

  #findFirstFit(
    params: BestTimeResolverParams,
    windows: ReadonlyArray<[number, number]>,
    quietStart?: string | null,
    quietEnd?: string | null
  ): string | null {
    const duration = Math.max(1, Math.round(params.durationMinutes));
    const buffer = Math.max(0, Math.round(params.bufferMinutes ?? 0));
    const todayISO = (() => {
      const today = new Date();
      return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    })();
    const isToday = params.isToday ?? params.targetDate === todayISO;
    const nowGuard = isToday && typeof params.currentTimeMinutes === 'number'
      ? Math.ceil((params.currentTimeMinutes + buffer) / 5) * 5
      : 0;
    const earliest = Math.max(0, nowGuard, params.earliestStartMinutes ?? 0);
    const occupied = (params.existingTasks ?? [])
      .map((task) => {
        const start = this.#parseValidTime(task.startTime);
        if (start === null) return null;
        return {
          start,
          end: start + Math.max(1, task.durationMinutes) + Math.max(0, task.bufferMinutes ?? 0),
        };
      })
      .filter((block): block is { start: number; end: number } => block !== null)
      .sort((a, b) => a.start - b.start);

    for (const [windowStart, windowEnd] of windows) {
      const startAt = Math.ceil(Math.max(windowStart, earliest) / 5) * 5;
      for (let candidate = startAt; candidate + duration + buffer <= windowEnd; candidate += 5) {
        const candidateEnd = candidate + duration + buffer;
        const overlapsQuiet = quietStart && quietEnd
          ? isTimeOverlappingQuietHours(
              formatMinutesToTime24(candidate),
              duration + buffer,
              quietStart,
              quietEnd,
              true
            )
          : false;
        const overlapsTask = occupied.some(
          (block) => candidate < block.end && candidateEnd > block.start
        );
        if (!overlapsQuiet && !overlapsTask) return formatMinutesToTime24(candidate);
      }
    }
    return null;
  }

  #parseValidTime(value?: string | null): number | null {
    if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim())) return null;
    return parseTime24ToMinutes(value.trim());
  }
}

const bestTimeResolver = new BestTimeResolver();

/**
 * Checks whether a single candidate slot on a day is strictly free of:
 * 1) Quiet Hours overlap (for both task duration and rest buffer end)
 * 2) Existing scheduled task blocks (including rest buffers)
 * 3) Wrong category time-zone boundaries (active_hours vs outside_active_hours)
 */
function buildZoneRangesForCandidate(
  candidate: {
    durationMinutes: number;
    focusType?: 'Low' | 'Medium' | 'High' | 'Light' | 'Deep Focus' | null;
    scheduleWindow?: 'active_hours' | 'outside_active_hours';
  },
  profile: EnergyRhythmProfile,
  workStart: number,
  workEnd: number,
  quietActive = true
): Array<[number, number]> {
  const duration = Math.max(5, candidate.durationMinutes || 30);
  const ft = candidate.focusType || 'Medium';
  const isHigh = ft === 'High' || ft === 'Deep Focus';
  const isLow = ft === 'Low' || ft === 'Light';

  const ranges: Array<[number, number]> = [];
  if (candidate.scheduleWindow === 'outside_active_hours') {
    // Strictly ONLY the pre-work gap [0, workStart] and post-work gap [workEnd, 1440]
    // (Quiet Hours inside these ranges are excluded by isSlotFree).
    if (quietActive) {
      if (workStart >= duration) {
        ranges.push([0, workStart]);
      }
      if (24 * 60 - workEnd >= duration) {
        ranges.push([workEnd, 24 * 60]);
      }
    } else {
      if (24 * 60 - workEnd >= duration) {
        ranges.push([workEnd, 24 * 60]);
      }
      if (workStart >= duration) {
        ranges.push([0, workStart]);
      }
    }
    return ranges;
  }

  // Strictly INSIDE Active Hours [workStart, workEnd], ordered by the user's Energy Rhythm
  if (isHigh) {
    ranges.push([Math.max(workStart, profile.peakStartMin), Math.min(workEnd, profile.peakEndMin)]);
    ranges.push([workStart, workEnd]);
  } else if (isLow) {
    if (profile.rhythm === 'Night Owl') {
      ranges.push([workStart, Math.min(workEnd, profile.peakStartMin)]);
    } else {
      ranges.push([Math.max(workStart, profile.peakEndMin), workEnd]);
    }
    ranges.push([workStart, workEnd]);
  } else {
    ranges.push([workStart, workEnd]);
    ranges.push([Math.max(workStart, profile.peakStartMin), Math.min(workEnd, profile.peakEndMin)]);
  }
  return ranges;
}

function buildOccupiedBlocks(
  existingSameDayTasks: SchedulableTaskInput[],
  defaultRestMinutes: number,
  excludeTaskId?: string | null
): OccupiedBlock[] {
  return existingSameDayTasks
    .filter((t) => !t.isBacklog && t.status !== 'completed' && (!excludeTaskId || t.id !== excludeTaskId))
    .map((t) => {
      const s = parseTime24ToMinutes(t.startHourDisplay);
      if (s === null) return null;
      const d = Math.max(5, t.durationMinutes || 25);
      const r = t.needRestAfter === false ? 0 : (t.restMinutes ?? defaultRestMinutes);
      return { start: s, end: s + d + r };
    })
    .filter((b): b is OccupiedBlock => b !== null)
    .sort((a, b) => a.start - b.start);
}

function isEffectiveQuietHoursActive(options: EnergyScheduleOptions): boolean {
  return resolveEffectiveQuietHours(options).enabled;
}

function findSlotInZoneOnSingleDay(
  candidate: {
    durationMinutes: number;
    focusType?: 'Low' | 'Medium' | 'High' | 'Light' | 'Deep Focus' | null;
    restMinutes?: number;
    scheduleWindow?: 'active_hours' | 'outside_active_hours';
    excludeTaskId?: string | null;
  },
  existingSameDayTasks: SchedulableTaskInput[],
  options: EnergyScheduleOptions,
  minStartMinutes: number
): number | null {
  const profile = getEnergyRhythmProfile(options.rhythm, options.workHourStart, options.workHourEnd);
  const workStart = parseTime24ToMinutes(options.workHourStart) ?? 9 * 60;
  const rawWorkEnd = parseTime24ToMinutes(options.workHourEnd) ?? 17 * 60;
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(23 * 60 + 45, workStart + 480);

  const duration = Math.max(5, candidate.durationMinutes || 30);
  const rest = candidate.restMinutes ?? options.defaultRestMinutes ?? 10;
  const occupied = buildOccupiedBlocks(existingSameDayTasks, options.defaultRestMinutes ?? 10, candidate.excludeTaskId);
  const effectiveQuiet = resolveEffectiveQuietHours(options);
  const zoneRanges = buildZoneRangesForCandidate(candidate, profile, workStart, workEnd, effectiveQuiet.enabled);

  // First try with full rest buffer; if tight, allow exact task duration without trailing rest blocking the edge
  for (const effectiveRest of rest > 0 ? [rest, 0] : [0]) {
    for (const [rStart, rEnd] of zoneRanges) {
      const effectiveStart = Math.max(rStart, minStartMinutes);
      if (rEnd - effectiveStart < duration) continue;
      const slot = findFirstAvailableSlotInRange(
        effectiveStart,
        rEnd,
        duration,
        effectiveRest,
        occupied,
        effectiveQuiet.start,
        effectiveQuiet.end,
        effectiveQuiet.enabled,
        5
      );
      if (slot !== null) {
        return slot;
      }
    }
  }

  return null;
}

/**
 * Recommends the best conflict-free, Quiet-Hours-safe, 3-zone-compliant slot across up to 7 days.
 * - Never returns a slot overlapping Quiet Hours.
 * - Never returns a slot colliding with existing scheduled tasks on that date.
 * - Never returns a past slot on today.
 * - Strictly honors Active Hours vs Outside Active Hours category zones.
 * - Automatically rolls forward to the next available day (e.g. tomorrow) if today's zone is full or has passed.
 */
export function findOptimalScheduleSlot(
  candidate: {
    durationMinutes: number;
    focusType?: 'Low' | 'Medium' | 'High' | 'Light' | 'Deep Focus' | null;
    restMinutes?: number;
    scheduleWindow?: 'active_hours' | 'outside_active_hours';
    excludeTaskId?: string | null;
    earliestDateISO?: string | null;
    earliestStartAfterMinutes?: number | null;
  },
  getTasksForDate: (date: Date) => SchedulableTaskInput[],
  startDateISO: string,
  options: EnergyScheduleOptions,
  maxLookaheadDays = 7
): OptimalSlotRecommendation {
  const preferredBaseDate = /^\d{4}-\d{2}-\d{2}$/.test(startDateISO)
    ? new Date(`${startDateISO}T00:00:00`)
    : new Date();
  const safePreferredDate = Number.isNaN(preferredBaseDate.getTime()) ? new Date() : preferredBaseDate;
  const effectiveAnchorISO =
    candidate.earliestDateISO && /^\d{4}-\d{2}-\d{2}$/.test(candidate.earliestDateISO) && candidate.earliestDateISO > startDateISO
      ? candidate.earliestDateISO
      : startDateISO;
  const effectiveAnchorIsPreferred = effectiveAnchorISO === startDateISO;
  const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(effectiveAnchorISO)
    ? new Date(`${effectiveAnchorISO}T00:00:00`)
    : new Date();
  const safeBaseDate = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;

  const formatLocalISO = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const todayISO = formatLocalISO(new Date());
  const currentTimeMin =
    typeof options.currentTimeMinutes === 'number' && Number.isFinite(options.currentTimeMinutes)
      ? Math.min(24 * 60, Math.ceil(Math.max(0, options.currentTimeMinutes) / 5) * 5)
      : null;

  for (let offset = 0; offset <= maxLookaheadDays; offset++) {
    const checkDate = new Date(safeBaseDate.getFullYear(), safeBaseDate.getMonth(), safeBaseDate.getDate() + offset);
    const checkISO = formatLocalISO(checkDate);
    // Only apply today's wall-clock cutoff when checkDate is genuinely today (never when predecessor pushed anchor to tomorrow)
    const isCheckToday = options.isToday
      ? effectiveAnchorIsPreferred && offset === 0
      : checkISO === todayISO;
    let minStart = isCheckToday && currentTimeMin !== null ? currentTimeMin : 0;

    if (
      candidate.earliestDateISO &&
      checkISO === candidate.earliestDateISO &&
      typeof candidate.earliestStartAfterMinutes === 'number' &&
      Number.isFinite(candidate.earliestStartAfterMinutes)
    ) {
      minStart = Math.max(minStart, Math.ceil(Math.max(0, candidate.earliestStartAfterMinutes) / 5) * 5);
    }

    const dayTasks = getTasksForDate(checkDate);
    const defaultBuffer = options.defaultRestMinutes ?? 10;
    const slot = bestTimeResolver.resolveBestStartTime({
      targetDate: checkISO,
      durationMinutes: Math.max(5, candidate.durationMinutes || 30),
      bufferMinutes: candidate.restMinutes ?? defaultBuffer,
      allowOutsideActiveHours: candidate.scheduleWindow === 'outside_active_hours',
      workHourStart: options.workHourStart,
      workHourEnd: options.workHourEnd,
      quietHoursStart: options.quietHourStart,
      quietHoursEnd: options.quietHourEnd,
      quietHourEnabled: options.quietHourEnabled,
      currentTimeMinutes: currentTimeMin,
      isToday: isCheckToday,
      earliestStartMinutes:
        candidate.earliestDateISO && checkISO === candidate.earliestDateISO
          ? candidate.earliestStartAfterMinutes
          : undefined,
      existingTasks: dayTasks
        .filter((task) => !task.isBacklog && task.status !== 'completed' && (!candidate.excludeTaskId || task.id !== candidate.excludeTaskId))
        .map((task) => ({
          startTime: task.startHourDisplay,
          durationMinutes: Math.max(5, task.durationMinutes || 25),
          bufferMinutes: task.needRestAfter === false ? 0 : (task.restMinutes ?? defaultBuffer),
        })),
    });
    if (slot !== null) {
      const shiftedDaysFromPreferred = Math.max(
        0,
        Math.round((checkDate.getTime() - safePreferredDate.getTime()) / 86400000)
      );
      return {
        startTime: slot,
        dateISO: checkISO,
        shiftedDays: shiftedDaysFromPreferred,
        found: true,
      };
    }
  }

  return {
    startTime: '',
    dateISO: formatLocalISO(safeBaseDate),
    shiftedDays: 0,
    found: false,
  };
}

/**
 * Recommends the best conflict-free, Quiet-Hours-safe, 3-zone-compliant HH:mm slot for a single task.
 * Strictly respects existing scheduled tasks, Active vs Outside-Active category zones, and Quiet Hours.
 */
export function suggestOptimalSlotForTask(
  candidate: {
    durationMinutes: number;
    focusType?: 'Low' | 'Medium' | 'High' | 'Light' | 'Deep Focus' | null;
    restMinutes?: number;
    scheduleWindow?: 'active_hours' | 'outside_active_hours';
    excludeTaskId?: string | null;
  },
  existingSameDayTasks: SchedulableTaskInput[],
  options: EnergyScheduleOptions
): string {
  const minStart =
    options.isToday && typeof options.currentTimeMinutes === 'number' && Number.isFinite(options.currentTimeMinutes)
      ? Math.min(24 * 60, Math.ceil(Math.max(0, options.currentTimeMinutes) / 5) * 5)
      : 0;

  // Pass 1: Strict search in the category's exact zone (>= minStart when today)
  const slotToday = findSlotInZoneOnSingleDay(candidate, existingSameDayTasks, options, minStart);
  if (slotToday !== null) {
    return formatMinutesToTime24(slotToday);
  }

  // Pass 2: If today's remaining zone has passed (minStart > 0), return the earliest valid slot
  // in the category's exact zone for a fresh day (tomorrow), avoiding Quiet Hours & conflicts.
  if (minStart > 0) {
    const slotNextDay = findSlotInZoneOnSingleDay(candidate, [], options, 0);
    if (slotNextDay !== null) {
      return formatMinutesToTime24(slotNextDay);
    }
  }

  // Pass 3: Safe non-quiet, conflict-free fallback anywhere outside Quiet Hours (never returns Quiet Hours!)
  const occupied = buildOccupiedBlocks(existingSameDayTasks, options.defaultRestMinutes ?? 10, candidate.excludeTaskId);
  const effectiveQuiet = resolveEffectiveQuietHours(options);
  const duration = Math.max(5, candidate.durationMinutes || 30);
  const workStart = parseTime24ToMinutes(options.workHourStart) ?? 9 * 60;
  const safeSlot =
    findFirstAvailableSlotInRange(
      Math.max(workStart, minStart),
      24 * 60,
      duration,
      0,
      occupied,
      effectiveQuiet.start,
      effectiveQuiet.end,
      effectiveQuiet.enabled,
      5
    ) ??
    findFirstAvailableSlotInRange(
      minStart,
      24 * 60,
      duration,
      0,
      occupied,
      effectiveQuiet.start,
      effectiveQuiet.end,
      effectiveQuiet.enabled,
      5
    ) ??
    findFirstAvailableSlotInRange(
      workStart,
      24 * 60,
      duration,
      0,
      [],
      effectiveQuiet.start,
      effectiveQuiet.end,
      effectiveQuiet.enabled,
      5
    ) ??
    findFirstAvailableSlotInRange(
      0,
      24 * 60,
      duration,
      0,
      [],
      effectiveQuiet.start,
      effectiveQuiet.end,
      effectiveQuiet.enabled,
      5
    );

  return safeSlot !== null ? formatMinutesToTime24(safeSlot) : '';
}
