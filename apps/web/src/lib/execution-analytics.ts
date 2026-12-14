import { normalizeToISODate, parseTime24ToMinutes } from './date-utils.js';
import {
  calculateDailyCapacityMetrics,
  getUnifiedCapacityVisuals,
  type DailyCapacityMetrics,
  type DailyCapacityOptions,
} from './capacity-calculator.js';
import type { MobileTask, WorkspaceCategory } from '../state/focient-types.js';

export type TaskExecutionOutcome = 'early' | 'on_time' | 'late' | 'in_progress' | 'pending';

/** Grace window (minutes) for same-day start-time adjustments that still count as adhering to plan. */
export const ON_PLAN_START_TOLERANCE_MINUTES = 15;

/** Default grace window (minutes) over planned duration before a task is treated as needing extra time. */
export const ON_PLAN_DURATION_TOLERANCE_MINUTES = 15;

export function getTaskDurationGraceMinutes(plannedDurationMinutes: number): number {
  return plannedDurationMinutes >= 90 ? 20 : ON_PLAN_DURATION_TOLERANCE_MINUTES;
}

export interface TaskExecutionEvaluation {
  taskId: string;
  plannedDate: string;
  plannedStart: string;
  plannedDurationMinutes: number;
  actualDurationMinutes: number | null;
  wasRescheduled: boolean;
  rescheduleCount: number;
  outcome: TaskExecutionOutcome;
  /** True when completed on time or early without needing a schedule shift. */
  onPlan: boolean;
  /** Positive minutes saved when completed faster than planned duration/schedule. */
  savedMinutes: number;
  /** Positive minutes delayed when completed later or slower than planned. */
  delayMinutes: number;
  /** Signed actual minus planned duration (null if actual duration was not recorded). */
  durationDeltaMinutes: number | null;
}

export interface ExecutionFeedbackItem {
  id: string;
  tone: 'positive' | 'info' | 'gentle';
  title: string;
  detail: string;
}

export interface WeeklyExecutionInsights {
  totalScheduled: number;
  completedCount: number;
  inProgressCount: number;
  remainingCount: number;
  completionRate: number;
  onPlanCount: number;
  onPlanRate: number;
  onTimeCount: number;
  earlyCount: number;
  lateCount: number;
  rescheduledTasksCount: number;
  totalRescheduleEvents: number;
  executionTimeSavedMinutes: number;
  autoRescheduleTimeSavedMinutes: number;
  totalTimeSavedMinutes: number;
  totalDelayMinutes: number;
  measuredTasksCount: number;
  avgDurationDeltaMinutes: number | null;
  estimationAccuracyPct: number | null;
  lateCategoryHotspot: { name: string; lateCount: number; avgDelayMinutes: number } | null;
  feedbackItems: ExecutionFeedbackItem[];
  evaluationsByTaskId: Record<string, TaskExecutionEvaluation>;
}

export interface TaskListDayGuidance {
  capacity: DailyCapacityMetrics;
  statusLabel: string;
  statusTone: 'neutral' | 'emerald' | 'blue' | 'amber';
  interpretationText: string;
  conflictCount: number;
  linkedGroupCount: number;
  completedCount: number;
  remainingCount: number;
  inProgressCount: number;
  nextStepTitle: string;
  nextStepDetail: string;
  ctaLabel: string;
  ctaAction: 'start_task' | 'continue_task' | 'open_plan' | 'open_insights' | 'add_task';
  targetTaskId?: string;
}

