'use client';

import React, { useState } from 'react';
import { SETTINGS_DESCRIPTION_CLASS, SETTINGS_HEADER_CLASS, SETTINGS_SECTION_CLASS, SETTINGS_TITLE_CLASS } from './settings-design-tokens.js';
import { PencilIcon, TrashIcon, CheckIcon, XIcon } from '../../../components/icons';
import { InfoTooltip } from '../../../components/primitive/InfoTooltip';
import { Toggle } from '../../../components/primitive/Toggle';
import {
  resolveCategoryFocusType,
  resolveCategoryIsDeepFocus,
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
  newCatIsDeepFocus: boolean;
  setNewCatIsDeepFocus: (v: boolean) => void;
  newCatScheduleWindow: CategoryScheduleWindow;
  setNewCatScheduleWindow: (v: CategoryScheduleWindow) => void;
  isAddingCat: boolean;
  categoryColorPresets: CategoryColorPreset[];
  onAddCategorySubmit: (e: React.FormEvent) => void;
  onToggleCategoryWindow: (cat: WorkspaceCategory) => void;
  onUpdateCategory: (updated: WorkspaceCategory, previousName: string) => void;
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
  newCatIsDeepFocus,
  setNewCatIsDeepFocus,
  newCatScheduleWindow,
  setNewCatScheduleWindow,
  isAddingCat,
  categoryColorPresets,
  onAddCategorySubmit,
  onToggleCategoryWindow,
  onUpdateCategory,
  onDeleteCategory,
}) => {
  const workRange = `${startWorkTime || '09:00'} - ${endWorkTime || '17:00'}`;
  const quietRange =
    quietHoursStart && quietHoursEnd
      ? `${quietHoursStart} - ${quietHoursEnd}`
      : language === 'id'
      ? 'Belum diatur'
      : 'Not set';

  // Inline editing state for Existing Categories
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#2563EB');
  const [editFocusType, setEditFocusType] = useState<FocusType>('Medium');
  const [editIsDeepFocus, setEditIsDeepFocus] = useState(false);
  const [editWindow, setEditWindow] = useState<CategoryScheduleWindow>('active_hours');

  const startEditingCategory = (cat: WorkspaceCategory) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditColor(cat.colorHex);
    setEditFocusType(resolveCategoryFocusType(cat));
    setEditIsDeepFocus(resolveCategoryIsDeepFocus(cat));
    setEditWindow(resolveCategoryScheduleWindow(cat));
  };

  const cancelEditingCategory = () => {
    setEditingId(null);
  };

  const commitEditingCategory = (original: WorkspaceCategory) => {
    const trimmed = editName.trim();
    if (!trimmed) return;
    onUpdateCategory(
      {
        ...original,
        name: trimmed,
        colorHex: editColor,
        focusType: editFocusType,
        isDeepFocus: editIsDeepFocus,
        scheduleWindow: editWindow,
      },
      original.name
    );
    setEditingId(null);
  };

  return (
    <div className={SETTINGS_SECTION_CLASS}>
      {/* Section Header */}
      <div className={`${SETTINGS_HEADER_CLASS} flex items-center justify-between`}>
        <div>
          <h2 className={SETTINGS_TITLE_CLASS}>
            {language === 'id' ? 'Kategori Fokus Harian' : 'Daily Focus Categories'}
          </h2>
          <p className={SETTINGS_DESCRIPTION_CLASS}>
            {language === 'id'
              ? 'Kelola pilar kategori kerja, bobot fokus mendalam untuk Top 3 Priorities, dan alokasi jam aktif.'
              : 'Organize focus categories, Deep Focus weighting for Top 3 Priorities, and active-hour allocation.'}
          </p>
        </div>
      </div>

      {/* 3-Zone Day Model Overview (Bounded compact cards on mobile horizontal scroll, clean 3-col on sm+) */}
      <div className="flex sm:grid sm:grid-cols-3 gap-2.5 overflow-x-auto pb-1.5 sm:pb-0 scrollbar-none no-scrollbar touch-pan-x snap-x snap-mandatory text-xs">
        <div className="w-[228px] max-w-[72vw] sm:w-auto sm:max-w-none shrink-0 snap-start p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-blue-900">{language === 'id' ? '1. Jam Aktif' : '1. Active Hours'}</span>
            <span className="font-semibold text-[#2563EB] tabular-nums shrink-0">{workRange}</span>
          </div>
          <p className="text-slate-600 leading-snug whitespace-normal">
            {language === 'id'
              ? 'Dihitung ke kapasitas harian; di luar rentang ini terhitung lembur.'
              : 'Counts toward capacity; outside this window counts as overtime.'}
          </p>
        </div>

        <div className="w-[228px] max-w-[72vw] sm:w-auto sm:max-w-none shrink-0 snap-start p-3 rounded-xl bg-teal-50/70 border border-teal-200/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-teal-900">{language === 'id' ? '2. Luar Jam Aktif' : '2. Outside Active'}</span>
            <span className="font-semibold text-[#0D9488] shrink-0">{language === 'id' ? 'Non-lembur' : 'No overtime'}</span>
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

      {/* Add New Category Form (Instant Action with Immediate Feedback) */}
      <form onSubmit={onAddCategorySubmit} className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-800">
            {language === 'id' ? 'Tambah Kategori Baru' : 'Add New Category'}
          </h3>
          <span className="text-xs font-semibold text-[#0D9488] bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-full">
            {language === 'id' ? 'Tersimpan Instan' : 'Saves Instantly'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3">
          <input
            type="text"
            required
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder={
              language === 'id'
                ? 'Nama kategori (contoh: Riset Produk, Olahraga, Urusan Pribadi)'
                : 'Category name (e.g. Product Research, Workout, Personal Errands)'
            }
            className="flex-1 w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#2563EB] transition-all"
          />
          <button
            type="submit"
            disabled={isAddingCat}
            className="w-full sm:w-auto h-11 px-5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-xs hover:shadow-sm transition-all shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {isAddingCat ? '...' : language === 'id' ? 'Tambah Kategori' : 'Add Category'}
          </button>
        </div>

        {/* Color Selection Palette */}
        <div className="space-y-2 pt-3 border-t border-slate-200">
          <div className="text-xs font-semibold text-slate-700">
            {language === 'id' ? 'Warna Kategori' : 'Category Color'}
          </div>
          <div className="flex w-full min-w-0 flex-nowrap items-center gap-2.5 overflow-x-auto py-1 px-0.5 scrollbar-none no-scrollbar touch-pan-x">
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
                      ? 'scale-110 ring-2 ring-offset-2 ring-[#2563EB] shadow-xs'
                      : 'hover:scale-105 opacity-90 hover:opacity-100 ring-1 ring-black/10'
                  }`}
                  style={{ backgroundColor: preset.hex }}
                  aria-label={preset.nameEn}
                  aria-pressed={isSelected}
                />
              );
            })}

            <label
              title={language === 'id' ? 'Pilih warna kustom lainnya' : 'Custom color picker'}
              className="relative w-7 h-7 rounded-full border-2 border-dashed border-slate-300 hover:border-[#2563EB] cursor-pointer flex items-center justify-center transition-all hover:scale-105 shrink-0"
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

        {/* Category Work-Window Mode (Radio Cards) */}
        <div className="space-y-2 pt-3 border-t border-slate-200">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <span>{language === 'id' ? 'Mode Jam Kerja Kategori' : 'Category Work-Hour Mode'}</span>
            <InfoTooltip
              align="left"
              label={language === 'id' ? 'Tentang mode jam kerja kategori' : 'About category work-hour mode'}
              text={
                language === 'id'
                  ? 'Pilih Di Dalam Jam Aktif untuk tugas kerja yang dihitung ke kapasitas harian. Pilih Di Luar Jam Aktif untuk kegiatan non-kerja di antara jam aktif dan jam tenang.'
                  : 'Choose Inside Active for work tasks counted toward daily capacity. Choose Outside Active for non-work tasks scheduled between active hours and quiet hours.'
              }
            />
          </div>
          <div
            role="radiogroup"
            aria-label={language === 'id' ? 'Mode Jam Kerja Kategori' : 'Category Work-Hour Mode'}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={newCatScheduleWindow === 'active_hours'}
              onClick={() => setNewCatScheduleWindow('active_hours')}
              className={`p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-2 ${
                newCatScheduleWindow === 'active_hours'
                  ? 'border-[#2563EB] bg-blue-50 text-blue-900 ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div>
                <div className="text-xs font-bold">
                  {language === 'id' ? 'Di Dalam Jam Aktif' : 'Inside Active'}
                </div>
                <div className="text-xs opacity-80 mt-0.5 tabular-nums">
                  {language === 'id'
                    ? `Dihitung ke kapasitas (${workRange})`
                    : `Counts toward capacity (${workRange})`}
                </div>
              </div>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                  newCatScheduleWindow === 'active_hours' ? 'border-[#2563EB] bg-[#2563EB]' : 'border-slate-300 bg-white'
                }`}
                aria-hidden="true"
              >
                {newCatScheduleWindow === 'active_hours' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={newCatScheduleWindow === 'outside_active_hours'}
              onClick={() => setNewCatScheduleWindow('outside_active_hours')}
              className={`p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-2 ${
                newCatScheduleWindow === 'outside_active_hours'
                  ? 'border-[#0D9488] bg-teal-50 text-teal-900 ring-2 ring-teal-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div>
                <div className="text-xs font-bold">
                  {language === 'id' ? 'Di Luar Jam Aktif' : 'Outside Active'}
                </div>
                <div className="text-xs opacity-80 mt-0.5">
                  {language === 'id'
                    ? 'Di sela jam aktif dan jam tenang, non-lembur'
                    : 'Between active and quiet hours, no overtime'}
                </div>
              </div>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                  newCatScheduleWindow === 'outside_active_hours'
                    ? 'border-[#0D9488] bg-[#0D9488]'
                    : 'border-slate-300 bg-white'
                }`}
                aria-hidden="true"
              >
                {newCatScheduleWindow === 'outside_active_hours' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </span>
            </button>
          </div>
        </div>

        {/* Category Focus Intensity + Deep Focus Category Toggle Switch */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-3 border-t border-slate-200">
          {/* Default Focus Intensity */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <span>{language === 'id' ? 'Intensitas Fokus Bawaan' : 'Default Focus Intensity'}</span>
              <InfoTooltip
                align="left"
                label={language === 'id' ? 'Tentang intensitas fokus kategori' : 'About category focus intensity'}
                text={
                  language === 'id'
                    ? 'Menjadi intensitas bawaan setiap kali Anda memilih kategori ini saat membuat tugas baru.'
                    : 'Sets the default focus intensity whenever you select this category for a new task.'
                }
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  type: 'Low' as FocusType,
                  label: language === 'id' ? 'Rendah' : 'Low',
                  active: 'border-[#0D9488] bg-teal-50 text-teal-900 ring-2 ring-teal-500/20',
                },
                {
                  type: 'Medium' as FocusType,
                  label: language === 'id' ? 'Sedang' : 'Medium',
                  active: 'border-sky-600 bg-sky-50 text-sky-900 ring-2 ring-sky-500/20',
                },
                {
                  type: 'High' as FocusType,
                  label: language === 'id' ? 'Tinggi' : 'High',
                  active: 'border-[#2563EB] bg-blue-50 text-blue-900 ring-2 ring-blue-500/20',
                },
              ].map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => {
                    setNewCatFocusType(opt.type);
                    if (opt.type === 'High') {
                      setNewCatIsDeepFocus(true);
                    }
                  }}
                  className={`py-2 px-2 rounded-xl border text-xs font-bold text-center transition-all ${
                    newCatFocusType === opt.type
                      ? opt.active
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Deep Focus Category Toggle Switch (isDeepFocus weight for Top 3 Priorities) */}
          <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-900">
                  {language === 'id' ? 'Kategori Prioritas' : 'Priority Category'}
                </span>
                <InfoTooltip
                  align="left"
                  label={language === 'id' ? 'Tentang kategori Prioritas' : 'About Priority Category'}
                  text={
                    language === 'id'
                      ? 'Memberi bobot prioritas kognitif tinggi agar tugas dalam kategori ini diutamakan oleh algoritma Top 3 Priorities dan jam puncak energi.'
                      : 'Grants high cognitive priority weight so tasks in this category rank higher in the Top 3 Priorities algorithm and peak energy slots.'
                  }
                />
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                {language === 'id'
                  ? 'Sistem akan mengutamakan kategori tugas ini.'
                  : 'The system will prioritize tasks in this category.'}
              </p>
            </div>

            <Toggle
              checked={newCatIsDeepFocus}
              onChange={setNewCatIsDeepFocus}
              aria-label={language === 'id' ? 'Kategori Fokus Mendalam' : 'Deep Focus Category'}
              className="shrink-0"
            />
          </div>
        </div>
      </form>

      {/* Existing Categories List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-800 tabular-nums">
            {language === 'id' ? 'Daftar Kategori Tersimpan' : 'Existing Categories'} ({categories.length})
          </div>
          <span className="text-xs text-slate-500">
            {language === 'id'
              ? 'Klik label mode untuk mengganti Jam Aktif / Luar Jam Aktif, atau klik Edit untuk menyesuaikan detail.'
              : 'Click a mode badge to switch Inside / Outside Active, or click Edit to customize.'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          {categories.map((cat) => {
            const catIntensity = resolveCategoryFocusType(cat);
            const catIsDeepFocus = resolveCategoryIsDeepFocus(cat);
            const catWindow = resolveCategoryScheduleWindow(cat);
            const isOutsideMode = catWindow === 'outside_active_hours';
            const isEditing = editingId === cat.id;

            if (isEditing) {
              return (
                <div
                  key={cat.id}
                  className="p-4 rounded-xl border-2 border-[#2563EB] bg-blue-50/30 space-y-4 animate-fade-in"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex-1">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {language === 'id' ? 'Nama Kategori' : 'Category Name'}
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#2563EB]"
                      />
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-700 mb-1">
                        {language === 'id' ? 'Warna' : 'Color'}
                      </div>
                      <div className="w-full min-w-0 sm:w-56 sm:shrink-0">
                        <div className="flex w-full min-w-0 flex-nowrap items-center gap-2 overflow-x-auto py-1 px-0.5 scrollbar-none no-scrollbar touch-pan-x">
                        {categoryColorPresets.map((preset) => (
                          <button
                            key={preset.hex}
                            type="button"
                            onClick={() => setEditColor(preset.hex)}
                            className={`w-6 h-6 rounded-full shrink-0 transition-all ${
                              editColor.toLowerCase() === preset.hex.toLowerCase()
                                ? 'scale-110 ring-2 ring-offset-1 ring-[#2563EB]'
                                : 'opacity-85 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: preset.hex }}
                            aria-label={preset.nameEn}
                            aria-pressed={editColor.toLowerCase() === preset.hex.toLowerCase()}
                          />
                        ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* Mode Switch */}
                    <div>
                      <div className="text-xs font-semibold text-slate-700 mb-1">
                        {language === 'id' ? 'Mode Jam Kerja' : 'Work-Hour Mode'}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditWindow('active_hours')}
                          className={`py-1.5 px-2 rounded-lg border text-xs font-bold transition-all ${
                            editWindow === 'active_hours'
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {language === 'id' ? 'Jam Aktif' : 'Inside Active'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditWindow('outside_active_hours')}
                          className={`py-1.5 px-2 rounded-lg border text-xs font-bold transition-all ${
                            editWindow === 'outside_active_hours'
                              ? 'bg-[#0D9488] text-white border-[#0D9488]'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {language === 'id' ? 'Luar Aktif' : 'Outside Active'}
                        </button>
                      </div>
                    </div>

                    {/* Focus Intensity */}
                    <div>
                      <div className="text-xs font-semibold text-slate-700 mb-1">
                        {language === 'id' ? 'Intensitas' : 'Intensity'}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['Low', 'Medium', 'High'] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setEditFocusType(lvl)}
                            className={`py-1.5 px-1.5 rounded-lg border text-xs font-bold transition-all ${
                              editFocusType === lvl
                                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                : 'bg-white text-slate-600 border-slate-200'
                            }`}
                          >
                            {lvl === 'High'
                              ? language === 'id'
                                ? 'Tinggi'
                                : 'High'
                              : lvl === 'Low'
                              ? language === 'id'
                                ? 'Rendah'
                                : 'Low'
                              : language === 'id'
                              ? 'Sedang'
                              : 'Med'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Deep Focus Toggle */}
                    <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        {language === 'id' ? 'Deep Focus' : 'Deep Focus'}
                      </span>
                      <Toggle
                        size="compact"
                        checked={editIsDeepFocus}
                        onChange={setEditIsDeepFocus}
                        aria-label={language === 'id' ? 'Aktifkan Deep Focus' : 'Enable Deep Focus'}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={cancelEditingCategory}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all cursor-pointer"
                    >
                      <XIcon size="xs" />
                      <span>{language === 'id' ? 'Batal' : 'Cancel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => commitEditingCategory(cat)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-all cursor-pointer"
                    >
                      <CheckIcon size="xs" />
                      <span>{language === 'id' ? 'Simpan Kategori' : 'Save Category'}</span>
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={cat.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors shadow-2xs"
              >
                <div className="flex items-center gap-3 min-w-0 flex-wrap">
                  <span
                    className="w-4 h-4 rounded-full shrink-0 ring-2 ring-black/5"
                    style={{ backgroundColor: cat.colorHex }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-bold text-slate-900 truncate">{cat.name}</span>

                  {/* Deep Focus Indicator Badge */}
                  {catIsDeepFocus && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200">
                      {language === 'id' ? 'Fokus Mendalam' : 'Deep Focus'}
                    </span>
                  )}

                  {/* Intensity Badge */}
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-semibold border ${
                      catIntensity === 'High'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : catIntensity === 'Low'
                        ? 'bg-teal-50 text-[#0D9488] border-teal-200'
                        : 'bg-sky-50 text-sky-700 border-sky-200'
                    }`}
                  >
                    {catIntensity === 'High'
                      ? language === 'id'
                        ? 'Intensitas Tinggi'
                        : 'High Intensity'
                      : catIntensity === 'Low'
                      ? language === 'id'
                        ? 'Intensitas Rendah'
                        : 'Low Intensity'
                      : language === 'id'
                      ? 'Intensitas Sedang'
                      : 'Medium Intensity'}
                  </span>

                  {/* Inside Active / Outside Active Mode Pill */}
                  <button
                    type="button"
                    onClick={() => onToggleCategoryWindow(cat)}
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border transition-colors cursor-pointer ${
                      isOutsideMode
                        ? 'bg-teal-50 text-[#0D9488] border-teal-200 hover:bg-teal-100'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                    title={
                      language === 'id'
                        ? 'Klik untuk beralih antara Di Dalam Jam Aktif dan Di Luar Jam Aktif'
                        : 'Click to switch between Inside Active and Outside Active'
                    }
                  >
                    {isOutsideMode
                      ? language === 'id'
                        ? 'Di Luar Jam Aktif'
                        : 'Outside Active'
                      : language === 'id'
                      ? 'Di Dalam Jam Aktif'
                      : 'Inside Active'}
                  </button>

                  {cat.isDefault && (
                    <span className="text-xs font-semibold text-slate-400 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                      {language === 'id' ? 'Bawaan' : 'Default'}
                    </span>
                  )}
                </div>

                {/* Actions: Edit & Delete */}
                <div className="flex items-center justify-end gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditingCategory(cat)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                    title={language === 'id' ? 'Edit Kategori' : 'Edit Category'}
                  >
                    <PencilIcon size="xs" />
                    <span>{language === 'id' ? 'Ubah' : 'Edit'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={categories.length <= 1}
                    onClick={() => onDeleteCategory(cat.id)}
                    className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                      categories.length <= 1
                        ? 'text-slate-300 border-slate-100 cursor-not-allowed'
                        : 'text-slate-400 border-transparent hover:text-[#E11D48] hover:border-rose-200 hover:bg-rose-50 cursor-pointer'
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
                    aria-label={language === 'id' ? `Hapus kategori ${cat.name}` : `Delete category ${cat.name}`}
                  >
                    <TrashIcon size="xs" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
