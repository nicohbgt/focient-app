'use client';

import React, { useState, useMemo } from 'react';
import { useFocient, MobileTask } from '../../state/focient-store';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  CheckIcon,
  ClockIcon,
  RepeatIcon,
} from '../../components/icons';
import {
  getCurrentMonthYear,
  getDaysInMonth,
  getFirstDayOfWeek,
  formatCurrentDate,
  formatDateToLocalISO,
  isTaskCompletedOnDate,
  isTaskOnDate,
  projectTaskForDate,
} from '../../lib/date-utils';
import {
  buildTaskListDayGuidance,
  evaluateTaskExecution,
} from '../../lib/execution-analytics';
import { ActiveTaskElapsedText } from '../../components/organism/ActiveFocusBar';

export const TaskListScreen: React.FC = () => {
  const {
    user,
    tasks,
    categories,
    selectedCalendarDay,
    setSelectedCalendarDay,
    selectedDateTitle,
    setSelectedTaskForDetail,
    startTask,
    resumeTask,
    toggleTaskComplete,
    openAddTaskModal,
    safeNavigate,
    startHour,
    endHour,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    language,
    weekStartDay,
  } = useFocient();

  const [viewDate, setViewDate] = useState(() => new Date());
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const currentMonth = getCurrentMonthYear(viewDate, language);
  const daysInMonth = getDaysInMonth(year, month);
  const startDayOfWeek = getFirstDayOfWeek(year, month);
  const emptyOffset =
    weekStartDay === 'sunday' ? startDayOfWeek : startDayOfWeek === 0 ? 6 : startDayOfWeek - 1;

  const prevMonth = () => setViewDate(new Date(year, month - 1, 1));
  const nextMonth = () => setViewDate(new Date(year, month + 1, 1));

  const weekdays =
    weekStartDay === 'sunday'
      ? language === 'id'
        ? ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
        : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : language === 'id'
      ? ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  // Current selected full date for the active month view
  const validSelectedDay = Math.min(Math.max(1, selectedCalendarDay), daysInMonth);
  const selectedDate = new Date(year, month, validSelectedDay);
  const selectedDateIso = formatDateToLocalISO(selectedDate);
  const activeSelectedDateTitle = formatCurrentDate(selectedDate, language);

  // Filter tasks for the selected day dynamically using exact date matching and independent per-date recurrence projection
  const uniqueTasks = Array.from(new Map(tasks.map((task) => [task.id, task])).values());
  const dayTasks = uniqueTasks
    .filter((t) => {
      if (t.isBacklog) return false;
      return isTaskOnDate(t.dateDisplay, selectedDate, t);
    })
    .map((t) => projectTaskForDate(t, selectedDate))
    .sort((a, b) => {
      const parseMinutes = (timeStr?: string) => {
        if (!timeStr) return 9999;
        const clean = timeStr.trim().toUpperCase();
        const isPm = clean.includes('PM');
        const isAm = clean.includes('AM');
        const parts = clean.replace(/AM|PM/g, '').trim().split(':');
        let h = parseInt(parts[0], 10);
        const m = parseInt(parts[1] || '0', 10);
        if (isNaN(h)) return 9999;
        if (isPm && h < 12) h += 12;
        if (isAm && h === 12) h = 0;
        return h * 60 + (isNaN(m) ? 0 : m);
      };
      const diff = parseMinutes(a.startHourDisplay) - parseMinutes(b.startHourDisplay);
      if (diff !== 0) return diff;
      return (a.title || '').localeCompare(b.title || '');
    });

  const dayGuidance = useMemo(
    () =>
      buildTaskListDayGuidance(dayTasks, selectedDate, categories, {
        workHourStart: user?.workHourStart || user?.startWorkTime || startHour,
        workHourEnd: user?.workHourEnd || user?.endWorkTime || endHour,
        quietHourStart: quietHourStart || user?.quietHourStart,
        quietHourEnd: quietHourEnd || user?.quietHourEnd,
        quietHourEnabled,
        language,
      }),
    [
      dayTasks,
      selectedDate,
      categories,
      user?.workHourStart,
      user?.startWorkTime,
      user?.workHourEnd,
      user?.endWorkTime,
      user?.quietHourStart,
      user?.quietHourEnd,
      startHour,
      endHour,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      language,
    ]
  );

  const handleGuidanceCta = () => {
    if (dayGuidance.ctaAction === 'start_task' && dayGuidance.targetTaskId) {
      startTask(dayGuidance.targetTaskId);
      return;
    }
    if (dayGuidance.ctaAction === 'continue_task' && dayGuidance.targetTaskId) {
      const target = dayTasks.find((t) => t.id === dayGuidance.targetTaskId);
      if (target) setSelectedTaskForDetail(target);
      return;
    }
    if (dayGuidance.ctaAction === 'open_plan') {
      safeNavigate('plan');
      return;
    }
    if (dayGuidance.ctaAction === 'open_insights') {
      safeNavigate('insights');
      return;
    }
    openAddTaskModal(undefined, selectedDateIso);
  };

  const guidanceBadgeClass =
    dayGuidance.statusTone === 'emerald'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : dayGuidance.statusTone === 'blue'
      ? 'bg-blue-50 text-blue-700 border-blue-200'
      : dayGuidance.statusTone === 'amber'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <div className="space-y-6 pb-24 md:pb-12 animate-fade-in max-w-6xl mx-auto w-full">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-slate-900 truncate">
            {language === 'id' ? 'Daftar Tugas' : 'Task List'}
          </h2>
          <p className="text-xs text-slate-500 truncate">{activeSelectedDateTitle}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(validSelectedDay).padStart(2, '0')}`;
            openAddTaskModal(undefined, dStr);
          }}
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-all"
        >
          <PlusIcon size="xs" />
          <span>{language === 'id' ? 'Tambah Tugas' : 'Add Task'}</span>
        </button>
      </div>

      {/* Responsive Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* Left Column: Calendar Grid & Schedule Legend (5 cols on lg) */}
        <div className="lg:col-span-5 space-y-6 min-w-0">
          {/* Month Navigator & Calendar Grid */}
          <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 shadow-sm space-y-4">
        {/* Month Navigator Header */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={prevMonth}
            className="shrink-0 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            title={language === 'id' ? 'Bulan sebelumnya' : 'Previous month'}
          >
            <ChevronLeftIcon size="sm" />
          </button>
          <h3 className="min-w-0 truncate text-base sm:text-lg font-extrabold text-slate-900 tabular-nums">{currentMonth}</h3>
          <button
            type="button"
            onClick={nextMonth}
            className="shrink-0 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            title={language === 'id' ? 'Bulan berikutnya' : 'Next month'}
          >
            <ChevronRightIcon size="sm" />
          </button>
        </div>

        {/* Weekday Labels */}
        <div className="grid grid-cols-7 gap-1.5 text-center text-xs sm:text-sm font-bold text-slate-400 py-1.5">
          {weekdays.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>

        {/* Calendar Day Cells - Spacious Large Design */}
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {/* Empty prefix cells before 1st of month */}
          {Array.from({ length: emptyOffset }).map((_, i) => (
            <div key={`empty-${i}`} className="min-h-[48px] sm:min-h-[54px]" />
          ))}

          {/* Month Days 1..daysInMonth */}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const dayNum = i + 1;
            const isSelected = validSelectedDay === dayNum;
            const cellDate = new Date(year, month, dayNum);
            const hasTasks = tasks.some(
              (t) =>
                !t.isBacklog &&
                isTaskOnDate(t.dateDisplay, cellDate, t) &&
                !isTaskCompletedOnDate(t, cellDate)
            );

            return (
              <button
                key={dayNum}
                type="button"
                onClick={() => setSelectedCalendarDay(dayNum)}
                className={`min-h-[48px] sm:min-h-[54px] rounded-2xl font-bold text-sm sm:text-base flex flex-col items-center justify-center relative transition-all ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-600/20'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="tabular-nums">{dayNum}</span>
                {hasTasks && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1 ${
                      isSelected ? 'bg-white' : 'bg-blue-600'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Summary Card in Left Column */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3 text-xs">
        <h4 className="font-bold text-slate-900 text-sm">
          {language === 'id' ? 'Keterangan Jadwal' : 'Schedule Legend'}
        </h4>
        <div className="space-y-2 text-slate-600">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
            <span>{language === 'id' ? 'Hari dengan tugas aktif terencana' : 'Days with active planned tasks'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-teal-500 shrink-0" />
            <span>{language === 'id' ? 'Jeda istirahat otomatis antar tugas' : 'Automatic rest breaks between tasks'}</span>
          </div>
        </div>
      </div>
    </div>

    {/* Right Column: Day Interpretation & Guidance + Selected Day Schedule (7 cols on lg) */}
    <div className="lg:col-span-7 space-y-6 min-w-0">
      {/* Task Interpretation & Next-Step Guidance Card */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3.5">
        <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900">
              {language === 'id' ? 'Interpretasi Tugas & Langkah Berikutnya' : 'Day Overview & Next Step'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              {dayGuidance.interpretationText}
            </p>
          </div>
          <span className={`text-xs font-bold px-2.5 py-1 rounded-full border tabular-nums shrink-0 whitespace-nowrap ${guidanceBadgeClass}`}>
            {dayGuidance.capacity.effectivePercentage}% • {dayGuidance.statusLabel}
          </span>
        </div>

        {/* Scannable Horizontal Day Stats Strip */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap text-[11px] tabular-nums">
          <span className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200">
            {language === 'id'
              ? `${dayGuidance.completedCount}/${dayTasks.length} Selesai`
              : `${dayGuidance.completedCount}/${dayTasks.length} Done`}
          </span>
          <span className="shrink-0 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold border border-blue-200">
            {language === 'id'
              ? `${dayGuidance.capacity.activeCategoryMinutes}/${dayGuidance.capacity.capacityMinutes} mnt Jam Aktif`
              : `${dayGuidance.capacity.activeCategoryMinutes}/${dayGuidance.capacity.capacityMinutes}m Active`}
          </span>
          {dayGuidance.capacity.effectiveRestMinutes > 0 && (
            <span className="shrink-0 px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 font-semibold border border-teal-200">
              {language === 'id'
                ? `Jeda ${dayGuidance.capacity.effectiveRestMinutes} mnt`
                : `${dayGuidance.capacity.effectiveRestMinutes}m Rest`}
            </span>
          )}
          {dayGuidance.linkedGroupCount > 0 && (
            <span className="shrink-0 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200">
              {language === 'id'
                ? `${dayGuidance.linkedGroupCount} Rangkaian Berkaitan`
                : `${dayGuidance.linkedGroupCount} Linked Group`}
            </span>
          )}
        </div>

        {/* Actionable Next Step Box */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-blue-600">
              {language === 'id' ? 'Petunjuk Kegiatan Berikutnya' : 'Recommended Next Action'}
            </span>
            <p className="text-xs font-bold text-slate-900 leading-snug">
              {dayGuidance.nextStepTitle}
            </p>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {dayGuidance.nextStepDetail}
            </p>
          </div>
          <button
            type="button"
            onClick={handleGuidanceCta}
            className="shrink-0 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-all text-center"
          >
            {dayGuidance.ctaLabel}
          </button>
        </div>
      </div>

      {/* Selected Day Schedule Section */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">
            {activeSelectedDateTitle}
          </h3>
          <span className="shrink-0 whitespace-nowrap tabular-nums inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
            <span>{dayTasks.length}</span>
            <span>{language === 'id' ? 'Tugas' : 'Tasks'}</span>
          </span>
        </div>

        {dayTasks.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl space-y-2">
            <p>
              {language === 'id'
                ? 'Tidak ada tugas yang dijadwalkan pada hari ini.'
                : 'No tasks scheduled for this day.'}
            </p>
            <button
              type="button"
              onClick={() => {
                const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(validSelectedDay).padStart(2, '0')}`;
                openAddTaskModal(undefined, dStr);
              }}
              className="font-bold text-blue-600 hover:underline"
            >
              + {language === 'id' ? 'Tambahkan tugas sekarang' : 'Add a task now'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {dayTasks.map((t, idx) => {
              const isCompleted = t.status === 'completed';
              const isInProgress = t.status === 'inProgress';
              const isRunning = isInProgress && !t.isFocusPaused && Boolean(t.startedAt);
              const isPausedOrSaved =
                !isCompleted &&
                ((isInProgress && (t.isFocusPaused || !t.startedAt)) ||
                  Boolean(t.accumulatedFocusSeconds && t.accumulatedFocusSeconds > 0));
              const ev = isCompleted ? evaluateTaskExecution(t) : null;
              return (
                <React.Fragment key={t.id}>
                  <div
                    draggable={false}
                    data-immutable={isCompleted ? 'true' : undefined}
                    className={`p-3.5 rounded-xl border transition-all ${
                      isCompleted
                        ? 'bg-slate-50 border-slate-200 opacity-65 resize-none'
                        : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTaskComplete(t.id, { occurrenceDateISO: selectedDateIso });
                        }}
                        className={`w-5 h-5 rounded-md border flex items-center justify-center mt-0.5 transition-all shrink-0 ${
                          isCompleted
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 hover:border-blue-600'
                        }`}
                        aria-label="Toggle Complete"
                      >
                        {isCompleted && <CheckIcon size="xs" strokeWidth={3} />}
                      </button>

                      <div
                        className="flex-1 cursor-pointer overflow-hidden"
                        onClick={() => {
                          const selectedDayISO = `${year}-${String(month + 1).padStart(2, '0')}-${String(validSelectedDay).padStart(2, '0')}`;
                          setSelectedTaskForDetail(t, selectedDayISO);
                        }}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: t.categoryColor }}
                          />
                          <span className="text-[11px] font-semibold text-slate-500">
                            {t.categoryName}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            t.focusType === 'High' || t.focusType === 'Deep Focus'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : t.focusType === 'Medium'
                              ? 'bg-sky-50 text-sky-700 border border-sky-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}>
                            {t.focusType === 'Deep Focus'
                              ? (language === 'id' ? 'Tinggi' : 'High')
                              : t.focusType === 'High'
                              ? (language === 'id' ? 'Tinggi' : 'High')
                              : t.focusType === 'Medium'
                              ? (language === 'id' ? 'Sedang' : 'Medium')
                              : (language === 'id' ? 'Rendah' : 'Low')}
                          </span>
                          {t.linkedGroupId && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {language === 'id'
                                ? `Rangkaian${t.linkedOrder ? ` #${t.linkedOrder}` : ''}`
                                : `Linked${t.linkedOrder ? ` #${t.linkedOrder}` : ''}`}
                            </span>
                          )}
                          {isInProgress && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${
                                isRunning
                                  ? 'bg-teal-50 text-teal-700 border-teal-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {isRunning
                                ? (language === 'id' ? 'Berjalan' : 'In Progress')
                                : (language === 'id' ? 'Dijeda' : 'Paused')}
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
                          className={`text-sm font-bold text-slate-900 truncate ${
                            isCompleted ? 'line-through text-slate-400' : ''
                          }`}
                        >
                          {t.title}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs text-slate-500 mt-2">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                            <span className="shrink-0 whitespace-nowrap flex items-center gap-1 font-semibold text-slate-700 tabular-nums">
                              <ClockIcon size="xs" />
                              {t.startHourDisplay} ({t.durationMinutes} {language === 'id' ? 'menit' : 'min'})
                            </span>
                            {t.restMinutes > 0 && (
                              <span className="shrink-0 whitespace-nowrap text-teal-600 font-medium tabular-nums">
                                +{t.restMinutes} {language === 'id' ? 'menit jeda' : 'min rest'}
                              </span>
                            )}
                          </div>
                          {!isCompleted ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isRunning) {
                                  toggleTaskComplete(t.id, { occurrenceDateISO: selectedDateIso });
                                } else if (isPausedOrSaved) {
                                  resumeTask(t.id);
                                } else {
                                  startTask(t.id);
                                }
                              }}
                              className={`shrink-0 whitespace-nowrap tabular-nums inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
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
                          ) : ev ? (
                            <span
                              className={`shrink-0 whitespace-nowrap tabular-nums text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                ev.outcome === 'early'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : ev.outcome === 'late'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-teal-50 text-teal-700 border-teal-200'
                              }`}
                            >
                              {ev.outcome === 'early'
                                ? language === 'id'
                                  ? `Lebih Cepat -${ev.savedMinutes}m`
                                  : `Early -${ev.savedMinutes}m`
                                : ev.outcome === 'late'
                                ? language === 'id'
                                  ? `Waktu Ekstra +${ev.delayMinutes}m`
                                  : `Extra +${ev.delayMinutes}m`
                                : ev.onPlan
                                ? language === 'id'
                                  ? 'Sesuai Rencana'
                                  : 'On Plan'
                                : language === 'id'
                                ? 'Tepat Waktu'
                                : 'On Time'}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Rest Interval Indicator */}
                  {idx < dayTasks.length - 1 && t.restMinutes > 0 && (
                    <div className="flex items-center gap-2.5 pl-8 text-[11px] text-teal-700 font-semibold py-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0" />
                      <span>
                        {language === 'id'
                          ? `Jeda istirahat ${t.restMinutes} menit setelah ${t.title}`
                          : `${t.restMinutes}-min rest break after ${t.title}`}
                      </span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>
    </div>
  </div>
</div>
  );
};
