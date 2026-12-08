'use client';

import React, { useState, useEffect } from 'react';
import type { Language } from '../../../state/focient-store.js';
import {
  PlayIcon,
  PauseIcon,
  RotateCcwIcon,
  ChevronDownIcon,
} from '../../../components/icons/index.js';

export interface HeroSectionProps {
  language: Language;
  onStartOnboarding: () => void;
  onLoginAsGuest: () => void;
  onScrollToSection: (id: string) => void;
}

function formatTimer(totalSecs: number): string {
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  language,
  onStartOnboarding,
  onLoginAsGuest,
  onScrollToSection,
}) => {
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(1500); // 25:00

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isTimerRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    } else if (timerSeconds === 0) {
      setIsTimerRunning(false);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isTimerRunning, timerSeconds]);

  return (
    <section
      id="hero"
      className="relative overflow-hidden min-h-[calc(100vh-4rem)] min-h-[calc(100dvh-4rem)] flex items-center justify-center border-b border-slate-200 bg-white py-16 lg:py-20 scroll-mt-16"
    >
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          {/* Left Column: Headline, Description & CTAs */}
          <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 tracking-tight leading-[1.12]">
              {language === 'id' ? (
                <>
                  Jadikan hari Anda <span className="text-blue-600">produktif</span> tanpa rasa bersalah.
                </>
              ) : (
                <>
                  Make your day <span className="text-blue-600">productive</span> without the guilt.
                </>
              )}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mx-auto lg:mx-0">
              {language === 'id'
                ? 'Membantu Anda menyelesaikan tugas satu per satu dengan tenang. Atur jam kerja sesuai kebutuhan, nikmati jeda istirahat otomatis, dan sesuaikan jadwal dengan fleksibel saat rencana berubah.'
                : 'Focus on one task at a time without stress. Set your own hours, enjoy automatic rest breaks, and easily shift tasks when your plans change.'}
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5 pt-2">
              <button
                type="button"
                onClick={onStartOnboarding}
                className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold text-sm shadow-xs hover:shadow-sm transition-all text-center cursor-pointer"
              >
                <span>{language === 'id' ? 'Mulai Sekarang' : 'Get Started'}</span>
              </button>
              <button
                type="button"
                onClick={onLoginAsGuest}
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 active:scale-[0.98] text-slate-700 font-bold text-sm shadow-2xs transition-all text-center flex items-center justify-center cursor-pointer"
              >
                <span>{language === 'id' ? 'Coba Demo Interaktif' : 'Try Interactive Demo'}</span>
              </button>
            </div>
          </div>

          {/* Right Column: Hero Interactive Live Mockup Widget */}
          <div className="lg:col-span-6">
            <div className="relative mx-auto max-w-lg rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-xs font-bold text-slate-800">
                    {language === 'id' ? 'Sesi Fokus Hari Ini' : "Today's Focus Session"}
                  </span>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 tabular-nums">
                  {language === 'id' ? '65% Pas' : '65% Optimal'}
                </span>
              </div>

              <div className="p-5 sm:p-6 rounded-2xl bg-slate-50/60 border border-slate-200 shadow-2xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-blue-100 text-blue-800 border border-blue-200">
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
                  <span className="text-xs font-bold text-slate-600 tabular-nums shrink-0">
                    {language === 'id' ? '25 menit' : '25 mins'}
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {language === 'id' ? 'Selesaikan Laporan Mingguan' : 'Complete Weekly Report'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {language === 'id'
                      ? 'Selesaikan draf laporan kerja sebelum makan siang.'
                      : 'Finish the initial report draft before lunch.'}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsTimerRunning((prev) => !prev)}
                      className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform active:scale-95 shadow-sm text-white ${
                        isTimerRunning ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                      title={isTimerRunning ? 'Pause timer' : 'Start focus timer'}
                    >
                      {isTimerRunning ? <PauseIcon size="sm" /> : <PlayIcon size="sm" />}
                    </button>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums tracking-wider">
                      {formatTimer(timerSeconds)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setTimerSeconds(1500)}
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                    title="Reset timer to 25m"
                  >
                    <RotateCcwIcon size="xs" />
                  </button>
                </div>

                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs font-semibold">
                  <span className="w-2 h-2 rounded-full bg-teal-500 shrink-0" />
                  <span>
                    {language === 'id'
                      ? '+10 menit istirahat santai setelah sesi ini.'
                      : '+10 min break scheduled right after this.'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Ambient Scroll Down Indicator */}
      <div
        onClick={() => onScrollToSection('philosophy')}
        className="absolute bottom-3 left-1/2 -translate-x-1/2 hidden md:flex flex-col items-center gap-1 cursor-pointer text-slate-400 hover:text-blue-600 transition-colors z-20 group"
      >
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 group-hover:text-blue-600 transition-colors">
          {language === 'id' ? 'Gulir ke Bawah' : 'Scroll Down'}
        </span>
        <ChevronDownIcon size="xs" className="animate-bounce" />
      </div>
    </section>
  );
};
