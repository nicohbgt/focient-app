'use client';

import React from 'react';
import type { Language } from '../../../state/focient-store.js';
import { CheckIcon } from '../../../components/icons/index.js';

export interface HowItWorksSectionProps {
  language: Language;
  onStartOnboarding: () => void;
}

export const HowItWorksSection: React.FC<HowItWorksSectionProps> = ({ language, onStartOnboarding }) => {
  const steps = [
    {
      num: 1,
      titleId: 'Langkah 1: Tentukan Jam Kerja & Waktu Istirahat',
      titleEn: 'Step 1: Set Your Work Hours & Breaks',
      descId: 'Tentukan jam mulai kerja, jam selesai, dan durasi jeda istirahat yang Anda butuhkan di antara tugas.',
      descEn: 'Set your work hours and choose how much rest break you need between tasks.',
    },
    {
      num: 2,
      titleId: 'Langkah 2: Tentukan 3 Tugas Utama Hari Ini',
      titleEn: 'Step 2: Choose 3 Main Tasks for Today',
      descId: 'Pilih 3 prioritas utama yang ingin Anda selesaikan hari ini. Tugas lainnya tersimpan rapi di antrean tugas.',
      descEn: 'Pick only the 3 main priorities for today. Keep the rest neatly saved in your Later List.',
    },
    {
      num: 3,
      titleId: 'Langkah 3: Jalani dengan Tenang & Sesuaikan Kapan Saja',
      titleEn: 'Step 3: Flow Smoothly & Adjust Anytime',
      descId: 'Kerjakan tugas satu per satu. Saat rencana bergeser, Anda dapat menyesuaikan jadwal dalam satu klik.',
      descEn: 'Execute in single-task flow. If your day shifts, easily adjust your schedule in one click.',
    },
  ];

  return (
    <section
      id="how-it-works"
      className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-[#F8FAFC] py-16 lg:py-24 scroll-mt-16"
    >
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <span className="text-xs font-bold uppercase tracking-wider text-blue-600 block">
            {language === 'id' ? 'Cara Pakai' : 'How It Works'}
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            {language === 'id' ? '3 Langkah Sederhana Menuju Kerja Tenang' : '3 Simple Steps to Calm Productivity'}
          </h2>
          <p className="text-sm text-slate-600">
            {language === 'id'
              ? 'Mulai rasakan kerja lebih santai dalam kurang dari 2 menit.'
              : 'Start experiencing calm focus in less than 2 minutes.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            {steps.map((step) => (
              <div
                key={step.num}
                className="flex items-start gap-4 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs hover:border-slate-300 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-extrabold flex items-center justify-center shrink-0 text-sm shadow-2xs">
                  {step.num}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {language === 'id' ? step.titleId : step.titleEn}
                  </h4>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {language === 'id' ? step.descId : step.descEn}
                  </p>
                </div>
              </div>
            ))}

            <div className="pt-2">
              <button
                type="button"
                onClick={onStartOnboarding}
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold text-sm shadow-focient-3 transition-all text-center"
              >
                <span>{language === 'id' ? 'Mulai Sekarang' : 'Get Started'}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="p-8 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-6 text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckIcon size="md" />
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-extrabold text-slate-900">
                  {language === 'id' ? 'Tugas Tuntas, Pikiran Tenang' : 'Work Done, Mind at Ease'}
                </h3>
                <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                  {language === 'id'
                    ? 'Semua tugas penting hari ini tuntas tanpa lembur. Waktunya beristirahat dan menikmati waktu luang Anda.'
                    : 'All planned focus blocks completed without overwork. Time to enjoy your evening guilt-free.'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>{language === 'id' ? 'Ritme Kerja Seimbang' : 'Balanced Rhythm'}</span>
                <span className="text-emerald-700 font-bold flex items-center gap-1">
                  <CheckIcon size="xs" />
                  <span>{language === 'id' ? '100% Pas' : '100% Balanced'}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
