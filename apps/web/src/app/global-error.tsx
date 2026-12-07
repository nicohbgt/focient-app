'use client';

import React, { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[FoCient Global Error]', error);
  }, [error]);

  return (
    <html lang="id">
      <body className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12 font-sans text-slate-900 antialiased">
        <div className="max-w-md w-full text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-600 mb-3">
            FoCient (Focus &amp; Efficient)
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mb-2">
            Sistem Perlu Dimuat Ulang
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed mb-8">
            Terjadi gangguan pada lapisan aplikasi utama. Data fokus dan jadwalmu tetap aman. Klik tombol di bawah untuk memulihkan sesi.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition-all cursor-pointer"
            >
              Pulihkan Aplikasi
            </button>
            <a
              href="/"
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors text-center"
            >
              Ke Halaman Utama
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
