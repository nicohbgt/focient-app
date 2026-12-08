'use client';

import React from 'react';
import type { Language } from '../../../state/focient-store.js';
import { CheckIcon, XIcon } from '../../../components/icons/index.js';

export interface PhilosophyComparisonSectionProps {
  language: Language;
}

export const PhilosophyComparisonSection: React.FC<PhilosophyComparisonSectionProps> = ({ language }) => {
  const oldWayItems = [
    language === 'id'
      ? 'Tanda merah menyala yang bikin panik saat tugas belum selesai.'
      : 'Alarming red badges that cause unnecessary panic.',
    language === 'id'
      ? 'Tugas menumpuk sampai bingung harus mulai dari mana.'
      : 'Infinite tasks piling up with no idea where to start.',
    language === 'id'
      ? 'Tidak ada batas jam kerja, gampang kebablasan lembur.'
      : 'No boundaries for working hours, leading to burnout.',
    language === 'id'
      ? 'Geser jadwal terasa seperti sebuah kegagalan.'
      : 'Rescheduling a task feels like failing.',
    language === 'id'
      ? 'Ngerjain banyak hal sekaligus sampai fokus berantakan.'
      : 'Scattered multitasking that ruins your attention.',
  ];

  const focientItems = [
    language === 'id'
      ? 'Pengingat ramah berwarna oranye lembut yang tidak memicu panik.'
      : 'Gentle amber reminders for adjustments without guilt.',
    language === 'id'
      ? 'Fokus pada 3 tugas prioritas setiap hari agar tetap terarah.'
      : 'Top 3 daily priorities so you always know what matters.',
    language === 'id'
      ? 'Atur jam kerja harian agar waktu istirahat malam Anda terlindungi.'
      : 'Custom daily work hours to protect your evening rest.',
    language === 'id'
      ? 'Jadwal otomatis menyesuaikan saat ada agenda yang bergeser.'
      : 'Automatically shifts tasks when schedules change.',
    language === 'id'
      ? 'Jeda istirahat otomatis setelah setiap sesi fokus.'
      : 'Automated 10–30 min breaks after every work session.',
  ];

  return (
    <>
      {/* PHILOSOPHY OF GUILT-FREE JOURNEY SECTION + 3 STATS CARDS */}
      <section
        id="philosophy"
        className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-white py-16 lg:py-24 scroll-mt-16"
      >
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600 block">
              {language === 'id' ? 'Nilai Kami' : 'Our Value'}
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
              {language === 'id' ? 'Kerja Lebih Tenang Tanpa Beban' : 'Work Calmly Without the Guilt'}
            </h2>
            <p className="text-sm sm:text-base font-semibold text-blue-600">
              {language === 'id'
                ? 'Pendekatan baru agar fokus harian Anda lebih seimbang'
                : 'A balanced approach to your daily focus'}
            </p>
          </div>

          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-3xl mx-auto">
            {language === 'id'
              ? 'Aplikasi daftar tugas biasa sering memicu stres lewat daftar panjang dan tanda merah saat ada agenda belum selesai. Di FoCient, kami memahami energi Anda memiliki batas. Anda diajak bekerja lebih teratur dengan jeda istirahat terjadwal, serta fleksibilitas menggeser jadwal tanpa rasa bersalah.'
              : 'Traditional to-do apps often stress you out with endless lists and alarming red marks. In FoCient, we understand that energy has limits. Work at a comfortable pace, take built-in breaks, and reschedule anytime without guilt.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-8 text-left max-w-3xl mx-auto">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="text-3xl font-extrabold text-blue-600 tabular-nums">0</span>
              <h4 className="text-xs font-bold text-slate-900">
                {language === 'id' ? 'Tanpa Tanda Merah' : 'Zero Red Badges'}
              </h4>
              <p className="text-[11px] text-slate-500">
                {language === 'id'
                  ? 'Bebas dari warna merah mencolok dan notifikasi yang memicu cemas.'
                  : 'Zero panic red badges or accusatory copy.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="text-3xl font-extrabold text-purple-600 tabular-nums">10m</span>
              <h4 className="text-xs font-bold text-slate-900">
                {language === 'id' ? 'Jeda Istirahat Terjaga' : 'Built-in Breaks'}
              </h4>
              <p className="text-[11px] text-slate-500">
                {language === 'id'
                  ? 'Jeda istirahat disisipkan otomatis setelah setiap sesi tugas selesai.'
                  : 'Scheduled automatically between focus blocks.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="text-3xl font-extrabold text-amber-600 tabular-nums">100%</span>
              <h4 className="text-xs font-bold text-slate-900">
                {language === 'id' ? 'Jadwal Fleksibel' : 'Flexible Schedule'}
              </h4>
              <p className="text-[11px] text-slate-500">
                {language === 'id'
                  ? 'Geser jadwal tugas kapan saja ketika ada kebutuhan mendadak.'
                  : 'Reschedule anytime without stress.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* COMPARISON SECTION */}
      <section
        id="comparison"
        className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-[#F8FAFC] py-16 lg:py-24 scroll-mt-16"
      >
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 lg:space-y-8 relative z-10">
          <div className="text-center space-y-2 max-w-2xl mx-auto">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600 block">
              {language === 'id' ? 'Perbandingan' : 'Comparison'}
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-900 tracking-tight">
              {language === 'id' ? 'To-Do List Biasa vs FoCient' : 'Traditional To-Do Apps vs FoCient'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              {language === 'id'
                ? 'Mengapa daftar tugas biasa sering memicu stres, dan bagaimana FoCient membuat ritme kerja Anda lebih tenang.'
                : 'Why regular to-do lists leave you exhausted, and how FoCient helps you stay at ease.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-stretch">
            <div className="p-6 sm:p-7 rounded-3xl bg-rose-50/50 border-2 border-rose-200 shadow-sm space-y-4 flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
                    {language === 'id' ? 'Cara Lama' : 'The Old Way'}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-rose-950">
                  {language === 'id' ? 'To-Do List Biasa' : 'Traditional To-Do Apps'}
                </h3>
                <p className="text-xs text-rose-800 leading-relaxed">
                  {language === 'id'
                    ? 'Daftar tugas panjang tanpa henti yang bikin cepat jenuh dan cemas.'
                    : 'Endless task lists that make you feel overwhelmed and anxious.'}
                </p>

                <div className="space-y-2.5 pt-1 text-xs">
                  {oldWayItems.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2.5 text-rose-900 font-medium leading-snug">
                      <span className="w-4 h-4 rounded-full bg-rose-200 text-rose-800 flex items-center justify-center shrink-0 mt-0.5">
                        <XIcon size="xs" />
                      </span>
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-rose-100/60 border border-rose-200 text-[11px] text-rose-900 font-semibold text-center">
                {language === 'id'
                  ? 'Hasil: Pikiran capek, gampang stres, dan burnout.'
                  : 'Outcome: Mental exhaustion, frustration, and burnout.'}
              </div>
            </div>

            <div className="p-6 sm:p-7 rounded-3xl bg-blue-50/50 border-2 border-blue-200 shadow-sm space-y-4 flex flex-col justify-between hover:border-blue-300 hover:shadow-md transition-all">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                    {language === 'id' ? 'Cara FoCient' : 'The FoCient Solution'}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-blue-950">
                  {language === 'id' ? 'Fokus Santai & Teratur' : 'Calm & Steady Flow'}
                </h3>
                <p className="text-xs text-blue-800 leading-relaxed">
                  {language === 'id'
                    ? 'Selesaikan pekerjaan satu per satu sesuai energi Anda tanpa rasa bersalah.'
                    : 'Get things done comfortably with flexible, calm scheduling.'}
                </p>

                <div className="space-y-2.5 pt-1 text-xs">
                  {focientItems.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2.5 text-slate-800 font-medium leading-snug">
                      <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                        <CheckIcon size="xs" />
                      </span>
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-blue-100/70 border border-blue-200 text-[11px] text-blue-950 font-bold text-center">
                {language === 'id'
                  ? 'Hasil: Tugas tuntas, pikiran tenang, waktu istirahat terjaga.'
                  : 'Outcome: Consistent output, calm mind, and protected rest.'}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
