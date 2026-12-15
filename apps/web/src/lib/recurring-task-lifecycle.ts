import type { MobileTask } from '../state/focient-types';
import {
  formatDateToLocalISO,
  isTaskOnDate,
  normalizeToISODate,
  parseRecurrenceDateMarkers,
} from './date-utils';

/**
 * Scope options when editing a recurring task series.
 * Strictly restricted to never mutate past occurrences or completed instances:
 * - 'this_occurrence': Detaches only the targeted calendar date into an independent non-recurring task.
 * - 'this_and_future': Applies edits from the targeted calendar date forward while preserving all past
 *   dates and any already-COMPLETED occurrences untouched.
 */
export type RecurringEditScope = 'this_occurrence' | 'this_and_future';

export function createDetachedTaskId(prefix: string = 'task_occ'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function parseISODateLocal(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setHours(0, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function resolveValidISO(candidate: string | undefined | null, fallbackISO: string): string {
  if (!candidate || !candidate.trim()) return fallbackISO;
  const norm = normalizeToISODate(candidate.trim());
  return /^\d{4}-\d{2}-\d{2}$/.test(norm) ? norm : fallbackISO;
}

/**
 * Builds a frozen, standalone (non-recurring) COMPLETED task snapshot from a recurring series
 * for a single calendar date (`occurrenceDateISO`).
 */
export function buildDetachedCompletedOccurrence(
  seriesTask: MobileTask,
  params: {
    occurrenceDateISO: string;
    completedAtIso: string;
    actualDurationMinutes?: number;
    detachedId?: string;
  }
): MobileTask {
  const { occurrenceDateISO, completedAtIso, actualDurationMinutes, detachedId } = params;
  return {
    ...seriesTask,
    id: detachedId || createDetachedTaskId('task_occ'),
    isRecurring: false,
    recurrencePattern: undefined,
    recurrenceDays: undefined,
    recurrenceExcludedDates: undefined,
    recurrenceCompletedDates: undefined,
    dateDisplay: occurrenceDateISO,
    plannedDateDisplay: occurrenceDateISO,
    plannedStartHourDisplay: seriesTask.plannedStartHourDisplay || seriesTask.startHourDisplay,
    plannedDurationMinutes: seriesTask.plannedDurationMinutes ?? seriesTask.durationMinutes,
    status: 'completed',
    isFocusPaused: false,
    startedAt: undefined,
    accumulatedFocusSeconds: undefined,
    completedAt: completedAtIso,
    actualDurationMinutes,
  };
}

/**
 * Detaches a single calendar date (`occurrenceDateISO`) from a recurring series when marked COMPLETED:
 * 1. Produces a standalone `COMPLETED` task instance (`isRecurring: false`) for `occurrenceDateISO` with `completedAt`.
 * 2. Keeps the recurring series master at `status: 'todo'`, `completedAt: undefined` and excludes `occurrenceDateISO`
 *    so subsequent days (e.g., Tuesday onwards) remain `TODO` and future edits to the series never overwrite Monday's completed record.
 */
export function detachRecurringOccurrenceForCompletion(
  seriesTask: MobileTask,
  params: {
    occurrenceDateISO: string;
    completedAtIso: string;
    actualDurationMinutes?: number;
    detachedId?: string;
  }
): {
  detachedCompletedTask: MobileTask;
  updatedSeriesTask: MobileTask;
} {
  const todayISO = formatDateToLocalISO(new Date());
  const targetISO = resolveValidISO(params.occurrenceDateISO, todayISO);

  const detachedCompletedTask = buildDetachedCompletedOccurrence(seriesTask, {
    ...params,
    occurrenceDateISO: targetISO,
  });

  const { excludedDates, completedDates } = parseRecurrenceDateMarkers(
    seriesTask.recurrenceExcludedDates,
    seriesTask.recurrenceCompletedDates
  );
  const nextExcluded = Array.from(new Set([...excludedDates, targetISO]));
  const remainingCompleted = completedDates.filter((d) => d !== targetISO);

  const updatedSeriesTask: MobileTask = {
    ...seriesTask,
    status: 'todo',
    isFocusPaused: false,
    startedAt: undefined,
    accumulatedFocusSeconds: undefined,
    completedAt: undefined,
    actualDurationMinutes: undefined,
    recurrenceExcludedDates: nextExcluded,
    recurrenceCompletedDates: remainingCompleted.length > 0 ? remainingCompleted : undefined,
  };

  return {
    detachedCompletedTask,
    updatedSeriesTask,
  };
}

/**
 * Idempotently upgrades any legacy recurring task that still holds shared `status === 'completed'`
 * or `'done:YYYY-MM-DD'` markers in `recurrenceCompletedDates` into real detached `COMPLETED` task records.
 */
export function materializeLegacyCompletedOccurrences(tasks: readonly MobileTask[]): {
  normalizedTasks: MobileTask[];
  newlyDetachedTasks: MobileTask[];
  updatedSeriesTasks: MobileTask[];
} {
  const existingIds = new Set(tasks.map((t) => t.id));
  const newlyDetachedTasks: MobileTask[] = [];
  const updatedSeriesTasks: MobileTask[] = [];
  const nextList: MobileTask[] = [];

  for (const task of tasks) {
    if (!task.isRecurring) {
      nextList.push(task);
      continue;
    }

    const { excludedDates, completedDates } = parseRecurrenceDateMarkers(
      task.recurrenceExcludedDates,
      task.recurrenceCompletedDates
    );
    const completedSet = new Set<string>(completedDates);

    if (task.status === 'completed') {
      let inferredISO = '';
      if (task.completedAt) {
        const dt = new Date(task.completedAt);
        if (!Number.isNaN(dt.getTime())) {
          inferredISO = formatDateToLocalISO(dt);
        }
      }
      if (!inferredISO && task.dateDisplay) {
        const norm = normalizeToISODate(task.dateDisplay);
        if (/^\d{4}-\d{2}-\d{2}$/.test(norm)) inferredISO = norm;
      }
      if (!inferredISO) {
        inferredISO = formatDateToLocalISO(new Date());
      }
      completedSet.add(inferredISO);
    }

    if (completedSet.size === 0 && task.status !== 'completed') {
      nextList.push(task);
      continue;
    }

    const excludedSet = new Set<string>(excludedDates);
    for (const doneISO of completedSet) {
      excludedSet.add(doneISO);
      const compactDate = doneISO.replace(/-/g, '');
      const baseIdSlug = task.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      const deterministicId = `det_${baseIdSlug}_${compactDate}`;

      const alreadyMaterialized =
        existingIds.has(deterministicId) ||
        tasks.some(
          (other) =>
            !other.isRecurring &&
            other.status === 'completed' &&
            normalizeToISODate(other.dateDisplay || '') === doneISO &&
            other.title === task.title &&
            other.startHourDisplay === task.startHourDisplay
        );

      if (!alreadyMaterialized) {
        let resolvedCompletedAt = `${doneISO}T12:00:00.000Z`;
        let matchesTimestampDate = false;
        if (task.completedAt) {
          const dt = new Date(task.completedAt);
          if (!Number.isNaN(dt.getTime()) && formatDateToLocalISO(dt) === doneISO) {
            resolvedCompletedAt = task.completedAt;
            matchesTimestampDate = true;
          }
        }
        const detached = buildDetachedCompletedOccurrence(task, {
          occurrenceDateISO: doneISO,
          completedAtIso: resolvedCompletedAt,
          actualDurationMinutes: matchesTimestampDate ? task.actualDurationMinutes : undefined,
          detachedId: deterministicId,
        });
        existingIds.add(deterministicId);
        newlyDetachedTasks.push(detached);
      }
    }

    const cleanedSeries: MobileTask = {
      ...task,
      status: 'todo',
      isFocusPaused: false,
      startedAt: undefined,
      accumulatedFocusSeconds: undefined,
      completedAt: undefined,
      actualDurationMinutes: undefined,
      recurrenceExcludedDates: Array.from(excludedSet),
      recurrenceCompletedDates: undefined,
    };
    updatedSeriesTasks.push(cleanedSeries);
    nextList.push(cleanedSeries);
  }

  return {
    normalizedTasks: [...newlyDetachedTasks, ...nextList],
    newlyDetachedTasks,
    updatedSeriesTasks,
  };
}

/**
 * Forks or updates a recurring task on edit while STRICTLY protecting:
 * 1. All past calendar occurrences prior to the edited occurrence date (`anchorDateISO`).
 * 2. Every occurrence (past, present, or future) that is already `COMPLETED`.
 */
export function forkRecurringTaskOnEdit(
  existingSeries: MobileTask,
  editedTask: MobileTask,
  params: {
    scope: RecurringEditScope;
    occurrenceDateISO?: string;
    todayISO?: string;
    existingTasks?: readonly MobileTask[];
  }
): {
  updatedSeries: MobileTask;
  spawnedDetachedTasks: MobileTask[];
  primaryResultTask: MobileTask;
} {
  const todayISO = resolveValidISO(params.todayISO, formatDateToLocalISO(new Date()));
  const seriesOriginISO = resolveValidISO(existingSeries.dateDisplay, todayISO);
  const defaultAnchorISO = seriesOriginISO > todayISO ? seriesOriginISO : todayISO;
  const anchorDateISO = resolveValidISO(params.occurrenceDateISO, defaultAnchorISO);

  const { excludedDates, completedDates } = parseRecurrenceDateMarkers(
    existingSeries.recurrenceExcludedDates,
    existingSeries.recurrenceCompletedDates
  );
  const baseExcludedSet = new Set<string>(excludedDates);
  const spawnedDetachedTasks: MobileTask[] = [];
  const allKnownTasks = params.existingTasks || [];

  // 1. Freeze any legacy in-series completed dates into standalone COMPLETED tasks with PRE-EDIT fields
  const completedSet = new Set<string>(completedDates);
  if (existingSeries.status === 'completed') {
    const inferred = existingSeries.completedAt
      ? formatDateToLocalISO(new Date(existingSeries.completedAt))
      : seriesOriginISO;
    if (/^\d{4}-\d{2}-\d{2}$/.test(inferred)) {
      completedSet.add(inferred);
    }
  }

  for (const doneISO of completedSet) {
    baseExcludedSet.add(doneISO);
    const alreadyExists = allKnownTasks.some(
      (other) =>
        other.id !== existingSeries.id &&
        !other.isRecurring &&
        other.status === 'completed' &&
        normalizeToISODate(other.dateDisplay || '') === doneISO &&
        other.title === existingSeries.title
    );
    if (!alreadyExists) {
      let resolvedCompletedAt = `${doneISO}T12:00:00.000Z`;
      let matchesTimestampDate = false;
      if (existingSeries.completedAt) {
        const dt = new Date(existingSeries.completedAt);
        if (!Number.isNaN(dt.getTime()) && formatDateToLocalISO(dt) === doneISO) {
          resolvedCompletedAt = existingSeries.completedAt;
          matchesTimestampDate = true;
        }
      }
      spawnedDetachedTasks.push(
        buildDetachedCompletedOccurrence(existingSeries, {
          occurrenceDateISO: doneISO,
          completedAtIso: resolvedCompletedAt,
          actualDurationMinutes: matchesTimestampDate
            ? existingSeries.actualDurationMinutes
            : undefined,
        })
      );
    }
  }

  // 2A. Scope = 'this_occurrence': detach ONLY this occurrence date; keep original series intact for other days
  if (params.scope === 'this_occurrence') {
    baseExcludedSet.add(anchorDateISO);
    const updatedSeries: MobileTask = {
      ...existingSeries,
      status: existingSeries.status === 'completed' ? 'todo' : existingSeries.status,
      completedAt: undefined,
      actualDurationMinutes: undefined,
      recurrenceExcludedDates: Array.from(baseExcludedSet),
      recurrenceCompletedDates: undefined,
    };

    const singleDateISO = editedTask.isBacklog
      ? ''
      : resolveValidISO(editedTask.dateDisplay, anchorDateISO);

    const detachedEditedTask: MobileTask = {
      ...editedTask,
      id: createDetachedTaskId('task_fork'),
      isRecurring: false,
      recurrencePattern: undefined,
      recurrenceDays: undefined,
      recurrenceExcludedDates: undefined,
      recurrenceCompletedDates: undefined,
      status: 'todo',
      isFocusPaused: false,
      startedAt: undefined,
      accumulatedFocusSeconds: undefined,
      completedAt: undefined,
      actualDurationMinutes: undefined,
      dateDisplay: singleDateISO,
      plannedDateDisplay: singleDateISO,
      plannedStartHourDisplay: editedTask.startHourDisplay,
      plannedDurationMinutes: editedTask.durationMinutes,
    };

    spawnedDetachedTasks.push(detachedEditedTask);
    return {
      updatedSeries,
      spawnedDetachedTasks,
      primaryResultTask: detachedEditedTask,
    };
  }

  // 2B. Scope = 'this_and_future':
  // Preserve any uncompleted active occurrences strictly BEFORE anchorDateISO with PRE-EDIT fields,
  // and advance the edited recurring series start date so it applies ONLY from anchorDateISO onwards.
  const anchorDateObj = parseISODateLocal(anchorDateISO);
  const originDateObj = parseISODateLocal(seriesOriginISO);

  if (anchorDateObj && originDateObj && originDateObj.getTime() < anchorDateObj.getTime()) {
    const earliestCheck = new Date(anchorDateObj);
    earliestCheck.setDate(earliestCheck.getDate() - 90);
    const cursor = new Date(
      Math.max(originDateObj.getTime(), earliestCheck.getTime())
    );
    cursor.setHours(0, 0, 0, 0);

    const seriesSnapshotForCheck = {
      ...existingSeries,
      recurrenceExcludedDates: Array.from(baseExcludedSet),
    };

    while (cursor.getTime() < anchorDateObj.getTime()) {
      const cursorISO = formatDateToLocalISO(cursor);
      if (
        !baseExcludedSet.has(cursorISO) &&
        isTaskOnDate(existingSeries.dateDisplay, cursor, seriesSnapshotForCheck, originDateObj)
      ) {
        const hasStandaloneOnDate = allKnownTasks.some(
          (other) =>
            other.id !== existingSeries.id &&
            !other.isRecurring &&
            normalizeToISODate(other.dateDisplay || '') === cursorISO &&
            other.title === existingSeries.title &&
            other.startHourDisplay === existingSeries.startHourDisplay
        );
        if (!hasStandaloneOnDate) {
          spawnedDetachedTasks.push({
            ...existingSeries,
            id: createDetachedTaskId('task_prev'),
            isRecurring: false,
            recurrencePattern: undefined,
            recurrenceDays: undefined,
            recurrenceExcludedDates: undefined,
            recurrenceCompletedDates: undefined,
            dateDisplay: cursorISO,
            plannedDateDisplay: cursorISO,
            plannedStartHourDisplay:
              existingSeries.plannedStartHourDisplay || existingSeries.startHourDisplay,
            plannedDurationMinutes:
              existingSeries.plannedDurationMinutes ?? existingSeries.durationMinutes,
            status: 'todo',
            isFocusPaused: false,
            startedAt: undefined,
            accumulatedFocusSeconds: undefined,
            completedAt: undefined,
            actualDurationMinutes: undefined,
          });
        }
        baseExcludedSet.add(cursorISO);
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  const rawEditedDateISO = normalizeToISODate(editedTask.dateDisplay || '');
  const newSeriesStartISO =
    /^\d{4}-\d{2}-\d{2}$/.test(rawEditedDateISO) && rawEditedDateISO >= anchorDateISO
      ? rawEditedDateISO
      : anchorDateISO;

  // Keep any future excluded/completed dates (>= newSeriesStartISO) so future skipped or pre-completed dates stay protected
  const futureExcludedDates = Array.from(baseExcludedSet).filter(
    (iso) => iso >= newSeriesStartISO && iso !== newSeriesStartISO
  );
  // Note: if newSeriesStartISO itself was already completed earlier, keep it excluded too!
  if (completedSet.has(newSeriesStartISO)) {
    futureExcludedDates.push(newSeriesStartISO);
  }

  const updatedSeries: MobileTask = {
    ...editedTask,
    id: existingSeries.id,
    status: 'todo',
    isFocusPaused: false,
    startedAt: undefined,
    accumulatedFocusSeconds: undefined,
    completedAt: undefined,
    actualDurationMinutes: undefined,
    dateDisplay: editedTask.isBacklog ? '' : newSeriesStartISO,
    plannedDateDisplay: editedTask.isBacklog ? '' : newSeriesStartISO,
    plannedStartHourDisplay: editedTask.startHourDisplay,
    plannedDurationMinutes: editedTask.durationMinutes,
    recurrenceCompletedDates: undefined,
    recurrenceExcludedDates:
      editedTask.isRecurring && futureExcludedDates.length > 0
        ? Array.from(new Set(futureExcludedDates))
        : undefined,
  };

  return {
    updatedSeries,
    spawnedDetachedTasks,
    primaryResultTask: updatedSeries,
  };
}
