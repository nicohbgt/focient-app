'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FoCientWordmark } from '../components/brand/FoCientWordmark';
import { ArrowLeftIcon, SparklesIcon } from '../components/icons';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [lang, setLang] = useState<'id' | 'en'>('id');

  useEffect(() => {
    console.error('[FoCient Route Error]', error);
    try {
      const saved = window.localStorage.getItem('focient_language');
      if (saved === 'en' || saved === 'id') setLang(saved);
    } catch (err) {
      console.warn('[error] Unable to read saved language preference:', err);
    }
  }, [error]);

  const isId = lang === 'id';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12 font-sans text-slate-900">
      <div className="max-w-md w-full text-center">
        <div className="flex justify-center mb-6">
          <FoCientWordmark height={24} />
        </div>
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 mb-6 border border-amber-100 shadow-2xs">
          <SparklesIcon size="lg" />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mb-2">
          {isId ? 'Terjadi Kendala Sementara' : 'Temporary Hiccup'}
        </h1>
        <p className="text-sm text-slate-500 font-normal leading-relaxed mb-8">
          {isId
            ? 'Halaman ini mengalami kendala tak terduga. Jangan khawatir, jadwal dan tugas Anda tetap aman. Silakan coba muat ulang tampilan ini.'
            : 'This page ran into an unexpected issue. Do not worry, your schedule and tasks remain safe. Please try refreshing this view.'}
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-semibold text-xs shadow-sm transition-all text-center cursor-pointer"
          >
            {isId ? 'Muat Ulang Halaman' : 'Reload Page'}
          </button>
          <Link
            href="/today"
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors text-center inline-flex items-center justify-center gap-1.5"
          >
            <ArrowLeftIcon size="xs" />
            <span>{isId ? 'Kembali ke Rencana Hari Ini' : "Back to Today's Plan"}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
