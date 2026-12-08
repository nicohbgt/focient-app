'use client';

import React, { useEffect, useState } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [lang, setLang] = useState<'id' | 'en'>('id');

  useEffect(() => {
    console.error('[FoCient Global Error]', error);
    try {
      const saved = window.localStorage.getItem('focient_language');
      if (saved === 'en' || saved === 'id') setLang(saved);
    } catch (err) {
      console.warn('[global-error] Unable to read saved language preference:', err);
    }
  }, [error]);

  const isId = lang === 'id';

  return (
    <html lang={lang}>
      <body className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12 font-sans text-slate-900 antialiased">
        <div className="max-w-md w-full text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-600 mb-3">
            FoCient (Focus &amp; Efficient)
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mb-2">
            {isId ? 'FoCient Perlu Dimuat Ulang' : 'FoCient Needs a Quick Refresh'}
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed mb-8">
            {isId
              ? 'Terjadi gangguan singkat pada aplikasi, namun tugas dan jadwal Anda tetap aman. Klik tombol di bawah untuk memuat ulang.'
              : 'Something briefly interrupted the app, but your tasks and schedule remain safe. Click below to reload.'}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition-all cursor-pointer"
            >
              {isId ? 'Muat Ulang Aplikasi' : 'Reload App'}
            </button>
            <a
              href="/"
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors text-center"
            >
              {isId ? 'Ke Halaman Utama' : 'Go to Home Page'}
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
