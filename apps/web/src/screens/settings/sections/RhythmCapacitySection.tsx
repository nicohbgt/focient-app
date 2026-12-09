'use client';

import React from 'react';
import { calculateCapacityMinutes, type WeekStartDay } from '../../../lib/date-utils.js';
import { TimePicker24 } from '../../../components/primitive/TimePicker24.js';
import { InfoTooltip } from '../../../components/primitive/InfoTooltip.js';
import type { AdaptiveRescheduleMode, Language } from '../../../state/focient-store.js';

export const MAX_ANTI_BURNOUT_MINUTES = 480;

export interface RhythmOption {
  id: string;
  titleEn: string;
  titleId: string;
  badge: string;
  descEn: string;
  descId: string;
}

export interface SchedulingStyleOption {
  id: string;
  titleEn: string;
  titleId: string;
  descEn: string;
  descId: string;
}

export interface AdaptiveRescheduleOption {
  id: AdaptiveRescheduleMode;
  titleEn: string;
  titleId: string;
  descEn: string;
  descId: string;
}

export interface RhythmCapacitySectionProps {
  language: Language;
  startWorkTime: string;
  setStartWorkTime: (v: string) => void;
  endWorkTime: string;
  setEndWorkTime: (v: string) => void;
  quietHoursStart: string;
  setQuietHoursStart: (v: string) => void;
  quietHoursEnd: string;
  setQuietHoursEnd: (v: string) => void;
  restTimePerTask: number;
  setRestTimePerTask: (v: number) => void;
  isCustomRest: boolean;
  setIsCustomRest: (v: boolean) => void;
  customRestInput: string;
  setCustomRestInput: (v: string) => void;
  workingRhythm: string;
  onSelectRhythm: (rhythmId: string) => void;
  schedulingStyle: string;
  setSchedulingStyle: (style: string) => void;
  adaptiveRescheduleMode: AdaptiveRescheduleMode;
  onSelectAdaptiveRescheduleMode: (mode: AdaptiveRescheduleMode) => void;
  selectedWeekStart: WeekStartDay;
  onSelectWeekStart: (day: WeekStartDay) => void;
  rhythmOptions: RhythmOption[];
  schedulingStyleOptions: SchedulingStyleOption[];
}

const ADAPTIVE_RESCHEDULE_OPTIONS: readonly AdaptiveRescheduleOption[] = [
  {
    id: 'ask_confirmation',
    titleEn: 'Always Ask Confirmation',
    titleId: 'Selalu Minta Konfirmasi',
    descEn:
      'Displays a 1-click recommendation banner when schedules shift or overlap, keeping every adjustment under your approval.',
    descId:
      'Menampilkan banner rekomendasi 1-klik saat jadwal bergeser atau tumpang tindih, sehingga setiap perubahan tetap atas persetujuan Anda.',
  },
  {
    id: 'auto_shift_non_top3',
    titleEn: 'Auto-Shift Non-Top 3 Tasks',
    titleId: 'Geser Otomatis Tugas Non-Top 3',
    descEn:
      'Automatically moves regular tasks to the next open slot when an overlap happens, while keeping your Top 3 Priorities anchored.',
    descId:
      'Menggeser tugas reguler secara otomatis ke slot kosong berikutnya saat terjadi bentrok waktu, sambil menjaga 3 Prioritas Utama tetap aman.',
  },
] as const;

