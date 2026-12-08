'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useFocient } from '../../state/focient-store';
import { ArrowLeftIcon, ClockIcon } from '../../components/icons';
import { calculateDailyCapacityMetrics } from '../../lib/capacity-calculator';

export const Step5ReviewScreen: React.FC = () => {
  const router = useRouter();
  const {
    tasks,
    categories,
    startHour,
    endHour,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    completeOnboarding,
    setOnboardingStep,
    language,
  } = useFocient();

  const scheduledTasks = tasks.filter((t) => !t.isBacklog);
  const backlogCount = tasks.filter((t) => t.isBacklog).length;

  const metrics = calculateDailyCapacityMetrics(scheduledTasks, categories, {
    workHourStart: startHour || '09:00',
    workHourEnd: endHour || '17:00',
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
  });

  const allocatedMinutes = metrics.activeCategoryMinutes;
  const capacityMinutes = metrics.capacityMinutes;
  const percentage = metrics.effectivePercentage;
  const overtimeMinutes = metrics.overtimeMinutes;
  const outsideCategoryMinutes = metrics.outsideCategoryMinutes;

  let statusText = 'Optimal';
  let statusColor = 'text-blue-700 bg-blue-50 border-blue-200';
  let barColor = 'bg-blue-600';

  if (scheduledTasks.length === 0) {
    statusText = language === 'id' ? 'Kosong' : 'Empty';
    statusColor = 'text-slate-600 bg-slate-100 border-slate-200';
    barColor = 'bg-slate-400';
  } else if (percentage === 0 && outsideCategoryMinutes > 0) {
    statusText = language === 'id' ? 'Luar Jam Aktif' : 'Outside Active';
    statusColor = 'text-emerald-700 bg-emerald-50 border-emerald-200';
    barColor = 'bg-emerald-500';
  } else if (percentage < 50) {
    statusText = language === 'id' ? 'Ringan' : 'Light';
    statusColor = 'text-emerald-700 bg-emerald-50 border-emerald-200';
    barColor = 'bg-emerald-600';
  } else if (percentage <= 80) {
    statusText = language === 'id' ? 'Optimal' : 'Optimal';
    statusColor = 'text-blue-700 bg-blue-50 border-blue-200';
    barColor = 'bg-blue-600';
  } else if (percentage <= 95) {
    statusText = language === 'id' ? 'Mendekati Batas' : 'Near Capacity';
    statusColor = 'text-amber-700 bg-amber-50 border-amber-200';
    barColor = 'bg-amber-500';
  } else if (percentage <= 100) {
    statusText = language === 'id' ? 'Kapasitas Penuh' : 'Full Capacity';
    statusColor = 'text-amber-800 bg-amber-100 border-amber-300';
    barColor = 'bg-amber-600';
  } else {
    statusText =
      overtimeMinutes > 0
        ? language === 'id' ? 'Melebihi Kapasitas (Lembur)' : 'Over Capacity (Overtime)'
        : language === 'id' ? 'Melebihi Kapasitas' : 'Over Capacity';
    statusColor = 'text-amber-950 bg-amber-100 border-amber-400';
    barColor = 'bg-amber-700';
  }

  const formatHoursMins = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return language === 'id' ? `${m} mnt` : `${m}m`;
    if (m === 0) return language === 'id' ? `${h} jam` : `${h}h`;
    return language === 'id' ? `${h}j ${m}m` : `${h}h ${m}m`;
  };

  return (
    <div className="min-h-full flex flex-col justify-center px-4 py-8 max-w-lg mx-auto w-full animate-fade-in">
      {/* Top Header & Progress */}
      <div className="mb-6">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
          <span>{language === 'id' ? 'Langkah 5 dari 5' : 'Step 5 of 5'}</span>
          <button
            type="button"
            onClick={() => setOnboardingStep(4)}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
          >
            <ArrowLeftIcon size="xs" />
            <span>{language === 'id' ? 'Sebelumnya' : 'Back'}</span>
          </button>
        </div>
        <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
          <div className="bg-emerald-500 h-full w-full transition-all duration-300 rounded-full" />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
        <h2 className="text-2xl font-bold text-slate-900 mb-1">
          {language === 'id' ? 'Ringkasan Rencana Kerja Anda' : 'Review Your Daily Plan'}
        </h2>
        <p className="text-sm text-slate-500 mb-6">
          {language === 'id'
            ? 'Rencana harian Anda sudah siap. Periksa kapasitas jam aktif dan keseimbangan jadwal sebelum memulai.'
            : 'Your daily plan is ready. Review your active-hour capacity and schedule balance before getting started.'}
        </p>

        {/* Workload Capacity Meter Card (supports >100% overtime feedback) */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 mb-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-500">
                {language === 'id' ? 'Kapasitas Jam Aktif Hari Ini' : "Today's Active-Hour Capacity"}
              </span>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                {formatHoursMins(allocatedMinutes)}{' '}
                <span className="text-xs font-semibold text-slate-500">
                  / {formatHoursMins(capacityMinutes)}
                </span>
              </div>
            </div>

            <div className={`px-2.5 py-1 rounded-full text-xs font-bold border ${statusColor}`}>
              {statusText} ({percentage}%)
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 rounded-full ${barColor}`}
              style={{ width: `${Math.min(100, percentage)}%` }}
            />
          </div>

          {(allocatedMinutes > 0 || overtimeMinutes > 0 || outsideCategoryMinutes > 0) && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap text-[11px]">
              <span className="shrink-0 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold border border-blue-200 tabular-nums">
                {language === 'id' ? `Jam Aktif ${allocatedMinutes} mnt` : `Active ${allocatedMinutes}m`}
              </span>
              {overtimeMinutes > 0 && (
                <span className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 font-semibold border border-amber-300 tabular-nums">
                  {language === 'id' ? `Lembur +${overtimeMinutes} mnt` : `Overtime +${overtimeMinutes}m`}
                </span>
              )}
              {outsideCategoryMinutes > 0 && (
                <span className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200 tabular-nums">
                  {language === 'id' ? `Luar Jam Aktif ${outsideCategoryMinutes} mnt` : `Outside Active ${outsideCategoryMinutes}m`}
                </span>
              )}
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
            <span>
              {scheduledTasks.length} {language === 'id' ? 'Tugas Terjadwal' : 'Scheduled Tasks'}
              {backlogCount > 0 ? ` (${backlogCount} ${language === 'id' ? 'Antrean' : 'Later'})` : ''}
            </span>
            <span>
              {scheduledTasks.filter((t) => t.priority === 'top3').length}{' '}
              {language === 'id' ? 'Prioritas Utama' : 'Top Priorities'}
            </span>
          </div>
        </div>

        {/* Scheduled Tasks List Preview */}
        <div className="space-y-2 mb-6">
          <label className="block text-xs font-semibold text-slate-700">
            {language === 'id' ? 'Tugas Siap Dijalankan Hari Ini' : 'Tasks Ready for Today'}
          </label>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {tasks.slice(0, 3).map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200 text-xs"
              >
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: t.categoryColor }}
                  />
                  <span className="font-semibold text-slate-900 truncate">{t.title}</span>
                </div>
                <div className="text-slate-500 font-medium shrink-0 flex items-center gap-1.5 tabular-nums">
                  <ClockIcon size="xs" />
                  <span>{t.durationMinutes}m</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Start Plan CTA */}
        <button
          type="button"
          onClick={async () => {
            await completeOnboarding();
            router.push('/dashboard');
          }}
          className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-sm shadow-sm transition-all text-center cursor-pointer"
        >
          <span>{language === 'id' ? 'Mulai Rencana Saya' : 'Start My Plan'}</span>
        </button>
      </div>
    </div>
  );
};
