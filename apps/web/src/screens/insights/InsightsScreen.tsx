'use client';

import React, { useState, useMemo } from 'react';
import {
  useFocient,
  resolveCategoryScheduleWindow,
} from '../../state/focient-store';
import {
  ClockIcon,
  CalendarIcon,
  CheckIcon,
} from '../../components/icons';
import {
  calculateCapacityMinutes,
  formatDateToLocalISO,
  getWeekDayDate,
  getWeekDayKeys,
  getDayOfWeekName,
  getWeekRangeBadge,
  isTaskOnDate,
  parseTime24ToMinutes,
  normalizeToISODate,
  projectTaskForDate,
} from '../../lib/date-utils';
import {
  computeEnergyAlignmentScore,
  getEnergyRhythmProfile,
  getLocalizedRhythmLabel,
} from '../../lib/energy-scheduler';
import {
  calculateDailyCapacityMetrics,
  getUnifiedCapacityVisuals,
} from '../../lib/capacity-calculator';
import {
  computeWeeklyExecutionInsights,
  evaluateTaskExecution,
} from '../../lib/execution-analytics';
import { InfoTooltip } from '../../components/primitive/InfoTooltip';

const formatCardDuration = (minutes: number, lang: 'id' | 'en') => {
  const m = Math.max(0, Math.round(minutes));
  if (m === 0) {
    return {
      value: '0',
      unit: lang === 'id' ? 'menit' : 'mins',
    };
  }
  const hrs = Math.floor(m / 60);
  const remaining = m % 60;

  if (hrs === 0) {
    return {
      value: `${remaining}`,
      unit: lang === 'id' ? 'menit' : 'mins',
    };
  }
  if (remaining === 0) {
    return {
      value: `${hrs}`,
      unit: lang === 'id' ? 'jam' : hrs === 1 ? 'hr' : 'hrs',
    };
  }
  return {
    value: lang === 'id' ? `${hrs}j ${remaining}m` : `${hrs}h ${remaining}m`,
    unit: '',
  };
};

