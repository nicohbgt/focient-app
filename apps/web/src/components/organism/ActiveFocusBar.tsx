'use client';

import React, { useEffect, useState } from 'react';
import { useFocient } from '../../state/focient-store.js';
import { XIcon } from '../icons/index.js';

/**
 * Computes total elapsed focus seconds including accumulated time preserved across pause/resume cycles.
 */
export function computeTotalElapsedSeconds(
  startedAtIso?: string | null,
  accumulatedFocusSeconds?: number | null,
  isFocusPaused?: boolean,
  nowMs: number = Date.now()
): number {
  const baseSec = Math.max(0, Math.floor(accumulatedFocusSeconds || 0));
  if (isFocusPaused || !startedAtIso) return baseSec;
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs) || nowMs < startMs) return baseSec;
  return baseSec + Math.floor((nowMs - startMs) / 1000);
}

/**
 * Formats total elapsed seconds as MM:SS (or H:MM:SS). Supports both running and paused sessions.
 */
export function formatElapsedClock(
  startedAtIso?: string | null,
  nowMs: number = Date.now(),
  accumulatedFocusSeconds?: number | null,
  isFocusPaused?: boolean
): string {
  const totalSec = computeTotalElapsedSeconds(startedAtIso, accumulatedFocusSeconds, isFocusPaused, nowMs);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getElapsedMinutes(
  startedAtIso?: string | null,
  nowMs: number = Date.now(),
  accumulatedFocusSeconds?: number | null,
  isFocusPaused?: boolean
): number {
  return computeTotalElapsedSeconds(startedAtIso, accumulatedFocusSeconds, isFocusPaused, nowMs) / 60;
}

/**
 * Lightweight live-ticking MM:SS label embedded inside task action pills across cards.
 * Automatically freezes cleanly at accumulated time when paused (zero timer reset).
 */
export const ActiveTaskElapsedText: React.FC<{
  startedAt?: string | null;
  accumulatedSeconds?: number | null;
  isPaused?: boolean;
}> = ({ startedAt, accumulatedSeconds, isPaused }) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (isPaused || !startedAt) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt, isPaused]);

  return (
    <span className="tabular-nums">
      {formatElapsedClock(startedAt, nowMs, accumulatedSeconds, isPaused)}
    </span>
  );
};

/**
 * Persistent global Active Focus Bar (Nielsen #1 Visibility of System Status).
 * Stays visible across all screens for both RUNNING and PAUSED focus sessions so users can pause & resume seamlessly.
 */
export const ActiveFocusBar: React.FC = () => {
  const {
    tasks,
    pauseTask,
    resumeTask,
    stopFocusSession,
    toggleTaskComplete,
    setSelectedTaskForDetail,
    language,
    isMobileKeyboardActive,
  } = useFocient();

  const activeTask = tasks.find((t) => !t.isBacklog && t.status === 'inProgress');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!activeTask || activeTask.isFocusPaused || !activeTask.startedAt) return;
    setNowMs(Date.now());
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [activeTask?.id, activeTask?.startedAt, activeTask?.isFocusPaused]);

  if (!activeTask || isMobileKeyboardActive) return null;

  const isPaused = Boolean(activeTask.isFocusPaused || !activeTask.startedAt);
  const elapsedLabel = formatElapsedClock(
    activeTask.startedAt,
    nowMs,
    activeTask.accumulatedFocusSeconds,
    isPaused
  );
  const elapsedMins = getElapsedMinutes(
    activeTask.startedAt,
    nowMs,
    activeTask.accumulatedFocusSeconds,
    isPaused
  );
  const plannedMins = Math.max(1, activeTask.durationMinutes || 30);
  const progressPct = Math.min(100, Math.round((elapsedMins / plannedMins) * 100));
  const isOverPlanned = elapsedMins > plannedMins;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-3 right-3 md:left-auto md:right-6 bottom-[calc(78px+env(safe-area-inset-bottom,0px))] md:bottom-5 z-40 md:w-[420px] bg-white border rounded-2xl shadow-lg overflow-hidden animate-fade-in ${
        isPaused ? 'border-amber-200' : 'border-teal-200'
      }`}
    >
      <div className="px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSelectedTaskForDetail(activeTask)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
          title={language === 'id' ? 'Buka detail tugas' : 'Open task detail'}
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {!isPaused && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                isPaused ? 'bg-amber-500' : 'bg-teal-600'
              }`}
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                {activeTask.title}
              </span>
              {isPaused && (
                <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                  {language === 'id' ? 'Dijeda' : 'Paused'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
              <span
                className={`font-bold ${
                  isPaused ? 'text-amber-700' : isOverPlanned ? 'text-amber-700' : 'text-teal-700'
                }`}
              >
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
          {isPaused ? (
            <>
              <button
                type="button"
                onClick={() => resumeTask(activeTask.id)}
                className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-2xs transition-colors"
                title={language === 'id' ? 'Lanjutkan fokus tanpa mengulang' : 'Resume focus'}
              >
                {language === 'id' ? 'Lanjutkan' : 'Resume'}
              </button>
              <button
                type="button"
                onClick={() => toggleTaskComplete(activeTask.id)}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-2xs transition-colors"
                title={language === 'id' ? 'Selesaikan tugas sekarang' : 'Complete task now'}
              >
                {language === 'id' ? 'Selesai' : 'Finish'}
              </button>
              <button
                type="button"
                onClick={() => stopFocusSession(activeTask.id)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title={language === 'id' ? 'Tutup bar (progres tetap tersimpan)' : 'Dismiss bar (progress saved)'}
                aria-label={language === 'id' ? 'Tutup sesi fokus' : 'Close focus session'}
              >
                <XIcon size="xs" />
              </button>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </div>

      {/* Subtle Bottom Progress Strip */}
      <div className="w-full h-1 bg-slate-100">
        <div
          className={`h-full transition-all duration-500 ${
            isPaused || isOverPlanned ? 'bg-amber-500' : 'bg-teal-500'
          }`}
          style={{ width: `${Math.max(4, progressPct)}%` }}
        />
      </div>
    </div>
  );
};
