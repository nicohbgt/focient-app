import type { TaskResponseDto } from '@focient/contracts';

export const MAX_TOP_3_TASKS = 3;

export const DEEP_FOCUS_CATEGORIES = new Set([
  'deep focus',
  'fokus inti',
  'coding',
  'pengembangan',
  'arsitektur',
  'research',
  'writing',
  'desain',
  'analisis',
  'engineering',
]);

/**
 * FoCient Shared Top 3 Priorities Engine (Single Source of Truth).
 */
export class Top3PrioritiesEngine {
  readonly maxTop3Quota = MAX_TOP_3_TASKS;

  isDeepFocusCategory(category?: string | null): boolean {
    if (!category) return false;
    const normalized = category.trim().toLowerCase();
    return (
      DEEP_FOCUS_CATEGORIES.has(normalized) ||
      Array.from(DEEP_FOCUS_CATEGORIES).some((df) => normalized.includes(df))
    );
  }

  canAcceptTop3(currentActiveTop3Count: number): boolean {
    return currentActiveTop3Count < this.maxTop3Quota;
  }

  selectTop3(tasks: TaskResponseDto[]): TaskResponseDto[] {
    const activeTasks = tasks.filter((t) => t.status !== 'COMPLETED');

    activeTasks.sort((a, b) => {
      const aIsTop3 = a.priority === 'TOP_3';
      const bIsTop3 = b.priority === 'TOP_3';
      if (aIsTop3 && !bIsTop3) return -1;
      if (!aIsTop3 && bIsTop3) return 1;

      const aIsDeep = this.isDeepFocusCategory(a.category);
      const bIsDeep = this.isDeepFocusCategory(b.category);
      if (aIsDeep && !bIsDeep) return -1;
      if (!aIsDeep && bIsDeep) return 1;

      const energyWeight = (level?: string) => {
        if (level === 'HIGH') return 3;
        if (level === 'LOW') return 1;
        return 2;
      };
      const aEnergy = energyWeight(a.energyLevel);
      const bEnergy = energyWeight(b.energyLevel);
      if (aEnergy !== bEnergy) {
        return bEnergy - aEnergy;
      }

      if (a.durationMinutes !== b.durationMinutes) {
        return b.durationMinutes - a.durationMinutes;
      }

      const aCreated = new Date(a.createdAt).getTime();
      const bCreated = new Date(b.createdAt).getTime();
      return aCreated - bCreated;
    });

    return activeTasks.slice(0, this.maxTop3Quota);
  }

  swapTop3Priority(
    candidateTaskId: string,
    targetToDemoteId: string,
    tasks: TaskResponseDto[]
  ): { candidate: TaskResponseDto; demoted: TaskResponseDto } | null {
    const candidate = tasks.find((t) => t.id === candidateTaskId);
    const demoted = tasks.find((t) => t.id === targetToDemoteId);

    if (!candidate || !demoted) return null;

    return {
      candidate: { ...candidate, priority: 'TOP_3' },
      demoted: { ...demoted, priority: 'REGULAR' },
    };
  }
}

export const top3PrioritiesEngine = new Top3PrioritiesEngine();
export const top3PriorityEngine = top3PrioritiesEngine;
export { Top3PrioritiesEngine as Top3PriorityEngine };
