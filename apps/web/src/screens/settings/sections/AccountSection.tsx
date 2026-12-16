'use client';

import React from 'react';
import Link from 'next/link';
import { getAvatarInitial } from '../../../lib/utils.js';
import type { Language } from '../../../state/focient-store.js';
import { GoogleAccountCard } from './GoogleAccountCard.js';

export function AccountSection({ language, user, isSyncingGoogle, onConnectGoogle, onLogout }: {
  language: Language;
  user: { name?: string | null; email?: string | null; avatarUrl?: string | null; provider?: string | null } | null;
  isSyncingGoogle: boolean;
  onConnectGoogle: () => void;
  onLogout: () => void;
}) {
  return <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5 animate-fade-in">
    <header className="border-b border-slate-100 pb-4">
      <h2 className="text-base font-bold text-slate-900">{language === 'id' ? 'Akun' : 'Account'}</h2>
      <p className="text-xs text-slate-500 mt-0.5">{language === 'id' ? 'Kelola identitas, metode masuk, dan sesi akun Anda.' : 'Manage your identity, sign-in method, and account session.'}</p>
    </header>
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3.5">
      <div className="w-12 h-12 rounded-full bg-blue-100 text-[#2563EB] font-bold flex items-center justify-center border border-blue-200 overflow-hidden shrink-0">
        {user?.avatarUrl ? <img src={user.avatarUrl} alt={user.name || 'User'} referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : getAvatarInitial(user?.name)}
      </div>
      <div className="min-w-0"><div className="text-sm font-bold text-slate-900 truncate">{user?.name || (language === 'id' ? 'Pengguna FoCient' : 'FoCient User')}</div><div className="text-xs text-slate-500 truncate">{user?.email || '—'}</div></div>
    </div>
    <GoogleAccountCard language={language} isConnected={user?.provider === 'google'} isSyncingGoogle={isSyncingGoogle} onConnectGoogle={onConnectGoogle} />
    <div className="flex flex-wrap gap-3 pt-3 border-t border-slate-100">
      <button type="button" onClick={onLogout} className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold">{language === 'id' ? 'Keluar Akun' : 'Sign Out'}</button>
      <Link href="/settings/delete-account" className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold">{language === 'id' ? 'Hapus Akun' : 'Delete Account'}</Link>
    </div>
  </div>;
}
