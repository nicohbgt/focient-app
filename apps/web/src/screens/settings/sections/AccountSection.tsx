'use client';

import React from 'react';
import Link from 'next/link';
import { getAvatarInitial } from '../../../lib/utils.js';
import type { Language } from '../../../state/focient-store.js';
import { GoogleAccountCard } from './GoogleAccountCard.js';
import { SETTINGS_DESCRIPTION_CLASS, SETTINGS_HEADER_CLASS, SETTINGS_SECTION_CLASS, SETTINGS_TITLE_CLASS } from './settings-design-tokens.js';

export function AccountSection({ language, user, isSyncingGoogle, onConnectGoogle, onLogout }: {
  language: Language;
  user: { name?: string | null; email?: string | null; avatarUrl?: string | null; provider?: string | null } | null;
  isSyncingGoogle: boolean;
  onConnectGoogle: () => void;
  onLogout: () => void;
}) {
  return <div className={SETTINGS_SECTION_CLASS}>
    <header className={SETTINGS_HEADER_CLASS}>
      <h2 className={SETTINGS_TITLE_CLASS}>{language === 'id' ? 'Akun' : 'Account'}</h2>
      <p className={SETTINGS_DESCRIPTION_CLASS}>{language === 'id' ? 'Kelola identitas, metode masuk, dan sesi akun Anda.' : 'Manage your identity, sign-in method, and account session.'}</p>
    </header>
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-4">
      <div className="w-12 h-12 rounded-full bg-blue-100 text-[#2563EB] font-bold flex items-center justify-center border border-blue-200 overflow-hidden shrink-0">
        {user?.avatarUrl ? <img src={user.avatarUrl} alt={user.name || 'User'} referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : getAvatarInitial(user?.name)}
      </div>
      <div className="min-w-0"><div className="text-sm font-bold text-slate-900 truncate">{user?.name || (language === 'id' ? 'Pengguna FoCient' : 'FoCient User')}</div><div className="text-xs text-slate-500 truncate">{user?.email || '—'}</div></div>
    </div>
    <GoogleAccountCard language={language} isConnected={user?.provider === 'google'} isSyncingGoogle={isSyncingGoogle} onConnectGoogle={onConnectGoogle} />
    <div className="space-y-3 border-t border-slate-100 pt-4">
      <button type="button" onClick={onLogout} className="flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
        <span className="min-w-0"><span className="block text-xs font-bold text-slate-900">{language === 'id' ? 'Keluar Akun' : 'Sign Out'}</span><span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{language === 'id' ? 'Akhiri sesi di perangkat ini tanpa menghapus data akun.' : 'End your session on this device without deleting account data.'}</span></span>
        <span aria-hidden="true" className="shrink-0 text-slate-400">→</span>
      </button>
      <Link href="/settings/delete-account" className="group flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-rose-300 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500">
        <span className="min-w-0"><span className="block text-xs font-bold text-rose-700">{language === 'id' ? 'Hapus Akun' : 'Delete Account'}</span><span className="mt-0.5 block text-xs leading-relaxed text-slate-600">{language === 'id' ? 'Buka halaman khusus untuk meninjau dan mengonfirmasi penghapusan permanen.' : 'Open the dedicated page to review and confirm permanent deletion.'}</span></span>
        <span aria-hidden="true" className="shrink-0 text-slate-400 transition-colors group-hover:text-rose-500">→</span>
      </Link>
    </div>
  </div>;
}
