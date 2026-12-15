import type { MobileTask } from '../state/focient-types';
import {
  isTaskCompletedOnDate,
  isTaskOnDate,
  normalizeToISODate,
  parseDateString,
  parseTime24ToMinutes,
} from './date-utils';

export const COMPLETED_TASK_IMMUTABLE_MESSAGE =
  'Tugas yang sudah selesai bersifat final dan tidak dapat diubah.';

const IMMUTABLE_CONTENT_FIELDS = [
  'title',
  'notes',
  'durationMinutes',
  'restMinutes',
  'priority',
  'categoryName',
  'categoryColor',
  'categoryId',
  'focusType',
  'energyLevel',
  'needRestAfter',
  'isBacklog',
  'isRecurring',
  'recurrencePattern',
  'recurrenceDays',
  'recurrenceExcludedDates',
  'recurrenceCompletedDates',
  'startHourDisplay',
  'dateDisplay',
  'actualDurationMinutes',
  'rescheduleCount',
  'lastRescheduledAt',
  'linkedGroupId',
  'linkedGroupTitle',
  'dependsOnTaskId',
  'linkedOrder',
] as const;

export function isMutationBlockedForCompletedTask(
  existingStatus: string | null | undefined,
  body: Record<string, unknown>
): boolean {
  if (String(existingStatus || '').toUpperCase() !== 'COMPLETED') {
    return false;
  }
  const rawNextStatus =
    body.status !== undefined ? String(body.status).toUpperCase().replace(/-/g, '_') : undefined;
  const hasAnyFieldModification = IMMUTABLE_CONTENT_FIELDS.some(
    (field) => body[field] !== undefined
  );
  // Allow ONLY a pure explicit uncheck/reopen transition (`status: 'TODO'`) with zero content/schedule edits
  const isPureExplicitReopen = rawNextStatus === 'TODO' && !hasAnyFieldModification;
  return !isPureExplicitReopen;
}

/**
 * Finds the first active scheduled task colliding with a proposed [start, start + duration) slot
 * on a target date, using isTaskOnDate so recurring tasks are checked accurately.
 */
export function findScheduleConflictUsingRecurrence(
  tasks: readonly MobileTask[],
  params: {
    dateDisplay: string;
    startHourDisplay: string;
    durationMinutes: number;
    excludeTaskId?: string | null;
  }
): MobileTask | undefined {
  const startMin = parseTime24ToMinutes(params.startHourDisplay);
  if (startMin === null) return undefined;
  const endMin = startMin + Math.max(1, params.durationMinutes || 30);

  const isoDate = normalizeToISODate(params.dateDisplay);
  const targetDateObj = /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
    ? new Date(`${isoDate}T00:00:00`)
    : parseDateString(params.dateDisplay);
  if (!targetDateObj) return undefined;

  return tasks.find((t) => {
    if (t.isBacklog || isTaskCompletedOnDate(t, targetDateObj)) return false;
    if (params.excludeTaskId && t.id === params.excludeTaskId) return false;
    if (!t.startHourDisplay || !t.dateDisplay) return false;
    if (!isTaskOnDate(t.dateDisplay, targetDateObj, t)) return false;

    const exStart = parseTime24ToMinutes(t.startHourDisplay);
    if (exStart === null) return false;
    const exEnd = exStart + (t.durationMinutes || 30);
    return startMin < exEnd && endMin > exStart;
  });
}

/**
 * Returns active scheduled tasks that can safely serve as a predecessor without creating dependency cycles.
 */
export function getLinkablePredecessorTasks(
  tasks: readonly MobileTask[],
  currentTaskId?: string | null
): MobileTask[] {
  const descendantIds = new Set<string>();
  if (currentTaskId) {
    descendantIds.add(currentTaskId);
    const queue: string[] = [currentTaskId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const t of tasks) {
        if (t.dependsOnTaskId === cur && !descendantIds.has(t.id)) {
          descendantIds.add(t.id);
          queue.push(t.id);
        }
      }
    }
  }

  return tasks
    .filter((t) => !t.isBacklog && t.status !== 'completed' && !descendantIds.has(t.id))
    .sort((a, b) => {
      const dA = normalizeToISODate(a.dateDisplay || '');
      const dB = normalizeToISODate(b.dateDisplay || '');
      if (dA !== dB) return dA.localeCompare(dB);
      return (parseTime24ToMinutes(a.startHourDisplay) ?? 9999) - (parseTime24ToMinutes(b.startHourDisplay) ?? 9999);
    });
}

/**
 * Resolves linked group metadata consistently for task create/update forms.
 */
export function resolveLinkedFieldsForSubmit(
  tasks: readonly MobileTask[],
  params: {
    dependsOnTaskId?: string | null;
    isBacklog?: boolean;
    currentTask?: MobileTask | null;
  }
): {
  dependsOnTaskId?: string;
  linkedGroupId?: string;
  linkedGroupTitle?: string;
  linkedOrder?: number;
} {
  const selectedPredecessor =
    !params.isBacklog && params.dependsOnTaskId
      ? tasks.find((t) => t.id === params.dependsOnTaskId)
      : undefined;

  if (selectedPredecessor) {
    return {
      dependsOnTaskId: selectedPredecessor.id,
      linkedGroupId: selectedPredecessor.linkedGroupId || `grp_${selectedPredecessor.id}`,
      linkedGroupTitle: selectedPredecessor.linkedGroupTitle || selectedPredecessor.title,
      linkedOrder: (selectedPredecessor.linkedOrder || 1) + 1,
    };
  }

  const hasChild = Boolean(
    params.currentTask && tasks.some((t) => t.dependsOnTaskId === params.currentTask!.id)
  );
  if (hasChild && params.currentTask) {
    return {
      dependsOnTaskId: undefined,
      linkedGroupId: params.currentTask.linkedGroupId,
      linkedGroupTitle: params.currentTask.linkedGroupTitle,
      linkedOrder: params.currentTask.linkedOrder,
    };
  }

  return {
    dependsOnTaskId: undefined,
    linkedGroupId: undefined,
    linkedGroupTitle: undefined,
    linkedOrder: undefined,
  };
}
