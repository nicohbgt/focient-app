'use client';

import React from 'react';
import { useFocient } from '../../state/focient-store.js';
import { XIcon } from '../icons/index.js';

/**
 * Global non-blocking Toast Host mounted in MainAppShell.
 * Supports guilt-free completion feedback, 1-click Adjust Duration, and 6-second Undo.
 */
export const GlobalToastHost: React.FC = () => {
  const { toast, hideToast, language, tasks, isMobileKeyboardActive } = useFocient();

  if (!toast || isMobileKeyboardActive) return null;

  const hasActiveFocusBar = tasks.some((t) => !t.isBacklog && t.status === 'inProgress');

  const accentClasses =
    toast.type === 'success'
      ? 'border-emerald-200 bg-white text-slate-900'
      : toast.type === 'warning'
      ? 'border-amber-200 bg-white text-slate-900'
      : toast.type === 'error'
      ? 'border-red-200 bg-white text-slate-900'
      : 'border-slate-200 bg-white text-slate-900';

  const dotClass =
    toast.type === 'success'
      ? 'bg-emerald-500'
      : toast.type === 'warning'
      ? 'bg-amber-500'
      : toast.type === 'error'
      ? 'bg-red-500'
      : 'bg-blue-600';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-3 right-3 top-[64px] md:top-auto md:left-auto md:right-6 z-[60] md:max-w-md transition-all animate-fade-in ${
        hasActiveFocusBar
          ? 'md:bottom-[92px]'
          : 'md:bottom-5'
      }`}
    >
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-3 rounded-2xl border shadow-lg ${accentClasses}`}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dotClass}`} />
          <p className="text-xs font-medium text-slate-800 leading-snug">{toast.message}</p>
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0 pl-4 sm:pl-0">
          {toast.secondaryAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.secondaryAction?.onClick;
                hideToast();
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-[11px] font-bold transition-colors whitespace-nowrap"
            >
              {toast.secondaryAction.label}
            </button>
          )}
          {toast.undoAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.undoAction;
                hideToast();
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold transition-colors whitespace-nowrap"
            >
              {language === 'id' ? 'Urungkan' : 'Undo'}
            </button>
          )}
          <button
            type="button"
            onClick={hideToast}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label={language === 'id' ? 'Tutup notifikasi' : 'Dismiss notification'}
          >
            <XIcon size="xs" />
          </button>
        </div>
      </div>
    </div>
  );
};
