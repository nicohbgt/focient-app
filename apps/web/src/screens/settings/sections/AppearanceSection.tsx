'use client';

import React from 'react';
import { InfoTooltip } from '../../../components/primitive/InfoTooltip';
import type { Language } from '../../../state/focient-store';

export type ThemeModeOption = 'light' | 'dark' | 'system';

export interface AppearanceSectionProps {
  language: Language;
  selectedThemeMode: ThemeModeOption;
  selectedThemePreset: string;
  onSelectThemeMode: (mode: ThemeModeOption) => void;
  onSelectThemePreset: (preset: string) => void;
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
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-3">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-bold text-slate-900">
            {language === 'id' ? 'Preferensi Tampilan' : 'Display Preferences'}
          </h2>
          <InfoTooltip
            align="left"
            label={language === 'id' ? 'Tentang preferensi tampilan' : 'About display preferences'}
            text={
              language === 'id'
                ? 'Atur mode warna dan tema antarmuka agar nyaman di mata sepanjang hari tanpa efek neon atau kontras berlebihan.'
                : 'Configure your color mode and interface theme for calm readability without harsh glare or neon effects.'
            }
          />
        </div>
        <p className="text-xs text-slate-500 mt-0.5">
          {language === 'id'
            ? 'Sesuaikan mode terang, mode gelap, dan dasar tema tampilan ruang kerja Anda.'
            : 'Customize light mode, dark mode, and your workspace visual theme.'}
        </p>
      </div>

      {/* Color Mode Selection */}
      <div className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-slate-800">
            {language === 'id' ? 'Mode Warna' : 'Color Mode'}
          </label>
          <p className="text-[11px] text-slate-500">
            {language === 'id'
              ? 'Seluruh mode warna dirancang bersih, tenang, dan bebas efek neon. Perubahan langsung dipratinjau sebelum Anda klik Simpan Perubahan.'
              : 'All color modes are clean, calm, and completely free of neon effects. Changes preview live until you click Save Changes.'}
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
                className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-3 ${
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
                      <span className="text-[10px] font-bold text-blue-700">
                        {language === 'id' ? 'Dipilih' : 'Active'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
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
          <p className="text-[11px] text-slate-500">
            {language === 'id'
              ? 'Ruang khusus untuk personalisasi tema warna FoCient sesuai preferensi Anda.'
              : 'Dedicated area for personalizing FoCient color themes to match your workspace preference.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onSelectThemePreset('calm-default')}
            className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between ${
              selectedThemePreset === 'calm-default'
                ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                : 'bg-white hover:bg-slate-50 border-slate-200'
            }`}
          >
            <div>
              <div className="text-xs font-bold text-slate-900 mb-0.5">
                {language === 'id' ? 'Tenang Standar (Bawaan)' : 'Calm Standard (Default)'}
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {language === 'id'
                  ? 'Palet biru kobalt dan abu-abu netral dengan keterbacaan tinggi tanpa distraksi.'
                  : 'Balanced cobalt blue and matte slate palette tuned for distraction-free clarity.'}
              </p>
            </div>
            <span className="text-[10px] font-bold text-blue-700 shrink-0 ml-2">
              {language === 'id' ? 'Aktif' : 'Active'}
            </span>
          </button>

          <div className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col justify-center">
            <div className="text-xs font-semibold text-slate-700 mb-0.5">
              {language === 'id' ? 'Tema Tambahan (Segera Hadir)' : 'Additional Themes (Coming Soon)'}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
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
