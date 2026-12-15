'use client';

import React, { useState, useMemo } from 'react';
import { useFocient, RebalanceTaskProposal, MobileTask } from '../../state/focient-store';
import {
  ClockIcon,
  CheckIcon,
} from '../../components/icons';
import { InfoTooltip } from '../../components/primitive/InfoTooltip';
import { parseTime24ToMinutes } from '../../lib/date-utils';

export const ReschedulingScreen: React.FC = () => {
  const {
    language,
    tasks,
    updateTask,
    suggestOptimalTaskSlot,
    rebalanceProposal,
    rescheduleOverloadedTasks,
    rescheduleAlertResolved,
    rescheduleAlertDismissed,
    resolveRescheduleNow,
    dismissRescheduleLater,
  } = useFocient();

  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);

  // Dynamic calculation of ripple shifts from REAL user tasks (Zero dummy data; strictly excludes COMPLETED tasks)
  const realProposals = useMemo(() => {
    const list: RebalanceTaskProposal[] = [];
    if (rebalanceProposal && !rescheduleAlertResolved) {
      const proposalTask = tasks.find((t) => t.id === rebalanceProposal.id);
      if (!proposalTask || proposalTask.status !== 'completed') {
        list.push(rebalanceProposal);
      }
    }

    // Inspect non-completed, scheduled tasks with a valid start time
    const activeTasks = tasks.filter(
      (t) => !t.isBacklog && t.status !== 'completed' && t.startHourDisplay && t.startHourDisplay.includes(':')
    );

    const parsed = activeTasks
      .map((t) => {
        const parts = t.startHourDisplay.split(':');
        const startMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
        const duration = t.durationMinutes || 25;
        const rest = t.restMinutes ?? 10;
        return {
          ...t,
          startMin,
          endMin: startMin + duration,
          neededBuffer: rest,
          duration,
        };
      })
      .sort((a, b) => a.startMin - b.startMin);

    for (let i = 0; i < parsed.length - 1; i++) {
      const cur = parsed[i];
      const next = parsed[i + 1];
      const earliestNextStart = cur.endMin + cur.neededBuffer;

      // If next task collides with current task or its restorative rest buffer:
      if (next.startMin < earliestNextStart) {
        const recommendedStart = suggestOptimalTaskSlot(
          next.duration,
          next.focusType,
          next.dateDisplay,
          next.neededBuffer,
          undefined,
          next.id
        );
        const recMin = parseTime24ToMinutes(recommendedStart);
        const shiftStartMin =
          recMin !== null && recMin >= earliestNextStart
            ? recMin
            : Math.min(Math.max(0, 23 * 60 + 55 - next.duration), earliestNextStart);
        const shiftEndMin = Math.min(23 * 60 + 59, shiftStartMin + next.duration);

        const formatHour = (mins: number) => {
          const clamped = Math.max(0, Math.min(23 * 60 + 59, mins));
          const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
          const mm = String(clamped % 60).padStart(2, '0');
          return `${hh}:${mm}`;
        };

        const prevSched = `${formatHour(next.startMin)} - ${formatHour(next.endMin)}`;
        const newSched = `${formatHour(shiftStartMin)} - ${formatHour(shiftEndMin)}`;

        if (!list.some((p) => p.id === next.id || p.title === next.title)) {
          list.push({
            id: next.id,
            title: next.title,
            previousSchedule: prevSched,
            newSchedule: newSched,
            taskDurationMinutes: next.duration,
            restDurationMinutes: next.neededBuffer,
            categoryName: next.categoryName,
            categoryColor: next.categoryColor,
          });
        }
      }
    }

    return list;
  }, [tasks, rebalanceProposal, rescheduleAlertResolved, suggestOptimalTaskSlot]);

  const hasOverlap = realProposals.length > 0 && !rescheduleAlertResolved;

  const handleApplyReschedule = () => {
    if (realProposals.length > 0) {
      realProposals.forEach((prop) => {
        const target = tasks.find(
          (t) => (t.id === prop.id || t.title === prop.title) && t.status !== 'completed'
        );
        if (target) {
          const startPart = prop.newSchedule.split('-')[0].trim();
          updateTask({
            ...target,
            startHourDisplay: startPart,
          });
        }
      });
    }
    resolveRescheduleNow();
    rescheduleOverloadedTasks();
  };

  return (
    <div className="space-y-6 pb-24 md:pb-12 animate-fade-in max-w-6xl mx-auto w-full">
      {/* Header Banner - Design Token Card */}
      <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
        <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
          {language === 'id' ? 'Penyesuaian Jadwal Bebas Rasa Bersalah' : 'Guilt-Free Schedule Adjustments'}
        </div>
        <div className="flex items-center gap-1.5">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            {language === 'id' ? 'Penyelarasan Jadwal & Istirahat' : 'Schedule & Rest Rebalancing'}
          </h2>
          <InfoTooltip
            align="left"
            label={language === 'id' ? 'Cara kerja penyelarasan jadwal' : 'How schedule rebalancing works'}
            text={
              language === 'id'
                ? 'Mendeteksi benturan waktu, tugas di luar jam kerja, dan benturan Jam Tenang lalu mengusulkan waktu baru yang tetap menjaga jeda istirahat Anda.'
                : 'Detects time overlaps, out-of-hours tasks, and Quiet Hours conflicts, then suggests open slots that preserve your rest breaks.'
            }
          />
        </div>
        <p className="text-xs text-slate-500 font-normal leading-relaxed max-w-2xl">
          {language === 'id'
            ? 'Ketika rencana harian berubah, FoCient membantu memindahkan tugas ke waktu kosong berikutnya lengkap dengan jeda istirahat tanpa rasa bersalah.'
            : 'When your day changes, FoCient gently moves tasks into the next open slot with rest breaks included, free of guilt.'}
        </p>
      </div>

      {/* Collision & Trigger Status Card */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-3 h-3 rounded-full ${
                rescheduleAlertResolved || !hasOverlap
                  ? 'bg-emerald-500'
                  : 'bg-amber-500 animate-pulse'
              }`}
            />
            <h2 className="text-sm font-bold text-slate-900">
              {language === 'id' ? 'Status Penjadwalan Adaptif' : 'Adaptive Schedule Status'}
            </h2>
          </div>
          <span
            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
              rescheduleAlertResolved || !hasOverlap
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {rescheduleAlertResolved || !hasOverlap
              ? (language === 'id' ? 'Terselesaikan & Seimbang' : 'Resolved & Balanced')
              : (language === 'id' ? 'Perlu Penyesuaian' : 'Adjustment Suggested')}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 space-y-2">
          <p className="text-xs text-slate-700 font-medium leading-relaxed">
            {rescheduleAlertResolved || !hasOverlap
              ? (language === 'id'
                  ? 'Seluruh jadwal Anda tertata dengan nyaman beserta jeda istirahat penuh. Belum ada penyesuaian jadwal yang diperlukan saat ini.'
                  : 'All your planned tasks are comfortably paced with rest breaks. No schedule adjustments are needed right now.')
              : (language === 'id'
                  ? `Tugas "${realProposals[0]?.title}" (${realProposals[0]?.previousSchedule}) bertabrakan dengan jeda istirahat atau tugas berikutnya. FoCient dapat memindahkannya ke ${realProposals[0]?.newSchedule} dengan jeda istirahat tetap terjaga.`
                  : `"${realProposals[0]?.title}" (${realProposals[0]?.previousSchedule}) overlaps with your next break or task. FoCient can smoothly move it to ${realProposals[0]?.newSchedule} with your rest break intact.`)}
          </p>
        </div>
      </div>

      {/* Time Adjustment Proposals */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {language === 'id' ? 'Usulan Penyesuaian Waktu' : 'Suggested Time Adjustments'}
            </h2>
            <p className="text-xs text-slate-500">
              {language === 'id'
                ? 'Jeda istirahat 10–20 menit dijaga secara otomatis di antara tugas'
                : '10–20 minute rest breaks are automatically preserved between tasks'}
            </p>
          </div>
          <span
            className={`text-xs font-bold px-3 py-1 rounded-full ${
              hasOverlap ? 'text-blue-600 bg-blue-50' : 'text-slate-500 bg-slate-100'
            }`}
          >
            {hasOverlap ? realProposals.length : 0} {language === 'id' ? 'Tugas Digeser' : 'Tasks Shifted'}
          </span>
        </div>

        {!hasOverlap ? (
          <div className="p-8 text-center text-slate-500 text-xs border border-dashed border-slate-200 rounded-2xl space-y-2">
            <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2">
              <CheckIcon size="sm" />
            </div>
            <p className="font-semibold text-slate-800 text-sm">
              {language === 'id' ? 'Jadwal Anda Tenang dan Teratur' : 'Your Schedule is Calm & Balanced'}
            </p>
            <p className="text-slate-500 max-w-md mx-auto">
              {language === 'id'
                ? 'Tidak ada benturan jadwal yang terdeteksi. Waktu istirahat dan ritme harian Anda tetap terjaga.'
                : 'No schedule overlaps detected. Your rest breaks and daily pace are fully protected.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {realProposals.map((prop: RebalanceTaskProposal) => (
              <div
                key={prop.id}
                onClick={() => setSelectedProposalId(prop.id)}
                className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  selectedProposalId === prop.id
                    ? 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-200'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: prop.categoryColor }}
                    />
                    <span className="text-sm font-bold text-slate-900">{prop.title}</span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                      {prop.categoryName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <ClockIcon size="xs" />
                    <span>
                      {language === 'id' ? 'Durasi:' : 'Duration:'} {prop.taskDurationMinutes}m + {prop.restDurationMinutes}m {language === 'id' ? 'Istirahat' : 'Rest'}
                    </span>
                  </div>
                </div>

                {/* Time Comparison Badge */}
                <div className="flex items-center gap-2 self-start sm:self-center">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 text-xs line-through tabular-nums">
                    {prop.previousSchedule}
                  </span>
                  <span className="text-slate-400 font-bold">→</span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold tabular-nums">
                    {prop.newSchedule}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Global Confirmation CTAs */}
        {hasOverlap && (
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-end gap-3">
            <button
              type="button"
              onClick={dismissRescheduleLater}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all"
            >
              {language === 'id' ? 'Pertahankan Jadwal Saat Ini' : 'Keep Current Schedule'}
            </button>

            <button
              type="button"
              onClick={handleApplyReschedule}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs hover:shadow-sm active:scale-98 transition-all"
            >
              <CheckIcon size="xs" />
              <span>{language === 'id' ? 'Terapkan Penyesuaian Jadwal' : 'Apply Schedule Adjustment'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ReschedulingScreen;
