'use client';

import React from 'react';
import { getAvatarInitial } from '../../../lib/utils.js';
import type { Language } from '../../../state/focient-store';
import { GoogleAccountCard } from './GoogleAccountCard';

export interface AccountLanguageSectionProps {
  language: Language;
  setLanguage: (lang: Language) => void;
  user: {
    name?: string | null;
    email?: string | null;
    avatarUrl?: string | null;
    provider?: string | null;
  } | null;
  isSyncingGoogle: boolean;
  onConnectGoogle: () => void;
  onLogout: () => void;
}

export const AccountLanguageSection: React.FC<AccountLanguageSectionProps> = ({
  language,
  setLanguage,
  user,
  isSyncingGoogle,
  onConnectGoogle,
  onLogout,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-3">
        <h2 className="text-base font-bold text-slate-900">
          {language === 'id' ? 'Akun & Bahasa' : 'Account & Language'}
        </h2>
        <p className="text-xs text-slate-500">
          {language === 'id'
            ? 'Atur akun dan bahasa aplikasi.'
            : 'Manage your account and app language.'}
        </p>
      </div>

      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-slate-800">
            {user?.name || (language === 'id' ? 'Pengguna FoCient' : 'FoCient User')}
          </div>
          <div className="text-[11px] text-slate-500">{user?.email || '-'}</div>
        </div>

        <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-bold text-sm flex items-center justify-center border border-blue-200 overflow-hidden shrink-0">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user?.name || 'User'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            getAvatarInitial(user?.name)
          )}
        </div>
      </div>

      <GoogleAccountCard
        language={language}
        isConnected={user?.provider === 'google'}
        isSyncingGoogle={isSyncingGoogle}
        onConnectGoogle={onConnectGoogle}
      />

      {/* Language Switcher */}
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          {language === 'id' ? 'Bahasa Antarmuka' : 'Interface Language'}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setLanguage('id')}
            className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
              language === 'id'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            Bahasa Indonesia (ID)
          </button>
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
              language === 'en'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            English (EN)
          </button>
        </div>
      </div>

      {/* Sign Out Action */}
      <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-slate-800">
            {language === 'id' ? 'Keluar dari Akun' : 'Sign Out of Account'}
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold transition-colors"
        >
          {language === 'id' ? 'Keluar Akun' : 'Sign Out'}
        </button>
      </div>
    </div>
  );
};
