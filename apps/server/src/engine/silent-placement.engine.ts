import { ScheduleBlockDto, TaskResponseDto } from '@focient/contracts';

export interface PlacementOptions {
  workHourStart: string;
  workHourEnd: string;
  bufferMinutes: number;
  minStartTimeMs?: number;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  quietHourEnabled?: boolean;
}

export interface PlacedTaskResult {
  task: TaskResponseDto;
  slot: { start: Date; end: Date };
}

export interface BatchPlacementResult {
  placed: PlacedTaskResult[];
  unplaced: TaskResponseDto[];
  totalPlacedMinutes: number;
}

export interface PlacementSlotResult {
  placed: boolean;
  slot: { start: Date; end: Date } | null;
  reason?: 'SUCCESS' | 'CAPACITY_EXCEEDED';
}

/**
 * FoCient Algoritma 2: Silent Placement Engine (Penempatan Waktu Pasif)
 *
 * Implements First-Fit Search to eliminate friction when creating tasks via Quick Add:
 * 1. Jam Kerja Aktif: Rentang startWorkTime hingga endWorkTime dari konteks pengguna.
 * 2. Jeda Kognitif: bufferMinutes dari konteks pengguna di antara tugas terjadwal.
 * 3. Prosedur Celah:
 *    - Celah Awal: startWorkTime s/d tugas pertama
 *    - Celah Antar-Tugas: (endTime_i + bufferMinutes) s/d startTime_{i+1}
 *    - Celah Akhir: (endTime_last + bufferMinutes) s/d endWorkTime
 * 4. Fallback: Tugas disimpan di Unscheduled Tasks (startTime = null) & memicu peringatan kapasitas.
 */
export class SilentPlacementEngine {
  /**
   * First-Fit Search for a single task within active working hours.
   */
  findNextAvailableSlot(
    task: { durationMinutes: number },
    existingBlocks: ScheduleBlockDto[],
    date: string, // YYYY-MM-DD
    workHourStart: string,
    workHourEnd: string,
    bufferMinutes: number,
    minStartTimeMs?: number,
    quietHours?: { start: string; end: string; enabled: boolean }
  ): { start: Date; end: Date } | null {
    const minuteOfDay = (value: string) => {
      const [hours, minutes] = value.split(':').map(Number);
      return Number.isInteger(hours) && Number.isInteger(minutes) && hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60
        ? hours * 60 + minutes
        : null;
    };
    const startMinute = minuteOfDay(workHourStart);
    const endMinute = minuteOfDay(workHourEnd);
    if (startMinute === null || endMinute === null || endMinute <= startMinute) return null;

    let windows: Array<{ start: number; end: number }> = [{ start: startMinute, end: endMinute }];
    const quietStart = quietHours?.enabled ? minuteOfDay(quietHours.start) : null;
    const quietEnd = quietHours?.enabled ? minuteOfDay(quietHours.end) : null;
    if (quietStart !== null && quietEnd !== null && quietStart !== quietEnd) {
      const awakeWindows = quietStart > quietEnd
        ? [{ start: quietEnd, end: quietStart }]
        : [{ start: 0, end: quietStart }, { start: quietEnd, end: 1440 }];
      windows = windows.flatMap((window) => awakeWindows
        .map((awake) => ({ start: Math.max(window.start, awake.start), end: Math.min(window.end, awake.end) }))
        .filter((intersection) => intersection.end > intersection.start));
    }
    if (windows.length === 0) return null;

    const taskDurationMs = task.durationMinutes * 60 * 1000;
    const bufferMs = bufferMinutes * 60 * 1000;

    // Filter and sort existing blocks for this day chronologically
    const sorted = [...existingBlocks]
      .filter((b) => {
        const bStart = new Date(b.startTime).getTime();
        const bEnd = new Date(b.endTime).getTime();
        const targetStart = new Date(`${date}T00:00:00.000Z`).getTime();
        return bEnd > targetStart && bStart < targetStart + 24 * 60 * 60 * 1000;
      })
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

    // Guilt-Free: Avoid placing new tasks in the past for today's plan
    const todayStr = new Date().toISOString().split('T')[0];
    let minimumCursor = 0;
    if (date === todayStr) {
      const nowMs = Date.now();
      const remainder = new Date().getUTCMinutes() % 5;
      const roundedNowMs = nowMs + (remainder > 0 ? (5 - remainder) * 60 * 1000 : 0);
      minimumCursor = roundedNowMs;
    }

    if (minStartTimeMs !== undefined) {
      minimumCursor = Math.max(minimumCursor, minStartTimeMs);
    }

    const midnight = new Date(`${date}T00:00:00.000Z`).getTime();
    for (const window of windows) {
      const dayStart = midnight + window.start * 60 * 1000;
      const dayEnd = midnight + window.end * 60 * 1000;
      let cursor = Math.max(dayStart, minimumCursor);
      for (const block of sorted) {
        const blockStart = new Date(block.startTime).getTime();
        const blockEnd = new Date(block.endTime).getTime();
        if (blockEnd <= cursor || blockStart >= dayEnd) continue;
        if (cursor + taskDurationMs + bufferMs <= blockStart && cursor + taskDurationMs + bufferMs <= dayEnd) {
          return { start: new Date(cursor), end: new Date(cursor + taskDurationMs) };
        }
        cursor = Math.max(cursor, blockEnd + bufferMs);
      }
      if (cursor + taskDurationMs + bufferMs <= dayEnd) {
        return { start: new Date(cursor), end: new Date(cursor + taskDurationMs) };
      }
    }

    // Skenario Fallback: Tidak ada celah yang cukup -> Tetap di Unscheduled Tasks
    return null;
  }

