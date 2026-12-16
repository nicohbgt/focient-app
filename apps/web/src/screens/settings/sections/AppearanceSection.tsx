'use client';

import React from 'react';
import { SETTINGS_DESCRIPTION_CLASS, SETTINGS_HEADER_CLASS, SETTINGS_SECTION_CLASS, SETTINGS_TITLE_CLASS } from './settings-design-tokens.js';
import { InfoTooltip } from '../../../components/primitive/InfoTooltip';
import type { Language } from '../../../state/focient-store';
import { COMMON_IANA_TIMEZONES, formatTimezoneOptionLabel, formatUtcOffsetLabel, normalizeTimezone } from '@focient/contracts';
import type { WeekStartDay } from '../../../lib/date-utils.js';

export type ThemeModeOption = 'light' | 'dark' | 'system';

export interface AppearanceSectionProps {
  language: Language;
  selectedThemeMode: ThemeModeOption;
  selectedThemePreset: string;
  onSelectThemeMode: (mode: ThemeModeOption) => void;
  onSelectThemePreset: (preset: string) => void;
  selectedLanguage: Language;
  onSelectLanguage: (language: Language) => void;
  selectedTimezone: string;
  onSelectTimezone: (timezone: string) => void;
  onAutoDetectTimezone: () => void;
  selectedWeekStart: WeekStartDay;
  onSelectWeekStart: (day: WeekStartDay) => void;
}

const COLOR_MODE_OPTIONS = [
  {
    id: 'light' as const,
    titleId: 'Mode Terang',
    titleEn: 'Light Mode',
    descId: 'Permukaan bersih dan cerah untuk keterbacaan optimal di siang hari.',
    descEn: 'Clean, bright surfaces for crisp daytime readability.',
    canvasBg: '#F8FAFC',
    cardBg: '#FFFFFF',
    border: '#CBD5E1',
    ink: '#0F172A',
    muted: '#94A3B8',
  },
  {
    id: 'dark' as const,
    titleId: 'Mode Gelap',
    titleEn: 'Dark Mode',
    descId: 'Abu-abu gelap matte yang tenang di mata tanpa silau maupun efek neon.',
    descEn: 'Calm matte slate surfaces for low-light focus with zero neon glare.',
    canvasBg: '#0B1120',
    cardBg: '#131C2E',
    border: '#26344C',
    ink: '#EEF2F7',
    muted: '#64748B',
  },
  {
    id: 'system' as const,
    titleId: 'Ikuti Sistem',
    titleEn: 'Match System',
    descId: 'Menyesuaikan otomatis dengan preferensi tampilan perangkat Anda.',
    descEn: 'Automatically adapts to your device operating system preference.',
    canvasBg: '#F8FAFC',
    cardBg: '#131C2E',
    border: '#64748B',
    ink: '#3B82F6',
    muted: '#94A3B8',
  },
];

