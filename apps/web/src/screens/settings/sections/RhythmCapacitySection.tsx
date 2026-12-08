'use client';

import React from 'react';
import { calculateCapacityMinutes, type WeekStartDay } from '../../../lib/date-utils.js';
import { TimePicker24 } from '../../../components/primitive/TimePicker24.js';
import { InfoTooltip } from '../../../components/primitive/InfoTooltip.js';
import type { Language } from '../../../state/focient-store.js';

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
  selectedWeekStart: WeekStartDay;
  onSelectWeekStart: (day: WeekStartDay) => void;
  rhythmOptions: RhythmOption[];
  schedulingStyleOptions: SchedulingStyleOption[];
}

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
  selectedWeekStart,
  onSelectWeekStart,
  rhythmOptions,
  schedulingStyleOptions,
}) => {
  const capacityMinutes = calculateCapacityMinutes(startWorkTime, endWorkTime);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-3">
        <h2 className="text-base font-bold text-slate-900">
          {language === 'id' ? 'Ritme Kerja dan Kapasitas' : 'Working Rhythm and Capacity'}
        </h2>
        <p className="text-xs text-slate-500">
          {language === 'id'
            ? 'Batas kapasitas maksimal harian menerapkan prinsip anti-burnout FoCient.'
            : 'Maximum daily capacity enforces FoCient anti-burnout principles.'}
        </p>
      </div>

      <div className="space-y-4">
        {/* Calculated Capacity from Schedule Window */}
        <div>
          <div className="flex justify-between items-center mb-1.5">
            <div className="flex items-center gap-1.5">
              <label className="text-xs font-semibold text-slate-700">
                {language === 'id' ? 'Kapasitas Kerja Harian Terhitung' : 'Calculated Daily Work Capacity'}
              </label>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang kapasitas kerja harian' : 'About daily work capacity'}
                text={
                  language === 'id'
                    ? 'Dihitung otomatis dari rentang jam mulai dan selesai kerja. Sistem penjadwalan menggunakan batas ini untuk mendahulukan tugas penting dan menyarankan pergeseran jika beban melebihi kapasitas.'
                    : 'Calculated from your start and end work hours. The scheduler uses this window to prioritize key tasks and recommend deferring overflow.'
                }
              />
            </div>
            <span className="text-xs font-extrabold text-blue-700 tabular-nums">
              {(capacityMinutes / 60).toFixed(1).replace('.0', '')} {language === 'id' ? 'Jam' : 'Hours'} ({capacityMinutes}{' '}
              {language === 'id' ? 'menit' : 'mins'})
            </span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2">
            <span>
              {language === 'id'
                ? 'Dihitung otomatis dari rentang jam kerja Anda.'
                : 'Calculated automatically from your work hours.'}
            </span>
            <span className="font-bold text-blue-700 shrink-0 tabular-nums">
              {startWorkTime || '00:00'} - {endWorkTime || '00:00'}
            </span>
          </div>
        </div>

        {/* Work Hours Range (1 field per row on mobile, 2 cols on sm+) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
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

        {/* Quiet Hours */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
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
                    ? 'Melindungi jam istirahat Anda. Penjadwalan otomatis dan pengisian tugas akan menghindari rentang jam ini agar waktu pemulihan tetap terjaga.'
                    : 'Protects your recovery window. Auto-scheduling and task creation avoid placing tasks inside this range.'
                }
              />
            </div>
            <p className="text-[11px] text-slate-500">
              {language === 'id'
                ? 'Rentang waktu istirahat yang dilindungi agar tidak ada tugas yang dijadwalkan.'
                : 'Protected rest window where no tasks can be scheduled.'}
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
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between">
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
                      ? 'Durasi jeda bawaan yang otomatis disisipkan di antara tugas agar Anda tetap segar dan tidak cepat lelah.'
                      : 'Default rest break added between tasks during scheduling so you stay refreshed and avoid fatigue.'
                  }
                />
              </div>
              <p className="text-[11px] text-slate-500">
                {language === 'id'
                  ? 'Jeda singkat di antara tugas untuk memulihkan energi dan mencegah kelelahan.'
                  : 'Short break between tasks to recharge and prevent fatigue.'}
              </p>
            </div>
            <span className="text-xs font-bold text-blue-700 tabular-nums">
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
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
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
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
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
                max="180"
                autoFocus
                value={customRestInput}
                onChange={(e) => {
                  setCustomRestInput(e.target.value);
                  const parsed = parseInt(e.target.value, 10);
                  if (!isNaN(parsed) && parsed >= 0) {
                    setRestTimePerTask(parsed);
                  }
                }}
                placeholder={language === 'id' ? 'Masukkan jeda (menit)' : 'Enter break (minutes)'}
                className="w-44 h-9 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <span className="text-xs text-slate-500 font-medium">{language === 'id' ? 'Menit' : 'Minutes'}</span>
            </div>
          )}
        </div>

        {/* Daily Energy Rhythm Archetype */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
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
            <p className="text-[11px] text-slate-500">
              {language === 'id'
                ? 'Jam energi terbaik Anda untuk pekerjaan yang membutuhkan fokus.'
                : 'Your natural peak energy hours for focused work.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {rhythmOptions.map((r) => {
              const isSelected = workingRhythm === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRhythm(r.id)}
                  className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                    isSelected
                      ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                      : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-900">
                        {language === 'id' ? r.titleId : r.titleEn}
                      </span>
                      {isSelected && (
                        <span className="text-[10px] font-bold text-blue-700">
                          {language === 'id' ? 'Dipilih' : 'Active'}
                        </span>
                      )}
                    </div>
                    <span className="inline-block text-[10px] font-bold text-blue-700 bg-blue-100/60 px-2 py-0.5 rounded-full mb-2">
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

        {/* Scheduling Style */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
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
            <p className="text-[11px] text-slate-500">
              {language === 'id'
                ? 'Pendekatan alokasi waktu kerja yang paling sesuai dengan preferensi Anda.'
                : 'How you prefer to sequence and structure your working blocks.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {schedulingStyleOptions.map((s) => {
              const isSelected = schedulingStyle === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSchedulingStyle(s.id)}
                  className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between ${
                    isSelected
                      ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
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
                  {isSelected && (
                    <span className="text-[10px] font-bold text-blue-700 shrink-0 ml-2">
                      {language === 'id' ? 'Dipilih' : 'Active'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Week Start Day */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-semibold text-slate-800">
              {language === 'id' ? 'Hari Awal Pekan' : 'Week Start Day'}
            </label>
            <p className="text-[11px] text-slate-500">
              {language === 'id'
                ? 'Tentukan hari pertama dalam sepekan untuk pemantauan kapasitas dan kalender.'
                : 'Choose whether your 7-day schedule cycle begins on Monday or Sunday.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSelectWeekStart('monday')}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between ${
                selectedWeekStart === 'monday'
                  ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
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
              {selectedWeekStart === 'monday' && (
                <span className="text-[10px] font-bold text-blue-700 shrink-0 ml-2">
                  {language === 'id' ? 'Dipilih' : 'Active'}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectWeekStart('sunday')}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between ${
                selectedWeekStart === 'sunday'
                  ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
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
              {selectedWeekStart === 'sunday' && (
                <span className="text-[10px] font-bold text-blue-700 shrink-0 ml-2">
                  {language === 'id' ? 'Dipilih' : 'Active'}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
