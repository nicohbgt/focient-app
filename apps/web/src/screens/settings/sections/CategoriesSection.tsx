'use client';

import React from 'react';
import { TrashIcon } from '../../../components/icons';
import { InfoTooltip } from '../../../components/primitive/InfoTooltip';
import {
  resolveCategoryFocusType,
  resolveCategoryScheduleWindow,
  type CategoryScheduleWindow,
  type FocusType,
  type Language,
  type WorkspaceCategory,
} from '../../../state/focient-store.js';

export interface CategoryColorPreset {
  hex: string;
  nameEn: string;
  nameId: string;
}

export interface CategoriesSectionProps {
  language: Language;
  categories: WorkspaceCategory[];
  startWorkTime: string;
  endWorkTime: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  newCatName: string;
  setNewCatName: (v: string) => void;
  newCatColor: string;
  setNewCatColor: (v: string) => void;
  newCatFocusType: FocusType;
  setNewCatFocusType: (v: FocusType) => void;
  newCatScheduleWindow: CategoryScheduleWindow;
  setNewCatScheduleWindow: (v: CategoryScheduleWindow) => void;
  isAddingCat: boolean;
  categoryColorPresets: CategoryColorPreset[];
  onAddCategorySubmit: (e: React.FormEvent) => void;
  onToggleCategoryWindow: (cat: WorkspaceCategory) => void;
  onDeleteCategory: (id: string) => void;
}