  /**
   * Sequentially places multiple tasks into available first-fit slots,
   * prioritizing Top-3 focus tasks and approaching deadlines.
   */
  batchPlaceTasks(
    tasks: TaskResponseDto[],
    existingBlocks: ScheduleBlockDto[],
    date: string,
    options: PlacementOptions
  ): BatchPlacementResult {
    const {
      workHourStart,
      workHourEnd,
      bufferMinutes,
      minStartTimeMs,
    } = options;

    // Prioritize tasks: TOP_3 first, then deadline proximity, then duration
    const prioritized = [...tasks].sort((a, b) => {
      if (a.priority === 'TOP_3' && b.priority !== 'TOP_3') return -1;
      if (b.priority === 'TOP_3' && a.priority !== 'TOP_3') return 1;

      if (a.deadline && b.deadline) {
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (a.deadline) return -1;
      if (b.deadline) return 1;

      return a.durationMinutes - b.durationMinutes;
    });

    const activeBlocks = [...existingBlocks];
    const placed: PlacedTaskResult[] = [];
    const unplaced: TaskResponseDto[] = [];
    let totalPlacedMinutes = 0;

    for (const task of prioritized) {
      const slot = this.findNextAvailableSlot(
        task,
        activeBlocks,
        date,
        workHourStart,
        workHourEnd,
        bufferMinutes,
        minStartTimeMs,
        options.quietHoursStart && options.quietHoursEnd
          ? { start: options.quietHoursStart, end: options.quietHoursEnd, enabled: options.quietHourEnabled === true }
          : undefined
      );

      if (slot) {
        placed.push({ task, slot });
        totalPlacedMinutes += task.durationMinutes;

        // Register candidate block so subsequent tasks account for it
        activeBlocks.push({
          id: `temp_${task.id}`,
          userId: task.userId,
          taskId: task.id,
          title: task.title,
          startTime: slot.start.toISOString(),
          endTime: slot.end.toISOString(),
          isLocked: false,
          type: 'TASK',
        });
      } else {
        unplaced.push(task);
      }
    }

    return {
      placed,
      unplaced,
      totalPlacedMinutes,
    };
  }
}

export const silentPlacementEngine = new SilentPlacementEngine();
export const taskPlacementEngine = silentPlacementEngine;
export { SilentPlacementEngine as TaskPlacementEngine };
