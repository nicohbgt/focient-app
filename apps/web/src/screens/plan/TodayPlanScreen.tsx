'use client';

import React, { useState, useMemo } from 'react';
import {
  useFocient,
  BacklogTaskItem,
  MobileTask,
  resolveCategoryScheduleWindow,
} from '../../state/focient-store';
import { isTaskOnDate, formatCurrentDate, normalizeToISODate, getWeekRangeBadge, getWeekDayDate, parseTime24ToMinutes } from '../../lib/date-utils';
import {
  generateEnergyAlignedSchedule,
  getLocalizedRhythmLabel,
} from '../../lib/energy-scheduler';
import { resolveTop3Tasks, selectTop3TaskIds } from '../../lib/top3-priority';
import { CheckIcon } from '../../components/icons';
import { InfoTooltip } from '../../components/primitive/InfoTooltip';

export const TodayPlanScreen: React.FC = () => {
  const {
    user,
    tasks,
    categories,
    toggleTaskComplete,
    setIsAddTaskModalOpen,
    openAddTaskModal,
    categoryBudgets,
    weeklyWorkloads,
    weekStartDay,
    rebalanceProposal,
    rescheduleOverloadedTasks,
    applyAutoSchedule,
    keepCurrentSchedule,
    backlogTasks,
    scheduleBacklogTask,
    selectedRhythm,
    selectedStyle,
    startHour,
    endHour,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    restMinutesPerTask,
    language,
  } = useFocient();

  const [selectedBacklogTask, setSelectedBacklogTask] = useState<BacklogTaskItem | null>(null);
  const [showAutoSchedulePreview, setShowAutoSchedulePreview] = useState(false);

  const formatMinutes = (mins: number) => {
    if (!mins || mins <= 0) return language === 'id' ? '0 mnt' : '0m';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return language === 'id' ? `${m} mnt` : `${m}m`;
    if (m === 0) return language === 'id' ? `${h} jam` : `${h}h`;
    return language === 'id' ? `${h}j ${m}m` : `${h}h ${m}m`;
  };

  const today = new Date();
  const rawTodayTasks = tasks.filter((t) => !t.isBacklog && isTaskOnDate(t.dateDisplay, today, t));

  const activeRhythm = user?.workingRhythm || selectedRhythm || 'Steady Pacer';
  const activeRhythmLabel = getLocalizedRhythmLabel(activeRhythm, language);
  const activeStyle = user?.schedulingStyle || selectedStyle || 'Structured';
  const activeWorkStart = user?.workHourStart || user?.startWorkTime || startHour || '09:00';
  const activeWorkEnd = user?.workHourEnd || user?.endWorkTime || endHour || '17:00';
  const activeQuietStart = quietHourStart || user?.quietHourStart || '22:00';
  const activeQuietEnd = quietHourEnd || user?.quietHourEnd || '07:00';
  const configuredRest = restMinutesPerTask || user?.restTimePerTask || 10;

  // Canonical Top-3 Priority Resolution (FoCient Algoritma 4): strictly max 3 active Top-3 tasks
  const top3Context = useMemo(
    () => ({ rhythm: activeRhythm, workHourStart: activeWorkStart, workHourEnd: activeWorkEnd }),
    [activeRhythm, activeWorkStart, activeWorkEnd]
  );
  const resolvedTop3 = useMemo(() => resolveTop3Tasks(rawTodayTasks, top3Context), [rawTodayTasks, top3Context]);
  const top3RankMap = useMemo(() => {
    const map = new Map<string, number>();
    resolvedTop3.forEach((task, index) => map.set(task.id, index + 1));
    return map;
  }, [resolvedTop3]);
  const top3TaskIds = useMemo(() => selectTop3TaskIds(rawTodayTasks, top3Context), [rawTodayTasks, top3Context]);

  const todayTasks = [...rawTodayTasks].sort((a, b) => {
    // 1. Completed tasks always settle below active tasks
    const isCompA = a.status === 'completed' ? 1 : 0;
    const isCompB = b.status === 'completed' ? 1 : 0;
    if (isCompA !== isCompB) return isCompA - isCompB;

    // 2. Resolved Top 3 Priority tasks (strictly <= 3) appear first in exact rank order (#1 -> #2 -> #3)
    const rankA = top3RankMap.get(a.id) ?? 99;
    const rankB = top3RankMap.get(b.id) ?? 99;
    if (rankA !== rankB) return rankA - rankB;

    // 3. Remaining active tasks sorted chronologically by start time
    const diff = (parseTime24ToMinutes(a.startHourDisplay) ?? 9999) - (parseTime24ToMinutes(b.startHourDisplay) ?? 9999);
    if (diff !== 0) return diff;

    return (a.title || '').localeCompare(b.title || '');
  });
  const allTasksCompleted = todayTasks.length > 0 && todayTasks.every((t) => t.status === 'completed');
  const activeTasksCount = todayTasks.filter((t) => t.status !== 'completed').length;

  const categoryWindowsMap = useMemo(() => {
    const map: Record<string, 'active_hours' | 'outside_active_hours'> = {};
    for (const c of categories) {
      map[c.name.trim().toLowerCase()] = resolveCategoryScheduleWindow(c);
    }
    return map;
  }, [categories]);

  const currentTimeMinutes = today.getHours() * 60 + today.getMinutes();

  const energyAnalysis = useMemo(
    () =>
      generateEnergyAlignedSchedule(todayTasks, {
        rhythm: activeRhythm,
        schedulingStyle: activeStyle,
        workHourStart: activeWorkStart,
        workHourEnd: activeWorkEnd,
        quietHourStart: quietHourStart || user?.quietHourStart || '',
        quietHourEnd: quietHourEnd || user?.quietHourEnd || '',
        quietHourEnabled,
        defaultRestMinutes: configuredRest,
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
      configuredRest,
      language,
      categoryWindowsMap,
      currentTimeMinutes,
    ]
  );

  const distinctCategories = useMemo(
    () => Array.from(new Set(todayTasks.map((t) => t.categoryName).filter(Boolean))),
    [todayTasks]
  );

  const totalTodayAllocatedMinutes = useMemo(
    () => todayTasks.reduce((sum, t) => sum + (t.durationMinutes || 0), 0),
    [todayTasks]
  );

  const currentWeekDays = useMemo(() => {
    return [0, 1, 2, 3, 4, 5, 6].map((i) => getWeekDayDate(i, undefined, weekStartDay));
  }, [weekStartDay]);

  const weeklyScheduledTasks = useMemo(() => {
    return tasks.filter(
      (t) => !t.isBacklog && currentWeekDays.some((dayDate) => isTaskOnDate(t.dateDisplay, dayDate, t))
    );
  }, [tasks, currentWeekDays]);

  const weeklyActiveTasks = useMemo(
    () => weeklyScheduledTasks.filter((t) => t.status !== 'completed'),
    [weeklyScheduledTasks]
  );
  const weeklyActiveMinutes = useMemo(
    () => weeklyActiveTasks.reduce((sum, t) => sum + (t.durationMinutes || 0), 0),
    [weeklyActiveTasks]
  );
  const weeklyBufferMinutes = useMemo(
    () => weeklyActiveTasks.reduce((sum, t) => sum + (t.restMinutes || 0), 0),
    [weeklyActiveTasks]
  );

  const categoryMetrics = useMemo(() => {
    return distinctCategories.map((catName) => {
      const catTasks = todayTasks.filter((t) => t.categoryName === catName);
      const catMinutes = catTasks.reduce((sum, t) => sum + (t.durationMinutes || 0), 0);
      const colorHex = catTasks[0]?.categoryColor || '#7C3AED';
      const catPct = totalTodayAllocatedMinutes > 0 ? Math.round((catMinutes / totalTodayAllocatedMinutes) * 100) : 0;
      return {
        name: catName,
        minutes: catMinutes,
        timeDisplay: formatMinutes(catMinutes),
        percentage: catPct,
        colorHex,
        count: catTasks.length,
      };
    });
  }, [todayTasks, distinctCategories, totalTodayAllocatedMinutes]);

  const handleScheduleBacklogManual = (b: BacklogTaskItem) => {
    const existingTask = tasks.find((t) => t.id === b.id);
    const targetTask: MobileTask = existingTask
      ? {
          ...existingTask,
          isBacklog: false,
          dateDisplay: '',
          startHourDisplay: '',
        }
      : {
          id: b.id,
          title: b.title,
          durationMinutes: b.durationMinutes,
          priority: 'normal',
          energyLevel: b.focusType === 'High' || b.focusType === 'Deep Focus' ? 'high' : 'medium',
          status: 'todo',
          categoryName: b.categoryName,
          categoryColor: b.categoryColor,
          restMinutes: b.restMinutes ?? 10,
          dateDisplay: '',
          startHourDisplay: '',
          focusType: b.focusType,
          needRestAfter: true,
          isBacklog: false,
        };
    openAddTaskModal(targetTask, '');
  };

  return (
    <div className="space-y-6 pb-24 md:pb-12 animate-fade-in max-w-6xl mx-auto w-full">
      {/* Top Bar */}
      <div className="flex items-center justify-between bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {language === 'id' ? 'Rencana Hari Ini' : "Today's Plan"}
          </h2>
          <p className="text-xs text-slate-500">
            {language === 'id' ? 'Optimalisasi kapasitas dan keseimbangan beban kerja harian Anda.' : 'Optimize your daily capacity and workload balance.'}
          </p>
        </div>
      </div>

      {/* Today Focus Tasks Section: 4 Data-Driven UI States */}
      {todayTasks.length === 0 ? (
        /* Empty State */
        <div className="bg-white rounded-2xl p-8 border border-slate-200 shadow-sm text-center flex flex-col items-center justify-center space-y-4">
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              {language === 'id' ? 'Mulai Hari dengan Ritme Tenang' : 'Start Your Day in a Calm Rhythm'}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              {language === 'id'
                ? 'Belum ada agenda terencana. Tambahkan aktivitas pertama Anda untuk memulai fokus.'
                : 'No scheduled agenda yet. Add your first activity to begin focusing.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddTaskModalOpen(true)}
            className="px-5 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-bold transition-all shadow-sm"
          >
            <span>{language === 'id' ? 'Buat Rencana Pertama' : 'Create First Plan'}</span>
          </button>
        </div>
      ) : allTasksCompleted ? (
        /* All-Tasks-Completed State (Zero Inbox) */
        <div className="bg-[#F0FDF4] rounded-2xl p-6 border border-[#A7F3D0] text-center flex flex-col items-center justify-center space-y-3">
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-bold text-[#065F46]">
              {language === 'id' ? 'Fokus Hari Ini Telah Tuntas' : "Today's Focus Is Complete"}
            </h3>
            <p className="text-xs text-[#047857] leading-relaxed">
              {language === 'id'
                ? 'Semua agenda terencana telah diselesaikan dengan tenang. Nikmati waktu istirahat tanpa rasa bersalah.'
                : 'All planned activities are completed calmly. Enjoy your well-deserved break without guilt.'}
            </p>
          </div>
        </div>
      ) : (
        /* Populated State */
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {language === 'id' ? 'Rencana Fokus Hari Ini' : "Today's Focus Tasks"}
              </h3>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang rencana fokus hari ini' : "About today's focus tasks"}
                text={
                  language === 'id'
                    ? 'Sistem secara otomatis memilih maksimal 3 Prioritas Utama berdasarkan intensitas fokus, kategori inti, keselarasan ritme energi, dan durasi. Tugas lainnya tetap tampil rapi di bawahnya.'
                    : 'Automatically selects at most 3 Top 3 Focus tasks based on focus intensity, core category, energy rhythm alignment, and duration.'
                }
              />
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                {activeTasksCount} {language === 'id' ? 'Aktif' : 'Active'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsAddTaskModalOpen(true)}
              className="text-xs font-bold text-[#0D9488] hover:text-[#0f766e] transition-colors"
            >
              {language === 'id' ? '+ Tambah' : '+ Add'}
            </button>
          </div>

          <div className="space-y-2.5">
            {todayTasks.map((task) => {
              const top3Rank = top3RankMap.get(task.id);
              const isTop3 = top3TaskIds.has(task.id);
              const isCompleted = task.status === 'completed';

              return (
                <div
                  key={task.id}
                  className={`p-3.5 rounded-xl transition-all duration-150 flex items-center justify-between ${
                    isTop3
                      ? 'border-2 border-[#2563EB] bg-blue-50/20 shadow-sm'
                      : 'border border-slate-200 bg-white hover:border-slate-300'
                  } ${isCompleted ? 'opacity-60' : 'opacity-100'}`}
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTaskComplete(task.id);
                      }}
                      className={`w-5 h-5 rounded-md flex items-center justify-center transition-all duration-150 border ${
                        isCompleted
                          ? 'bg-[#0D9488] border-[#0D9488] text-white'
                          : 'border-slate-300 hover:border-[#0D9488] bg-white'
                      }`}
                    >
                      {isCompleted && <CheckIcon size="xs" />}
                    </button>

                    <div className="truncate">
                      <div className="flex items-center gap-2">
                        {isTop3 && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 border border-blue-200 tabular-nums">
                            #{top3Rank} {language === 'id' ? 'Prioritas Utama' : 'Top 3 Focus'}
                          </span>
                        )}
                        <span
                          className={`text-xs font-bold truncate ${
                            isCompleted ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                        {task.startHourDisplay && (
                          <>
                            <span className="font-bold text-slate-700 tabular-nums">
                              {task.startHourDisplay}
                            </span>
                            <span>•</span>
                          </>
                        )}
                        <span className="flex items-center gap-1">
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: task.categoryColor || '#7C3AED' }}
                          />
                          <span>{task.categoryName}</span>
                        </span>
                        <span>•</span>
                        <span className="tabular-nums font-semibold">
                          {task.durationMinutes} {language === 'id' ? 'menit' : 'min'}
                        </span>
                        {task.focusType === 'Deep Focus' && (
                          <>
                            <span>•</span>
                            <span className="text-indigo-600 font-semibold">
                              {language === 'id' ? 'Fokus Mendalam' : 'Deep Focus'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 1: Category Allocation (Gambar 3 UI with Proportion Bars) */}
      {categoryMetrics.length > 0 && (
        <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold text-slate-900">
                  {language === 'id' ? 'Alokasi per Kategori' : 'Category Allocation'}
                </h3>
                <InfoTooltip
                  align="left"
                  label={language === 'id' ? 'Tentang alokasi per kategori' : 'About category allocation'}
                  text={
                    language === 'id'
                      ? 'Menunjukkan pembagian waktu kerja hari ini berdasarkan tiap kategori tugas agar keseimbangan fokus Anda mudah dipantau.'
                      : 'Shows how your planned focus time today is distributed across each task category.'
                  }
                />
              </div>
              <p className="text-xs text-slate-500">
                {language === 'id'
                  ? 'Waktu fokus berdasarkan kategori tugas'
                  : 'Focus time proportion invested in each category'}
              </p>
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
              {categoryMetrics.length} {language === 'id' ? 'Kategori' : 'Categories'}
            </span>
          </div>

          <div className="space-y-3.5">
            {categoryMetrics.map((cat) => (
              <div key={cat.name} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.colorHex }} />
                    <span className="font-bold text-slate-800 truncate">{cat.name}</span>
                    <span className="text-slate-400">({cat.count})</span>
                  </div>
                  <div className="flex items-center gap-2 tabular-nums font-semibold text-slate-700 shrink-0">
                    <span>{cat.timeDisplay}</span>
                    <span className="text-slate-300">•</span>
                    <span className="font-bold text-slate-900">{cat.percentage}%</span>
                  </div>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${cat.percentage}%`,
                      backgroundColor: cat.colorHex,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Section 2: Weekly Workload Distribution */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-bold text-slate-900">
                {language === 'id' ? 'Distribusi Beban Kerja Mingguan' : 'Weekly Workload Distribution'}
              </h3>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang distribusi beban kerja mingguan' : 'About weekly workload distribution'}
                text={
                  language === 'id'
                    ? 'Memantau persentase beban kerja selama 7 hari terhadap jam kerja harian Anda. Hari yang berwarna amber menandakan beban mulai padat.'
                    : 'Tracks your 7-day workload percentage against daily work hours. Amber bars indicate days approaching full capacity.'
                }
              />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {language === 'id' ? 'Pantauan kapasitas 7 hari' : '7-day capacity monitoring'}
            </p>
          </div>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
            {getWeekRangeBadge(weekStartDay, language)}
          </span>
        </div>

        {/* 7-Day Bar Chart */}
        <div className="grid grid-cols-7 gap-2 pt-2 pb-1 items-end h-36">
          {weeklyWorkloads.map((day) => {
            const isOverloaded = day.percentage > 80;
            const barBg = isOverloaded
              ? 'bg-amber-500'
              : day.percentage >= 70
              ? 'bg-emerald-500'
              : day.percentage >= 50
              ? 'bg-blue-600'
              : 'bg-emerald-400';

            return (
              <div key={day.dayKey} className="flex flex-col items-center gap-2 h-full justify-end">
                <span className="text-[10px] font-bold text-slate-600 tabular-nums">
                  {day.percentage}%
                </span>
                <div className="w-full max-w-[28px] bg-slate-100 rounded-t-lg h-24 flex items-end overflow-hidden">
                  <div
                    className={`w-full rounded-t-lg transition-all duration-500 ${barBg}`}
                    style={{ height: `${day.percentage}%` }}
                  />
                </div>
                <span className="text-xs font-bold text-slate-700">{day.dayKey}</span>
              </div>
            );
          })}
        </div>

        {/* Metrics Summary */}
        <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-center">
          <div className="p-2 rounded-xl bg-slate-50">
            <span className="text-[11px] text-slate-500 block">
              {language === 'id' ? 'Jam Fokus Aktif' : 'Active Hours'}
            </span>
            <span className="text-sm font-extrabold text-slate-900 tabular-nums">
              {formatMinutes(weeklyActiveMinutes)}
            </span>
          </div>
          <div className="p-2 rounded-xl bg-slate-50">
            <span className="text-[11px] text-slate-500 block">
              {language === 'id' ? 'Jeda Istirahat' : 'Rest Breaks'}
            </span>
            <span className="text-sm font-extrabold text-teal-700 tabular-nums">
              {formatMinutes(weeklyBufferMinutes)}
            </span>
          </div>
          <div className="p-2 rounded-xl bg-slate-50">
            <span className="text-[11px] text-slate-500 block">
              {language === 'id' ? 'Tugas Terjadwal' : 'Scheduled Tasks'}
            </span>
            <span className="text-sm font-extrabold text-slate-900 tabular-nums">
              {weeklyScheduledTasks.length}
            </span>
          </div>
        </div>
      </div>

      {/* Section 3: Daily Energy Rhythm Auto-Scheduler & Adaptive Rebalancer */}
      <div
        className={`p-5 sm:p-6 rounded-2xl border shadow-sm space-y-4 ${
          energyAnalysis.needsOptimization
            ? 'bg-amber-50/60 border-amber-200'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {language === 'id'
                  ? 'Penjadwalan Ritme Energi'
                  : 'Energy Rhythm Scheduling'}
              </h3>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Cara kerja penjadwalan ritme energi' : 'How energy rhythm scheduling works'}
                text={
                  language === 'id'
                    ? 'Menata urutan tugas berdasarkan Ritme Energi, Gaya Penjadwalan, Jam Kerja, dan Jam Tenang Anda. Tugas intensitas tinggi didahulukan di jam puncak; tugas ringan ditempatkan di luar jam puncak atau disarankan digeser jika melewati batas jam kerja.'
                    : 'Arranges tasks using your Energy Rhythm, Scheduling Style, Work Hours, and Quiet Hours. High-focus tasks take peak hours while overflow lighter tasks are flagged for deferral.'
                }
              />
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                {activeRhythmLabel} ({energyAnalysis.rhythmProfile.peakLabel})
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                {energyAnalysis.schedulingStyle === 'Flexible'
                  ? (language === 'id' ? 'Fleksibel' : 'Flexible')
                  : (language === 'id' ? 'Terstruktur' : 'Structured')}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {energyAnalysis.summary}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] text-slate-500 tabular-nums">
              <span>
                {language === 'id' ? 'Jam Aktif:' : 'Active Hours:'}{' '}
                <strong className="text-slate-700">{activeWorkStart} - {activeWorkEnd}</strong>
              </span>
              {(() => {
                const ws = parseTime24ToMinutes(activeWorkStart);
                const we = parseTime24ToMinutes(activeWorkEnd);
                const qs = quietHourEnabled ? parseTime24ToMinutes(activeQuietStart) : null;
                const qe = quietHourEnabled ? parseTime24ToMinutes(activeQuietEnd) : null;
                const gaps: string[] = [];
                if (ws !== null && we !== null) {
                  if (quietHourEnabled && qs !== null && qe !== null && qs > qe) {
                    if (qe < ws) gaps.push(`${activeQuietEnd} - ${activeWorkStart}`);
                    if (we < qs) gaps.push(`${activeWorkEnd} - ${activeQuietStart}`);
                  } else if (!quietHourEnabled) {
                    if (ws > 0) gaps.push(`00:00 - ${activeWorkStart}`);
                    if (we < 1440) gaps.push(`${activeWorkEnd} - 23:59`);
                  }
                }
                if (gaps.length === 0) return null;
                return (
                  <>
                    <span>•</span>
                    <span>
                      {language === 'id' ? 'Celah Luar Jam Aktif:' : 'Outside-Active Gaps:'}{' '}
                      <strong className="text-emerald-700">{gaps.join(' & ')}</strong>
                    </span>
                  </>
                );
              })()}
              <span>•</span>
              <span>
                {language === 'id' ? 'Jam Tenang:' : 'Quiet Hours:'}{' '}
                <strong className="text-slate-700">
                  {quietHourEnabled
                    ? `${activeQuietStart} - ${activeQuietEnd}`
                    : (language === 'id' ? 'Nonaktif' : 'Off')}
                </strong>
              </span>
              <span>•</span>
              <span>
                {language === 'id' ? 'Jeda Bawaan:' : 'Default Break:'}{' '}
                <strong className="text-slate-700">
                  {configuredRest} {language === 'id' ? 'menit' : 'min'}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
            <div className="text-right">
              <span className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                {language === 'id' ? 'Skor Ritme' : 'Rhythm Score'}
              </span>
              <div className="text-sm font-extrabold tabular-nums text-slate-900 flex items-center gap-1 justify-end">
                <span
                  className={
                    energyAnalysis.currentAlignmentScore >= 85
                      ? 'text-emerald-700'
                      : energyAnalysis.currentAlignmentScore >= 60
                      ? 'text-blue-700'
                      : 'text-amber-700'
                  }
                >
                  {energyAnalysis.currentAlignmentScore}%
                </span>
                {energyAnalysis.changedProposals.length > 0 &&
                  energyAnalysis.projectedAlignmentScore > energyAnalysis.currentAlignmentScore && (
                    <>
                      <span className="text-slate-400">→</span>
                      <span className="text-emerald-700">{energyAnalysis.projectedAlignmentScore}%</span>
                    </>
                  )}
              </div>
            </div>
          </div>
        </div>

        {/* Preview of Auto-Generated Energy-Aligned Schedule Shifts */}
        {todayTasks.length > 0 && energyAnalysis.changedProposals.length > 0 && (
          <div className="space-y-2.5">
            {(showAutoSchedulePreview
              ? energyAnalysis.changedProposals
              : energyAnalysis.changedProposals.slice(0, 3)
            ).map((prop) => (
              <div
                key={prop.taskId}
                className="p-3.5 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: prop.categoryColor }}
                    />
                    <span className="font-bold text-slate-900 truncate">{prop.title}</span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                      {prop.focusType === 'High' || prop.focusType === 'Deep Focus'
                        ? (language === 'id' ? 'Tinggi' : 'High')
                        : prop.focusType === 'Low' || prop.focusType === 'Light'
                        ? (language === 'id' ? 'Rendah' : 'Low')
                        : (language === 'id' ? 'Sedang' : 'Medium')}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                        prop.categoryWindow === 'outside_active_hours'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {prop.categoryWindow === 'outside_active_hours'
                        ? (language === 'id' ? 'Di Luar Jam Aktif' : 'Outside Active Hours')
                        : (language === 'id' ? 'Jam Aktif' : 'Active Hours')}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                        prop.priorityAction === 'prioritized'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : prop.priorityAction === 'deferred'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {prop.priorityAction === 'prioritized'
                        ? (language === 'id' ? 'Didahulukan' : 'Prioritized')
                        : prop.priorityAction === 'deferred'
                        ? prop.proposedDateOffsetDays === 1
                          ? (language === 'id' ? 'Digeser ke Besok' : 'Moved to Tomorrow')
                          : (language === 'id' ? 'Disarankan Digeser' : 'Move for Later')
                        : (language === 'id' ? 'Diseimbangkan' : 'Balanced')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">{prop.reason}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0 tabular-nums self-start sm:self-center">
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 line-through font-medium">
                    {prop.previousStart}
                  </span>
                  <span className="text-slate-400 font-bold">→</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md border font-bold ${
                      prop.proposedDateOffsetDays === 1
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {prop.proposedDateOffsetDays === 1
                      ? `${language === 'id' ? 'Besok' : 'Tomorrow'} • ${prop.proposedStart} - ${prop.proposedEnd}`
                      : `${prop.proposedStart} - ${prop.proposedEnd}`}
                  </span>
                </div>
              </div>
            ))}

            {energyAnalysis.changedProposals.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAutoSchedulePreview((v) => !v)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                {showAutoSchedulePreview
                  ? (language === 'id' ? 'Sembunyikan sebagian' : 'Show fewer')
                  : (language === 'id'
                      ? `Lihat ${energyAnalysis.changedProposals.length - 3} penyesuaian lainnya`
                      : `View ${energyAnalysis.changedProposals.length - 3} more adjustment(s)`)}
              </button>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200/70">
              {rebalanceProposal && (
                <button
                  type="button"
                  onClick={keepCurrentSchedule}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  {language === 'id' ? 'Pertahankan Jadwal' : 'Keep Current Schedule'}
                </button>
              )}
              <button
                type="button"
                onClick={() => applyAutoSchedule(energyAnalysis.proposals)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all"
              >
                {language === 'id'
                  ? `Terapkan Saran Jadwal (${energyAnalysis.changedProposals.length} Tugas)`
                  : `Apply Suggested Schedule (${energyAnalysis.changedProposals.length} Tasks)`}
              </button>
            </div>
          </div>
        )}

        {/* Fallback Weekly Cross-Day Rebalance Card when overloaded across days */}
        {rebalanceProposal && energyAnalysis.changedProposals.length === 0 && (
          <div className="space-y-3 pt-2 border-t border-amber-200/70">
            <div className="p-3.5 rounded-xl bg-white border border-amber-200 space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: rebalanceProposal.categoryColor }}
                />
                <span className="font-bold text-slate-900">{rebalanceProposal.title}</span>
              </div>
              <div className="text-[11px] text-slate-500 flex items-center gap-2">
                <span className="line-through text-slate-400">{rebalanceProposal.previousSchedule}</span>
                <span>→</span>
                <span className="font-bold text-emerald-700">{rebalanceProposal.newSchedule}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={keepCurrentSchedule}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
              >
                {language === 'id' ? 'Pertahankan Jadwal' : 'Keep Current Schedule'}
              </button>
              <button
                type="button"
                onClick={rescheduleOverloadedTasks}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all"
              >
                {language === 'id' ? 'Seimbangkan Jadwal' : 'Rebalance Schedule'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Section 4: Backlog Scheduler Card */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-bold text-slate-900">
              {language === 'id' ? 'Antrean Tugas' : 'Later List'} ({backlogTasks.length})
            </h3>
            <InfoTooltip
              align="left"
              label={language === 'id' ? 'Tentang antrean tugas' : 'About later list'}
              text={
                language === 'id'
                  ? 'Menyimpan tugas yang belum memiliki jadwal tetap. Klik Pilih Jam Terbaik agar FoCient memilihkan waktu sesuai ritme energi Anda, atau Jadwalkan untuk menentukan waktu sendiri.'
                  : 'Keeps tasks without a fixed time yet. Click Pick Best Time so FoCient can place them in your best rhythm slot, or Set Time to choose manually.'
              }
            />
          </div>
          <span className="text-xs text-slate-400">
            {language === 'id' ? 'Belum dijadwalkan' : 'Not yet scheduled'}
          </span>
        </div>

        {backlogTasks.length === 0 ? (
          <div className="p-6 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
            {language === 'id' ? 'Belum ada tugas di antrean.' : 'No unscheduled tasks yet.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {backlogTasks.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 hover:border-slate-300 transition-all bg-white"
              >
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: b.categoryColor }}
                  />
                  <div className="truncate">
                    <div className="text-xs font-bold text-slate-900 truncate">{b.title}</div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-2">
                      <span>{b.categoryName}</span>
                      <span>•</span>
                      <span className="tabular-nums font-semibold">
                        {b.durationMinutes} {language === 'id' ? 'menit' : 'min'}
                      </span>
                      <span>•</span>
                      <span className="text-indigo-600 font-medium">
                        {b.focusType === 'High' || b.focusType === 'Deep Focus'
                          ? (language === 'id' ? 'Tinggi' : 'High')
                          : b.focusType === 'Low' || b.focusType === 'Light'
                          ? (language === 'id' ? 'Rendah' : 'Low')
                          : (language === 'id' ? 'Sedang' : 'Medium')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => scheduleBacklogTask(b.id, 'Today')}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold text-xs transition-colors"
                    title={
                      language === 'id'
                        ? `Jadwalkan otomatis ke slot optimal ${activeRhythmLabel}`
                        : `Auto-schedule into your optimal ${activeRhythmLabel} slot`
                    }
                  >
                    {language === 'id' ? 'Pilih Jam Terbaik' : 'Pick Best Time'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleScheduleBacklogManual(b)}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-xs transition-colors"
                  >
                    {language === 'id' ? 'Jadwalkan' : 'Set Time'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