export const CategoriesSection: React.FC<CategoriesSectionProps> = ({
  language,
  categories,
  startWorkTime,
  endWorkTime,
  quietHoursStart,
  quietHoursEnd,
  newCatName,
  setNewCatName,
  newCatColor,
  setNewCatColor,
  newCatFocusType,
  setNewCatFocusType,
  newCatScheduleWindow,
  setNewCatScheduleWindow,
  isAddingCat,
  categoryColorPresets,
  onAddCategorySubmit,
  onToggleCategoryWindow,
  onDeleteCategory,
}) => {
  const workRange = `${startWorkTime || '09:00'} - ${endWorkTime || '17:00'}`;
  const quietRange =
    quietHoursStart && quietHoursEnd ? `${quietHoursStart} - ${quietHoursEnd}` : language === 'id' ? 'Belum diatur' : 'Not set';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {language === 'id' ? 'Kategori Fokus Harian' : 'Daily Focus Categories'}
          </h2>
          <p className="text-xs text-slate-500">
            {language === 'id'
              ? 'Atur kategori tugas dan zona waktunya agar kapasitas harian tetap akurat.'
              : 'Manage categories and time zones for accurate daily capacity tracking.'}
          </p>
        </div>
      </div>

      {/* 3-Zone Day Model Overview (Bounded compact cards on mobile horizontal scroll, clean 3-col on sm+) */}
      <div className="flex sm:grid sm:grid-cols-3 gap-2.5 overflow-x-auto pb-1.5 sm:pb-0 scrollbar-none no-scrollbar touch-pan-x snap-x snap-mandatory text-[11px]">
        <div className="w-[228px] max-w-[72vw] sm:w-auto sm:max-w-none shrink-0 snap-start p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-blue-900">{language === 'id' ? '1. Jam Aktif' : '1. Active Hours'}</span>
            <span className="font-semibold text-blue-700 tabular-nums shrink-0">{workRange}</span>
          </div>
          <p className="text-slate-600 leading-snug whitespace-normal">
            {language === 'id'
              ? 'Dihitung ke kapasitas harian; di luar rentang ini terhitung lembur.'
              : 'Counts toward capacity; outside this window counts as overtime.'}
          </p>
        </div>

        <div className="w-[228px] max-w-[72vw] sm:w-auto sm:max-w-none shrink-0 snap-start p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-900">{language === 'id' ? '2. Luar Jam Aktif' : '2. Outside Active'}</span>
            <span className="font-semibold text-emerald-700 shrink-0">{language === 'id' ? 'Non-lembur' : 'No overtime'}</span>
          </div>
          <p className="text-slate-600 leading-snug whitespace-normal">
            {language === 'id'
              ? 'Mengisi celah sebelum dan sesudah jam kerja tanpa lembur.'
              : 'Uses pre-work and post-work gaps without overtime penalty.'}
          </p>
        </div>

        <div className="w-[228px] max-w-[72vw] sm:w-auto sm:max-w-none shrink-0 snap-start p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-800">{language === 'id' ? '3. Jam Tenang' : '3. Quiet Hours'}</span>
            <span className="font-semibold text-slate-600 tabular-nums shrink-0">{quietRange}</span>
          </div>
          <p className="text-slate-500 leading-snug whitespace-normal">
            {language === 'id'
              ? 'Waktu istirahat yang selalu bebas dari jadwal tugas.'
              : 'Protected recovery period kept free of tasks.'}
          </p>
        </div>
      </div>

      {/* Add Category Form */}
      <form onSubmit={onAddCategorySubmit} className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800">
            {language === 'id' ? 'Tambah Kategori Baru' : 'Add New Category'}
          </h3>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3">
          <input
            type="text"
            required
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder={
              language === 'id'
                ? 'Nama kategori (contoh: Riset, Olahraga, Urusan Pribadi)'
                : 'Category name (e.g. Research, Workout, Personal Errands)'
            }
            className="flex-1 w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
          />
          <button
            type="submit"
            disabled={isAddingCat}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs hover:shadow-sm transition-all shrink-0 disabled:opacity-50"
          >
            {isAddingCat ? '...' : language === 'id' ? 'Tambah Kategori' : 'Add Category'}
          </button>
        </div>

        {/* Color Selection Palette */}
        <div className="space-y-2 pt-2 border-t border-slate-200">
          <div className="text-[11px] font-semibold text-slate-600">
            {language === 'id' ? 'Pilih Warna Kategori' : 'Select Category Color'}
          </div>
          <div className="flex items-center gap-2.5 overflow-x-auto py-1 px-0.5 scrollbar-none no-scrollbar touch-pan-x">
            {categoryColorPresets.map((preset) => {
              const isSelected = newCatColor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  onClick={() => setNewCatColor(preset.hex)}
                  title={language === 'id' ? preset.nameId : preset.nameEn}
                  className={`w-7 h-7 rounded-full transition-all relative shrink-0 ${
                    isSelected
                      ? 'scale-110 ring-2 ring-offset-2 ring-blue-600 shadow-xs'
                      : 'hover:scale-105 opacity-90 hover:opacity-100 ring-1 ring-black/10'
                  }`}
                  style={{ backgroundColor: preset.hex }}
                  aria-label={preset.nameEn}
                />
              );
            })}

            <label
              title={language === 'id' ? 'Pilih warna kustom lainnya' : 'Custom color picker'}
              className="relative w-7 h-7 rounded-full border-2 border-dashed border-slate-300 hover:border-blue-500 cursor-pointer flex items-center justify-center transition-all hover:scale-105 shrink-0"
            >
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
                className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                aria-label={language === 'id' ? 'Pilih warna kustom' : 'Choose custom color'}
              />
              <span className="text-xs font-bold text-slate-400">+</span>
            </label>
          </div>
        </div>

        {/* Category Time-Window Mode Selection */}
        <div className="space-y-1.5 pt-2 border-t border-slate-200">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <span>{language === 'id' ? 'Mode Zona Waktu Kategori' : 'Category Time-Window Mode'}</span>
            <InfoTooltip
              align="left"
              label={language === 'id' ? 'Tentang mode zona waktu kategori' : 'About category time-window mode'}
              text={
                language === 'id'
                  ? 'Pilih Di Dalam Jam Aktif untuk tugas kerja yang dihitung ke kapasitas harian. Jika tugas kategori ini dikerjakan di luar jam aktif, kapasitas meter akan melebihi 100% sebagai penanda lembur. Pilih Di Luar Jam Aktif untuk tugas non-kerja di sela antara jam aktif dan jam tenang.'
                  : 'Choose Inside Active Hours for work tasks counted toward daily capacity. Scheduling them outside active hours pushes your capacity meter above 100% as overtime. Choose Outside Active Hours for non-work tasks in the gap between active hours and quiet hours.'
              }
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setNewCatScheduleWindow('active_hours')}
              className={`p-2.5 rounded-xl border text-left transition-all ${
                newCatScheduleWindow === 'active_hours'
                  ? 'border-blue-600 bg-blue-50 text-blue-900 ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold">
                {language === 'id' ? 'Di Dalam Jam Aktif' : 'Inside Active Hours'}
              </div>
              <div className="text-[10px] opacity-80 mt-0.5">
                {language === 'id'
                  ? `Dihitung ke kapasitas (${workRange}); di luar jam ini terhitung lembur`
                  : `Counts toward capacity (${workRange}); outside this window counts as overtime`}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setNewCatScheduleWindow('outside_active_hours')}
              className={`p-2.5 rounded-xl border text-left transition-all ${
                newCatScheduleWindow === 'outside_active_hours'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold">
                {language === 'id' ? 'Di Luar Jam Aktif' : 'Outside Active Hours'}
              </div>
              <div className="text-[10px] opacity-80 mt-0.5">
                {language === 'id'
                  ? 'Di sela antara jam aktif dan jam tenang, tidak terhitung lembur'
                  : 'Runs between active hours and quiet hours, without overtime penalty'}
              </div>
            </button>
          </div>
        </div>

        {/* Category Intensity Selection */}
        <div className="space-y-1.5 pt-2 border-t border-slate-200">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <span>{language === 'id' ? 'Intensitas Fokus Kategori' : 'Category Focus Intensity'}</span>
            <InfoTooltip
              align="left"
              label={language === 'id' ? 'Tentang intensitas fokus kategori' : 'About category focus intensity'}
              text={
                language === 'id'
                  ? 'Menjadi intensitas bawaan setiap kali Anda memilih kategori ini saat membuat tugas. Intensitas Tinggi otomatis masuk kandidat 3 Prioritas Utama dan jam puncak energi.'
                  : 'Sets the default intensity when you pick this category for a new task. High intensity enters Top 3 priority and peak energy windows.'
              }
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { type: 'Low' as FocusType, label: language === 'id' ? 'Rendah' : 'Low', active: 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20' },
              { type: 'Medium' as FocusType, label: language === 'id' ? 'Sedang' : 'Medium', active: 'border-sky-600 bg-sky-50 text-sky-900 ring-2 ring-sky-500/20' },
              { type: 'High' as FocusType, label: language === 'id' ? 'Tinggi' : 'High', active: 'border-red-600 bg-red-50 text-red-900 ring-2 ring-red-500/20' },
            ].map((opt) => (
              <button
                key={opt.type}
                type="button"
                onClick={() => setNewCatFocusType(opt.type)}
                className={`py-1.5 px-2 rounded-xl border text-xs font-bold text-center transition-all ${
                  newCatFocusType === opt.type ? opt.active : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Active Categories List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold text-slate-700">
            {language === 'id' ? 'Daftar Kategori Aktif' : 'Active Categories'} ({categories.length})
          </div>
          <span className="text-[11px] text-slate-500">
            {language === 'id' ? 'Klik lencana zona waktu untuk mengganti mode' : 'Click the time-zone pill to switch mode'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {categories.map((cat) => {
            const catIntensity = resolveCategoryFocusType(cat);
            const catWindow = resolveCategoryScheduleWindow(cat);
            const isOutsideMode = catWindow === 'outside_active_hours';
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors shadow-2xs"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: cat.colorHex }}
                    />
                    <span className="text-xs font-bold text-slate-800 truncate">{cat.name}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded font-semibold ${
                        catIntensity === 'High'
                          ? 'bg-red-50 text-red-600'
                          : catIntensity === 'Low'
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-sky-50 text-sky-600'
                      }`}
                    >
                      {catIntensity === 'High'
                        ? (language === 'id' ? 'Tinggi' : 'High')
                        : catIntensity === 'Low'
                        ? (language === 'id' ? 'Rendah' : 'Low')
                        : (language === 'id' ? 'Sedang' : 'Medium')}
                    </span>
                    {cat.isDefault && (
                      <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded">
                        {language === 'id' ? 'Bawaan' : 'Default'}
                      </span>
                    )}
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => onToggleCategoryWindow(cat)}
                      className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors cursor-pointer ${
                        isOutsideMode
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                      }`}
                      title={
                        language === 'id'
                          ? 'Klik untuk beralih antara Jam Aktif dan Di Luar Jam Aktif'
                          : 'Click to toggle between Active Hours and Outside Active Hours'
                      }
                    >
                      {isOutsideMode
                        ? (language === 'id' ? 'Di Luar Jam Aktif' : 'Outside Active Hours')
                        : (language === 'id' ? 'Di Dalam Jam Aktif' : 'Inside Active Hours')}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={categories.length <= 1}
                  onClick={() => onDeleteCategory(cat.id)}
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    categories.length <= 1
                      ? 'text-slate-300 cursor-not-allowed'
                      : 'text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer'
                  }`}
                  title={
                    categories.length <= 1
                      ? language === 'id'
                        ? 'Minimal 1 kategori harus tetap ada'
                        : 'At least 1 category must remain'
                      : language === 'id'
                      ? 'Hapus Kategori'
                      : 'Delete Category'
                  }
                >
                  <TrashIcon size="xs" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
