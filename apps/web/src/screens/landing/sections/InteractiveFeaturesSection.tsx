'use client';

import React, { useState } from 'react';
import type { Language } from '../../../state/focient-store.js';
import {
  CheckIcon,
  ClockIcon,
  AlertTriangleIcon,
  RotateCcwIcon,
  SunIcon,
  MoonIcon,
} from '../../../components/icons/index.js';

export interface InteractiveFeaturesSectionProps {
  language: Language;
}

export const InteractiveFeaturesSection: React.FC<InteractiveFeaturesSectionProps> = ({ language }) => {
  const [isFeature2Rebalanced, setIsFeature2Rebalanced] = useState(false);
  const [simulatedMinutes, setSimulatedMinutes] = useState(312);
  const maxCapacityMinutes = 480;
  const simulatedPercent = Math.min(100, Math.round((simulatedMinutes / maxCapacityMinutes) * 100));
  const [activeChronotype, setActiveChronotype] = useState<'early' | 'steady' | 'night'>('steady');
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(2);

  const weeklyBars = [
    { day: language === 'id' ? 'Sen' : 'Mon', fullDay: language === 'id' ? 'Senin' : 'Monday', pct: 65, buffer: language === 'id' ? '1j' : '1.0h' },
    { day: language === 'id' ? 'Sel' : 'Tue', fullDay: language === 'id' ? 'Selasa' : 'Tuesday', pct: 70, buffer: language === 'id' ? '1j 10m' : '1.2h' },
    { day: language === 'id' ? 'Rab' : 'Wed', fullDay: language === 'id' ? 'Rabu' : 'Wednesday', pct: 85, buffer: language === 'id' ? '48m' : '0.8h' },
    { day: language === 'id' ? 'Kam' : 'Thu', fullDay: language === 'id' ? 'Kamis' : 'Thursday', pct: 60, buffer: language === 'id' ? '1j 30m' : '1.5h' },
    { day: language === 'id' ? 'Jum' : 'Fri', fullDay: language === 'id' ? 'Jumat' : 'Friday', pct: 55, buffer: language === 'id' ? '1j 30m' : '1.5h' },
    { day: language === 'id' ? 'Sab' : 'Sat', fullDay: language === 'id' ? 'Sabtu' : 'Saturday', pct: 20, buffer: language === 'id' ? '2j' : '2.0h' },
    { day: language === 'id' ? 'Min' : 'Sun', fullDay: language === 'id' ? 'Minggu' : 'Sunday', pct: 15, buffer: language === 'id' ? '2j' : '2.0h' },
  ];

  return (
    <>
      {/* FEATURE 1: Single-Task Cognitive Flow */}
      <section
        id="features"
        className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-white py-16 lg:py-24 scroll-mt-16"
      >
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {language === 'id' ? 'Fokus Satu Tugas Sampai Selesai' : 'Focus on One Task at a Time'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {language === 'id'
                  ? 'Tinggalkan kebiasaan berpindah-pindah tugas yang menguras konsentrasi. FoCient mengarahkan perhatian Anda pada satu tugas aktif di layar, lengkap dengan pengatur waktu dan jeda istirahat.'
                  : 'Stop jumping between tasks and losing focus. FoCient spotlights just one task at a time, complete with a clean timer and automatic break times.'}
              </p>
              <div className="space-y-2.5 text-xs text-slate-700 font-semibold">
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-blue-600 shrink-0" />
                  <span>{language === 'id' ? 'Satu tugas utama yang menjadi fokus di layar' : 'One spotlighted task at a time'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-blue-600 shrink-0" />
                  <span>{language === 'id' ? 'Maksimal 3 tugas prioritas per hari agar tetap terkelola' : 'Max 3 main priorities a day so you never feel overwhelmed'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-blue-600 shrink-0" />
                  <span>{language === 'id' ? 'Bebas gangguan dan notifikasi berisik' : 'Distraction-free ambient workspace'}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="p-6 rounded-3xl bg-slate-50 border border-slate-200 shadow-sm space-y-4 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>{language === 'id' ? 'FOKUS HARI INI' : "TODAY'S FOCUS"}</span>
                  <span className="text-blue-600 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
                    <span>{language === 'id' ? 'SEDANG BERJALAN' : 'IN PROGRESS'}</span>
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-white border-2 border-blue-600 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-md border border-blue-600 bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <CheckIcon size="xs" strokeWidth={3} />
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-700">
                        {language === 'id' ? '#1 Prioritas' : '#1 Priority'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full shrink-0 bg-[#2563EB]" />
                        <span className="text-xs font-semibold text-slate-600">
                          {language === 'id' ? 'Fokus' : 'Focus'}
                        </span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                        {language === 'id' ? 'Tinggi' : 'High'}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                      {language === 'id' ? '+10m jeda istirahat' : '+10m break'}
                    </span>
                  </div>
                  <div className="text-base font-bold text-slate-900">
                    {language === 'id' ? 'Bereskan Laporan Mingguan' : 'Finish Weekly Report'}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-slate-500 font-medium flex items-center gap-1.5">
                      <ClockIcon size="xs" />
                      <span>10:00 - 10:45 (45m)</span>
                    </span>
                    <span className="font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 tabular-nums">
                      {language === 'id' ? '25:00 fokus' : '25:00 focus'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pl-2 text-xs text-teal-700 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0" />
                  <span>
                    {language === 'id'
                      ? 'Istirahat 10 menit otomatis dijadwalkan setelah tugas ini'
                      : '10 min restorative break automatically scheduled after this'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURE 2: Guilt-Free Adaptive Rescheduling */}
      <section
        id="feature-2"
        className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-[#F8FAFC] py-16 lg:py-24 scroll-mt-16"
      >
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 lg:order-2 space-y-5">
              <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {language === 'id'
                  ? 'Jadwal Bergeser? Tenang, Otomatis Menyesuaikan'
                  : 'Schedule Shifted? Easily Adjust in One Tap'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {language === 'id'
                  ? 'Rencana bisa berubah kapan saja. Meeting molor atau ada urusan mendadak itu hal biasa. FoCient otomatis menggeser jadwal tugas berikutnya dengan jeda istirahat yang pas, tanpa tanda merah dan tanpa rasa bersalah.'
                  : 'Life happens. Meetings run long and unexpected things pop up. FoCient automatically shifts your next tasks with healthy rest breaks, with no alarming red alerts and no guilt.'}
              </p>
              <div className="space-y-2.5 text-xs text-slate-700 font-semibold">
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-amber-600 shrink-0" />
                  <span>{language === 'id' ? 'Warna oranye hangat yang ramah, bukan merah yang bikin panik' : 'Gentle warm amber alerts instead of stressful reds'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-amber-600 shrink-0" />
                  <span>{language === 'id' ? 'Saran geser waktu 10–25 menit yang otomatis pas' : 'Automatic 10–25 min buffer shift suggestions'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-amber-600 shrink-0" />
                  <span>{language === 'id' ? 'Tinggal klik "Nanti Dulu" atau "Sesuaikan Sekarang"' : 'One click to "Keep Schedule" or "Adjust Now"'}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 lg:order-1">
              <div className="p-6 rounded-3xl bg-amber-50/70 border border-amber-200 shadow-sm space-y-4 hover:shadow-md transition-shadow">
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                    <AlertTriangleIcon size="sm" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-amber-900">
                      {language === 'id' ? 'Ada Jadwal yang Bertabrakan' : 'Schedule Overlap Detected'}
                    </h4>
                    <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                      {language === 'id'
                        ? 'Jadwal "Review Tugas" dan "Diskusi Tim" bertabrakan. Anda dapat menyesuaikannya dengan tenang tanpa rasa bersalah.'
                        : 'Schedule overlap detected between "Task Review" and "Team Sync". Adjust now to stay calm and guilt-free.'}
                    </p>
                  </div>
                </div>

                <div
                  className={`p-4 rounded-xl bg-white border transition-all duration-300 space-y-2 text-xs ${
                    isFeature2Rebalanced ? 'border-emerald-300 ring-2 ring-emerald-100' : 'border-amber-200'
                  }`}
                >
                  <div className="font-bold text-slate-900 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-[#0284C7]" />
                      <span>{language === 'id' ? 'Diskusi Tim' : 'Team Sync'}</span>
                    </div>
                    {isFeature2Rebalanced && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        {language === 'id' ? 'Terselesaikan' : 'Resolved'}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500 flex items-center gap-2 pt-0.5">
                    <span className={`line-through text-slate-400 ${isFeature2Rebalanced ? 'opacity-40' : ''}`}>14:00 - 14:25</span>
                    <span>→</span>
                    <span className="font-bold text-emerald-700">
                      14:40 - 15:05 ({language === 'id' ? '+15m jeda istirahat' : '+15m break'})
                    </span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 text-xs font-bold pt-1">
                  {isFeature2Rebalanced ? (
                    <button
                      type="button"
                      onClick={() => setIsFeature2Rebalanced(false)}
                      className="px-4 py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 active:scale-95 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <CheckIcon size="xs" />
                      <span>{language === 'id' ? 'Jadwal Pas! (Klik Reset Demo)' : 'Adjusted! (Reset Demo)'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsFeature2Rebalanced(false)}
                        className="px-3.5 py-2 rounded-xl text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer font-semibold"
                      >
                        {language === 'id' ? 'Nanti Dulu' : 'Later'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFeature2Rebalanced(true)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                      >
                        <RotateCcwIcon size="xs" />
                        <span>{language === 'id' ? 'Sesuaikan Sekarang' : 'Adjust Now'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURE 3: Dynamic Workload Capacity Meter */}
      <section
        id="feature-3"
        className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-white py-16 lg:py-24 scroll-mt-16"
      >
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {language === 'id' ? 'Ketahui Batas Beban Kerja Harian Anda' : 'Know Your Daily Workload Limit'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {language === 'id'
                  ? 'Kapasitas harian Anda dihitung dari jam mulai dan selesai kerja yang Anda tentukan. Saat jadwal mulai padat, FoCient memberi peringatan lembut agar sisa tugas dapat dipindahkan ke hari esok.'
                  : 'Your daily capacity is based on your own working hours. If your day gets too packed, FoCient gives a gentle nod to move extra tasks to tomorrow.'}
              </p>
              <div className="space-y-2.5 text-xs text-slate-700 font-semibold">
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-teal-600 shrink-0" />
                  <span>{language === 'id' ? 'Disesuaikan dengan jam mulai dan selesai kerja Anda' : 'Matches the work start and end hours you choose'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-teal-600 shrink-0" />
                  <span>{language === 'id' ? 'Perubahan warna halus tanpa tanda merah yang memicu cemas' : 'Gentle color transitions without any stressful red badges'}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="p-6 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-5 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold text-slate-500 block mb-0.5">
                      {language === 'id' ? 'Beban Kerja Hari Ini' : 'Today Workload'}
                    </span>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{simulatedPercent}%</div>
                  </div>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full border transition-colors ${
                      simulatedPercent > 90
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    {simulatedPercent > 90
                      ? language === 'id'
                        ? 'Mulai Padat'
                        : 'Near Capacity'
                      : language === 'id'
                      ? 'Pas & Sehat'
                      : 'Optimal'}{' '}
                    ({simulatedMinutes}m / 480m)
                  </span>
                </div>

                <div className="w-full bg-slate-100 h-3.5 rounded-full overflow-hidden p-0.5">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      simulatedPercent > 90 ? 'bg-amber-500' : simulatedPercent > 70 ? 'bg-blue-600' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(simulatedPercent, 100)}%` }}
                  />
                </div>

                <div className="flex items-center gap-2 pt-0.5 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold border border-rose-200">
                    2 {language === 'id' ? 'Tinggi' : 'High'}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 font-semibold border border-sky-200">
                    3 {language === 'id' ? 'Sedang' : 'Medium'}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                    1 {language === 'id' ? 'Rendah' : 'Low'}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>{language === 'id' ? 'Coba Geser Simulasi Menit Tugas:' : 'Simulate Task Minutes:'}</span>
                    <span className="font-bold text-slate-800 tabular-nums">{simulatedMinutes} min</span>
                  </div>
                  <input
                    type="range"
                    min="60"
                    max="600"
                    step="15"
                    value={simulatedMinutes}
                    onChange={(e) => setSimulatedMinutes(Number(e.target.value))}
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600 flex items-center justify-center gap-2">
                  {simulatedPercent > 90 ? (
                    <>
                      <AlertTriangleIcon size="xs" className="text-amber-600 shrink-0" />
                      <span>
                        {language === 'id'
                          ? 'Mulai padat: Pertimbangkan menggeser tugas tambahan ke esok hari agar energi tetap terjaga.'
                          : 'Getting full: Consider moving extra tasks to tomorrow.'}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckIcon size="xs" className="text-emerald-600 shrink-0" />
                      <span>
                        {language === 'id'
                          ? 'Beban kerja aman: Waktu kerja dan istirahat seimbang.'
                          : 'Optimal workload: Balanced pace with plenty of rest.'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURE 4: Circadian Rhythm & Chronotype Pacing */}
      <section
        id="feature-4"
        className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-[#F8FAFC] py-16 lg:py-24 scroll-mt-16"
      >
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 lg:order-2 space-y-5">
              <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {language === 'id' ? 'Bekerja Selaras dengan Ritme Energi Anda' : 'Work When You Are at Your Best'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {language === 'id'
                  ? 'Setiap orang memiliki jam paling produktif yang berbeda. Kerjakan tugas intensitas tinggi saat energi Anda di puncak, dan simpan tugas ringan saat energi mulai menurun.'
                  : 'Everyone has different peak hours. Do your toughest thinking when your energy is highest, and save easy chores for when you feel tired.'}
              </p>
              <div className="space-y-2.5 text-xs text-slate-700 font-semibold">
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-purple-600 shrink-0" />
                  <span>{language === 'id' ? '3 pilihan ritme: Ritme Pagi, Ritme Stabil, atau Ritme Malam' : '3 rhythm choices: Morning Rhythm, Steady Rhythm, or Evening Rhythm'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-purple-600 shrink-0" />
                  <span>{language === 'id' ? 'Penjadwalan otomatis menyesuaikan ritme energi pilihan Anda' : 'Smart scheduling adapts to your chosen energy rhythm'}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 lg:order-1">
              <div className="p-6 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-4 hover:shadow-md transition-shadow">
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'early' as const, label: language === 'id' ? 'Ritme Pagi' : 'Morning Rhythm', time: '06:00 - 14:00', icon: <SunIcon size="sm" className="text-amber-500 mx-auto mb-1" /> },
                    { id: 'steady' as const, label: language === 'id' ? 'Ritme Stabil' : 'Steady Rhythm', time: '09:00 - 17:00', icon: <ClockIcon size="sm" className="text-blue-500 mx-auto mb-1" /> },
                    { id: 'night' as const, label: language === 'id' ? 'Ritme Malam' : 'Evening Rhythm', time: '14:00 - 22:00', icon: <MoonIcon size="sm" className="text-indigo-500 mx-auto mb-1" /> },
                  ].map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveChronotype(c.id)}
                      className={`p-3 rounded-2xl text-center border transition-all cursor-pointer ${
                        activeChronotype === c.id
                          ? 'bg-purple-50/80 border-purple-500 shadow-sm text-purple-900 font-bold ring-2 ring-purple-100'
                          : 'bg-slate-50/70 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <div>{c.icon}</div>
                      <div className="text-xs">{c.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{c.time}</div>
                    </button>
                  ))}
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    {activeChronotype === 'early' && (
                      <>
                        <SunIcon size="xs" className="text-amber-500 shrink-0" />
                        <span>{language === 'id' ? 'Paling pas fokus berat di jam 07:00 - 10:00 pagi' : 'High focus best at 07:00 - 10:00 AM'}</span>
                      </>
                    )}
                    {activeChronotype === 'steady' && (
                      <>
                        <ClockIcon size="xs" className="text-blue-500 shrink-0" />
                        <span>{language === 'id' ? 'Paling pas fokus berat di jam 10:00 - 13:00 siang' : 'High focus best at 10:00 AM - 1:00 PM'}</span>
                      </>
                    )}
                    {activeChronotype === 'night' && (
                      <>
                        <MoonIcon size="xs" className="text-indigo-500 shrink-0" />
                        <span>{language === 'id' ? 'Paling pas fokus berat di jam 16:00 - 20:00 malam' : 'High focus best at 4:00 - 8:00 PM'}</span>
                      </>
                    )}
                  </div>
                  <p className="text-slate-500 text-[11px] leading-relaxed">
                    {language === 'id'
                      ? 'FoCient akan bantu taruh tugas penting di jam-jam penuh energi ini.'
                      : 'FoCient helps schedule high-priority tasks during your peak hours.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURE 5: Weekly Reflection & Insights */}
      <section
        id="feature-5"
        className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-white py-16 lg:py-24 scroll-mt-16"
      >
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {language === 'id' ? 'Tinjau Refleksi Mingguan Anda dengan Tenang' : 'Check Your Weekly Progress Without Stress'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {language === 'id'
                  ? 'Tidak ada hitungan "streak" atau hukuman ketika Anda beristirahat. FoCient menampilkan seberapa baik Anda menjaga keseimbangan kerja dan istirahat sepanjang pekan.'
                  : 'No toxic streaks or punishment for taking days off. FoCient shows how well you took care of rest breaks and kept your mind clear throughout the week.'}
              </p>
              <div className="space-y-2.5 text-xs text-slate-700 font-semibold">
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-emerald-600 shrink-0" />
                  <span>{language === 'id' ? 'Pantau beban kerja 7 hari tanpa rasa bersalah' : 'View your 7-day workload distribution without guilt'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckIcon size="xs" className="text-emerald-600 shrink-0" />
                  <span>{language === 'id' ? 'Lihat total waktu istirahat yang berhasil Anda jaga' : 'See your total restorative rest time protected'}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="p-6 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-4 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>{language === 'id' ? 'BEBAN KERJA MINGGU INI' : 'WEEKLY WORKLOAD'}</span>
                  <span className="text-emerald-600">{language === 'id' ? 'RITME SEHAT' : 'HEALTHY PACE'}</span>
                </div>

                <div className="grid grid-cols-7 gap-2 pt-2 items-end h-28">
                  {weeklyBars.map((d, i) => (
                    <div
                      key={d.day}
                      onClick={() => setSelectedDayIndex(i)}
                      className="flex flex-col items-center gap-1 h-full justify-end cursor-pointer group"
                      title={
                        language === 'id'
                          ? `${d.fullDay}: ${d.pct}% beban kerja, ${d.buffer} jeda istirahat`
                          : `${d.fullDay}: ${d.pct}% workload, ${d.buffer} rest break`
                      }
                    >
                      <span
                        className={`text-[10px] transition-colors tabular-nums ${
                          selectedDayIndex === i ? 'text-blue-600 font-bold' : 'text-slate-400 group-hover:text-slate-700'
                        }`}
                      >
                        {d.pct}%
                      </span>
                      <div
                        className={`w-full rounded-t-md h-16 flex items-end overflow-hidden transition-all ${
                          selectedDayIndex === i ? 'bg-blue-100 ring-2 ring-blue-500' : 'bg-slate-100 group-hover:bg-slate-200'
                        }`}
                      >
                        <div
                          className={`w-full rounded-t-md transition-all duration-300 ${
                            selectedDayIndex === i ? 'bg-blue-600 shadow-sm' : 'bg-blue-500 group-hover:bg-blue-600'
                          }`}
                          style={{ height: `${d.pct}%` }}
                        />
                      </div>
                      <span
                        className={`text-[11px] font-bold transition-colors ${
                          selectedDayIndex === i ? 'text-blue-700' : 'text-slate-600'
                        }`}
                      >
                        {d.day}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-center">
                  <div>
                    <span className="text-[11px] text-slate-500 block">{language === 'id' ? 'Total Fokus' : 'Total Focus'}</span>
                    <span className="text-xs font-bold text-slate-900 tabular-nums">{language === 'id' ? '24j 15m' : '24h 15m'}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">{language === 'id' ? 'Total Istirahat' : 'Total Rest'}</span>
                    <span className="text-xs font-bold text-emerald-600 tabular-nums">{language === 'id' ? '6j 30m' : '6h 30m'}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">{language === 'id' ? 'Tugas Beres' : 'Done Tasks'}</span>
                    <span className="text-xs font-bold text-slate-900 tabular-nums">18</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2 transition-all">
                  <div className="flex items-center gap-2">
                    <CheckIcon size="xs" className="text-emerald-700 shrink-0" />
                    <span className="font-semibold">
                      {selectedDayIndex === 2
                        ? language === 'id'
                          ? 'Rabu: 85% fokus dengan 48m waktu istirahat terjaga.'
                          : 'Wednesday: 85% focus with 48m rest break protected.'
                        : language === 'id'
                        ? 'Ritme harian seimbang tanpa kelelahan berlebih.'
                        : 'Balanced daily pace with protected rest breaks.'}
                    </span>
                  </div>
                  <span className="text-[11px] text-emerald-700 font-bold tabular-nums shrink-0">
                    {language === 'id' ? '100% Pas' : '100% Balanced'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
