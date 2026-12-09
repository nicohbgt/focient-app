'use client';

import React, { useEffect, useState } from 'react';
import { useFocient } from '../../state/focient-store.js';

/**
 * Formats elapsed wall-clock seconds between `startedAtIso` and `nowMs` as MM:SS (or H:MM:SS).
 */
export function formatElapsedClock(startedAtIso?: string | null, nowMs: number = Date.now()): string {
  if (!startedAtIso) return '00:00';
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs) || nowMs < startMs) return '00:00';
  const totalSec = Math.floor((nowMs - startMs) / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getElapsedMinutes(startedAtIso?: string | null, nowMs: number = Date.now()): number {
  if (!startedAtIso) return 0;
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs) || nowMs < startMs) return 0;
  return (nowMs - startMs) / 60000;
}

/**
 * Lightweight live-ticking MM:SS label embedded inside inProgress task buttons across cards.
 */
export const ActiveTaskElapsedText: React.FC<{ startedAt?: string | null }> = ({ startedAt }) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!startedAt) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  return <span className="tabular-nums">{formatElapsedClock(startedAt, nowMs)}</span>;
};

/**
 * Persistent global Active Focus Bar (Nielsen #1 Visibility of System Status).
 * Stays visible across Dashboard, Plan, Tasks, Insights, and Settings whenever a task is inProgress.
 */
export const ActiveFocusBar: React.FC = () => {
  const {
    tasks,
    pauseTask,
    toggleTaskComplete,
    setSelectedTaskForDetail,
    language,
    isMobileKeyboardActive,
  } = useFocient();

  const activeTask = tasks.find((t) => !t.isBacklog && t.status === 'inProgress');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!activeTask?.startedAt) return;
    setNowMs(Date.now());
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [activeTask?.id, activeTask?.startedAt]);

  if (!activeTask || isMobileKeyboardActive) return null;

  const elapsedLabel = formatElapsedClock(activeTask.startedAt, nowMs);
  const elapsedMins = getElapsedMinutes(activeTask.startedAt, nowMs);
  const plannedMins = Math.max(1, activeTask.durationMinutes || 30);
  const progressPct = Math.min(100, Math.round((elapsedMins / plannedMins) * 100));
  const isOverPlanned = elapsedMins > plannedMins;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-3 right-3 md:left-auto md:right-6 bottom-[78px] md:bottom-5 z-40 md:w-[400px] bg-white border border-teal-200 rounded-2xl shadow-lg overflow-hidden animate-fade-in"
    >
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => setSelectedTaskForDetail(activeTask)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
          title={language === 'id' ? 'Buka detail tugas' : 'Open task detail'}
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-teal-600" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
              {activeTask.title}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
              <span className={`font-bold ${isOverPlanned ? 'text-amber-700' : 'text-teal-700'}`}>
                {elapsedLabel}
              </span>
              <span className="text-slate-300">/</span>
              <span>
                {plannedMins} {language === 'id' ? 'mnt' : 'min'}
              </span>
              <span className="text-slate-300">•</span>
              <span className="truncate">{activeTask.categoryName}</span>
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => pauseTask(activeTask.id)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors"
            title={language === 'id' ? 'Jeda fokus sementara' : 'Pause focus'}
          >
            {language === 'id' ? 'Jeda' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={() => toggleTaskComplete(activeTask.id)}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-2xs transition-colors"
            title={language === 'id' ? 'Selesaikan tugas sekarang' : 'Complete task now'}
          >
            {language === 'id' ? 'Selesai' : 'Finish'}
          </button>
        </div>
      </div>

      {/* Subtle Bottom Progress Strip */}
      <div className="w-full h-1 bg-slate-100">
        <div
          className={`h-full transition-all duration-500 ${isOverPlanned ? 'bg-amber-500' : 'bg-teal-500'}`}
          style={{ width: `${Math.max(4, progressPct)}%` }}
        />
      </div>
    </div>
  );
};
