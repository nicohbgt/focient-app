'use client';

import React, { useMemo, useState } from 'react';
import {
  COMMON_IANA_TIMEZONES,
  formatTimezoneOptionLabel,
  formatUtcOffsetLabel,
  isValidTimezone,
  normalizeTimezone,
} from '@focient/contracts';
import { getAvatarInitial } from '../../../lib/utils.js';
import { Modal } from '../../../components/organism/Modal.js';
import type { Language, MobileTask } from '../../../state/focient-store.js';
import {
  downloadExportFile,
  generateTasksCsv,
  generateTasksIcs,
} from '../../../lib/calendar-export.js';
import { GoogleAccountCard } from './GoogleAccountCard.js';

export interface AccountLanguageSectionProps {
  language: Language;
  setLanguage: (lang: Language) => void;
  selectedTimezone: string;
  onSelectTimezone: (tz: string) => void;
  user: {
    id?: string | null;
    name?: string | null;
    email?: string | null;
    avatarUrl?: string | null;
    provider?: string | null;
  } | null;
  tasks: MobileTask[];
  isSyncingGoogle: boolean;
  onConnectGoogle: () => void;
  onLogout: () => void;
  onDeleteAccount: () => Promise<boolean>;
  onNotifyToast: (message: string, type?: 'success' | 'warning' | 'error' | 'info') => void;
}