function parseLocalPlannedEnd(dateStr: string, startStr: string, durationMinutes: number): Date | null {
  const iso = normalizeToISODate(dateStr || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const startMin = parseTime24ToMinutes(startStr);
  if (startMin === null) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  dt.setMinutes(startMin + Math.max(1, durationMinutes));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Evaluates a single task's real execution against its original plan.
 * Detects: on-plan execution, early completion (time saved), on-time completion,
 * late completion (delay), and start-time/date adjustments (rescheduled).
 */
export function evaluateTaskExecution(task: MobileTask): TaskExecutionEvaluation {
  const plannedDate = task.plannedDateDisplay || task.dateDisplay || '';
  const plannedStart = task.plannedStartHourDisplay || task.startHourDisplay || '';
  const plannedDurationMinutes = Math.max(
    1,
    task.plannedDurationMinutes ?? task.durationMinutes ?? 25
  );
  const actualDurationMinutes =
    typeof task.actualDurationMinutes === 'number' && task.actualDurationMinutes > 0
      ? Math.round(task.actualDurationMinutes)
      : null;

  const plannedStartMin = parseTime24ToMinutes(task.plannedStartHourDisplay);
  const currentStartMin = parseTime24ToMinutes(task.startHourDisplay);
  const hasBothValidStarts = plannedStartMin !== null && currentStartMin !== null;
  const startShiftMinutes = hasBothValidStarts ? Math.abs(currentStartMin - plannedStartMin) : 0;

  const startChangedBeyondGrace = hasBothValidStarts
    ? startShiftMinutes > ON_PLAN_START_TOLERANCE_MINUTES
    : Boolean(
        task.plannedStartHourDisplay &&
          task.startHourDisplay &&
          task.plannedStartHourDisplay !== task.startHourDisplay
      );
  const dateChanged =
    Boolean(task.plannedDateDisplay) &&
    Boolean(task.dateDisplay) &&
    normalizeToISODate(task.plannedDateDisplay) !== normalizeToISODate(task.dateDisplay);
  const explicitReschedules = Math.max(0, Math.round(task.rescheduleCount ?? 0));
  const wasRescheduled = hasBothValidStarts
    ? dateChanged || startChangedBeyondGrace
    : explicitReschedules > 0 || startChangedBeyondGrace || dateChanged;
  const rescheduleCount = wasRescheduled ? Math.max(1, explicitReschedules) : 0;

  if (task.status !== 'completed') {
    return {
      taskId: task.id,
      plannedDate,
      plannedStart,
      plannedDurationMinutes,
      actualDurationMinutes,
      wasRescheduled,
      rescheduleCount,
      outcome: task.status === 'inProgress' ? 'in_progress' : 'pending',
      onPlan: false,
      savedMinutes: 0,
      delayMinutes: 0,
      durationDeltaMinutes: null,
    };
  }

  const durationDeltaMinutes =
    actualDurationMinutes !== null ? actualDurationMinutes - plannedDurationMinutes : null;
  const durationGrace = getTaskDurationGraceMinutes(plannedDurationMinutes);

  let completedOnLaterDay = false;
  let finishDeltaMinutes: number | null = null;
  if (task.completedAt) {
    const completedDate = new Date(task.completedAt);
    if (!Number.isNaN(completedDate.getTime())) {
      const plannedIso = normalizeToISODate(plannedDate);
      const completedIso = `${completedDate.getFullYear()}-${String(completedDate.getMonth() + 1).padStart(2, '0')}-${String(completedDate.getDate()).padStart(2, '0')}`;
      if (/^\d{4}-\d{2}-\d{2}$/.test(plannedIso) && completedIso > plannedIso) {
        completedOnLaterDay = true;
      }
      const plannedEnd = parseLocalPlannedEnd(plannedDate, plannedStart, plannedDurationMinutes);
      if (plannedEnd) {
        const diffMins = Math.round((completedDate.getTime() - plannedEnd.getTime()) / 60000);
        if (Math.abs(diffMins) <= 720) {
          finishDeltaMinutes = diffMins;
        }
      }
    }
  }

  let outcome: TaskExecutionOutcome = 'on_time';
  let savedMinutes = 0;
  let delayMinutes = 0;

  if (durationDeltaMinutes !== null) {
    if (durationDeltaMinutes > durationGrace) {
      outcome = 'late';
      delayMinutes = Math.max(1, durationDeltaMinutes);
    } else if (durationDeltaMinutes <= -5) {
      outcome = 'early';
      savedMinutes = Math.abs(durationDeltaMinutes);
    } else {
      // Within [-4m, +durationGrace] (e.g. 1 - 15 minutes over estimate) is calmly counted as On Time & On Plan
      outcome = 'on_time';
    }
  } else if (completedOnLaterDay) {
    outcome = 'late';
    delayMinutes = Math.max(15, finishDeltaMinutes !== null && finishDeltaMinutes > 0 ? finishDeltaMinutes : 15);
  } else {
    outcome = 'on_time';
  }

  const onPlan = !wasRescheduled && (outcome === 'on_time' || outcome === 'early');

  return {
    taskId: task.id,
    plannedDate,
    plannedStart,
    plannedDurationMinutes,
    actualDurationMinutes,
    wasRescheduled,
    rescheduleCount,
    outcome,
    onPlan,
    savedMinutes,
    delayMinutes,
    durationDeltaMinutes,
  };
}

/**
 * Computes comprehensive weekly execution insights (completion rate, plan adherence,
 * real time saved, delay patterns, estimation accuracy, and guilt-free actionable feedback).
 */
export function computeWeeklyExecutionInsights(
  rangeTasks: readonly MobileTask[],
  options: {
    userAutoRescheduleSavedMinutes?: number;
    language?: 'id' | 'en';
  } = {}
): WeeklyExecutionInsights {
  const lang = options.language || 'id';
  const scheduled = rangeTasks.filter((t) => !t.isBacklog);
  const evaluationsByTaskId: Record<string, TaskExecutionEvaluation> = {};

  let completedCount = 0;
  let inProgressCount = 0;
  let remainingCount = 0;
  let onPlanCount = 0;
  let onTimeCount = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let rescheduledTasksCount = 0;
  let totalRescheduleEvents = 0;
  let executionTimeSavedMinutes = 0;
  let totalDelayMinutes = 0;

  let measuredTasksCount = 0;
  let totalDeltaMinutes = 0;
  let totalAccuracyScore = 0;

  const lateByCategory = new Map<string, { count: number; totalDelay: number }>();

  for (const task of scheduled) {
    const ev = evaluateTaskExecution(task);
    evaluationsByTaskId[task.id] = ev;

    if (ev.wasRescheduled) {
      rescheduledTasksCount += 1;
      totalRescheduleEvents += ev.rescheduleCount;
    }

    if (task.status === 'completed') {
      completedCount += 1;
      if (ev.onPlan) onPlanCount += 1;
      if (ev.outcome === 'early') {
        earlyCount += 1;
        executionTimeSavedMinutes += ev.savedMinutes;
      } else if (ev.outcome === 'late') {
        lateCount += 1;
        totalDelayMinutes += ev.delayMinutes;
        const catKey = task.categoryName || (lang === 'id' ? 'Umum' : 'General');
        const entry = lateByCategory.get(catKey) || { count: 0, totalDelay: 0 };
        entry.count += 1;
        entry.totalDelay += ev.delayMinutes;
        lateByCategory.set(catKey, entry);
      } else {
        onTimeCount += 1;
      }

      if (ev.durationDeltaMinutes !== null) {
        measuredTasksCount += 1;
        totalDeltaMinutes += ev.durationDeltaMinutes;
        const relError = Math.abs(ev.durationDeltaMinutes) / Math.max(1, ev.plannedDurationMinutes);
        totalAccuracyScore += Math.max(0, Math.round((1 - Math.min(1, relError)) * 100));
      }
    } else if (task.status === 'inProgress') {
      inProgressCount += 1;
      remainingCount += 1;
    } else {
      remainingCount += 1;
    }
  }

  const totalScheduled = scheduled.length;
  const completionRate =
    totalScheduled > 0 ? Math.round((completedCount / totalScheduled) * 100) : 0;
  const onPlanRate =
    completedCount > 0 ? Math.round((onPlanCount / completedCount) * 100) : 0;

  // Real auto-reschedule time saved: only from actual recorded auto-reschedule actions (5 min per shifted task), zero dummy multiplication by completed tasks
  const autoRescheduleTimeSavedMinutes = Math.max(
    0,
    Math.round(options.userAutoRescheduleSavedMinutes || 0),
    rescheduledTasksCount > 0 && !options.userAutoRescheduleSavedMinutes
      ? Math.min(totalRescheduleEvents * 5, 60)
      : 0
  );
  const totalTimeSavedMinutes = executionTimeSavedMinutes + autoRescheduleTimeSavedMinutes;

  const avgDurationDeltaMinutes =
    measuredTasksCount > 0 ? Math.round(totalDeltaMinutes / measuredTasksCount) : null;
  const estimationAccuracyPct =
    measuredTasksCount > 0 ? Math.round(totalAccuracyScore / measuredTasksCount) : null;

  let lateCategoryHotspot: WeeklyExecutionInsights['lateCategoryHotspot'] = null;
  for (const [name, stat] of lateByCategory.entries()) {
    if (!lateCategoryHotspot || stat.count > lateCategoryHotspot.lateCount) {
      lateCategoryHotspot = {
        name,
        lateCount: stat.count,
        avgDelayMinutes: Math.round(stat.totalDelay / stat.count),
      };
    }
  }

  // Build concise, calm, guilt-free actionable feedback cards
  const feedbackItems: ExecutionFeedbackItem[] = [];

  if (totalScheduled === 0) {
    feedbackItems.push({
      id: 'empty-week',
      tone: 'info',
      title: lang === 'id' ? 'Belum ada catatan rencana pekan ini' : 'No planned tasks recorded this week',
      detail:
        lang === 'id'
          ? 'Mulai tambahkan 1-3 prioritas utama dan gunakan tombol Mulai & Selesai agar evaluasi realisasi tercatat otomatis.'
          : 'Add 1-3 top priorities and use Start & Finish to track real execution vs your plan automatically.',
    });
  } else {
    // 1. Completion & plan adherence feedback
    if (completedCount === 0) {
      feedbackItems.push({
        id: 'pending-start',
        tone: 'info',
        title:
          lang === 'id'
            ? `${remainingCount} tugas siap dijalankan`
            : `${remainingCount} planned task(s) ready to start`,
        detail:
          lang === 'id'
            ? 'Klik Mulai saat mengerjakan tugas agar FoCient dapat mengukur durasi nyata dan ketepatan estimasi Anda.'
            : 'Tap Start when working on a task so FoCient can measure real duration and estimate accuracy.',
      });
    } else if (completionRate >= 75 && onPlanRate >= 65) {
      feedbackItems.push({
        id: 'strong-adherence',
        tone: 'positive',
        title:
          lang === 'id'
            ? `Realisasi konsisten (${completionRate}% selesai, ${onPlanRate}% sesuai rencana)`
            : `Consistent execution (${completionRate}% done, ${onPlanRate}% on plan)`,
        detail:
          lang === 'id'
            ? 'Sebagian besar jadwal Anda berjalan selaras dengan estimasi awal tanpa perlu banyak perubahan mendadak.'
            : 'Most of your schedule stayed aligned with initial estimates without frequent last-minute changes.',
      });
    } else {
      feedbackItems.push({
        id: 'pace-check',
        tone: 'gentle',
        title:
          lang === 'id'
            ? `Tingkat penyelesaian ${completionRate}% (${completedCount}/${totalScheduled} tugas)`
            : `${completionRate}% completion rate (${completedCount}/${totalScheduled} tasks)`,
        detail:
          lang === 'id'
            ? 'Pertimbangkan memangkas jumlah agenda harian menjadi maksimal 3 prioritas inti agar lebih mudah tuntas dengan tenang.'
            : 'Consider trimming daily commitments to 3 core priorities so finishing feels steady and calm.',
      });
    }

    // 2. Late / estimation duration feedback
    if (lateCategoryHotspot) {
      feedbackItems.push({
        id: 'late-hotspot',
        tone: 'gentle',
        title:
          lang === 'id'
            ? `Kategori ${lateCategoryHotspot.name} sering butuh waktu ekstra (+${lateCategoryHotspot.avgDelayMinutes} mnt)`
            : `${lateCategoryHotspot.name} tasks often need extra time (+${lateCategoryHotspot.avgDelayMinutes}m)`,
        detail:
          lang === 'id'
            ? `${lateCategoryHotspot.lateCount} tugas selesai melewati jadwal rencana. Tambahkan buffer durasi 10-15 menit pada kategori ini di rencana berikutnya.`
            : `${lateCategoryHotspot.lateCount} task(s) finished past planned time. Adding 10-15m buffer to this category can make future plans smoother.`,
      });
    } else if (earlyCount > 0 && executionTimeSavedMinutes > 0) {
      feedbackItems.push({
        id: 'time-saved-win',
        tone: 'positive',
        title:
          lang === 'id'
            ? `${executionTimeSavedMinutes} menit dihemat dari eksekusi lebih cepat`
            : `${executionTimeSavedMinutes}m saved by finishing ahead of schedule`,
        detail:
          lang === 'id'
            ? `${earlyCount} tugas tuntas lebih cepat dari estimasi. Gunakan waktu luang ini untuk jeda istirahat berkualitas.`
            : `${earlyCount} task(s) finished earlier than estimated. Use this breathing room for restorative breaks.`,
      });
    }

    // 3. Reschedule adjustment feedback
    if (rescheduledTasksCount > 0) {
      feedbackItems.push({
        id: 'reschedule-pattern',
        tone: 'info',
        title:
          lang === 'id'
            ? `${rescheduledTasksCount} tugas mengalami penyesuaian jadwal (${totalRescheduleEvents}x)`
            : `${rescheduledTasksCount} task(s) adjusted (${totalRescheduleEvents}x shifts)`,
        detail:
          lang === 'id'
            ? 'Menyesuaikan jadwal itu hal wajar. Jika sering menggeser jam mulai, cek kembali kesesuaian Jam Aktif dan Ritme Kerja Anda di Pengaturan.'
            : 'Adjusting plans is normal. If start times shift often, consider tuning your Active Hours and Energy Rhythm in Settings.',
      });
    }
  }

  return {
    totalScheduled,
    completedCount,
    inProgressCount,
    remainingCount,
    completionRate,
    onPlanCount,
    onPlanRate,
    onTimeCount,
    earlyCount,
    lateCount,
    rescheduledTasksCount,
    totalRescheduleEvents,
    executionTimeSavedMinutes,
    autoRescheduleTimeSavedMinutes,
    totalTimeSavedMinutes,
    totalDelayMinutes,
    measuredTasksCount,
    avgDurationDeltaMinutes,
    estimationAccuracyPct,
    lateCategoryHotspot,
    feedbackItems,
    evaluationsByTaskId,
  };
}

/**
 * Generates an actionable day-interpretation & next-step guidance card for TaskListScreen.
 */
export function buildTaskListDayGuidance(
  dayTasks: readonly MobileTask[],
  selectedDate: Date,
  categories: readonly Partial<WorkspaceCategory>[],
  options: DailyCapacityOptions & { language?: 'id' | 'en'; now?: Date }
): TaskListDayGuidance {
  const lang = options.language || 'id';
  const capacity = calculateDailyCapacityMetrics(dayTasks, categories, options);
  const visuals = getUnifiedCapacityVisuals(capacity, lang);

  const nonBacklog = dayTasks.filter((t) => !t.isBacklog);
  const completedCount = nonBacklog.filter((t) => t.status === 'completed').length;
  const inProgressTasks = nonBacklog.filter((t) => t.status === 'inProgress');
  const pendingTasks = nonBacklog
    .filter((t) => t.status !== 'completed')
    .sort(
      (a, b) =>
        (parseTime24ToMinutes(a.startHourDisplay) ?? 9999) -
        (parseTime24ToMinutes(b.startHourDisplay) ?? 9999)
    );
  const remainingCount = pendingTasks.length;

  // Detect overlapping scheduled intervals
  let conflictCount = 0;
  for (let i = 0; i < pendingTasks.length - 1; i++) {
    const curStart = parseTime24ToMinutes(pendingTasks[i].startHourDisplay);
    const nextStart = parseTime24ToMinutes(pendingTasks[i + 1].startHourDisplay);
    if (curStart !== null && nextStart !== null) {
      if (curStart + (pendingTasks[i].durationMinutes || 0) > nextStart) {
        conflictCount += 1;
      }
    }
  }

  // Count distinct linked task groups on this day
  const linkedGroups = new Set<string>();
  for (const t of nonBacklog) {
    if (t.linkedGroupId) linkedGroups.add(t.linkedGroupId);
  }
  const linkedGroupCount = linkedGroups.size;

  const statusTone: TaskListDayGuidance['statusTone'] =
    capacity.statusTier === 'EMPTY'
      ? 'neutral'
      : capacity.statusTier === 'LIGHT' || capacity.statusTier === 'OUTSIDE_ACTIVE'
      ? 'emerald'
      : capacity.statusTier === 'OPTIMAL'
      ? 'blue'
      : 'amber';

  const now = options.now ?? new Date();
  const isSelectedToday =
    selectedDate.getFullYear() === now.getFullYear() &&
    selectedDate.getMonth() === now.getMonth() &&
    selectedDate.getDate() === now.getDate();

  // Build concise interpretation sentence
  let interpretationText = '';
  if (nonBacklog.length === 0) {
    interpretationText =
      lang === 'id'
        ? 'Tanggal ini masih kosong tanpa beban tugas terjadwal.'
        : 'This date is currently clear with no scheduled tasks.';
  } else if (remainingCount === 0) {
    interpretationText =
      lang === 'id'
        ? `Seluruh ${completedCount} tugas pada tanggal ini telah tuntas (${capacity.effectivePercentage}% kapasitas Jam Aktif).`
        : `All ${completedCount} task(s) on this date are completed (${capacity.effectivePercentage}% Active Hours capacity).`;
  } else if (conflictCount > 0) {
    interpretationText =
      lang === 'id'
        ? `Terdeteksi ${conflictCount} bentrok jam pada ${remainingCount} tugas tersisa (kapasitas ${capacity.effectivePercentage}%).`
        : `Detected ${conflictCount} schedule overlap(s) across ${remainingCount} remaining task(s) (${capacity.effectivePercentage}% capacity).`;
  } else if (capacity.isOverCapacity) {
    interpretationText =
      lang === 'id'
        ? `Beban Jam Aktif mencapai ${capacity.effectivePercentage}% (${capacity.overtimeMinutes > 0 ? `lembur +${capacity.overtimeMinutes}m` : 'melebihi batas harian'}).`
        : `Active Hours load reached ${capacity.effectivePercentage}% (${capacity.overtimeMinutes > 0 ? `overtime +${capacity.overtimeMinutes}m` : 'above daily limit'}).`;
  } else {
    const groupNote =
      linkedGroupCount > 0
        ? lang === 'id'
          ? ` Termasuk ${linkedGroupCount} rangkaian tugas berkaitan.`
          : ` Includes ${linkedGroupCount} linked task sequence(s).`
        : '';
    interpretationText =
      lang === 'id'
        ? `${remainingCount} tugas aktif tersisa (${completedCount} selesai) dengan beban Jam Aktif ${capacity.effectivePercentage}% (${visuals.label}).${groupNote}`
        : `${remainingCount} active task(s) left (${completedCount} done) at ${capacity.effectivePercentage}% Active Hours load (${visuals.label}).${groupNote}`;
  }

  // Determine the single clearest next-step guidance
  if (inProgressTasks.length > 0) {
    const active = inProgressTasks[0];
    return {
      capacity,
      statusLabel: visuals.label,
      statusTone,
      interpretationText,
      conflictCount,
      linkedGroupCount,
      completedCount,
      remainingCount,
      inProgressCount: inProgressTasks.length,
      nextStepTitle:
        lang === 'id'
          ? `Lanjutkan: ${active.title}`
          : `Continue: ${active.title}`,
      nextStepDetail:
        lang === 'id'
          ? 'Tugas ini sedang berjalan. Selesaikan terlebih dahulu sebelum berpindah ke agenda lain.'
          : 'This task is currently in progress. Finish it before switching to another item.',
      ctaLabel: lang === 'id' ? 'Buka Detail' : 'Open Task',
      ctaAction: 'continue_task',
      targetTaskId: active.id,
    };
  }

  if (conflictCount > 0 || capacity.isOverCapacity) {
    return {
      capacity,
      statusLabel: visuals.label,
      statusTone,
      interpretationText,
      conflictCount,
      linkedGroupCount,
      completedCount,
      remainingCount,
      inProgressCount: 0,
      nextStepTitle:
        lang === 'id'
          ? 'Rapikan jadwal agar tetap tenang'
          : 'Rebalance schedule to stay calm',
      nextStepDetail:
        conflictCount > 0
          ? lang === 'id'
            ? 'Gunakan Penjadwalan Ritme Energi di Rencana Hari Ini untuk mengurai bentrok otomatis tanpa memecah rangkaian tugas.'
            : "Use Energy Rhythm Scheduling in Today's Plan to clear overlaps automatically while preserving linked tasks."
          : lang === 'id'
          ? 'Beban melebihi kapasitas harian. Pertimbangkan menggeser sebagian tugas ke hari lain di Rencana Hari Ini.'
          : "Workload exceeds daily capacity. Consider shifting non-urgent tasks in Today's Plan.",
      ctaLabel: lang === 'id' ? 'Atur di Rencana' : 'Open Plan',
      ctaAction: 'open_plan',
    };
  }

  if (remainingCount > 0) {
    // Prefer first unblocked task (if task depends on an uncompleted predecessor, point to predecessor first)
    const pendingById = new Map(pendingTasks.map((t) => [t.id, t]));
    const firstReady =
      pendingTasks.find((t) => !t.dependsOnTaskId || !pendingById.has(t.dependsOnTaskId)) ||
      pendingTasks[0];

    return {
      capacity,
      statusLabel: visuals.label,
      statusTone,
      interpretationText,
      conflictCount,
      linkedGroupCount,
      completedCount,
      remainingCount,
      inProgressCount: 0,
      nextStepTitle:
        lang === 'id'
          ? `Agenda berikutnya: ${firstReady.title} (${firstReady.startHourDisplay || '-'})`
          : `Up next: ${firstReady.title} (${firstReady.startHourDisplay || '-'})`,
      nextStepDetail: isSelectedToday
        ? lang === 'id'
          ? `Durasi ${firstReady.durationMinutes} menit. Klik Mulai saat siap agar waktu pengerjaan tercatat akurat.`
          : `${firstReady.durationMinutes}m planned. Tap Start when ready so execution tracking stays accurate.`
        : lang === 'id'
        ? `Dijadwalkan ${firstReady.durationMinutes} menit. Anda dapat menambah atau menyesuaikan urutan tugas untuk hari ini.`
        : `Scheduled for ${firstReady.durationMinutes}m. You can refine details or add related steps for this day.`,
      ctaLabel: isSelectedToday
        ? lang === 'id'
          ? 'Mulai Tugas'
          : 'Start Task'
        : lang === 'id'
        ? 'Lihat Detail'
        : 'View Task',
      ctaAction: isSelectedToday ? 'start_task' : 'continue_task',
      targetTaskId: firstReady.id,
    };
  }

  if (completedCount > 0) {
    return {
      capacity,
      statusLabel: visuals.label,
      statusTone,
      interpretationText,
      conflictCount,
      linkedGroupCount,
      completedCount,
      remainingCount: 0,
      inProgressCount: 0,
      nextStepTitle:
        lang === 'id'
          ? 'Semua tugas pada tanggal ini sudah selesai'
          : 'All tasks on this date are complete',
      nextStepDetail:
        lang === 'id'
          ? 'Tinjau ketepatan waktu, tingkat penyelesaian, dan evaluasi pekan ini di halaman Refleksi.'
          : 'Review on-time completion, plan accuracy, and weekly feedback in Insights.',
      ctaLabel: lang === 'id' ? 'Lihat Refleksi' : 'View Insights',
      ctaAction: 'open_insights',
    };
  }

  return {
    capacity,
    statusLabel: visuals.label,
    statusTone,
    interpretationText,
    conflictCount,
    linkedGroupCount,
    completedCount: 0,
    remainingCount: 0,
    inProgressCount: 0,
    nextStepTitle:
      lang === 'id'
        ? 'Rencanakan prioritas pertama Anda'
        : 'Plan your first priority',
    nextStepDetail:
      lang === 'id'
        ? 'Tambahkan 1-3 tugas utama dengan durasi realistis agar hari Anda tetap terarah dan bebas stres.'
        : 'Add 1-3 main tasks with realistic durations to keep the day focused and calm.',
    ctaLabel: lang === 'id' ? 'Tambah Tugas' : 'Add Task',
    ctaAction: 'add_task',
  };
}