export const AppearanceSection: React.FC<AppearanceSectionProps> = ({
  language,
  selectedThemeMode,
  selectedThemePreset,
  onSelectThemeMode,
  onSelectThemePreset,
  selectedLanguage,
  onSelectLanguage,
  selectedTimezone,
  onSelectTimezone,
  onAutoDetectTimezone,
  selectedWeekStart,
  onSelectWeekStart,
}) => {
  const timezone = normalizeTimezone(selectedTimezone, 'Asia/Jakarta');
  return (
    <div className={SETTINGS_SECTION_CLASS}>
      <div className={SETTINGS_HEADER_CLASS}>
        <div className="flex items-center gap-1.5">
          <h2 className={SETTINGS_TITLE_CLASS}>
            {language === 'id' ? 'Preferensi Pengguna' : 'User Preferences'}
          </h2>
          <InfoTooltip
            align="left"
            label={language === 'id' ? 'Tentang preferensi tampilan' : 'About display preferences'}
            text={
              language === 'id'
                ? 'Atur bahasa, zona waktu, mode warna, dan tema antarmuka sesuai preferensi Anda.'
                : 'Set your language, timezone, color mode, and interface theme to your preference.'
            }
          />
        </div>
        <p className={SETTINGS_DESCRIPTION_CLASS}>
          {language === 'id'
            ? 'Sesuaikan bahasa antarmuka, zona waktu kalender, mode warna, dan tema ruang kerja.'
            : 'Customize interface language, calendar timezone, color mode, and workspace theme.'}
        </p>
      </div>

      <div className="space-y-4 border-b border-slate-100 pb-5">
        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-800">{language === 'id' ? 'Bahasa Antarmuka' : 'Interface Language'}</label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(['id', 'en'] as const).map((option) => <button key={option} type="button" aria-pressed={selectedLanguage === option} onClick={() => onSelectLanguage(option)} className={`rounded-xl border p-4 text-left text-xs font-bold ${selectedLanguage === option ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700'}`}>{option === 'id' ? 'Bahasa Indonesia (ID)' : 'English (EN)'}</button>)}
          </div>
        </div>
        <div>
          <label htmlFor="settings-calendar-timezone" className="mb-2 block text-xs font-semibold text-slate-800">{language === 'id' ? 'Zona Waktu Kalender' : 'Calendar Timezone'}</label>
          <p className="mb-2 text-xs text-slate-500">{language === 'id' ? 'Menentukan batas pergantian hari lokal dan waktu ekspor kalender.' : 'Controls local day boundaries and calendar export times.'}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select id="settings-calendar-timezone" value={timezone} onChange={(event) => onSelectTimezone(event.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900">
              {!COMMON_IANA_TIMEZONES.some(({ id }) => id === timezone) && <option value={timezone}>{timezone}</option>}
              {COMMON_IANA_TIMEZONES.map(({ id }) => <option key={id} value={id}>{formatTimezoneOptionLabel(id, language)}</option>)}
            </select>
            <span className="self-center text-xs font-semibold text-teal-700">{formatUtcOffsetLabel(timezone)}</span>
            <button type="button" onClick={onAutoDetectTimezone} className="h-11 shrink-0 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700">{language === 'id' ? 'Deteksi Otomatis' : 'Auto-Detect'}</button>
          </div>
        </div>
      </div>

      <div className="space-y-3 border-b border-slate-100 pb-5">
        <div>
          <label className="block text-xs font-semibold text-slate-800">{language === 'id' ? 'Hari Awal Pekan' : 'Week Start Day'}</label>
          <p className="mt-0.5 text-xs text-slate-500">{language === 'id' ? 'Tentukan hari pertama untuk kalender dan pemantauan kapasitas.' : 'Choose the first day used by your calendar and capacity overview.'}</p>
        </div>
        <div role="radiogroup" aria-label={language === 'id' ? 'Hari Awal Pekan' : 'Week Start Day'} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(['monday', 'sunday'] as const).map((day) => {
            const selected = selectedWeekStart === day;
            return <button key={day} type="button" role="radio" aria-checked={selected} onClick={() => onSelectWeekStart(day)} className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-left transition-all ${selected ? 'border-[#2563EB] bg-blue-50/80 ring-2 ring-blue-500/20' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
              <div><div className="mb-0.5 text-xs font-bold text-slate-900">{day === 'monday' ? (language === 'id' ? 'Senin (Sen - Min)' : 'Monday (Mon - Sun)') : (language === 'id' ? 'Minggu (Min - Sab)' : 'Sunday (Sun - Sat)')}</div><p className="text-xs text-slate-500">{day === 'monday' ? (language === 'id' ? 'Pekan kerja standar' : 'Standard work week') : (language === 'id' ? 'Pekan kalender tradisional' : 'Traditional calendar cycle')}</p></div>
              <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'}`} aria-hidden="true">{selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span>
            </button>;
          })}
        </div>
      </div>

      {/* Color Mode Selection */}
      <div className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-slate-800">
            {language === 'id' ? 'Mode Warna' : 'Color Mode'}
          </label>
          <p className="text-xs text-slate-500">
            {language === 'id'
              ? 'Pratinjau langsung berlaku sebelum Anda klik Simpan Perubahan.'
              : 'Changes preview live before you click Save Changes.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {COLOR_MODE_OPTIONS.map((opt) => {
            const isSelected = selectedThemeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectThemeMode(opt.id)}
                className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                    : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div
                  className="w-full h-14 rounded-lg border p-2 flex flex-col justify-between overflow-hidden"
                  style={{
                    backgroundColor: opt.id === 'system' ? undefined : opt.canvasBg,
                    background:
                      opt.id === 'system'
                        ? 'linear-gradient(135deg, #F8FAFC 50%, #0B1120 50%)'
                        : opt.canvasBg,
                    borderColor: opt.border,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="h-2 w-10 rounded-sm" style={{ backgroundColor: opt.ink, opacity: 0.85 }} />
                    <span className="h-2 w-4 rounded-sm" style={{ backgroundColor: '#2563EB' }} />
                  </div>
                  <div
                    className="h-5 rounded border px-1.5 flex items-center gap-1.5"
                    style={{ backgroundColor: opt.cardBg, borderColor: opt.border }}
                  >
                    <span className="h-1.5 w-8 rounded-sm" style={{ backgroundColor: opt.muted }} />
                    <span className="h-1.5 w-5 rounded-sm" style={{ backgroundColor: '#0D9488' }} />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-900">
                      {language === 'id' ? opt.titleId : opt.titleEn}
                    </span>
                    {isSelected && (
                      <span className="text-xs font-bold text-blue-700">
                        {language === 'id' ? 'Dipilih' : 'Active'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {language === 'id' ? opt.descId : opt.descEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Theme Presets */}
      <div className="space-y-3 pt-4 border-t border-slate-100">
        <div>
          <label className="block text-xs font-semibold text-slate-800">
            {language === 'id' ? 'Tema Tampilan' : 'Visual Theme'}
          </label>
          <p className="text-xs text-slate-500">
            {language === 'id'
              ? 'Ruang khusus untuk personalisasi tema warna FoCient sesuai preferensi Anda.'
              : 'Dedicated area for personalizing FoCient color themes to match your workspace preference.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onSelectThemePreset('calm-default')}
            className={`p-4 rounded-xl border text-left transition-all flex items-start justify-between ${
              selectedThemePreset === 'calm-default'
                ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                : 'bg-white hover:bg-slate-50 border-slate-200'
            }`}
          >
            <div>
              <div className="text-xs font-bold text-slate-900 mb-0.5">
                {language === 'id' ? 'Tenang Standar (Bawaan)' : 'Calm Standard (Default)'}
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                {language === 'id'
                  ? 'Palet biru kobalt dan abu-abu netral dengan keterbacaan tinggi tanpa distraksi.'
                  : 'Balanced cobalt blue and matte slate palette tuned for distraction-free clarity.'}
              </p>
            </div>
            <span className="text-xs font-bold text-blue-700 shrink-0 ml-2">
              {language === 'id' ? 'Aktif' : 'Active'}
            </span>
          </button>

          <div className="p-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col justify-center">
            <div className="text-xs font-semibold text-slate-700 mb-0.5">
              {language === 'id' ? 'Tema Tambahan (Segera Hadir)' : 'Additional Themes (Coming Soon)'}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {language === 'id'
                ? 'Pilihan tema tambahan yang tetap nyaman di mata akan tersedia di bagian ini.'
                : 'Additional calm visual themes tailored to your preference will be added here.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
