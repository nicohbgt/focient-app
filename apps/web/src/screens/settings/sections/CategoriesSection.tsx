'use client';

import React from 'react';
import { TrashIcon } from '../../../components/icons';
import { InfoTooltip } from '../../../components/primitive/InfoTooltip';
import { resolveCategoryFocusType, type FocusType, type Language, type WorkspaceCategory } from '../../../state/focient-store.js';

export interface CategoryColorPreset {
  hex: string;
  nameEn: string;
  nameId: string;
}

export interface CategoriesSectionProps {
  language: Language;
  categories: WorkspaceCategory[];
  newCatName: string;
  setNewCatName: (v: string) => void;
  newCatColor: string;
  setNewCatColor: (v: string) => void;
  newCatFocusType: FocusType;
  setNewCatFocusType: (v: FocusType) => void;
  isAddingCat: boolean;
  categoryColorPresets: CategoryColorPreset[];
  onAddCategorySubmit: (e: React.FormEvent) => void;
  onDeleteCategory: (id: string) => void;
}

export const CategoriesSection: React.FC<CategoriesSectionProps> = ({
  language,
  categories,
  newCatName,
  setNewCatName,
  newCatColor,
  setNewCatColor,
  newCatFocusType,
  setNewCatFocusType,
  isAddingCat,
  categoryColorPresets,
  onAddCategorySubmit,
  onDeleteCategory,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {language === 'id' ? 'Kategori Fokus Harian' : 'Daily Focus Categories'}
          </h2>
          <p className="text-xs text-slate-500">
            {language === 'id'
              ? 'Kelola kategori tugas untuk menata aktivitas harian Anda.'
              : 'Manage categories to organize your daily activities.'}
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
                ? 'Nama kategori (contoh: Riset, Tinjauan Klien)'
                : 'Category name (e.g. Research, Client Review)'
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
          <div className="flex flex-wrap items-center gap-3">
            {categoryColorPresets.map((preset) => {
              const isSelected = newCatColor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  onClick={() => setNewCatColor(preset.hex)}
                  title={language === 'id' ? preset.nameId : preset.nameEn}
                  className={`w-7 h-7 rounded-full transition-all relative ${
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
        <div className="text-xs font-bold text-slate-700">
          {language === 'id' ? 'Daftar Kategori Aktif' : 'Active Categories'} ({categories.length})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {categories.map((cat) => {
            const catIntensity = resolveCategoryFocusType(cat);
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors shadow-2xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.colorHex }}
                  />
                  <span className="text-xs font-bold text-slate-800">{cat.name}</span>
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

                {!cat.isDefault && (
                  <button
                    type="button"
                    onClick={() => onDeleteCategory(cat.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    title={language === 'id' ? 'Hapus Kategori' : 'Delete Category'}
                  >
                    <TrashIcon size="xs" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
