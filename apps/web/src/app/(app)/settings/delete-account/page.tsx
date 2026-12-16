'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useFocient } from '../../../../state/focient-store.js';

export default function DeleteAccountPage() {
  const { language, user, deleteAccount } = useFocient();
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const keyword = language === 'id' ? 'HAPUS' : 'DELETE';
  const ready = confirmation.trim().toUpperCase() === keyword;
  const confirmDelete = async () => {
    if (!ready || deleting) return;
    setDeleting(true);
    try { await deleteAccount(); } finally { setDeleting(false); }
  };
  return <main className="min-h-screen bg-slate-50 px-4 py-10">
    <section className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-white p-6 shadow-xs space-y-5">
      <header className="border-b border-slate-100 pb-4"><h1 className="text-lg font-bold text-rose-700">{language === 'id' ? 'Hapus Akun Permanen' : 'Permanently Delete Account'}</h1><p className="mt-1 text-sm text-slate-600">{language === 'id' ? 'Tindakan ini menghapus profil, tugas, kategori, dan riwayat fokus secara permanen.' : 'This permanently deletes your profile, tasks, categories, and focus history.'}</p></header>
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-relaxed text-slate-700">{language === 'id' ? <>Data akun <strong>{user?.email || user?.name}</strong> tidak dapat dipulihkan setelah dihapus. Unduh salinan jadwal terlebih dahulu jika diperlukan.</> : <>Data for <strong>{user?.email || user?.name}</strong> cannot be recovered after deletion. Export a schedule copy first if needed.</>}</div>
      <div><label htmlFor="confirm-account-delete" className="mb-2 block text-sm font-semibold text-slate-700">{language === 'id' ? `Ketik ${keyword} untuk konfirmasi` : `Type ${keyword} to confirm`}</label><input id="confirm-account-delete" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20" /></div>
      <div className="flex flex-wrap justify-end gap-3"><Link href="/settings" className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">{language === 'id' ? 'Kembali ke Pengaturan' : 'Back to Settings'}</Link><button type="button" disabled={!ready || deleting} onClick={confirmDelete} className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">{deleting ? (language === 'id' ? 'Menghapus…' : 'Deleting…') : (language === 'id' ? 'Hapus Permanen' : 'Delete Permanently')}</button></div>
    </section>
  </main>;
}