export const AccountLanguageSection: React.FC<AccountLanguageSectionProps> = ({
  language,
  setLanguage,
  selectedTimezone,
  onSelectTimezone,
  user,
  tasks,
  isSyncingGoogle,
  onConnectGoogle,
  onLogout,
  onDeleteAccount,
  onNotifyToast,
}) => {
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const normalizedTz = normalizeTimezone(selectedTimezone, 'Asia/Jakarta');
  const currentOffsetLabel = formatUtcOffsetLabel(normalizedTz);

  const timezoneOptions = useMemo(() => {
    const baseIds = new Set(COMMON_IANA_TIMEZONES.map((item) => item.id));
    const list = [...COMMON_IANA_TIMEZONES.map((item) => item.id)];
    if (!baseIds.has(normalizedTz) && isValidTimezone(normalizedTz)) {
      list.unshift(normalizedTz);
    }
    return list;
  }, [normalizedTz]);

  const handleAutoDetectTimezone = () => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && isValidTimezone(detected)) {
        onSelectTimezone(detected);
        onNotifyToast(
          language === 'id'
            ? `Zona waktu terdeteksi: ${detected}. Klik Simpan Perubahan untuk menyimpan.`
            : `Detected timezone: ${detected}. Click Save Changes to persist.`,
          'info'
        );
        return;
      }
    } catch {
      // Fall through to gentle warning
    }
    onNotifyToast(
      language === 'id'
        ? 'Tidak dapat mendeteksi zona waktu perangkat secara otomatis.'
        : 'Could not detect your device timezone automatically.',
      'warning'
    );
  };

  const scheduledTaskCount = useMemo(
    () => tasks.filter((t) => !t.isBacklog).length,
    [tasks]
  );

  const handleExportIcs = () => {
    const icsContent = generateTasksIcs(tasks, {
      timeZone: normalizedTz,
      calendarName: user?.name ? `FoCient - ${user.name}` : 'FoCient Focus Schedule',
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadExportFile(icsContent, `focient-schedule-${stamp}.ics`, 'text/calendar;charset=utf-8');
    onNotifyToast(
      language === 'id'
        ? `Kalender (.ics) berhasil diunduh (${scheduledTaskCount} tugas terjadwal).`
        : `Calendar (.ics) downloaded (${scheduledTaskCount} scheduled tasks).`,
      'success'
    );
  };

  const handleExportCsv = () => {
    const csvContent = generateTasksCsv(tasks, normalizedTz);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadExportFile(csvContent, `focient-tasks-${stamp}.csv`, 'text/csv;charset=utf-8');
    onNotifyToast(
      language === 'id'
        ? `Data tugas (.csv) berhasil diunduh (${tasks.length} entri).`
        : `Task data (.csv) downloaded (${tasks.length} entries).`,
      'success'
    );
  };

  const requiredConfirmKeyword = language === 'id' ? 'HAPUS' : 'DELETE';
  const isConfirmReady = deleteConfirmText.trim().toUpperCase() === requiredConfirmKeyword;

  const handleConfirmDeleteAccount = async () => {
    if (!isConfirmReady || isDeleting) return;
    setIsDeleting(true);
    try {
      const ok = await onDeleteAccount();
      if (ok) {
        setIsDeleteModalOpen(false);
        setDeleteConfirmText('');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const providerBadge =
    user?.provider === 'google'
      ? 'Google'
      : user?.provider === 'guest'
      ? language === 'id'
        ? 'Sesi Tamu'
        : 'Guest Session'
      : language === 'id'
      ? 'Email & Kata Sandi'
      : 'Email & Password';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Card 1: Account Identity, OAuth, Language & Timezone */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-base font-bold text-slate-900">
            {language === 'id' ? 'Akun & Bahasa' : 'Account & Language'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {language === 'id'
              ? 'Pusat pengelolaan akun, koneksi masuk, bahasa antarmuka, dan zona waktu kalender Anda.'
              : 'Centralized hub for your account identity, connected login, interface language, and calendar timezone.'}
          </p>
        </div>

        {/* Account Info + Avatar */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-full bg-blue-100 text-[#2563EB] font-bold text-base flex items-center justify-center border border-blue-200 overflow-hidden shrink-0">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user?.name || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                getAvatarInitial(user?.name)
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-slate-900 truncate">
                  {user?.name || (language === 'id' ? 'Pengguna FoCient' : 'FoCient User')}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                  {providerBadge}
                </span>
              </div>
              <div className="text-xs text-slate-500 truncate mt-0.5">{user?.email || '-'}</div>
            </div>
          </div>
        </div>

        {/* Connected Account (Google OAuth) */}
        <GoogleAccountCard
          language={language}
          isConnected={user?.provider === 'google'}
          isSyncingGoogle={isSyncingGoogle}
          onConnectGoogle={onConnectGoogle}
        />

        {/* Interface Language Radio Cards */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <label className="block text-xs font-semibold text-slate-800">
            {language === 'id' ? 'Bahasa Antarmuka' : 'Interface Language'}
          </label>
          <div
            role="radiogroup"
            aria-label={language === 'id' ? 'Bahasa Antarmuka' : 'Interface Language'}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <button
              type="button"
              role="radio"
              aria-checked={language === 'id'}
              onClick={() => setLanguage('id')}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between ${
                language === 'id'
                  ? 'bg-blue-50/80 border-[#2563EB] ring-2 ring-blue-500/20 shadow-xs'
                  : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="text-xs font-bold text-slate-900">Bahasa Indonesia (ID)</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Antarmuka Bahasa Indonesia</div>
              </div>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                  language === 'id' ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'
                }`}
                aria-hidden="true"
              >
                {language === 'id' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={language === 'en'}
              onClick={() => setLanguage('en')}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between ${
                language === 'en'
                  ? 'bg-blue-50/80 border-[#2563EB] ring-2 ring-blue-500/20 shadow-xs'
                  : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="text-xs font-bold text-slate-900">English (EN)</div>
                <div className="text-[11px] text-slate-500 mt-0.5">English interface</div>
              </div>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                  language === 'en' ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'
                }`}
                aria-hidden="true"
              >
                {language === 'en' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </span>
            </button>
          </div>
        </div>

        {/* Timezone Selector (@focient/contracts/timezone) */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-800" htmlFor="account-timezone">
                {language === 'id' ? 'Zona Waktu Kalender' : 'Calendar Timezone'}
              </label>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {language === 'id'
                  ? 'Menentukan batas pergantian hari lokal dan konversi waktu saat ekspor kalender.'
                  : 'Controls local day rollover boundaries and timestamp conversion for calendar exports.'}
              </p>
            </div>
            <span className="text-[11px] font-bold text-[#0D9488] bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-full tabular-nums">
              {currentOffsetLabel}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              id="account-timezone"
              value={normalizedTz}
              onChange={(e) => onSelectTimezone(e.target.value)}
              className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#2563EB] tabular-nums"
            >
              {timezoneOptions.map((tzId) => (
                <option key={tzId} value={tzId}>
                  {formatTimezoneOptionLabel(tzId, language)}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleAutoDetectTimezone}
              className="h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-all shrink-0 cursor-pointer"
            >
              {language === 'id' ? 'Deteksi Otomatis' : 'Auto-Detect'}
            </button>
          </div>
        </div>

        {/* Sign Out */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-slate-800">
              {language === 'id' ? 'Keluar dari Sesi Akun' : 'Sign Out of Session'}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {language === 'id'
                ? 'Mengakhiri sesi aktif di perangkat ini dengan tetap menyimpan seluruh data jadwal Anda.'
                : 'Ends your active session on this device while keeping all your scheduled data intact.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold transition-colors shrink-0 cursor-pointer"
          >
            {language === 'id' ? 'Keluar Akun' : 'Sign Out'}
          </button>
        </div>
      </div>

      {/* Card 2: Data & Privacy (Calendar Export + Danger Zone Delete Account) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-base font-bold text-slate-900">
            {language === 'id' ? 'Data & Privasi' : 'Data & Privacy'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {language === 'id'
              ? 'Unduh salinan jadwal kerja Anda kapan saja atau kelola penghapusan akun permanen.'
              : 'Download portable copies of your focus schedule anytime or manage permanent account removal.'}
          </p>
        </div>

        {/* Export Calendar (.ics / .csv) */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-900">
                {language === 'id' ? 'Ekspor Kalender & Riwayat Tugas' : 'Export Calendar & Task History'}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {language === 'id'
                  ? 'Kompatibel dengan Google Calendar, Apple Calendar, Outlook (.ics), dan aplikasi spreadsheet (.csv).'
                  : 'Compatible with Google Calendar, Apple Calendar, Outlook (.ics), and spreadsheet tools (.csv).'}
              </p>
            </div>
            <span className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2.5 py-1 rounded-full tabular-nums">
              {tasks.length} {language === 'id' ? 'tugas tercatat' : 'recorded tasks'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportIcs}
              className="px-4 py-2 rounded-xl bg-white hover:bg-blue-50 text-[#2563EB] border border-blue-200 text-xs font-bold shadow-2xs transition-all cursor-pointer"
            >
              {language === 'id' ? 'Unduh Kalender (.ics)' : 'Export Calendar (.ics)'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold shadow-2xs transition-all cursor-pointer"
            >
              {language === 'id' ? 'Unduh Spreadsheet (.csv)' : 'Export Spreadsheet (.csv)'}
            </button>
          </div>
        </div>

        {/* Danger Zone: Permanent Account Deletion (#E11D48 Rose Red strictly reserved for permanent destructive actions) */}
        <div className="p-4 rounded-xl bg-rose-50/50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-[#E11D48]">
              {language === 'id' ? 'Zona Berbahaya: Hapus Akun Permanen' : 'Danger Zone: Delete Account'}
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
              {language === 'id'
                ? 'Menghapus profil, seluruh tugas, kategori, dan riwayat fokus Anda secara permanen. Tindakan ini tidak dapat dibatalkan.'
                : 'Permanently removes your profile, all tasks, categories, and focus history. This action cannot be undone.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setDeleteConfirmText('');
              setIsDeleteModalOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-[#E11D48] hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-all shrink-0 cursor-pointer"
          >
            {language === 'id' ? 'Hapus Akun' : 'Delete Account'}
          </button>
        </div>
      </div>

      {/* Delete Account Confirmation Modal */}
      <Modal
        open={isDeleteModalOpen}
        onClose={() => {
          if (!isDeleting) {
            setIsDeleteModalOpen(false);
            setDeleteConfirmText('');
          }
        }}
        title={language === 'id' ? 'Konfirmasi Hapus Akun Permanen' : 'Confirm Permanent Account Deletion'}
        actions={
          <>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => {
                setIsDeleteModalOpen(false);
                setDeleteConfirmText('');
              }}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all disabled:opacity-50"
            >
              {language === 'id' ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={!isConfirmReady || isDeleting}
              onClick={handleConfirmDeleteAccount}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                isConfirmReady && !isDeleting
                  ? 'bg-[#E11D48] hover:bg-rose-700 text-white cursor-pointer'
                  : 'bg-rose-100 text-rose-400 cursor-not-allowed'
              }`}
            >
              {isDeleting
                ? language === 'id'
                  ? 'Menghapus...'
                  : 'Deleting...'
                : language === 'id'
                ? 'Hapus Permanen'
                : 'Permanently Delete'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-slate-700 leading-relaxed">
            {language === 'id' ? (
              <>
                Seluruh data untuk akun <span className="font-bold text-slate-900">{user?.email || user?.name}</span>{' '}
                akan dihapus permanen dari penyimpanan lokal maupun server. Kami menyarankan mengunduh salinan{' '}
                <span className="font-semibold">.ics</span> atau <span className="font-semibold">.csv</span> terlebih
                dahulu jika Anda masih memerlukan arsip jadwal.
              </>
            ) : (
              <>
                All data associated with <span className="font-bold text-slate-900">{user?.email || user?.name}</span>{' '}
                will be permanently erased from both local storage and server databases. Consider exporting your{' '}
                <span className="font-semibold">.ics</span> or <span className="font-semibold">.csv</span> archive first
                if you want a backup.
              </>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="confirm-delete-account">
              {language === 'id'
                ? `Ketik "${requiredConfirmKeyword}" untuk mengonfirmasi penghapusan:`
                : `Type "${requiredConfirmKeyword}" to confirm permanent deletion:`}
            </label>
            <input
              id="confirm-delete-account"
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={requiredConfirmKeyword}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-[#E11D48]"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
