'use client';

import React from 'react';
import { GoogleIcon } from '../../../components/icons';
import type { Language } from '../../../state/focient-store';

export interface GoogleAccountCardProps {
  language: Language;
  isConnected: boolean;
  isSyncingGoogle: boolean;
  onConnectGoogle: () => void;
  wrapperClassName?: string;
}

export const GoogleAccountCard: React.FC<GoogleAccountCardProps> = ({
  language,
  isConnected,
  isSyncingGoogle,
  onConnectGoogle,
  wrapperClassName = '',
}) => {
  return (
    <div className={wrapperClassName}>
      <label className="block text-xs font-semibold text-slate-700 mb-2">
        {language === 'id' ? 'Akun Terhubung' : 'Connected Account'}
      </label>
      {isConnected ? (
        <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-white border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
              <GoogleIcon className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <span>{language === 'id' ? 'Akun Google' : 'Google Account'}</span>
                <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full border border-emerald-300">
                  {language === 'id' ? 'Terhubung' : 'Connected'}
                </span>
              </div>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                {language === 'id'
                  ? 'Foto profil dan akses masuk terhubung otomatis dengan akun Google Anda.'
                  : 'Your profile photo and sign-in are automatically connected with your Google account.'}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs mt-0.5 sm:mt-0">
              <GoogleIcon className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-800">
                {language === 'id' ? 'Hubungkan Akun Google' : 'Connect Google Account'}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {language === 'id'
                  ? 'Hubungkan akun Google Anda untuk memakai foto profil Google dan masuk lebih cepat.'
                  : 'Connect your Google account to use your Google profile photo and sign in faster.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onConnectGoogle}
            disabled={isSyncingGoogle}
            className="h-8.5 px-3.5 rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 text-slate-700 font-semibold text-xs flex items-center justify-center gap-2 shadow-2xs hover:shadow-xs transition-all cursor-pointer disabled:opacity-60 shrink-0"
          >
            {isSyncingGoogle ? (
              <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <GoogleIcon className="w-3.5 h-3.5" />
            )}
            <span>{language === 'id' ? 'Hubungkan Google' : 'Connect Google'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