export const RhythmCapacitySection: React.FC<RhythmCapacitySectionProps> = ({
  language,
  startWorkTime,
  setStartWorkTime,
  endWorkTime,
  setEndWorkTime,
  quietHoursStart,
  setQuietHoursStart,
  quietHoursEnd,
  setQuietHoursEnd,
  restTimePerTask,
  setRestTimePerTask,
  isCustomRest,
  setIsCustomRest,
  customRestInput,
  setCustomRestInput,
  workingRhythm,
  onSelectRhythm,
  schedulingStyle,
  setSchedulingStyle,
  adaptiveRescheduleMode,
  onSelectAdaptiveRescheduleMode,
  selectedWeekStart,
  onSelectWeekStart,
  rhythmOptions,
  schedulingStyleOptions,
}) => {
  const rawWindowMinutes = calculateCapacityMinutes(startWorkTime, endWorkTime);
  const isExceedingAntiBurnoutCap = rawWindowMinutes > MAX_ANTI_BURNOUT_MINUTES;
  const effectiveCapacityMinutes = Math.min(MAX_ANTI_BURNOUT_MINUTES, rawWindowMinutes);
  const effectiveHoursLabel = (effectiveCapacityMinutes / 60).toFixed(1).replace('.0', '');
  const rawHoursLabel = (rawWindowMinutes / 60).toFixed(1).replace('.0', '');

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-bold text-slate-900">
          {language === 'id' ? 'Ritme Kerja dan Kapasitas' : 'Working Rhythm and Capacity'}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {language === 'id'
            ? 'Batas kapasitas maksimal harian menerapkan prinsip anti-burnout FoCient.'
            : 'Maximum daily capacity enforces FoCient anti-burnout principles.'}
        </p>
      </div>

      <div className="space-y-6">
        {/* Calculated Capacity + Anti-Burnout Guardrail (max 8h / 480 mins) */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <div className="flex items-center gap-1.5">
              <label className="text-xs font-semibold text-slate-800">
                {language === 'id' ? 'Kapasitas Fokus Harian Sehat' : 'Healthy Daily Focus Capacity'}
              </label>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang kapasitas kerja harian' : 'About daily work capacity'}
                text={
                  language === 'id'
                    ? 'Dihitung dari rentang jam mulai dan selesai kerja Anda dengan batas sehat 480 menit per hari agar energi dan kualitas fokus tetap terjaga.'
                    : 'Calculated from your work window with a healthy 480-minute daily cap to sustain focus quality and prevent burnout.'
                }
              />
            </div>

            <span
              className={`text-xs font-extrabold px-2.5 py-1 rounded-full border tabular-nums ${
                isExceedingAntiBurnoutCap
                  ? 'text-[#D97706] bg-amber-50 border-amber-200'
                  : 'text-[#0D9488] bg-teal-50 border-teal-200'
              }`}
            >
              {effectiveHoursLabel} {language === 'id' ? 'Jam' : 'Hours'} ({effectiveCapacityMinutes}{' '}
              {language === 'id' ? 'menit' : 'mins'})
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2">
            <span>
              {language === 'id'
                ? 'Rentang jam kerja aktif yang Anda tetapkan:'
                : 'Configured active work-hour window:'}
            </span>
            <span className="font-bold text-[#2563EB] shrink-0 tabular-nums">
              {startWorkTime || '09:00'} - {endWorkTime || '17:00'}
            </span>
          </div>

          {/* Warm Amber (#D97706) Anti-Burnout Gentle Warning when range > 480 mins */}
          {isExceedingAntiBurnoutCap && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-300 text-xs text-amber-900 leading-relaxed flex items-start gap-2.5 animate-fade-in"
            >
              <span
                className="w-2 h-2 rounded-full bg-[#D97706] mt-1.5 shrink-0"
                aria-hidden="true"
              />
              <div className="tabular-nums">
                <span className="font-bold text-[#D97706]">
                  {language === 'id' ? 'Perlindungan Anti-Burnout Aktif: ' : 'Anti-Burnout Guardrail Active: '}
                </span>
                {language === 'id'
                  ? `Rentang jam kerja Anda berdurasi ${rawHoursLabel} jam (${rawWindowMinutes} menit). Kapasitas fokus terjadwal otomatis dibatasi pada 8 jam (480 menit) agar ritme kerja tetap berkelanjutan dan waktu pemulihan terjaga.`
                  : `Your work window spans ${rawHoursLabel} hours (${rawWindowMinutes} mins). Scheduled focus capacity is gently capped at 8 hours (480 mins) to keep your daily pace sustainable and protect recovery.`}
              </div>
            </div>
          )}

          {/* Work Hours Range (1 field per row on mobile, 2 cols on sm+) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 pt-1">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="start-work">
                {language === 'id' ? 'Jam Mulai Kerja' : 'Start Work Time'}
              </label>
              <TimePicker24 id="start-work" value={startWorkTime} onChange={setStartWorkTime} language={language} size="lg" />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="end-work">
                {language === 'id' ? 'Jam Selesai Kerja' : 'End Work Time'}
              </label>
              <TimePicker24 id="end-work" value={endWorkTime} onChange={setEndWorkTime} language={language} size="lg" />
            </div>
          </div>
        </div>

        {/* Quiet Hours */}
        <div className="space-y-2.5 pt-4 border-t border-slate-100">
          <div>
            <div className="flex items-center gap-1.5">
              <label className="text-xs font-semibold text-slate-800">
                {language === 'id' ? 'Jam Tenang' : 'Quiet Hours'}
              </label>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang Jam Tenang' : 'About Quiet Hours'}
                text={
                  language === 'id'
                    ? 'Melindungi jam istirahat Anda. Penjadwalan otomatis dan pembuatan tugas menghindari rentang jam ini agar waktu pemulihan tetap terjaga.'
                    : 'Protects your recovery window. Auto-scheduling and task creation avoid placing tasks inside this range.'
                }
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {language === 'id'
                ? 'Rentang waktu istirahat yang dilindungi agar bebas dari penjadwalan tugas.'
                : 'Protected rest window kept free of scheduled tasks.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {language === 'id' ? 'Mulai Jam Tenang' : 'Quiet Start Time'}
              </label>
              <TimePicker24 value={quietHoursStart} onChange={setQuietHoursStart} language={language} size="lg" />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {language === 'id' ? 'Selesai Jam Tenang' : 'Quiet End Time'}
              </label>
              <TimePicker24 value={quietHoursEnd} onChange={setQuietHoursEnd} language={language} size="lg" />
            </div>
          </div>
        </div>

        {/* Default Rest Break per Task */}
        <div className="space-y-2.5 pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  {language === 'id' ? 'Jeda Istirahat Bawaan per Tugas' : 'Default Rest Break per Task'}
                </label>
                <InfoTooltip
                  align="left"
                  label={language === 'id' ? 'Tentang jeda istirahat bawaan' : 'About default rest break'}
                  text={
                    language === 'id'
                      ? 'Durasi jeda bawaan yang otomatis disisipkan di antara tugas agar Anda tetap segar tanpa membebani persentase kapasitas.'
                      : 'Default rest buffer inserted between tasks so you stay refreshed without inflating your capacity percentage.'
                  }
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {language === 'id'
                  ? 'Jeda singkat antar tugas untuk memulihkan fokus.'
                  : 'Short buffer between tasks to recharge focus.'}
              </p>
            </div>
            <span className="text-xs font-bold text-[#0D9488] tabular-nums shrink-0">
              {restTimePerTask} {language === 'id' ? 'menit' : 'mins'}
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none no-scrollbar touch-pan-x whitespace-nowrap">
            {[0, 5, 10, 15, 30, 45].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  setRestTimePerTask(mins);
                  setIsCustomRest(false);
                  setCustomRestInput('');
                }}
                className={`shrink-0 min-w-[60px] px-3.5 py-2 rounded-xl border text-xs font-bold transition-all tabular-nums ${
                  !isCustomRest && restTimePerTask === mins
                    ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {mins}m
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setIsCustomRest(true);
                if (!customRestInput && restTimePerTask) {
                  setCustomRestInput(String(restTimePerTask));
                }
              }}
              className={`shrink-0 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all ${
                isCustomRest
                  ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {language === 'id' ? 'Kustom' : 'Custom'}
            </button>
          </div>

          {isCustomRest && (
            <div className="flex items-center gap-2 pt-1 animate-fade-in">
              <input
                type="number"
                min="0"
                max="60"
                autoFocus
                value={customRestInput}
                onChange={(e) => {
                  setCustomRestInput(e.target.value);
                  const parsed = Number.parseInt(e.target.value, 10);
                  if (!Number.isNaN(parsed) && parsed >= 0) {
                    setRestTimePerTask(Math.min(60, parsed));
                  }
                }}
                placeholder={language === 'id' ? 'Masukkan jeda (0 - 60)' : 'Enter break (0 - 60)'}
                className="w-44 h-9 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#2563EB]"
              />
              <span className="text-xs text-slate-500 font-medium">{language === 'id' ? 'Menit' : 'Minutes'}</span>
            </div>
          )}
        </div>

        {/* Daily Energy Rhythm Archetype (Radio Cards) */}
        <div className="space-y-2.5 pt-4 border-t border-slate-100">
          <div>
            <div className="flex items-center gap-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                {language === 'id' ? 'Ritme Energi Harian' : 'Daily Energy Rhythm'}
              </label>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang ritme energi harian' : 'About daily energy rhythm'}
                text={
                  language === 'id'
                    ? 'Menentukan jam puncak fokus Anda. Tugas intensitas tinggi didahulukan masuk ke jam puncak, sedangkan tugas ringan ditempatkan di luar jam puncak.'
                    : 'Defines your peak focus window. High-intensity tasks are prioritized into peak hours while lighter tasks move outside peak hours.'
                }
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {language === 'id'
                ? 'Jam energi terbaik Anda untuk pekerjaan yang membutuhkan fokus mendalam.'
                : 'Your natural peak energy hours for focused work.'}
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label={language === 'id' ? 'Ritme Energi Harian' : 'Daily Energy Rhythm'}
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            {rhythmOptions.map((r) => {
              const isSelected = workingRhythm === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectRhythm(r.id)}
                  className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between ${
                    isSelected
                      ? 'bg-blue-50/80 border-[#2563EB] ring-2 ring-blue-500/20 shadow-xs'
                      : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold text-slate-900">
                        {language === 'id' ? r.titleId : r.titleEn}
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          isSelected ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'
                        }`}
                        aria-hidden="true"
                      >
                        {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                    </div>
                    <span className="inline-block text-[10px] font-bold text-[#2563EB] bg-blue-100/70 px-2 py-0.5 rounded-full mb-2 tabular-nums">
                      {r.badge}
                    </span>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {language === 'id' ? r.descId : r.descEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scheduling Style (Radio Cards) */}
        <div className="space-y-2.5 pt-4 border-t border-slate-100">
          <div>
            <div className="flex items-center gap-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                {language === 'id' ? 'Gaya Penjadwalan' : 'Scheduling Style'}
              </label>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang gaya penjadwalan' : 'About scheduling style'}
                text={
                  language === 'id'
                    ? 'Terstruktur mengelompokkan tugas berat di awal jam puncak secara berurutan; Fleksibel menyelingi tugas berat dan ringan agar energi tidak cepat habis.'
                    : 'Structured clusters heavy tasks sequentially at peak start; Flexible alternates heavy and light tasks for balanced pacing.'
                }
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {language === 'id'
                ? 'Pendekatan urutan blok fokus yang paling sesuai dengan cara kerja Anda.'
                : 'How you prefer to sequence and pace your focus blocks.'}
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label={language === 'id' ? 'Gaya Penjadwalan' : 'Scheduling Style'}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {schedulingStyleOptions.map((s) => {
              const isSelected = schedulingStyle === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSchedulingStyle(s.id)}
                  className={`p-4 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                    isSelected
                      ? 'bg-blue-50/80 border-[#2563EB] ring-2 ring-blue-500/20 shadow-xs'
                      : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      {language === 'id' ? s.titleId : s.titleEn}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {language === 'id' ? s.descId : s.descEn}
                    </p>
                  </div>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                      isSelected ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'
                    }`}
                    aria-hidden="true"
                  >
                    {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Adaptive Rescheduling Behavior (Radio Cards) */}
        <div className="space-y-2.5 pt-4 border-t border-slate-100">
          <div>
            <div className="flex items-center gap-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                {language === 'id' ? 'Perilaku Penjadwalan Ulang Adaptif' : 'Adaptive Rescheduling Behavior'}
              </label>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang penjadwalan ulang adaptif' : 'About adaptive rescheduling'}
                text={
                  language === 'id'
                    ? 'Mengatur cara sistem merespons saat jadwal bergeser atau terjadi tumpang tindih waktu antar tugas.'
                    : 'Controls how FoCient responds when your schedule shifts or tasks overlap on the timeline.'
                }
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {language === 'id'
                ? 'Pilih apakah pergeseran jadwal selalu meminta konfirmasi atau menggeser tugas reguler otomatis.'
                : 'Choose whether schedule shifts always ask for approval or automatically move non-Top 3 tasks.'}
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label={language === 'id' ? 'Perilaku Penjadwalan Ulang Adaptif' : 'Adaptive Rescheduling Behavior'}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {ADAPTIVE_RESCHEDULE_OPTIONS.map((opt) => {
              const isSelected = adaptiveRescheduleMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectAdaptiveRescheduleMode(opt.id)}
                  className={`p-4 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                    isSelected
                      ? 'bg-teal-50/70 border-[#0D9488] ring-2 ring-teal-500/20 shadow-xs'
                      : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      {language === 'id' ? opt.titleId : opt.titleEn}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {language === 'id' ? opt.descId : opt.descEn}
                    </p>
                  </div>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                      isSelected ? 'border-[#0D9488] bg-[#0D9488]' : 'border-slate-300 bg-white'
                    }`}
                    aria-hidden="true"
                  >
                    {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Week Start Day (Radio Cards) */}
        <div className="space-y-2.5 pt-4 border-t border-slate-100">
          <div>
            <label className="block text-xs font-semibold text-slate-800">
              {language === 'id' ? 'Hari Awal Pekan' : 'Week Start Day'}
            </label>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {language === 'id'
                ? 'Tentukan hari pertama dalam siklus 7 hari untuk pemantauan kapasitas dan kalender.'
                : 'Choose whether your 7-day schedule cycle begins on Monday or Sunday.'}
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label={language === 'id' ? 'Hari Awal Pekan' : 'Week Start Day'}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <button
              type="button"
              role="radio"
              aria-checked={selectedWeekStart === 'monday'}
              onClick={() => onSelectWeekStart('monday')}
              className={`p-4 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                selectedWeekStart === 'monday'
                  ? 'bg-blue-50/80 border-[#2563EB] ring-2 ring-blue-500/20 shadow-xs'
                  : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="text-xs font-bold text-slate-900 mb-0.5">
                  {language === 'id' ? 'Senin (Sen - Min)' : 'Monday (Mon - Sun)'}
                </div>
                <p className="text-[11px] text-slate-500">
                  {language === 'id' ? 'Pekan kerja standar' : 'Standard work week'}
                </p>
              </div>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                  selectedWeekStart === 'monday' ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'
                }`}
                aria-hidden="true"
              >
                {selectedWeekStart === 'monday' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={selectedWeekStart === 'sunday'}
              onClick={() => onSelectWeekStart('sunday')}
              className={`p-4 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                selectedWeekStart === 'sunday'
                  ? 'bg-blue-50/80 border-[#2563EB] ring-2 ring-blue-500/20 shadow-xs'
                  : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="text-xs font-bold text-slate-900 mb-0.5">
                  {language === 'id' ? 'Minggu (Min - Sab)' : 'Sunday (Sun - Sat)'}
                </div>
                <p className="text-[11px] text-slate-500">
                  {language === 'id' ? 'Pekan kalender tradisional' : 'Traditional calendar cycle'}
                </p>
              </div>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                  selectedWeekStart === 'sunday' ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'
                }`}
                aria-hidden="true"
              >
                {selectedWeekStart === 'sunday' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
