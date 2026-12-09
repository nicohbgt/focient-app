'use client';

import React from 'react';
import {
  kOccupancyCategoryTemplates,
  kOccupancyCategoryTemplatesId,
  type Language,
} from '../../../state/focient-store.js';

export interface RoleArchetypeOption {
  id: string;
  labelEn: string;
  labelId: string;
  descEn: string;
  descId: string;
}

export interface ProfileRoleSectionProps {
  language: Language;
  name: string;
  setName: (v: string) => void;
  email: string;
  provider?: string | null;
  roleArchetype: string;
  setRoleArchetype: (v: string) => void;
  roleFieldLabel?: string;
  onApplyRoleCategoryPresets: (roleId: string) => void;
}

const ROLE_ARCHETYPE_OPTIONS: readonly RoleArchetypeOption[] = [
  {
    id: 'General',
    labelEn: 'General',
    labelId: 'Umum',
    descEn: 'Balanced focus across deep work, communication, administration, and personal time.',
    descId: 'Keseimbangan antara fokus mendalam, komunikasi, administrasi, dan waktu pribadi.',
  },
  {
    id: 'Professional',
    labelEn: 'Professional',
    labelId: 'Profesional',
    descEn: 'Structured around core projects, technical execution, reviews, and operations.',
    descId: 'Terfokus pada proyek utama, eksekusi teknis, peninjauan kerja, dan operasional.',
  },
  {
    id: 'Entrepreneur',
    labelEn: 'Entrepreneur',
    labelId: 'Wirausaha',
    descEn: 'Tuned for strategic direction, product building, sales growth, and finance.',
    descId: 'Dirancang untuk arah strategis, pengembangan produk, penjualan, dan keuangan.',
  },
  {
    id: 'Student',
    labelEn: 'Student',
    labelId: 'Pelajar / Mahasiswa',
    descEn: 'Organized around study sessions, coursework assignments, exam prep, and campus life.',
    descId: 'Tertata untuk sesi belajar, pengerjaan tugas kuliah, persiapan ujian, dan organisasi.',
  },
] as const;

export const ProfileRoleSection: React.FC<ProfileRoleSectionProps> = ({
  language,
  name,
  setName,
  email,
  provider,
  roleArchetype,
  setRoleArchetype,
  roleFieldLabel,
  onApplyRoleCategoryPresets,
}) => {
  const resolvedRoleLabel = roleFieldLabel || (language === 'id' ? 'Profesi / Peran' : 'Occupation / Role');
  const templatesMap = language === 'id' ? kOccupancyCategoryTemplatesId : kOccupancyCategoryTemplates;
  const activePresets = templatesMap[roleArchetype] || templatesMap.General || [];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-bold text-slate-900">
          {language === 'id' ? 'Profil & Peran Kerja' : 'Profile & Work Role'}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {language === 'id'
            ? 'Atur identitas kerja dan arketipe peran untuk menyelaraskan preset kategori fokus Anda.'
            : 'Configure your work identity and role archetype to align your focus category presets.'}
        </p>
      </div>

      {/* Identity Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="prof-name">
            {language === 'id' ? 'Nama Lengkap' : 'Full Name'}
          </label>
          <input
            id="prof-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={language === 'id' ? 'Masukkan nama lengkap Anda' : 'Enter your full name'}
            className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-semibold text-slate-700" htmlFor="prof-email">
              {language === 'id' ? 'Alamat Email' : 'Email Address'}
            </label>
            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
              {language === 'id' ? 'Hanya Baca' : 'Read-Only'}
            </span>
          </div>
          <div className="relative">
            <input
              id="prof-email"
              type="email"
              value={email}
              readOnly
              disabled
              aria-readonly="true"
              className="w-full h-11 pl-3.5 pr-20 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-500 cursor-not-allowed"
            />
            {provider === 'google' && (
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#2563EB] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                Google
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Role Archetype Radio Cards */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div>
          <label className="block text-xs font-semibold text-slate-800">
            {resolvedRoleLabel}
          </label>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {language === 'id'
              ? 'Pilih peran utama Anda untuk menyesuaikan rekomendasi preset kategori kerja.'
              : 'Select your primary work archetype to tailor recommended focus category presets.'}
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label={resolvedRoleLabel}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          {ROLE_ARCHETYPE_OPTIONS.map((role) => {
            const isSelected = roleArchetype === role.id;
            const roleCats = templatesMap[role.id] || [];
            return (
              <button
                key={role.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => setRoleArchetype(role.id)}
                className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'bg-blue-50/70 border-[#2563EB] ring-2 ring-blue-500/20 shadow-xs'
                    : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-slate-900">
                      {language === 'id' ? role.labelId : role.labelEn}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {language === 'id' ? role.descId : role.descEn}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  {roleCats.map((cat) => (
                    <span
                      key={cat.id}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat.colorHex }}
                      />
                      {cat.name}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Optional Non-Destructive Preset Sync Action */}
        {activePresets.length > 0 && (
          <div className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-[11px] text-slate-700 leading-relaxed">
              <span className="font-bold text-[#0D9488]">
                {language === 'id' ? 'Preset Kategori Peran: ' : 'Role Category Presets: '}
              </span>
              {language === 'id'
                ? 'Tambahkan kategori bawaan dari peran ini tanpa menghapus kategori kustom Anda yang sudah ada.'
                : 'Add missing default categories for this role without removing your existing custom categories.'}
            </div>
            <button
              type="button"
              onClick={() => onApplyRoleCategoryPresets(roleArchetype)}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-teal-50 text-[#0D9488] border border-teal-300 text-xs font-bold transition-all shrink-0 cursor-pointer"
            >
              {language === 'id' ? 'Muat Preset Peran' : 'Apply Role Presets'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
