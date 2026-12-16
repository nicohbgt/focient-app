'use client';

import React, { useMemo } from 'react';
import { downloadExportFile, generateTasksCsv, generateTasksIcs } from '../../../lib/calendar-export.js';
import { normalizeTimezone } from '@focient/contracts';
import type { Language, MobileTask } from '../../../state/focient-store.js';
import { SETTINGS_DESCRIPTION_CLASS, SETTINGS_HEADER_CLASS, SETTINGS_SECTION_CLASS, SETTINGS_TITLE_CLASS } from './settings-design-tokens.js';

export function DataPrivacySection({ language, tasks, user, timezone, onNotifyToast }: {
  language: Language;
  tasks: MobileTask[];
  user: { name?: string | null } | null;
  timezone: string;
  onNotifyToast: (message: string, type?: 'success' | 'warning' | 'error' | 'info') => void;
}) {
  const normalizedTimezone = normalizeTimezone(timezone, 'Asia/Jakarta');
  const count = useMemo(() => tasks.filter((task) => !task.isBacklog).length, [tasks]);
  const exportIcs = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadExportFile(generateTasksIcs(tasks, { timeZone: normalizedTimezone, calendarName: user?.name ? `FoCient - ${user.name}` : 'FoCient Focus Schedule' }), `focient-schedule-${stamp}.ics`, 'text/calendar;charset=utf-8');
    onNotifyToast(language === 'id' ? `Kalender (.ics) berhasil diunduh (${count} tugas terjadwal).` : `Calendar (.ics) downloaded (${count} scheduled tasks).`, 'success');
  };
  const exportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadExportFile(generateTasksCsv(tasks, normalizedTimezone), `focient-tasks-${stamp}.csv`, 'text/csv;charset=utf-8');
    onNotifyToast(language === 'id' ? `Data tugas (.csv) berhasil diunduh (${tasks.length} entri).` : `Task data (.csv) downloaded (${tasks.length} entries).`, 'success');
  };
  return <div className={SETTINGS_SECTION_CLASS}>
    <header className={SETTINGS_HEADER_CLASS}><h2 className={SETTINGS_TITLE_CLASS}>{language === 'id' ? 'Data & Privasi' : 'Data & Privacy'}</h2><p className={SETTINGS_DESCRIPTION_CLASS}>{language === 'id' ? 'Unduh salinan jadwal dan riwayat tugas Anda.' : 'Download copies of your schedule and task history.'}</p></header>
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-xs font-bold text-slate-900">{language === 'id' ? 'Ekspor Kalender & Riwayat Tugas' : 'Export Calendar & Task History'}</div><p className="text-xs text-slate-500 mt-0.5">{language === 'id' ? 'Kompatibel dengan Google Calendar, Apple Calendar, Outlook (.ics), dan spreadsheet (.csv).' : 'Compatible with Google Calendar, Apple Calendar, Outlook (.ics), and spreadsheets (.csv).'}</p></div><span className="text-xs font-semibold text-slate-600 bg-white border border-slate-200 px-2.5 py-1 rounded-full tabular-nums">{tasks.length} {language === 'id' ? 'tugas tercatat' : 'recorded tasks'}</span></div>
      <div className="flex flex-wrap items-center gap-2.5"><button type="button" onClick={exportIcs} className="px-4 py-2 rounded-xl bg-white hover:bg-blue-50 text-[#2563EB] border border-blue-200 text-xs font-bold">{language === 'id' ? 'Unduh Kalender (.ics)' : 'Export Calendar (.ics)'}</button><button type="button" onClick={exportCsv} className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold">{language === 'id' ? 'Unduh Spreadsheet (.csv)' : 'Export Spreadsheet (.csv)'}</button></div>
    </div>
  </div>;
}