const formatDurationText = (minutes: number, lang: 'id' | 'en'): string => {
  const m = Math.max(0, Math.round(minutes));
  if (m === 0) {
    return lang === 'id' ? '0 menit' : '0 mins';
  }
  const hrs = Math.floor(m / 60);
  const remaining = m % 60;
  if (hrs === 0) {
    return lang === 'id' ? `${remaining} menit` : `${remaining} mins`;
  }
  if (remaining === 0) {
    return lang === 'id' ? `${hrs} jam` : `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
  }
  return lang === 'id' ? `${hrs} jam ${remaining} mnt` : `${hrs}h ${remaining}m`;
};

const formatCompactTime = (minutes: number, lang: 'id' | 'en'): string => {
  const m = Math.max(0, Math.round(minutes));
  if (m === 0) {
    return lang === 'id' ? '0 mnt' : '0m';
  }
  const hrs = Math.floor(m / 60);
  const remaining = m % 60;
  if (hrs === 0) {
    return lang === 'id' ? `${remaining} mnt` : `${remaining}m`;
  }
  if (remaining === 0) {
    return lang === 'id' ? `${hrs} jam` : `${hrs}h`;
  }
  return lang === 'id' ? `${hrs}j ${remaining}m` : `${hrs}h ${remaining}m`;
};

export const InsightsScreen: React.FC = () => {
  const {
    language,
    user,
    tasks,
    categories,
    weekStartDay,
    selectedRhythm,
    selectedStyle,
    startHour,
    endHour,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    restMinutesPerTask,
    setSelectedTaskForDetail,
  } = useFocient();
  const [selectedRange, setSelectedRange] = useState<'thisWeek' | 'lastWeek'>('thisWeek');

  const activeWorkStart = user?.workHourStart || user?.startWorkTime || startHour || '09:00';
  const activeWorkEnd = user?.workHourEnd || user?.endWorkTime || endHour || '17:00';
  const activeRhythm = user?.workingRhythm || selectedRhythm || 'Steady Pacer';
  const activeRhythmLabel = getLocalizedRhythmLabel(activeRhythm, language);
  const activeStyle = user?.schedulingStyle || selectedStyle || 'Structured';
  const rhythmProfile = useMemo(
    () => getEnergyRhythmProfile(activeRhythm, activeWorkStart, activeWorkEnd),
    [activeRhythm, activeWorkStart, activeWorkEnd]
  );

  // Real user capacity baseline
  const capacityMinutes = calculateCapacityMinutes(activeWorkStart, activeWorkEnd);
  const dailyLimitFormatted = formatDurationText(capacityMinutes, language);

  const categoryWindowsMap = useMemo(() => {
    const map: Record<string, 'active_hours' | 'outside_active_hours'> = {};
    for (const c of categories) {
      map[c.name.trim().toLowerCase()] = resolveCategoryScheduleWindow(c);
    }
    return map;
  }, [categories]);

  // Reference date for range ('thisWeek' or 'lastWeek')
  const referenceDate = useMemo(() => {
    const today = new Date();
    if (selectedRange === 'lastWeek') {
      const past = new Date(today);
      past.setDate(today.getDate() - 7);
      return past;
    }
    return today;
  }, [selectedRange]);

  // 7 calendar dates for the active week cycle (respecting user's weekStartDay)
  const weekDates = useMemo(() => {
    return [0, 1, 2, 3, 4, 5, 6].map((i) => getWeekDayDate(i, referenceDate, weekStartDay));
  }, [referenceDate, weekStartDay]);

  // Range-driven user tasks: project each recurring occurrence independently per matching calendar day in the selected week
  const currentRangeTasks = useMemo(() => {
    const expanded: typeof tasks = [];
    for (const t of tasks) {
      if (t.isBacklog) continue;
      if (t.isRecurring) {
        for (const dayDate of weekDates) {
          if (isTaskOnDate(t.dateDisplay, dayDate, t)) {
            expanded.push(projectTaskForDate(t, dayDate));
          }
        }
      } else if (weekDates.some((dayDate) => isTaskOnDate(t.dateDisplay, dayDate, t))) {
        expanded.push(t);
      }
    }
    return expanded;
  }, [tasks, weekDates]);

  const completedTasks = currentRangeTasks.filter((t) => t.status === 'completed');

  // Dynamic 7-day keys respecting user's chosen weekStartDay
  const dayKeyList = useMemo(() => getWeekDayKeys(weekStartDay, language), [weekStartDay, language]);
  const dayKeys = useMemo(() => dayKeyList.map((key, index) => ({ key, index })), [dayKeyList]);

  // Unified Daily Capacity Metrics (100% identical to Dashboard, Sidebar, Today's Plan & /api/workload)
  const dailyMetrics = useMemo(() => {
    const capOptions = {
      workHourStart: activeWorkStart,
      workHourEnd: activeWorkEnd,
      quietHourStart: quietHourStart || user?.quietHourStart,
      quietHourEnd: quietHourEnd || user?.quietHourEnd,
      quietHourEnabled,
    };

    return dayKeys.map((d) => {
      const weekDayDate = getWeekDayDate(d.index, referenceDate, weekStartDay);
      const weekDayIso = formatDateToLocalISO(weekDayDate);
      const dayTasks = currentRangeTasks.filter((t) => {
        if (t.isBacklog) return false;
        if (t.isRecurring) return t.dateDisplay === weekDayIso;
        return isTaskOnDate(t.dateDisplay, weekDayDate, t);
      });

      const metrics = calculateDailyCapacityMetrics(dayTasks, categories, capOptions);
      const visuals = getUnifiedCapacityVisuals(metrics, language);
      const timeDisplay = formatCompactTime(metrics.activeCategoryMinutes, language);

      return {
        day: d.key,
        fullDayName: getDayOfWeekName(d.index, language, weekStartDay),
        percentage: metrics.effectivePercentage,
        activeMinutes: metrics.activeCategoryMinutes,
        outsideMinutes: metrics.outsideCategoryMinutes,
        effectiveRestMinutes: metrics.effectiveRestMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        timeDisplay,
        tasksCount: dayTasks.length,
        statusTier: metrics.statusTier,
        visuals,
      };
    });
  }, [
    currentRangeTasks,
    dayKeys,
    referenceDate,
    weekStartDay,
    categories,
    activeWorkStart,
    activeWorkEnd,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    user?.quietHourStart,
    user?.quietHourEnd,
    language,
  ]);

  const totalAllocatedMinutes = useMemo(
    () => dailyMetrics.reduce((sum, d) => sum + d.activeMinutes + d.outsideMinutes, 0),
    [dailyMetrics]
  );

  const totalEffectiveRestMinutes = useMemo(
    () => dailyMetrics.reduce((sum, d) => sum + d.effectiveRestMinutes, 0),
    [dailyMetrics]
  );

  // Real Plan vs. Actual Execution Analytics & Actionable Feedback (zero dummy completed * 15)
  const executionInsights = useMemo(
    () =>
      computeWeeklyExecutionInsights(currentRangeTasks, {
        userAutoRescheduleSavedMinutes:
          selectedRange === 'thisWeek' ? user?.rescheduleTimeSavedMinutes : 0,
        language,
      }),
    [currentRangeTasks, selectedRange, user?.rescheduleTimeSavedMinutes, language]
  );

  const focusTimeDisplay = formatCardDuration(totalAllocatedMinutes, language);
  const restTimeDisplay = formatCardDuration(totalEffectiveRestMinutes, language);
  const savedTimeDisplay = formatCardDuration(executionInsights.totalTimeSavedMinutes, language);

  // Intensity Distribution (Low=Green, Medium=Blue, High=Red)
  const lowTasks = currentRangeTasks.filter((t) => t.focusType === 'Low' || t.focusType === 'Light');
  const mediumTasks = currentRangeTasks.filter((t) => t.focusType === 'Medium');
  const highTasks = currentRangeTasks.filter((t) => t.focusType === 'High' || t.focusType === 'Deep Focus');

  const totalFocusTasksCount = currentRangeTasks.length;
  const lowPct = totalFocusTasksCount > 0 ? Math.round((lowTasks.length / totalFocusTasksCount) * 100) : 0;
  const medPct = totalFocusTasksCount > 0 ? Math.round((mediumTasks.length / totalFocusTasksCount) * 100) : 0;
  const highPct = totalFocusTasksCount > 0 ? Math.max(0, 100 - lowPct - medPct) : 0;

  const lowMinutes = lowTasks.reduce((s, t) => s + (t.durationMinutes || 0), 0);
  const medMinutes = mediumTasks.reduce((s, t) => s + (t.durationMinutes || 0), 0);
  const highMinutes = highTasks.reduce((s, t) => s + (t.durationMinutes || 0), 0);

  // Weekly Category Allocation Breakdown
  const weeklyCategoryAllocation = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        colorHex: string;
        minutes: number;
        totalTasks: number;
        completedTasks: number;
        scheduleWindow: 'active_hours' | 'outside_active_hours';
      }
    >();

    for (const t of currentRangeTasks) {
      const catName = t.categoryName || (language === 'id' ? 'Umum' : 'General');
      const existing = map.get(catName);
      const matchedCat = categories.find((c) => c.name.trim().toLowerCase() === catName.trim().toLowerCase());
      const scheduleWindow = matchedCat
        ? resolveCategoryScheduleWindow(matchedCat)
        : categoryWindowsMap[catName.trim().toLowerCase()] || 'active_hours';

      if (existing) {
        existing.minutes += t.durationMinutes || 0;
        existing.totalTasks += 1;
        if (t.status === 'completed') existing.completedTasks += 1;
      } else {
        map.set(catName, {
          name: catName,
          colorHex: t.categoryColor || matchedCat?.colorHex || '#2563EB',
          minutes: t.durationMinutes || 0,
          totalTasks: 1,
          completedTasks: t.status === 'completed' ? 1 : 0,
          scheduleWindow,
        });
      }
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        percentage: totalAllocatedMinutes > 0 ? Math.round((item.minutes / totalAllocatedMinutes) * 100) : 0,
      }))
      .sort((a, b) => b.minutes - a.minutes);
  }, [currentRangeTasks, categories, categoryWindowsMap, totalAllocatedMinutes, language]);

  // Weekly Energy Rhythm Alignment Breakdown (7-day peak vs off-peak + daily alignment score)
  const weeklyRhythmMetrics = useMemo(() => {
    const days = dayKeys.map((d) => {
      const weekDayDate = getWeekDayDate(d.index, referenceDate, weekStartDay);
      const weekDayIso = formatDateToLocalISO(weekDayDate);
      const dayTasks = currentRangeTasks.filter((t) => {
        if (t.isBacklog) return false;
        if (t.isRecurring) return t.dateDisplay === weekDayIso;
        return isTaskOnDate(t.dateDisplay, weekDayDate, t);
      });

      let peakMinutes = 0;
      let offPeakMinutes = 0;
      let outsideZoneMinutes = 0;

      for (const t of dayTasks) {
        const dur = t.durationMinutes || 0;
        const win = categoryWindowsMap[t.categoryName?.trim().toLowerCase() || ''] || 'active_hours';
        if (win === 'outside_active_hours') {
          outsideZoneMinutes += dur;
        }
        const startMin = parseTime24ToMinutes(t.startHourDisplay);
        if (startMin !== null) {
          const endMin = startMin + dur;
          const overlapPeak = Math.max(
            0,
            Math.min(endMin, rhythmProfile.peakEndMin) - Math.max(startMin, rhythmProfile.peakStartMin)
          );
          peakMinutes += overlapPeak;
          offPeakMinutes += Math.max(0, dur - overlapPeak);
        } else {
          offPeakMinutes += dur;
        }
      }

      const alignmentScore =
        dayTasks.length > 0
          ? computeEnergyAlignmentScore(dayTasks, {
              rhythm: activeRhythm,
              schedulingStyle: activeStyle,
              workHourStart: activeWorkStart,
              workHourEnd: activeWorkEnd,
              quietHourStart: quietHourStart || user?.quietHourStart || '22:00',
              quietHourEnd: quietHourEnd || user?.quietHourEnd || '07:00',
              quietHourEnabled,
              defaultRestMinutes: restMinutesPerTask || user?.restTimePerTask || 10,
              language,
              categoryWindows: categoryWindowsMap,
              includeCompleted: true,
            }).score
          : null;

      return {
        day: d.key,
        fullDayName: getDayOfWeekName(d.index, language, weekStartDay),
        taskCount: dayTasks.length,
        totalMinutes: peakMinutes + offPeakMinutes,
        peakMinutes,
        offPeakMinutes,
        outsideZoneMinutes,
        alignmentScore,
      };
    });

    const scoredDays = days.filter((d) => d.alignmentScore !== null);
    const avgScore =
      scoredDays.length > 0
        ? Math.round(scoredDays.reduce((sum, d) => sum + (d.alignmentScore ?? 0), 0) / scoredDays.length)
        : 0;
    const totalPeakMinutes = days.reduce((sum, d) => sum + d.peakMinutes, 0);
    const totalOffPeakMinutes = days.reduce((sum, d) => sum + d.offPeakMinutes, 0);
    const totalOutsideZoneMinutes = days.reduce((sum, d) => sum + d.outsideZoneMinutes, 0);
    const maxDayMinutes = Math.max(60, ...days.map((d) => d.totalMinutes));
    const peakSharePct =
      totalPeakMinutes + totalOffPeakMinutes > 0
        ? Math.round((totalPeakMinutes / (totalPeakMinutes + totalOffPeakMinutes)) * 100)
        : 0;

    return {
      days,
      avgScore,
      scoredDaysCount: scoredDays.length,
      totalPeakMinutes,
      totalOffPeakMinutes,
      totalOutsideZoneMinutes,
      maxDayMinutes,
      peakSharePct,
    };
  }, [
    dayKeys,
    referenceDate,
    weekStartDay,
    currentRangeTasks,
    categoryWindowsMap,
    rhythmProfile,
    activeRhythm,
    activeStyle,
    activeWorkStart,
    activeWorkEnd,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    user?.quietHourStart,
    user?.quietHourEnd,
    user?.restTimePerTask,
    restMinutesPerTask,
    language,
  ]);

  const sortedCompletedHistory = useMemo(() => {
    return [...completedTasks]
      .sort((a, b) => {
        const dA = normalizeToISODate(a.dateDisplay || '');
        const dB = normalizeToISODate(b.dateDisplay || '');
        if (dA !== dB) return dB.localeCompare(dA);
        return (parseTime24ToMinutes(b.startHourDisplay) ?? 0) - (parseTime24ToMinutes(a.startHourDisplay) ?? 0);
      })
      .slice(0, 8);
  }, [completedTasks]);

  return (
    <div className="space-y-6 pb-24 md:pb-12 animate-fade-in max-w-6xl mx-auto w-full">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {language === 'id' ? 'Refleksi Mingguan' : 'Weekly Reflection'}
          </h2>
          <p className="text-xs text-slate-500">
            {language === 'id'
              ? 'Tinjau perkembangan fokus dan ritme kerja Anda dengan tenang.'
              : 'Review your focus progress and work rhythm calmly.'}
          </p>
        </div>

        {/* Range Switcher: Pekan Lalu / Pekan Ini */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => setSelectedRange('lastWeek')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              selectedRange === 'lastWeek'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {language === 'id' ? 'Pekan Lalu' : 'Last Week'}
          </button>
          <button
            type="button"
            onClick={() => setSelectedRange('thisWeek')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              selectedRange === 'thisWeek'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {language === 'id' ? 'Pekan Ini' : 'This Week'}
          </button>
        </div>
      </div>

      {/* Primary 4 Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Card 1: Focus Hours */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider">
                {language === 'id' ? 'Waktu Fokus' : 'Focus Time'}
              </span>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang waktu fokus' : 'About focus time'}
                text={
                  language === 'id'
                    ? 'Total durasi tugas yang Anda alokasikan sepanjang pekan terpilih.'
                    : 'Total planned task duration across the selected week.'
                }
              />
            </div>
            <ClockIcon size="xs" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">{focusTimeDisplay.value}</span>
            {focusTimeDisplay.unit && (
              <span className="text-xs font-medium text-slate-500">{focusTimeDisplay.unit}</span>
            )}
          </div>
          <p className="text-[11px] text-emerald-600 font-semibold">
            {language === 'id' ? 'Kapasitas kerja pas' : 'Comfortable pace'}
          </p>
        </div>

        {/* Card 2: Rest Buffers */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider">
                {language === 'id' ? 'Jeda Istirahat' : 'Rest Breaks'}
              </span>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang jeda istirahat' : 'About rest breaks'}
                text={
                  language === 'id'
                    ? 'Total waktu jeda istirahat di antara tugas agar stamina fokus tetap terjaga.'
                    : 'Total rest breaks scheduled between tasks to sustain your focus energy.'
                }
              />
            </div>
            <ClockIcon size="xs" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">{restTimeDisplay.value}</span>
            {restTimeDisplay.unit && (
              <span className="text-xs font-medium text-slate-500">{restTimeDisplay.unit}</span>
            )}
          </div>
          <p className="text-[11px] text-blue-600 font-semibold">
            {language === 'id' ? 'Istirahat tetap terjaga' : 'Rest time protected'}
          </p>
        </div>

        {/* Card 3: Completion Rate */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider">
                {language === 'id' ? 'Penyelesaian' : 'Completion Rate'}
              </span>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang tingkat penyelesaian' : 'About completion rate'}
                text={
                  language === 'id'
                    ? 'Persentase tugas terjadwal yang tuntas pada pekan terpilih beserta proporsi yang berjalan sesuai rencana awal.'
                    : 'Percentage of scheduled tasks finished in the selected week alongside the share completed on plan.'
                }
              />
            </div>
            <CheckIcon size="xs" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
              {executionInsights.completionRate}%
            </span>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              ({executionInsights.completedCount}/{executionInsights.totalScheduled})
            </span>
          </div>
          <p className="text-[11px] text-emerald-700 font-semibold tabular-nums">
            {executionInsights.completedCount > 0
              ? language === 'id'
                ? `${executionInsights.onPlanRate}% sesuai rencana`
                : `${executionInsights.onPlanRate}% on plan`
              : selectedRange === 'lastWeek'
              ? language === 'id'
                ? 'Selesai pekan lalu'
                : 'Completed last week'
              : language === 'id'
              ? 'Selesai pekan ini'
              : 'Completed this week'}
          </p>
        </div>

        {/* Card 4: Real Time Saved (Faster Execution + Auto-Rescheduling) */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider">
                {language === 'id' ? 'Waktu Dihemat' : 'Time Saved'}
              </span>
              <InfoTooltip
                align="right"
                label={language === 'id' ? 'Tentang waktu dihemat' : 'About time saved'}
                text={
                  language === 'id'
                    ? 'Dihitung dari selisih nyata saat tugas selesai lebih cepat dari rencana ditambah penghematan penataan jadwal otomatis.'
                    : 'Calculated from real time saved when tasks finish ahead of plan plus automated schedule optimization.'
                }
              />
            </div>
            <CalendarIcon size="xs" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
              {savedTimeDisplay.value}
            </span>
            {savedTimeDisplay.unit && (
              <span className="text-xs font-medium text-slate-500">{savedTimeDisplay.unit}</span>
            )}
          </div>
          <p className="text-[11px] text-violet-600 font-semibold">
            {executionInsights.executionTimeSavedMinutes > 0 && executionInsights.autoRescheduleTimeSavedMinutes > 0
              ? language === 'id'
                ? `${executionInsights.executionTimeSavedMinutes}m lebih cepat + ${executionInsights.autoRescheduleTimeSavedMinutes}m jadwal`
                : `${executionInsights.executionTimeSavedMinutes}m faster + ${executionInsights.autoRescheduleTimeSavedMinutes}m auto-plan`
              : executionInsights.executionTimeSavedMinutes > 0
              ? language === 'id'
                ? 'Dari eksekusi lebih cepat'
                : 'From faster completion'
              : executionInsights.autoRescheduleTimeSavedMinutes > 0
              ? language === 'id'
                ? 'Dari penjadwalan otomatis'
                : 'From auto-rescheduling'
              : language === 'id'
              ? 'Tercatat dari realisasi nyata'
              : 'Measured from real execution'}
          </p>
        </div>
      </div>

      {/* Plan vs. Actual Execution Evaluation & Actionable Feedback */}
      <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-bold text-slate-900">
                {language === 'id' ? 'Evaluasi Rencana vs Realisasi' : 'Plan vs. Actual Execution'}
              </h3>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang evaluasi rencana dan realisasi' : 'About plan vs actual'}
                text={
                  language === 'id'
                    ? 'Membandingkan rencana awal dengan realisasi pengerjaan. Tugas dihitung Sesuai Rencana bila tuntas di hari terjadwal dengan toleransi durasi +15 menit dan pergeseran jam mulai hingga ±15 menit.'
                    : 'Compares original schedule estimates against real completion. Tasks count as On Plan when finished on the scheduled day within +15m duration grace and ±15m start-time shift.'
                }
              />
            </div>
            <p className="text-xs text-slate-500">
              {language === 'id'
                ? 'Toleransi wajar: selisih durasi hingga +15 menit dan geser mulai ±15 menit tetap dihitung Sesuai Rencana.'
                : 'Realistic grace window: up to +15m extra duration and ±15m start shift still count as On Plan.'}
            </p>
          </div>
          {executionInsights.estimationAccuracyPct !== null && (
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 tabular-nums shrink-0">
              {language === 'id'
                ? `Akurasi Estimasi ${executionInsights.estimationAccuracyPct}%`
                : `Estimate Accuracy ${executionInsights.estimationAccuracyPct}%`}
            </span>
          )}
        </div>

        {/* Horizontal Scannable Execution Counters */}
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
          <div className="shrink-0 px-3 py-2 rounded-xl bg-teal-50/70 border border-teal-200 min-w-[110px]">
            <span className="block text-[10px] font-semibold text-teal-700">
              {language === 'id' ? 'Sesuai Rencana' : 'On Plan'}
            </span>
            <span className="text-base font-extrabold text-teal-900 tabular-nums">
              {executionInsights.onPlanCount}
            </span>
          </div>
          <div className="shrink-0 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 min-w-[110px]">
            <span className="block text-[10px] font-semibold text-emerald-700">
              {language === 'id' ? 'Lebih Cepat' : 'Finished Early'}
            </span>
            <span className="text-base font-extrabold text-emerald-900 tabular-nums">
              {executionInsights.earlyCount}
            </span>
          </div>
          <div className="shrink-0 px-3 py-2 rounded-xl bg-blue-50/70 border border-blue-200 min-w-[110px]">
            <span className="block text-[10px] font-semibold text-blue-700">
              {language === 'id' ? 'Tepat Waktu' : 'On Time'}
            </span>
            <span className="text-base font-extrabold text-blue-900 tabular-nums">
              {executionInsights.onTimeCount}
            </span>
          </div>
          <div className="shrink-0 px-3 py-2 rounded-xl bg-amber-50/70 border border-amber-200 min-w-[110px]">
            <span className="block text-[10px] font-semibold text-amber-800">
              {language === 'id' ? 'Waktu Ekstra' : 'Extra Time'}
            </span>
            <span className="text-base font-extrabold text-amber-900 tabular-nums">
              {executionInsights.lateCount}
            </span>
          </div>
          <div className="shrink-0 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 min-w-[120px]">
            <span className="block text-[10px] font-semibold text-slate-600">
              {language === 'id' ? 'Disesuaikan' : 'Rescheduled'}
            </span>
            <span className="text-base font-extrabold text-slate-900 tabular-nums">
              {executionInsights.rescheduledTasksCount}
              {executionInsights.totalRescheduleEvents > 0 && (
                <span className="text-[11px] font-semibold text-slate-500 ml-1">
                  ({executionInsights.totalRescheduleEvents}x)
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Calm Actionable Feedback Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {executionInsights.feedbackItems.map((fb) => {
            const cardStyle =
              fb.tone === 'positive'
                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                : fb.tone === 'gentle'
                ? 'bg-amber-50/60 border-amber-200 text-amber-950'
                : 'bg-blue-50/60 border-blue-200 text-blue-950';
            const dotStyle =
              fb.tone === 'positive'
                ? 'bg-emerald-500'
                : fb.tone === 'gentle'
                ? 'bg-amber-500'
                : 'bg-blue-600';
            return (
              <div key={fb.id} className={`p-3.5 rounded-xl border space-y-1.5 ${cardStyle}`}>
                <div className="flex items-start gap-2">
                  <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dotStyle}`} />
                  <h4 className="text-xs font-bold leading-snug">{fb.title}</h4>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pl-4">{fb.detail}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Weekly Visualizations Stack */}
      <div className="space-y-6">
          {/* 1. Weekly Capacity Breakdown Chart */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold text-slate-900">
                    {language === 'id' ? 'Distribusi Beban Kerja Harian' : 'Daily Workload Distribution'}
                  </h3>
                  <InfoTooltip
                    align="left"
                    label={language === 'id' ? 'Tentang distribusi beban kerja harian' : 'About daily workload distribution'}
                    text={
                      language === 'id'
                        ? 'Persentase beban tugas harian dibanding batas jam kerja Anda. Arahkan kursor pada batang untuk detail durasi.'
                        : 'Daily task load percentage against your work hour limit. Hover over any bar for duration details.'
                    }
                  />
                </div>
                <p className="text-xs text-slate-500">
                  {language === 'id'
                    ? `Batas jam aktif ${dailyLimitFormatted} per hari.`
                    : `Daily active-hour target: ${dailyLimitFormatted}.`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700">
                  {getWeekRangeBadge(weekStartDay, language)}
                </span>
              </div>
            </div>

            {/* Bar Visualization (Unified Single Source of Truth matching Dashboard & Today's Plan) */}
            <div className="grid grid-cols-7 gap-2 sm:gap-3 pt-4 pb-2 items-end h-48 border-b border-slate-100">
              {dailyMetrics.map((item) => {
                const barHeight = Math.min(100, item.percentage > 0 ? Math.max(10, item.percentage) : 3);
                return (
                  <div key={item.day} className="flex flex-col items-center gap-2 h-full justify-end group">
                    <span className="text-[10px] font-bold text-slate-600 tabular-nums opacity-80 group-hover:opacity-100 transition-opacity">
                      {item.percentage}%
                    </span>
                    <div
                      className={`w-full max-w-[32px] rounded-t-xl transition-all ${item.visuals.barColorClass}`}
                      style={{ height: `${barHeight}%` }}
                      title={`${item.fullDayName}: ${item.percentage}% (${item.timeDisplay} • ${item.visuals.label})`}
                    />
                    <span className="text-xs font-semibold text-slate-700">{item.day}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-3 overflow-x-auto pb-0.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap text-xs text-slate-500 pt-1">
              <span className="shrink-0 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                {language === 'id' ? 'Ringan (<50%)' : 'Light (<50%)'}
              </span>
              <span className="shrink-0 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                {language === 'id' ? 'Optimal (50-80%)' : 'Optimal (50-80%)'}
              </span>
              <span className="shrink-0 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                {language === 'id' ? 'Mendekati/Penuh (81-100%)' : 'Near/Full (81-100%)'}
              </span>
              <span className="shrink-0 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-700" />
                {language === 'id' ? 'Melebihi (>100%)' : 'Over (>100%)'}
              </span>
            </div>
          </div>

          {/* 2. Weekly Energy Rhythm Alignment (7-Day Peak vs Off-Peak & Rhythm Score) */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold text-slate-900">
                    {language === 'id' ? 'Ritme Energi Mingguan' : 'Weekly Energy Rhythm'}
                  </h3>
                  <InfoTooltip
                    align="left"
                    label={language === 'id' ? 'Tentang ritme energi mingguan' : 'About weekly energy rhythm'}
                    text={
                      language === 'id'
                        ? 'Membandingkan durasi kerja pada jam puncak ritme energi Anda dengan jam lainnya serta skor keselarasan jadwal selama 7 hari.'
                        : 'Compares your peak-energy focus duration against off-peak work and daily schedule alignment scores across 7 days.'
                    }
                  />
                </div>
                <p className="text-xs text-slate-500">
                  {activeRhythmLabel} ({rhythmProfile.peakLabel})
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  {language === 'id' ? 'Rata-rata Selaras' : 'Avg Alignment'}
                </span>
                <span
                  className={`text-lg font-extrabold tabular-nums ${
                    weeklyRhythmMetrics.avgScore >= 85
                      ? 'text-emerald-600'
                      : weeklyRhythmMetrics.avgScore >= 60
                      ? 'text-blue-600'
                      : 'text-slate-700'
                  }`}
                >
                  {weeklyRhythmMetrics.scoredDaysCount > 0 ? `${weeklyRhythmMetrics.avgScore}%` : '-'}
                </span>
              </div>
            </div>

            {/* Compact Horizontal Scrollable Rhythm Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap text-[11px]">
              <span className="shrink-0 px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 font-semibold border border-teal-200 tabular-nums">
                {language === 'id'
                  ? `Jam Puncak ${formatCompactTime(weeklyRhythmMetrics.totalPeakMinutes, language)} (${weeklyRhythmMetrics.peakSharePct}%)`
                  : `Peak Window ${formatCompactTime(weeklyRhythmMetrics.totalPeakMinutes, language)} (${weeklyRhythmMetrics.peakSharePct}%)`}
              </span>
              <span className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200 tabular-nums">
                {language === 'id'
                  ? `Di Luar Puncak ${formatCompactTime(weeklyRhythmMetrics.totalOffPeakMinutes, language)}`
                  : `Off-Peak ${formatCompactTime(weeklyRhythmMetrics.totalOffPeakMinutes, language)}`}
              </span>
              {weeklyRhythmMetrics.totalOutsideZoneMinutes > 0 && (
                <span className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200 tabular-nums">
                  {language === 'id'
                    ? `Luar Jam Aktif ${formatCompactTime(weeklyRhythmMetrics.totalOutsideZoneMinutes, language)}`
                    : `Outside Active ${formatCompactTime(weeklyRhythmMetrics.totalOutsideZoneMinutes, language)}`}
                </span>
              )}
            </div>

            {/* 7-Day Rhythm Stacked Bars (Peak vs Off-Peak + Daily Score) */}
            <div className="grid grid-cols-7 gap-2 sm:gap-3 pt-3 pb-2 items-end h-44 border-b border-slate-100">
              {weeklyRhythmMetrics.days.map((d) => {
                const totalHeightPct =
                  d.totalMinutes > 0
                    ? Math.max(12, Math.round((d.totalMinutes / weeklyRhythmMetrics.maxDayMinutes) * 100))
                    : 4;
                const peakRatio = d.totalMinutes > 0 ? Math.round((d.peakMinutes / d.totalMinutes) * 100) : 0;

                return (
                  <div
                    key={d.day}
                    className="flex flex-col items-center gap-1.5 h-full justify-end"
                    title={`${d.fullDayName}: ${
                      d.alignmentScore !== null ? `${d.alignmentScore}%` : '-'
                    } (${language === 'id' ? 'Puncak' : 'Peak'} ${formatCompactTime(d.peakMinutes, language)}, ${
                      language === 'id' ? 'Lainnya' : 'Other'
                    } ${formatCompactTime(d.offPeakMinutes, language)})`}
                  >
                    <span className="text-[10px] font-bold text-slate-600 tabular-nums">
                      {d.alignmentScore !== null ? `${d.alignmentScore}%` : '-'}
                    </span>
                    <div
                      className="w-full max-w-[32px] rounded-t-xl overflow-hidden flex flex-col justify-end bg-slate-100"
                      style={{ height: `${totalHeightPct}%` }}
                    >
                      {d.offPeakMinutes > 0 && (
                        <div
                          className="w-full bg-slate-400/70 transition-all"
                          style={{ height: `${100 - peakRatio}%` }}
                        />
                      )}
                      {d.peakMinutes > 0 && (
                        <div
                          className="w-full bg-teal-500 transition-all"
                          style={{ height: `${peakRatio}%` }}
                        />
                      )}
                    </div>
                    <span className="text-xs font-semibold text-slate-700">{d.day}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-3 overflow-x-auto pb-0.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap text-xs text-slate-500">
              <span className="shrink-0 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-500" />
                {language === 'id' ? `Jam Puncak (${rhythmProfile.peakLabel})` : `Peak Hours (${rhythmProfile.peakLabel})`}
              </span>
              <span className="shrink-0 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                {language === 'id' ? 'Di Luar Jam Puncak' : 'Off-Peak Hours'}
              </span>
            </div>
          </div>

          {/* 3. Weekly Category Allocation & Intensity Side-by-Side on Large Screens */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Weekly Category Allocation */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      {language === 'id' ? 'Alokasi per Kategori' : 'Category Allocation'}
                    </h3>
                    <InfoTooltip
                      align="left"
                      label={language === 'id' ? 'Tentang alokasi per kategori mingguan' : 'About weekly category allocation'}
                      text={
                        language === 'id'
                          ? 'Pembagian total waktu tugas berdasarkan kategori selama pekan terpilih beserta status zona waktunya.'
                          : 'Breakdown of total task time across categories during the selected week with their time-zone mode.'
                      }
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    {language === 'id' ? 'Proporsi waktu fokus per kategori pekan ini.' : 'Time share by category for this week.'}
                  </p>
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 shrink-0 tabular-nums">
                  {weeklyCategoryAllocation.length} {language === 'id' ? 'Kategori' : 'Categories'}
                </span>
              </div>

              {weeklyCategoryAllocation.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  {language === 'id'
                    ? 'Belum ada alokasi kategori pada pekan ini.'
                    : 'No category allocation recorded for this week.'}
                </div>
              ) : (
                <>
                  {/* Multi-Segment Category Bar */}
                  <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex shadow-inner">
                    {weeklyCategoryAllocation.map((cat) => (
                      <div
                        key={cat.name}
                        className="h-full transition-all duration-500"
                        style={{ width: `${cat.percentage}%`, backgroundColor: cat.colorHex }}
                        title={`${cat.name}: ${cat.percentage}%`}
                      />
                    ))}
                  </div>

                  <div className="space-y-3 pt-1">
                    {weeklyCategoryAllocation.map((cat) => (
                      <div key={cat.name} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.colorHex }} />
                            <span className="font-bold text-slate-800 truncate">{cat.name}</span>
                            <span
                              className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                cat.scheduleWindow === 'outside_active_hours'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}
                            >
                              {cat.scheduleWindow === 'outside_active_hours'
                                ? (language === 'id' ? 'Luar Aktif' : 'Outside')
                                : (language === 'id' ? 'Jam Aktif' : 'Active')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 tabular-nums text-slate-600 shrink-0">
                            <span>{cat.completedTasks}/{cat.totalTasks}</span>
                            <span className="text-slate-300">•</span>
                            <span className="font-semibold text-slate-700">
                              {formatCompactTime(cat.minutes, language)}
                            </span>
                            <span className="font-bold text-slate-900">{cat.percentage}%</span>
                          </div>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${cat.percentage}%`, backgroundColor: cat.colorHex }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Task Intensity Breakdown Diagram */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      {language === 'id' ? 'Distribusi Intensitas Tugas' : 'Task Intensity Breakdown'}
                    </h3>
                    <InfoTooltip
                      align="left"
                      label={language === 'id' ? 'Tentang distribusi intensitas tugas' : 'About task intensity breakdown'}
                      text={
                        language === 'id'
                          ? 'Proporsi tugas berdasarkan intensitas fokus (Rendah, Sedang, Tinggi) agar beban mental tetap seimbang.'
                          : 'Breakdown of tasks by focus intensity (Low, Medium, High) to keep your cognitive load balanced.'
                      }
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    {language === 'id'
                      ? 'Komposisi beban fokus sepanjang pekan.'
                      : 'Cognitive load mix across the week.'}
                  </p>
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 shrink-0 tabular-nums">
                  {totalFocusTasksCount} {language === 'id' ? 'Tugas' : 'Tasks'}
                </span>
              </div>

              {/* Multi-Segment Horizontal Stacked Bar */}
              <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex shadow-inner">
                <div
                  className="h-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${lowPct}%` }}
                  title={`Low: ${lowPct}%`}
                />
                <div
                  className="h-full bg-sky-600 transition-all duration-500"
                  style={{ width: `${medPct}%` }}
                  title={`Medium: ${medPct}%`}
                />
                <div
                  className="h-full bg-rose-500 transition-all duration-500"
                  style={{ width: `${highPct}%` }}
                  title={`High: ${highPct}%`}
                />
              </div>

              {/* 3 Intensity Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                {/* Low Intensity */}
                <div className="p-3 rounded-xl bg-emerald-50/40 border border-emerald-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span>{language === 'id' ? 'Rendah' : 'Low'}</span>
                    </span>
                    <span className="text-base font-black text-emerald-900 tabular-nums">{lowPct}%</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-emerald-800/80 pt-1 border-t border-emerald-100">
                    <span>{lowTasks.length} {language === 'id' ? 'tugas' : 'tasks'}</span>
                    <span className="font-bold tabular-nums">{formatCompactTime(lowMinutes, language)}</span>
                  </div>
                </div>

                {/* Medium Intensity */}
                <div className="p-3 rounded-xl bg-sky-50/40 border border-sky-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-800 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-sky-600 shrink-0" />
                      <span>{language === 'id' ? 'Sedang' : 'Medium'}</span>
                    </span>
                    <span className="text-base font-black text-sky-900 tabular-nums">{medPct}%</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-sky-800/80 pt-1 border-t border-sky-100">
                    <span>{mediumTasks.length} {language === 'id' ? 'tugas' : 'tasks'}</span>
                    <span className="font-bold tabular-nums">{formatCompactTime(medMinutes, language)}</span>
                  </div>
                </div>

                {/* High Intensity */}
                <div className="p-3 rounded-xl bg-rose-50/40 border border-rose-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                      <span>{language === 'id' ? 'Tinggi' : 'High'}</span>
                    </span>
                    <span className="text-base font-black text-rose-900 tabular-nums">{highPct}%</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-rose-800/80 pt-1 border-t border-rose-100">
                    <span>{highTasks.length} {language === 'id' ? 'tugas' : 'tasks'}</span>
                    <span className="font-bold tabular-nums">{formatCompactTime(highMinutes, language)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4. Weekly Completed Task History */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {language === 'id' ? 'Riwayat Tugas Selesai' : 'Completed Task History'}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedRange === 'lastWeek'
                    ? (language === 'id' ? 'Catatan tugas yang dituntaskan pekan lalu.' : 'Tasks completed during last week.')
                    : (language === 'id' ? 'Catatan tugas yang dituntaskan pekan ini.' : 'Tasks completed during this week.')}
                </p>
              </div>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums shrink-0">
                {completedTasks.length} {language === 'id' ? 'Selesai' : 'Done'}
              </span>
            </div>

            {sortedCompletedHistory.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                {language === 'id'
                  ? 'Belum ada tugas selesai pada pekan terpilih.'
                  : 'No completed tasks recorded in this week yet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sortedCompletedHistory.map((t) => {
                  const ev = executionInsights.evaluationsByTaskId[t.id] || evaluateTaskExecution(t);
                  const outcomeLabel =
                    ev.outcome === 'early'
                      ? language === 'id'
                        ? `Lebih Cepat -${ev.savedMinutes}m`
                        : `Early -${ev.savedMinutes}m`
                      : ev.outcome === 'late'
                      ? language === 'id'
                        ? `Waktu Ekstra +${ev.delayMinutes}m`
                        : `Extra +${ev.delayMinutes}m`
                      : ev.wasRescheduled
                      ? language === 'id'
                        ? `Disesuaikan ${ev.rescheduleCount}x`
                        : `Adjusted ${ev.rescheduleCount}x`
                      : language === 'id'
                      ? 'Sesuai Rencana'
                      : 'On Plan';
                  const outcomeClass =
                    ev.outcome === 'early'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : ev.outcome === 'late'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : ev.wasRescheduled
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-teal-50 text-teal-700 border-teal-200';
                  return (
                    <div
                      key={`${t.id}-${t.dateDisplay || ''}`}
                      onClick={() => setSelectedTaskForDetail(t, t.dateDisplay)}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-slate-300 cursor-pointer transition-all"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: t.categoryColor || '#2563EB' }} />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 truncate">{t.title}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                            <span className="truncate">{t.categoryName}</span>
                            <span>•</span>
                            <span className="tabular-nums shrink-0">{t.dateDisplay || '-'}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${outcomeClass}`}>
                          {outcomeLabel}
                        </span>
                        <span className="text-[11px] font-bold text-slate-700 tabular-nums">
                          {ev.actualDurationMinutes
                            ? `${ev.plannedDurationMinutes}m → ${ev.actualDurationMinutes}m`
                            : formatCompactTime(t.durationMinutes || 0, language)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

export default InsightsScreen;