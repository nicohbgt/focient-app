'use client';

import React, { useState, useEffect } from 'react';
import {
  useFocient,
  MobileTask,
  RecurrencePattern,
  resolveCategoryIsDeepFocus,
  resolveCategoryScheduleWindow,
} from '../../state/focient-store';
import {
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from '../../components/icons';
import {
  calculateCapacityMinutes,
  formatCurrentDate,
  formatDateToLocalISO,
  isTaskOnDate,
  isTimeOverlappingQuietHours,
  isValidTime24,
  normalizeTime24Input,
  normalizeToISODate,
  parseRecurrenceDateMarkers,
  parseTime24ToMinutes,
  projectTaskForDate,
} from '../../lib/date-utils';
import {
  generateEnergyAlignedSchedule,
  getLocalizedRhythmLabel,
  getLocalizedFocusLabel,
} from '../../lib/energy-scheduler';
import { getUnifiedCapacityVisuals } from '../../lib/capacity-calculator';
import { evaluateTaskExecution } from '../../lib/execution-analytics';
import { resolveTop3Tasks } from '../../lib/top3-priority';
import { TimePicker24 } from '../../components/primitive/TimePicker24';
import { DatePickerField } from '../../components/primitive/DatePickerField';
import { InfoTooltip } from '../../components/primitive/InfoTooltip';
import { ActiveTaskElapsedText } from '../../components/organism/ActiveFocusBar';
import { getAvatarInitial } from '../../lib/utils';

export const DashboardScreen: React.FC = () => {
  const {
    user,
    tasks,
    backlogTasks,
    categories: storeCategories,
    addTask,
    startTask,
    pauseTask,
    resumeTask,
    stopFocusSession,
    toggleTaskComplete,
    setSelectedTaskForDetail,
    openAddTaskModal,
    rescheduleAlertResolved,
    rescheduleAlertDismissed,
    resolveRescheduleNow,
    dismissRescheduleLater,
    setActiveNavTab,
    safeNavigate,
    applyAutoSchedule,
    suggestOptimalTaskSlot,
    suggestOptimalScheduleSlot,
    showToast,
    restMinutesPerTask,
    language,
    logout,
    openNotificationPanel,
    unreadNotificationCount,
    startHour,
    endHour,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    selectedRhythm,
    selectedStyle,
    dailyCapacityMetrics,
  } = useFocient();

  const [showDetailedTop3, setShowDetailedTop3] = useState(true);
  const [timelineTab, setTimelineTab] = useState<'today' | 'history'>('today');
  const [quickTitle, setQuickTitle] = useState('');

  // Helper to get today's date formatted for HTML date picker (YYYY-MM-DD)
  const getTodayIsoDate = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Helper to get current hour or next 15m slot today (HH:MM)
  const getCurrentHourSlot = () => {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(Math.ceil(now.getMinutes() / 15) * 15 % 60).padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  const [quickDate, setQuickDate] = useState('');
  const [quickStartHour, setQuickStartHour] = useState('');
  const [quickNeedRest, setQuickNeedRest] = useState(false);
  const configuredRestMinutes = restMinutesPerTask || user?.restTimePerTask || 10;

  const userCategories =
    storeCategories && storeCategories.length > 0
      ? storeCategories
      : [
          { id: 'c1', name: 'Strategic', colorHex: '#7C3AED', focusType: 'High' as const, isDefault: true },
          { id: 'c2', name: 'Execution', colorHex: '#0284C7', focusType: 'Medium' as const, isDefault: true },
          { id: 'c3', name: 'Meeting', colorHex: '#B45309', focusType: 'Medium' as const, isDefault: true },
          { id: 'c4', name: 'Personal', colorHex: '#059669', focusType: 'Low' as const, isDefault: true },
        ];

  const [quickCategory, setQuickCategory] = useState<string>('');
  const [quickDuration, setQuickDuration] = useState<number | null>(null);
  const [isQuickCustomDuration, setIsQuickCustomDuration] = useState(false);
  const [quickCustomDurationInput, setQuickCustomDurationInput] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickSuggestedTime, setQuickSuggestedTime] = useState<string | null>(null);
  const [quickIsRecurring, setQuickIsRecurring] = useState(false);
  const [quickRecurrencePattern, setQuickRecurrencePattern] = useState<RecurrencePattern>('daily');

  const durations = [10, 15, 20, 25, 30, 45, 60];

  // Workload calculations: strictly filter tasks for TODAY only, projecting independent per-date status for recurring tasks
  const today = new Date();
  const todayIso = formatDateToLocalISO(today);
  const currentTimeMinutes = today.getHours() * 60 + today.getMinutes();
  const todayTasks = tasks
    .filter((t) => !t.isBacklog && isTaskOnDate(t.dateDisplay, today, t))
    .map((t) => projectTaskForDate(t, today));
  const allocatedMinutes = dailyCapacityMetrics.activeCategoryMinutes;
  const overtimeMinutes = dailyCapacityMetrics.overtimeMinutes;
  const outsideCategoryMinutes = dailyCapacityMetrics.outsideCategoryMinutes;

  const activeWorkStart = user?.workHourStart || user?.startWorkTime || startHour || '09:00';
  const activeWorkEnd = user?.workHourEnd || user?.endWorkTime || endHour || '17:00';
  const activeRhythm = user?.workingRhythm || selectedRhythm || 'Steady Pacer';
  const activeRhythmLabel = getLocalizedRhythmLabel(activeRhythm, language);
  const activeStyle = user?.schedulingStyle || selectedStyle || 'Structured';

  const capacityMinutes = dailyCapacityMetrics.capacityMinutes || calculateCapacityMinutes(activeWorkStart, activeWorkEnd);
  const workloadPercent = todayTasks.length === 0 ? 0 : dailyCapacityMetrics.effectivePercentage;

  const categoryWindowsMap = React.useMemo(() => {
    const map: Record<string, 'active_hours' | 'outside_active_hours'> = {};
    for (const c of userCategories) {
      map[c.name.trim().toLowerCase()] = resolveCategoryScheduleWindow(c);
    }
    return map;
  }, [userCategories]);

  // Real schedule collision and overload detection using strict 24h time parsing
  const scheduledTasks = todayTasks
    .filter((t) => t.status !== 'completed' && parseTime24ToMinutes(t.startHourDisplay) !== null)
    .map((t) => {
      const startMin = parseTime24ToMinutes(t.startHourDisplay) as number;
      return {
        ...t,
        startMin,
        endMin: startMin + t.durationMinutes,
      };
    })
    .sort((a, b) => a.startMin - b.startMin);

  // Real Daily Energy Rhythm Schedule Analysis (aware of current wall-clock time so past slots are never proposed)
  const energyAnalysis = React.useMemo(
    () =>
      generateEnergyAlignedSchedule(todayTasks, {
        rhythm: activeRhythm,
        schedulingStyle: activeStyle,
        workHourStart: activeWorkStart,
        workHourEnd: activeWorkEnd,
        quietHourStart: quietHourStart || user?.quietHourStart || '22:00',
        quietHourEnd: quietHourEnd || user?.quietHourEnd || '07:00',
        quietHourEnabled,
        defaultRestMinutes: configuredRestMinutes,
        language,
        categoryWindows: categoryWindowsMap,
        currentTimeMinutes,
        isToday: true,
      }),
    [
      todayTasks,
      activeRhythm,
      activeStyle,
      activeWorkStart,
      activeWorkEnd,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      user?.quietHourStart,
      user?.quietHourEnd,
      configuredRestMinutes,
      language,
      categoryWindowsMap,
      currentTimeMinutes,
    ]
  );

  let overlappingTasks: [MobileTask, MobileTask] | null = null;
  for (let i = 0; i < scheduledTasks.length - 1; i++) {
    const cur = scheduledTasks[i];
    const next = scheduledTasks[i + 1];
    if (cur.endMin > next.startMin) {
      overlappingTasks = [cur, next];
      break;
    }
  }

  const isOverloaded = workloadPercent > 90;
  const hasCollision = overlappingTasks !== null;
  const shouldShowReschedule =
    (isOverloaded ||
      hasCollision ||
      energyAnalysis.quietHoursConflictCount > 0 ||
      energyAnalysis.outsideWorkHoursCount > 0 ||
      energyAnalysis.misplacedCategoryZoneCount > 0 ||
      energyAnalysis.misalignedHighFocusCount > 0 ||
      energyAnalysis.brokenLinkOrderCount > 0 ||
      energyAnalysis.deferredCount > 0) &&
    !rescheduleAlertResolved &&
    !rescheduleAlertDismissed;

  const capacityVisuals = getUnifiedCapacityVisuals(dailyCapacityMetrics, language);
  const workloadStatus = capacityVisuals.label;
  const workloadBadgeColor = capacityVisuals.badgeColorClass;
  const barColor = capacityVisuals.barColorClass;
  const effectiveRestMinutes = dailyCapacityMetrics.effectiveRestMinutes;

  const deepFocusCategoryNames = React.useMemo(
    () =>
      new Set<string>(
        userCategories
          .filter((c) => resolveCategoryIsDeepFocus(c))
          .map((c) => c.name.trim().toLowerCase())
          .filter(Boolean)
      ),
    [userCategories]
  );

  const top3Tasks = resolveTop3Tasks(todayTasks, {
    rhythm: activeRhythm,
    workHourStart: activeWorkStart,
    workHourEnd: activeWorkEnd,
    deepFocusCategoryNames,
  });
  // Exclusive intensity partition so every task belongs to exactly one bucket (zero double-counting)
  const highCount = todayTasks.filter(
    (t) => t.focusType === 'High' || t.focusType === 'Deep Focus'
  ).length;
  const lowCount = todayTasks.filter(
    (t) => t.focusType === 'Low' || t.focusType === 'Light'
  ).length;
  const mediumCount = Math.max(0, todayTasks.length - highCount - lowCount);

  // Currently running or paused focus task (visible prominently on Dashboard regardless of date or Top 3 rank)
  const activeFocusTask = tasks.find((t) => !t.isBacklog && t.status === 'inProgress');
  const activeFocusPaused = Boolean(activeFocusTask && (activeFocusTask.isFocusPaused || !activeFocusTask.startedAt));

  // Complete task visibility & history metrics (Nielsen #1 Visibility of System Status)
  const completedTodayCount = todayTasks.filter((t) => t.status === 'completed').length;
  const activeTodayCount = todayTasks.length - completedTodayCount;
  const completedHistoryEntries = React.useMemo(() => {
    const entries: MobileTask[] = [];
    for (const t of tasks) {
      if (t.isBacklog) continue;
      if (t.isRecurring) {
        const { completedDates } = parseRecurrenceDateMarkers(
          t.recurrenceExcludedDates,
          t.recurrenceCompletedDates
        );
        for (const iso of completedDates) {
          entries.push(projectTaskForDate(t, iso));
        }
      } else if (t.status === 'completed') {
        entries.push(t);
      }
    }
    return entries.sort((a, b) => {
      const dateA = normalizeToISODate(a.dateDisplay || '');
      const dateB = normalizeToISODate(b.dateDisplay || '');
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return (parseTime24ToMinutes(b.startHourDisplay) ?? 0) - (parseTime24ToMinutes(a.startHourDisplay) ?? 0);
    });
  }, [tasks]);
  const recentCompletedHistory = React.useMemo(
    () => completedHistoryEntries.slice(0, 8),
    [completedHistoryEntries]
  );
  const totalCompletedHistoryCount = completedHistoryEntries.length;

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setQuickSuggestedTime(null);

    if (!quickTitle.trim()) {
      setQuickError(language === 'id' ? 'Judul tugas tidak boleh kosong' : 'Task title cannot be empty');
      return;
    }
    if (!quickCategory) {
      setQuickError(language === 'id' ? 'Kategori tugas wajib dipilih' : 'Task category is required');
      return;
    }
    if (!quickDuration || quickDuration <= 0) {
      setQuickError(language === 'id' ? 'Durasi tugas wajib dipilih' : 'Task duration is required');
      return;
    }
    if (!quickStartHour || !quickStartHour.trim()) {
      setQuickError(language === 'id' ? 'Jam mulai wajib diisi' : 'Start hour is required');
      return;
    }

    const normalizedStart = normalizeTime24Input(quickStartHour);
    if (!normalizedStart || !isValidTime24(normalizedStart)) {
      setQuickError(
        language === 'id'
          ? 'Format jam mulai tidak valid. Gunakan format 24 jam (00:00 - 23:59).'
          : 'Invalid start hour format. Please use 24-hour format (00:00 - 23:59).'
      );
      return;
    }

    const foundCat = userCategories.find((c) => c.name === quickCategory);
    const categoryColor = foundCat?.colorHex || '#2563EB';
    const focusType = foundCat?.focusType || 'Medium';

    // Format dateDisplay from quickDate input (defaults to Today for "Quick Add Task to Today")
    let formattedDate = formatCurrentDate(new Date(), language);
    if (quickDate) {
      try {
        const d = new Date(`${quickDate}T00:00:00`);
        if (!isNaN(d.getTime())) {
          formattedDate = formatCurrentDate(d, language);
        }
      } catch (err) {
        console.warn('[DashboardScreen] Unable to format task date:', err);
      }
    }

    // Quiet Hours check with suggested slot
    if (
      quietHourEnabled &&
      isTimeOverlappingQuietHours(
        normalizedStart,
        quickDuration,
        quietHourStart || user?.quietHourStart,
        quietHourEnd || user?.quietHourEnd,
        quietHourEnabled
      )
    ) {
      const rec = suggestOptimalScheduleSlot(
        quickDuration,
        focusType,
        quickDate || getTodayIsoDate(),
        quickNeedRest ? configuredRestMinutes : 0,
        resolveCategoryScheduleWindow(foundCat)
      );
      if (rec.found && rec.startTime) {
        setQuickSuggestedTime(rec.startTime);
        if (rec.shiftedDays > 0) setQuickDate(rec.dateISO);
        setQuickError(
          language === 'id'
            ? `Jam ${normalizedStart} berada di dalam Jam Tenang (${quietHourStart || user?.quietHourStart} - ${quietHourEnd || user?.quietHourEnd}). Saran jam optimal: ${rec.startTime}${rec.shiftedDays > 0 ? ` (${rec.dateISO})` : ''}.`
            : `Time ${normalizedStart} falls within Quiet Hours (${quietHourStart || user?.quietHourStart} - ${quietHourEnd || user?.quietHourEnd}). Suggested slot: ${rec.startTime}${rec.shiftedDays > 0 ? ` (${rec.dateISO})` : ''}.`
        );
      } else {
        setQuickSuggestedTime(null);
        setQuickError(
          language === 'id'
            ? `Jam ${normalizedStart} berada di dalam Jam Tenang (${quietHourStart || user?.quietHourStart} - ${quietHourEnd || user?.quietHourEnd}).`
            : `Time ${normalizedStart} falls within Quiet Hours (${quietHourStart || user?.quietHourStart} - ${quietHourEnd || user?.quietHourEnd}).`
        );
      }
      return;
    }

    // Schedule collision check on target date (including recurring tasks)
    const tStartMin = parseTime24ToMinutes(normalizedStart);
    if (tStartMin !== null) {
      const tEndMin = tStartMin + quickDuration;
      const targetISODate = normalizeToISODate(formattedDate);
      const targetDateObj = /^\d{4}-\d{2}-\d{2}$/.test(targetISODate)
        ? new Date(`${targetISODate}T00:00:00`)
        : new Date();
      const conflict = tasks.find((t) => {
        if (t.isBacklog || t.status === 'completed' || !t.startHourDisplay) return false;
        if (!isTaskOnDate(t.dateDisplay, targetDateObj, t)) return false;
        const exStart = parseTime24ToMinutes(t.startHourDisplay);
        if (exStart === null) return false;
        const exEnd = exStart + (t.durationMinutes || 30);
        return tStartMin < exEnd && tEndMin > exStart;
      });

      if (conflict) {
        const rec = suggestOptimalScheduleSlot(
          quickDuration,
          focusType,
          quickDate || getTodayIsoDate(),
          quickNeedRest ? configuredRestMinutes : 0,
          resolveCategoryScheduleWindow(foundCat)
        );
        if (rec.found && rec.startTime) {
          setQuickSuggestedTime(rec.startTime);
          if (rec.shiftedDays > 0) setQuickDate(rec.dateISO);
          setQuickError(
            language === 'id'
              ? `Jadwal bentrok dengan "${conflict.title}" (${conflict.startHourDisplay}). Saran slot kosong: ${rec.startTime}${rec.shiftedDays > 0 ? ` (${rec.dateISO})` : ''}.`
              : `Schedule overlaps with "${conflict.title}" (${conflict.startHourDisplay}). Suggested open slot: ${rec.startTime}${rec.shiftedDays > 0 ? ` (${rec.dateISO})` : ''}.`
          );
        } else {
          setQuickSuggestedTime(null);
          setQuickError(
            language === 'id'
              ? `Jadwal bentrok dengan "${conflict.title}" (${conflict.startHourDisplay}). Silakan pilih tanggal atau durasi lain.`
              : `Schedule overlaps with "${conflict.title}" (${conflict.startHourDisplay}). Please pick another date or duration.`
          );
        }
        return;
      }
    }

    setQuickError(null);

    const added = addTask({
      title: quickTitle.trim(),
      categoryName: quickCategory,
      categoryColor,
      durationMinutes: quickDuration,
      priority: focusType === 'High' ? 'top3' : 'normal',
      energyLevel: focusType === 'High' ? 'high' : focusType === 'Low' ? 'low' : 'medium',
      status: 'todo',
      focusType,
      dateDisplay: formattedDate,
      startHourDisplay: normalizedStart,
      needRestAfter: quickNeedRest,
      restMinutes: quickNeedRest ? configuredRestMinutes : 0,
      isRecurring: quickIsRecurring,
      recurrencePattern: quickIsRecurring ? quickRecurrencePattern : undefined,
    });

    // Only reset form fields if task was successfully added!
    if (!added) {
      return;
    }

    setQuickTitle('');
    setQuickCategory('');
    setQuickDuration(null);
    setIsQuickCustomDuration(false);
    setQuickCustomDurationInput('');
    setQuickDate('');
    setQuickStartHour('');
    setQuickNeedRest(false);
    setQuickIsRecurring(false);
    setQuickRecurrencePattern('daily');
    setQuickError(null);
    setQuickSuggestedTime(null);
  };

  return (
    <div className="space-y-6 pb-24 md:pb-12 animate-fade-in max-w-6xl mx-auto w-full">
      {/* Top Bar Header */}
      <div className="flex items-center justify-between bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-blue-600 text-white font-extrabold flex items-center justify-center text-sm shadow-sm shrink-0 overflow-hidden">
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt={user?.name || 'User'} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              getAvatarInitial(user?.name)
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {language === 'id' ? 'Halo' : 'Hi'}, {user?.name || (language === 'id' ? 'Pengguna FoCient' : 'FoCient Member')}
            </h2>
            <p className="text-xs text-slate-500">{formatCurrentDate(new Date(), language)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openNotificationPanel}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors relative"
            title={language === 'id' ? 'Notifikasi' : 'Notifications'}
          >
            <BellIcon size="sm" />
            {unreadNotificationCount > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadNotificationCount}
              </span>
            ) : shouldShowReschedule ? (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white animate-pulse" />
            ) : null}
          </button>
        </div>
      </div>

      {/* Responsive Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* Left / Primary Focus Column (8 cols on lg) */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-6 min-w-0">
          {/* Active Focus Card: Prominently displays the currently running or paused task on Dashboard */}
          {activeFocusTask && (
            <div
              className={`bg-white rounded-2xl p-4 sm:p-5 border shadow-sm space-y-3 animate-fade-in ${
                activeFocusPaused ? 'border-amber-200' : 'border-teal-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    {!activeFocusPaused && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                        activeFocusPaused ? 'bg-amber-500' : 'bg-teal-600'
                      }`}
                    />
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    {activeFocusPaused
                      ? language === 'id'
                        ? 'Fokus Sedang Dijeda'
                        : 'Focus Paused'
                      : language === 'id'
                      ? 'Tugas Sedang Berjalan'
                      : 'Currently Focusing'}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      activeFocusPaused
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-teal-50 text-teal-700 border-teal-200'
                    }`}
                  >
                    {activeFocusPaused
                      ? language === 'id'
                        ? 'Dijeda'
                        : 'Paused'
                      : language === 'id'
                      ? 'Berjalan'
                      : 'Active'}
                  </span>
                </div>
                <div className="text-sm font-extrabold tabular-nums text-slate-900">
                  <span className={activeFocusPaused ? 'text-amber-700' : 'text-teal-700'}>
                    <ActiveTaskElapsedText
                      startedAt={activeFocusTask.startedAt}
                      accumulatedSeconds={activeFocusTask.accumulatedFocusSeconds}
                      isPaused={activeFocusPaused}
                    />
                  </span>
                  <span className="text-xs font-medium text-slate-400 ml-1">
                    / {activeFocusTask.durationMinutes} {language === 'id' ? 'mnt' : 'min'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedTaskForDetail(activeFocusTask)}
                  className="text-left min-w-0 flex-1 group"
                >
                  <div className="text-base font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                    {activeFocusTask.title}
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: activeFocusTask.categoryColor }}
                      />
                      <span>{activeFocusTask.categoryName}</span>
                    </span>
                    {activeFocusTask.startHourDisplay && (
                      <>
                        <span>•</span>
                        <span className="tabular-nums font-semibold text-slate-700">
                          {activeFocusTask.startHourDisplay}
                        </span>
                      </>
                    )}
                    {activeFocusTask.linkedGroupId && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        {language === 'id'
                          ? `Rangkaian${activeFocusTask.linkedOrder ? ` #${activeFocusTask.linkedOrder}` : ''}`
                          : `Linked${activeFocusTask.linkedOrder ? ` #${activeFocusTask.linkedOrder}` : ''}`}
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {activeFocusPaused ? (
                    <>
                      <button
                        type="button"
                        onClick={() => resumeTask(activeFocusTask.id)}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-colors"
                      >
                        {language === 'id' ? 'Lanjutkan' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleTaskComplete(activeFocusTask.id)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors"
                      >
                        {language === 'id' ? 'Selesai' : 'Finish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => stopFocusSession(activeFocusTask.id)}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-colors"
                      >
                        {language === 'id' ? 'Tutup' : 'Dismiss'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => pauseTask(activeFocusTask.id)}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
                      >
                        {language === 'id' ? 'Jeda' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleTaskComplete(activeFocusTask.id)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors"
                      >
                        {language === 'id' ? 'Selesai' : 'Finish'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Card 1: Today Workload */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className="text-xs font-semibold text-slate-500">
                {language === 'id' ? 'Beban Kerja Hari Ini' : "Today's Workload"}
              </span>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang beban kerja hari ini' : "About today's workload"}
                text={
                  language === 'id'
                    ? 'Menghitung total durasi fokus tugas Jam Aktif hari ini (selesai + berjalan + terjadwal) terhadap kapasitas jam kerja Anda. Jeda istirahat ditampilkan terpisah dan tidak menggelembungkan persentase kapasitas.'
                    : 'Measures total Active Hours focus duration today (completed + in-progress + planned) against your daily work capacity. Rest breaks are tracked separately and never inflate capacity %.'
                }
              />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {workloadPercent}%
            </div>
          </div>
          <div className={`px-3 py-1 rounded-full text-xs font-bold border ${workloadBadgeColor}`}>
            {workloadStatus} ({workloadPercent}%)
          </div>
        </div>

        {/* Capacity Bar */}
        <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-500 rounded-full ${barColor}`}
            style={{ width: `${Math.min(100, workloadPercent)}%` }}
          />
        </div>

        {/* Concise Scannable Summary Line (Replaces dense multi-pill clutter per Hick's & Miller's Law) */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold text-slate-700">
              {language === 'id'
                ? `${allocatedMinutes}/${capacityMinutes} mnt Jam Aktif`
                : `${allocatedMinutes}/${capacityMinutes}m Active`}
            </span>
            {effectiveRestMinutes > 0 && (
              <>
                <span className="text-slate-300">•</span>
                <span className="font-semibold text-teal-700">
                  {language === 'id'
                    ? `Jeda ${effectiveRestMinutes} mnt`
                    : `${effectiveRestMinutes}m Rest`}
                </span>
              </>
            )}
            {outsideCategoryMinutes > 0 && (
              <>
                <span className="text-slate-300">•</span>
                <span className="font-semibold text-emerald-700">
                  {language === 'id'
                    ? `${outsideCategoryMinutes} mnt Luar Aktif`
                    : `${outsideCategoryMinutes}m Outside Active`}
                </span>
              </>
            )}
            {overtimeMinutes > 0 && (
              <>
                <span className="text-slate-300">•</span>
                <span className="font-bold text-amber-700">
                  {language === 'id' ? `Lembur +${overtimeMinutes}m` : `Overtime +${overtimeMinutes}m`}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setTimelineTab('history')}
            className="text-[11px] font-semibold text-slate-500 hover:text-blue-600 transition-colors"
            title={language === 'id' ? 'Lihat riwayat tugas selesai' : 'View completed task history'}
          >
            {language === 'id'
              ? `${completedTodayCount}/${todayTasks.length} selesai • Riwayat (${totalCompletedHistoryCount})`
              : `${completedTodayCount}/${todayTasks.length} done • History (${totalCompletedHistoryCount})`}
          </button>
        </div>

        {/* Intensity breakdown tags: single calm row (3 chips only) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap text-xs">
          <span className="shrink-0 px-2.5 py-1 rounded-lg bg-red-50 text-red-700 font-semibold border border-red-200 tabular-nums">
            {highCount} {language === 'id' ? 'Tinggi' : 'High'}
          </span>
          <span className="shrink-0 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 font-semibold border border-sky-200 tabular-nums">
            {mediumCount} {language === 'id' ? 'Sedang' : 'Medium'}
          </span>
          <span className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200 tabular-nums">
            {lowCount} {language === 'id' ? 'Rendah' : 'Low'}
          </span>
        </div>
      </div>

      {/* Card 2: Empathetic Reschedule Suggestion Alert (Shown ONLY when workload is unbalanced or overlapping) */}
      {shouldShowReschedule && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 shadow-sm space-y-3 animate-fade-in">
          <div>
            <h3 className="text-sm font-bold text-amber-900">
              {hasCollision
                ? (language === 'id' ? 'Ada Jadwal yang Bertabrakan' : 'Schedule Overlap Detected')
                : energyAnalysis.quietHoursConflictCount > 0
                ? (language === 'id' ? 'Ada Tugas Masuk ke Jam Tenang' : 'Task Overlaps Quiet Hours')
                : energyAnalysis.misplacedCategoryZoneCount > 0
                ? (language === 'id' ? 'Ada Tugas Luar Jam Aktif di Jam Kerja' : 'Outside-Active Task Inside Work Hours')
                : energyAnalysis.brokenLinkOrderCount > 0
                ? (language === 'id' ? 'Urutan Rangkaian Tugas Perlu Dirapikan' : 'Linked Task Sequence Out of Order')
                : energyAnalysis.outsideWorkHoursCount > 0
                ? (language === 'id' ? 'Ada Tugas di Luar Jam Kerja' : 'Task Outside Work Hours')
                : energyAnalysis.deferredCount > 0
                ? (language === 'id' ? 'Sebagian Tugas Disarankan ke Besok' : 'Some Tasks Should Move to Tomorrow')
                : energyAnalysis.misalignedHighFocusCount > 0 && !isOverloaded
                ? (language === 'id' ? `Jadwal Belum Selaras dengan ${activeRhythmLabel}` : `Schedule Out of Sync with ${activeRhythmLabel}`)
                : (language === 'id' ? 'Beban Hari Ini Cukup Padat' : 'Today Is Getting Full')}
            </h3>
            <p className="text-xs text-amber-800 mt-1 leading-relaxed">
              {hasCollision && overlappingTasks
                ? (language === 'id'
                    ? `Jadwal "${overlappingTasks[0].title}" (${overlappingTasks[0].startHourDisplay}) dan "${overlappingTasks[1].title}" (${overlappingTasks[1].startHourDisplay}) bertabrakan. Anda dapat menatanya otomatis sesuai ${activeRhythmLabel}.`
                    : `"${overlappingTasks[0].title}" (${overlappingTasks[0].startHourDisplay}) and "${overlappingTasks[1].title}" (${overlappingTasks[1].startHourDisplay}) overlap. Auto-align your schedule with your ${activeRhythmLabel} rhythm.`)
                : (energyAnalysis.quietHoursConflictCount > 0 || energyAnalysis.misplacedCategoryZoneCount > 0 || energyAnalysis.brokenLinkOrderCount > 0 || energyAnalysis.outsideWorkHoursCount > 0 || energyAnalysis.deferredCount > 0 || (energyAnalysis.misalignedHighFocusCount > 0 && !isOverloaded))
                ? energyAnalysis.summary
                : (language === 'id'
                    ? `Beban kerja hari ini sudah mencapai ${workloadPercent}% kapasitas Anda. Anda dapat menggeser sebagian tugas ke esok hari dengan tenang.`
                    : `Today's schedule has reached ${workloadPercent}% of your capacity. Consider shifting a few tasks to tomorrow.`)}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={dismissRescheduleLater}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
            >
              {language === 'id' ? 'Nanti Saja' : 'Maybe Later'}
            </button>
            {energyAnalysis.changedProposals.length > 0 && (
              <button
                type="button"
                onClick={() => applyAutoSchedule(energyAnalysis.proposals)}
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-all"
              >
                {language === 'id' ? 'Rapikan Otomatis' : 'Auto-Align Now'}
              </button>
            )}
            <button
              type="button"
              onClick={() => safeNavigate('plan')}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all"
            >
              {language === 'id' ? 'Lihat Jadwal' : 'View Schedule'}
            </button>
          </div>
        </div>
      )}

      {/* Card 3: Top 3 Priority Tasks */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-bold text-slate-900">
              {language === 'id' ? '3 Prioritas Utama Hari Ini' : "Today's Top 3 Focus"}
            </h3>
            <InfoTooltip
              align="left"
              label={language === 'id' ? 'Cara kerja 3 Prioritas Utama' : 'How Top 3 Focus works'}
              text={
                language === 'id'
                  ? 'Menampilkan maksimal 3 tugas paling berdampak hari ini. Diurutkan otomatis berdasarkan intensitas fokus, kategori inti, keselarasan jam puncak, dan durasi agar fokus Anda tetap tajam.'
                  : 'Highlights at most 3 highest-impact active tasks today, ranked by focus intensity, core category, peak-hour fit, and duration.'
              }
            />
          </div>

          <button
            type="button"
            onClick={() => setShowDetailedTop3(!showDetailedTop3)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            <span>{showDetailedTop3 ? (language === 'id' ? 'Ringkas' : 'Compact') : (language === 'id' ? 'Detail' : 'Detailed')}</span>
            {showDetailedTop3 ? <ChevronUpIcon size="xs" /> : <ChevronDownIcon size="xs" />}
          </button>
        </div>

        {top3Tasks.length === 0 ? (
          <div className="p-6 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
            {language === 'id' ? 'Belum ada tugas prioritas utama hari ini.' : 'No active Top 3 tasks for today.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {top3Tasks.map((t, idx) => {
              const isCompleted = t.status === 'completed';
              return (
                <div
                  key={t.id}
                  className={`p-3.5 rounded-xl border transition-all ${
                    isCompleted
                      ? 'bg-slate-50 border-slate-200 opacity-60'
                      : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTaskComplete(t.id, { occurrenceDateISO: todayIso });
                      }}
                      className={`w-5 h-5 rounded-md border flex items-center justify-center mt-0.5 transition-all ${
                        isCompleted
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 hover:border-blue-600'
                      }`}
                      aria-label="Toggle Complete"
                    >
                      {isCompleted && <CheckIcon size="xs" strokeWidth={3} />}
                    </button>

                    <div
                      className="flex-1 cursor-pointer"
                      onClick={() => setSelectedTaskForDetail(t)}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[11px] font-extrabold text-blue-600 tabular-nums">
                          #{idx + 1}
                        </span>
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: t.categoryColor }}
                        />
                        <span className="text-[11px] font-semibold text-slate-500">
                          {t.categoryName}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700">
                          {t.focusType === 'High' || t.focusType === 'Deep Focus'
                            ? (language === 'id' ? 'Tinggi' : 'High')
                            : t.focusType === 'Low' || t.focusType === 'Light'
                            ? (language === 'id' ? 'Rendah' : 'Low')
                            : (language === 'id' ? 'Sedang' : 'Medium')}
                        </span>
                        {t.linkedGroupId && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                            {language === 'id'
                              ? `Rangkaian${t.linkedOrder ? ` #${t.linkedOrder}` : ''}`
                              : `Linked${t.linkedOrder ? ` #${t.linkedOrder}` : ''}`}
                          </span>
                        )}
                        {t.status === 'inProgress' && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${
                              t.isFocusPaused || !t.startedAt
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-teal-50 text-teal-700 border-teal-200'
                            }`}
                          >
                            {t.isFocusPaused || !t.startedAt
                              ? (language === 'id' ? 'Dijeda' : 'Paused')
                              : (language === 'id' ? 'Berjalan' : 'In Progress')}
                          </span>
                        )}
                        {t.isRecurring && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                            {t.recurrencePattern === 'daily'
                              ? (language === 'id' ? 'Harian' : 'Daily')
                              : t.recurrencePattern === 'weekdays'
                              ? (language === 'id' ? 'Hari Kerja' : 'Weekdays')
                              : t.recurrencePattern === 'weekly'
                              ? (language === 'id' ? 'Mingguan' : 'Weekly')
                              : (language === 'id' ? 'Pilihan' : 'Custom')}
                          </span>
                        )}
                      </div>

                      <div
                        className={`text-sm font-bold text-slate-900 ${
                          isCompleted ? 'line-through text-slate-400' : ''
                        }`}
                      >
                        {t.title}
                      </div>

                      {showDetailedTop3 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mt-2">
                          <div className="flex items-center gap-3">
                            <span className="tabular-nums font-medium">
                              {t.startHourDisplay} ({t.durationMinutes} {language === 'id' ? 'menit' : 'min'})
                            </span>
                            {t.restMinutes > 0 && (
                              <span className="text-teal-600 font-medium">
                                +{t.restMinutes} {language === 'id' ? 'menit jeda' : 'min rest'}
                              </span>
                            )}
                          </div>
                          {!isCompleted && (() => {
                            const isRunningNow = t.status === 'inProgress' && !t.isFocusPaused && Boolean(t.startedAt);
                            const isPausedOrSaved =
                              (t.status === 'inProgress' && (t.isFocusPaused || !t.startedAt)) ||
                              Boolean(t.accumulatedFocusSeconds && t.accumulatedFocusSeconds > 0);
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isRunningNow) {
                                    toggleTaskComplete(t.id, { occurrenceDateISO: todayIso });
                                  } else if (isPausedOrSaved) {
                                    resumeTask(t.id);
                                  } else {
                                    startTask(t.id);
                                  }
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                  isRunningNow
                                    ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                                    : isPausedOrSaved
                                    ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                    : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                                }`}
                              >
                                {isRunningNow ? (
                                  <>
                                    <ActiveTaskElapsedText
                                      startedAt={t.startedAt}
                                      accumulatedSeconds={t.accumulatedFocusSeconds}
                                    />
                                    <span>•</span>
                                    <span>{language === 'id' ? 'Selesai' : 'Finish'}</span>
                                  </>
                                ) : isPausedOrSaved ? (
                                  <>
                                    <ActiveTaskElapsedText
                                      startedAt={t.startedAt}
                                      accumulatedSeconds={t.accumulatedFocusSeconds}
                                      isPaused
                                    />
                                    <span>•</span>
                                    <span>{language === 'id' ? 'Lanjutkan' : 'Resume'}</span>
                                  </>
                                ) : (
                                  <span>{language === 'id' ? 'Mulai' : 'Start'}</span>
                                )}
                              </button>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 4: Today Timeline & Completed History Switcher */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-bold text-slate-900">
              {timelineTab === 'today'
                ? (language === 'id' ? 'Linimasa Hari Ini' : "Today's Timeline")
                : (language === 'id' ? 'Riwayat Tugas Selesai' : 'Completed History')}
            </h3>
            <InfoTooltip
              align="left"
              label={language === 'id' ? 'Tentang linimasa dan riwayat' : 'About timeline and history'}
              text={
                language === 'id'
                  ? 'Pantau urutan tugas hari ini atau tinjau riwayat tugas yang sudah selesai. Klik tugas mana pun untuk melihat detail.'
                  : 'Track today’s scheduled tasks or review your completed task history. Click any item to inspect details.'
              }
            />
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px]">
              <button
                type="button"
                onClick={() => setTimelineTab('today')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                  timelineTab === 'today'
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'id' ? 'Hari Ini' : 'Today'}
              </button>
              <button
                type="button"
                onClick={() => setTimelineTab('history')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-all tabular-nums ${
                  timelineTab === 'history'
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'id' ? `Riwayat (${totalCompletedHistoryCount})` : `History (${totalCompletedHistoryCount})`}
              </button>
            </div>
            <button
              type="button"
              onClick={() => safeNavigate('tasks')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              {language === 'id' ? 'Lihat Semua' : 'View All'}
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {timelineTab === 'today' ? (
            todayTasks.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
                {language === 'id' ? 'Belum ada jadwal tugas hari ini.' : 'No scheduled tasks for today.'}
              </div>
            ) : (
              (scheduledTasks.length > 0 ? scheduledTasks : todayTasks).slice(0, 6).map((t, idx) => {
                const isDone = t.status === 'completed';
                const isRunning = t.status === 'inProgress' && !t.isFocusPaused && Boolean(t.startedAt);
                const isPausedOrSaved =
                  !isDone &&
                  ((t.status === 'inProgress' && (t.isFocusPaused || !t.startedAt)) ||
                    Boolean(t.accumulatedFocusSeconds && t.accumulatedFocusSeconds > 0));
                return (
                <React.Fragment key={t.id}>
                  <div
                    draggable={false}
                    data-immutable={isDone ? 'true' : undefined}
                    onClick={() => setSelectedTaskForDetail(t)}
                    className={`flex items-center gap-3 p-3 rounded-xl border shadow-2xs cursor-pointer transition-all ${
                      isDone
                        ? 'border-slate-200 bg-slate-50 opacity-60 resize-none'
                        : isRunning
                        ? 'border-teal-200 bg-teal-50/50 hover:border-teal-300'
                        : isPausedOrSaved
                        ? 'border-amber-200 bg-amber-50/60 hover:border-amber-300'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTaskComplete(t.id, { occurrenceDateISO: todayIso });
                      }}
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all shrink-0 ${
                        isDone
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 hover:border-blue-600'
                      }`}
                      aria-label={language === 'id' ? 'Tandai selesai' : 'Toggle Complete'}
                    >
                      {isDone && <CheckIcon size="xs" strokeWidth={3} />}
                    </button>
                    <div className="text-xs font-bold text-slate-600 w-11 tabular-nums shrink-0">
                      {t.startHourDisplay || '09:00'}
                    </div>
                    <div className="w-1 h-8 rounded-full shrink-0" style={{ backgroundColor: t.categoryColor }} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`text-xs font-bold truncate ${isDone ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                          {t.title}
                        </span>
                        {t.linkedGroupId && (
                          <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            {language === 'id'
                              ? `Rangkaian${t.linkedOrder ? ` #${t.linkedOrder}` : ''}`
                              : `Linked${t.linkedOrder ? ` #${t.linkedOrder}` : ''}`}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2">
                        <span className="truncate">{t.categoryName}</span>
                        <span>•</span>
                        <span className="tabular-nums font-semibold shrink-0">
                          {t.durationMinutes} {language === 'id' ? 'mnt' : 'min'}
                        </span>
                      </div>
                    </div>
                    {!isDone && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isRunning) {
                            toggleTaskComplete(t.id, { occurrenceDateISO: todayIso });
                          } else if (isPausedOrSaved) {
                            resumeTask(t.id);
                          } else {
                            startTask(t.id);
                          }
                        }}
                        className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                          isRunning
                            ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                            : isPausedOrSaved
                            ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-700'
                        }`}
                      >
                        {isRunning ? (
                          <>
                            <ActiveTaskElapsedText
                              startedAt={t.startedAt}
                              accumulatedSeconds={t.accumulatedFocusSeconds}
                            />
                            <span>•</span>
                            <span>{language === 'id' ? 'Selesai' : 'Finish'}</span>
                          </>
                        ) : isPausedOrSaved ? (
                          <>
                            <ActiveTaskElapsedText
                              startedAt={t.startedAt}
                              accumulatedSeconds={t.accumulatedFocusSeconds}
                              isPaused
                            />
                            <span>•</span>
                            <span>{language === 'id' ? 'Lanjutkan' : 'Resume'}</span>
                          </>
                        ) : (
                          <span>{language === 'id' ? 'Mulai' : 'Start'}</span>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Resting buffer representation */}
                  {idx < 5 && t.restMinutes > 0 && (
                    <div className="flex items-center gap-3 pl-14 text-[11px] text-teal-700 font-semibold py-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                      <span>
                        {t.restMinutes} {language === 'id' ? 'mnt jeda istirahat' : 'min rest buffer'}
                      </span>
                    </div>
                  )}
                </React.Fragment>
                );
              })
            )
          ) : recentCompletedHistory.length === 0 ? (
            <div className="p-6 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
              {language === 'id' ? 'Belum ada tugas selesai yang tercatat.' : 'No completed tasks recorded yet.'}
            </div>
          ) : (
            recentCompletedHistory.map((t) => {
              const ev = evaluateTaskExecution(t);
              const badgeLabel =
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
                    ? 'Disesuaikan'
                    : 'Adjusted'
                  : language === 'id'
                  ? 'Sesuai Rencana'
                  : 'On Plan';
              const badgeClass =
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
                  className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-slate-300 cursor-pointer transition-all"
                >
                  <div className="w-5 h-5 rounded-md bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <CheckIcon size="xs" strokeWidth={3} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-slate-700 line-through truncate">{t.title}</div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: t.categoryColor }} />
                      <span className="truncate">{t.categoryName}</span>
                      <span>•</span>
                      <span className="tabular-nums shrink-0">{t.dateDisplay || '-'}</span>
                      {t.startHourDisplay && (
                        <>
                          <span>•</span>
                          <span className="tabular-nums shrink-0">{t.startHourDisplay}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeClass}`}>
                      {badgeLabel}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                      {ev.actualDurationMinutes
                        ? `${ev.plannedDurationMinutes}m → ${ev.actualDurationMinutes}m`
                        : `${t.durationMinutes} ${language === 'id' ? 'mnt' : 'min'}`}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>

    {/* Right / Secondary Column (4-5 cols on lg) */}
    <div className="lg:col-span-5 xl:col-span-4 space-y-6 min-w-0">
        {/* Card 5: Quick Add Task */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-bold text-slate-900">
              {language === 'id' ? 'Tambah Cepat Tugas' : 'Quick Add Task'}
            </h3>
            <InfoTooltip
              align="right"
              label={language === 'id' ? 'Tentang tambah cepat tugas' : 'About quick add task'}
              text={
                language === 'id'
                  ? 'Catat tugas baru langsung ke linimasa. Kategori yang dipilih otomatis membawa intensitas fokus bawaannya untuk menentukan prioritas dan rekomendasi jam.'
                  : 'Add a task directly to your timeline. The chosen category provides its default focus intensity to guide priority and time suggestions.'
              }
            />
          </div>

          <form onSubmit={handleQuickAdd} className="space-y-3.5">
            {quickError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium space-y-2">
                <p>{quickError}</p>
                {quickSuggestedTime && (
                  <div className="pt-1.5 flex items-center justify-between border-t border-red-200/70">
                    <span className="text-[11px] font-semibold text-red-800">
                      {language === 'id'
                        ? `Gunakan jam rekomendasi (${quickSuggestedTime})?`
                        : `Use suggested time (${quickSuggestedTime})?`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickStartHour(quickSuggestedTime);
                        setQuickSuggestedTime(null);
                        setQuickError(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] transition-colors shadow-2xs"
                    >
                      {language === 'id' ? `Pakai ${quickSuggestedTime}` : `Use ${quickSuggestedTime}`}
                    </button>
                  </div>
                )}
              </div>
            )}
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => {
                setQuickTitle(e.target.value);
                if (quickError) setQuickError(null);
              }}
              placeholder={
                language === 'id' ? 'Ketik nama tugas baru di sini...' : 'Type a task name here...'
              }
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white"
            />

            {/* Category selection: horizontally scrollable pills */}
            <div>
              <span className="block text-[11px] font-semibold text-slate-500 mb-1.5">
                {language === 'id' ? 'Kategori Tugas *' : 'Category *'}
              </span>
              <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
                {userCategories.map((c) => {
                  const isSelected = quickCategory === c.name;
                  return (
                    <button
                      key={c.id || c.name}
                      type="button"
                      onClick={() => {
                        setQuickCategory(isSelected ? '' : c.name);
                        if (quickError) setQuickError(null);
                      }}
                      className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 min-w-[96px] h-9 rounded-xl text-xs font-semibold border transition-all text-center ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50 text-blue-700 font-bold shadow-xs ring-2 ring-blue-600/20'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: c.colorHex }}
                      />
                      <span className="truncate">{c.name}</span>
                    </button>
                  );
                })}
              </div>
              {quickCategory && (() => {
                const chosenCat = userCategories.find((c) => c.name === quickCategory);
                const catFocus = chosenCat?.focusType || 'Medium';
                const catWindow = resolveCategoryScheduleWindow(chosenCat);
                const focusLabel = getLocalizedFocusLabel(catFocus, language);
                const isOutside = catWindow === 'outside_active_hours';
                return (
                  <div className="flex items-center gap-1.5 overflow-x-auto pt-1 scrollbar-none no-scrollbar whitespace-nowrap text-[11px]">
                    <span className="shrink-0 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-semibold">
                      {language === 'id' ? `Intensitas ${focusLabel}` : `${focusLabel} Focus`}
                    </span>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-md font-semibold ${
                        isOutside
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {isOutside
                        ? (language === 'id' ? 'Luar Jam Aktif (Non-lembur)' : 'Outside Active (No overtime)')
                        : (language === 'id' ? `Jam Aktif ${activeWorkStart} - ${activeWorkEnd}` : `Active ${activeWorkStart} - ${activeWorkEnd}`)}
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Duration selection: horizontally scrollable pills + Custom Duration */}
            <div className="space-y-2">
              <span className="block text-[11px] font-semibold text-slate-500">
                {language === 'id' ? 'Durasi Waktu *' : 'Duration *'}
              </span>
              <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
                {durations.map((d) => {
                  const isSelected = !isQuickCustomDuration && quickDuration === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setIsQuickCustomDuration(false);
                        setQuickCustomDurationInput('');
                        setQuickDuration(isSelected ? null : d);
                        if (quickError) setQuickError(null);
                      }}
                      className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 min-w-[76px] h-9 rounded-xl text-xs font-semibold tabular-nums border transition-all text-center ${
                        isSelected
                          ? 'border-slate-900 bg-slate-900 text-white shadow-xs ring-2 ring-slate-900/20'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {d} {language === 'id' ? 'menit' : 'min'}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickCustomDuration(true);
                    if (!quickCustomDurationInput && quickDuration) {
                      setQuickCustomDurationInput(String(quickDuration));
                    }
                    if (quickError) setQuickError(null);
                  }}
                  className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 min-w-[76px] h-9 rounded-xl text-xs font-semibold border transition-all text-center ${
                    isQuickCustomDuration
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs ring-2 ring-blue-600/20'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {language === 'id' ? 'Kustom' : 'Custom'}
                </button>
              </div>
              {isQuickCustomDuration && (
                <div className="flex items-center gap-2 animate-fade-in">
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={quickCustomDurationInput}
                    onChange={(e) => {
                      setQuickCustomDurationInput(e.target.value);
                      const parsed = parseInt(e.target.value, 10);
                      if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 720) {
                        setQuickDuration(parsed);
                      } else {
                        setQuickDuration(null);
                      }
                      if (quickError) setQuickError(null);
                    }}
                    placeholder={language === 'id' ? 'Contoh: 75' : 'e.g. 75'}
                    className="w-32 h-9 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    aria-label={language === 'id' ? 'Durasi kustom dalam menit' : 'Custom duration in minutes'}
                  />
                  <span className="text-xs font-medium text-slate-500">
                    {language === 'id' ? 'menit (1 - 720)' : 'minutes (1 - 720)'}
                  </span>
                </div>
              )}
            </div>

            {/* Start Date & Start Hour (1 field per row on mobile, 2 cols on sm+) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1" htmlFor="quick-date">
                  {language === 'id' ? 'Tanggal *' : 'Date *'}
                </label>
                <DatePickerField
                  id="quick-date"
                  value={quickDate}
                  onChange={(val) => setQuickDate(val)}
                  language={language}
                  size="lg"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[11px] font-semibold text-slate-500 shrink-0" htmlFor="quick-hour">
                    {language === 'id' ? 'Jam Mulai *' : 'Start Hour *'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const catObj = userCategories.find((c) => c.name === quickCategory);
                      const parsedCustom = isQuickCustomDuration ? parseInt(quickCustomDurationInput, 10) : NaN;
                      const effectiveDur =
                        isQuickCustomDuration && !Number.isNaN(parsedCustom) && parsedCustom >= 1 && parsedCustom <= 720
                          ? parsedCustom
                          : quickDuration || 30;
                      const rec = suggestOptimalScheduleSlot(
                        effectiveDur,
                        catObj?.focusType || 'Medium',
                        quickDate || getTodayIsoDate(),
                        quickNeedRest ? configuredRestMinutes : 0,
                        resolveCategoryScheduleWindow(catObj)
                      );
                      if (!rec.found || !rec.startTime) {
                        setQuickError(
                          language === 'id'
                            ? 'Tidak ada slot bebas di luar Jam Tenang dan jadwal yang ada. Coba durasi lebih singkat atau tanggal lain.'
                            : 'No open slot fits outside Quiet Hours and existing tasks. Try a shorter duration or another date.'
                        );
                        return;
                      }
                      if (rec.shiftedDays > 0 || !quickDate) {
                        setQuickDate(rec.dateISO);
                      }
                      setQuickStartHour(rec.startTime);
                      setQuickError(null);
                      setQuickSuggestedTime(null);
                      if (rec.shiftedDays > 0) {
                        showToast(
                          language === 'id'
                            ? `Slot hari ini penuh atau sudah lewat. Disarankan pada ${rec.dateISO} pukul ${rec.startTime}.`
                            : `No open slot left today. Suggested ${rec.dateISO} at ${rec.startTime}.`,
                          'info'
                        );
                      }
                    }}
                    className="text-[10px] font-bold text-blue-600 hover:text-blue-700 hover:underline shrink-0"
                    title={
                      language === 'id'
                        ? `Isi jam kosong sesuai zona kategori, ${activeRhythmLabel}, dan Jam Tenang`
                        : `Auto-fill open slot honoring category zone, ${activeRhythmLabel}, and Quiet Hours`
                    }
                  >
                    {language === 'id' ? 'Pilih Jam Terbaik' : 'Pick Best Time'}
                  </button>
                </div>
                <TimePicker24
                  id="quick-hour"
                  value={quickStartHour}
                  onChange={(val) => {
                    setQuickStartHour(val);
                    if (quickError) setQuickError(null);
                    if (quickSuggestedTime) setQuickSuggestedTime(null);
                  }}
                  language={language}
                  size="lg"
                />
              </div>
            </div>

            {/* Checkbox for Rest Time */}
            <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer hover:bg-slate-100/60 transition-colors">
              <div>
                <span className="text-xs font-semibold text-slate-800 block">
                  {language === 'id' ? 'Jeda Istirahat Setelah Tugas' : 'Rest Break After Task'}
                </span>
                <span className="text-[11px] text-slate-500">
                  {language === 'id'
                    ? `Menyisipkan jeda ${configuredRestMinutes} menit untuk memulihkan energi`
                    : `Adds a ${configuredRestMinutes}-min break to help you recharge`}
                </span>
              </div>
              <input
                type="checkbox"
                checked={quickNeedRest}
                onChange={(e) => setQuickNeedRest(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 w-4 h-4 cursor-pointer"
              />
            </label>

            {/* Checkbox for Recurring Task */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 transition-all">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <span className="text-xs font-semibold text-slate-800 block">
                    {language === 'id' ? 'Tugas Berulang' : 'Recurring Task'}
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    {language === 'id'
                      ? 'Diulang otomatis sesuai jadwal agar Anda tidak perlu mengisi ulang'
                      : 'Repeats automatically on schedule to save input effort'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={quickIsRecurring}
                  onChange={(e) => setQuickIsRecurring(e.target.checked)}
                  className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 w-4 h-4 cursor-pointer"
                />
              </label>

              {quickIsRecurring && (
                <div className="pt-2 border-t border-slate-200/80 animate-fade-in flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
                  {[
                    { id: 'daily', labelEn: 'Daily', labelId: 'Setiap Hari' },
                    { id: 'weekdays', labelEn: 'Weekdays', labelId: 'Hari Kerja' },
                    { id: 'weekly', labelEn: 'Weekly', labelId: 'Mingguan' },
                  ].map((pattern) => {
                    const isSelected = quickRecurrencePattern === pattern.id;
                    return (
                      <button
                        key={pattern.id}
                        type="button"
                        onClick={() => setQuickRecurrencePattern(pattern.id as RecurrencePattern)}
                        className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                          isSelected
                            ? 'border-purple-600 bg-purple-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {language === 'id' ? pattern.labelId : pattern.labelEn}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all text-center"
              >
                <span>{language === 'id' ? 'Tambah Tugas' : 'Add Task'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Card 6: Cognitive Energy & Recovery Buffer Status */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500">
                {language === 'id' ? 'Ritme Energi Harian' : 'Daily Energy Rhythm'}
              </span>
              <InfoTooltip
                align="right"
                label={language === 'id' ? 'Tentang ritme energi harian' : 'About daily energy rhythm'}
                text={
                  language === 'id'
                    ? 'Ringkasan ritme fokus, jam kerja, dan jeda istirahat Anda. Skor keselarasan mengukur kecocokan jadwal hari ini dengan jam puncak energi Anda.'
                    : 'Summary of your focus rhythm, work hours, and rest breaks. The alignment score tracks how well today’s tasks match your peak energy hours.'
                }
              />
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
              {activeRhythmLabel}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-500" />
                <span className="font-semibold">{language === 'id' ? 'Jeda Istirahat Bawaan' : 'Default Rest Break'}</span>
              </div>
              <span className="font-bold text-slate-900 tabular-nums">
                {configuredRestMinutes} {language === 'id' ? 'menit / tugas' : 'min / task'}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                <span className="font-semibold">{language === 'id' ? 'Jam Kerja' : 'Work Hours'}</span>
              </div>
              <span className="font-bold text-slate-900 tabular-nums">
                {activeWorkStart} - {activeWorkEnd}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">
                  {language === 'id' ? 'Jam Puncak Fokus' : 'Peak Focus Window'}
                </span>
                <span className="font-bold text-blue-700 tabular-nums">
                  {energyAnalysis.rhythmProfile.peakLabel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">
                  {language === 'id' ? 'Keselarasan Energi' : 'Energy Alignment'}
                </span>
                <span
                  className={`font-extrabold tabular-nums ${
                    energyAnalysis.currentAlignmentScore >= 85
                      ? 'text-emerald-700'
                      : energyAnalysis.currentAlignmentScore >= 60
                      ? 'text-blue-700'
                      : 'text-amber-700'
                  }`}
                >
                  {energyAnalysis.currentAlignmentScore}%
                </span>
              </div>
              {todayTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (energyAnalysis.changedProposals.length > 0) {
                      applyAutoSchedule(energyAnalysis.proposals);
                    } else {
                      safeNavigate('plan');
                    }
                  }}
                  className="w-full mt-1 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] text-center transition-all shadow-2xs"
                >
                  {energyAnalysis.changedProposals.length > 0
                    ? (language === 'id'
                        ? `Optimalkan ${energyAnalysis.changedProposals.length} Tugas Sesuai Ritme`
                        : `Auto-Optimize ${energyAnalysis.changedProposals.length} Task(s)`)
                    : (language === 'id'
                        ? 'Lihat Rencana Ritme Energi'
                        : 'View Energy Rhythm Plan')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  );
};
