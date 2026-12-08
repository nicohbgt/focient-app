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
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    console.error('[FoCient Global Error]', error);
    try {
      const saved = window.localStorage.getItem('focient_language');
      if (saved === 'en' || saved === 'id') setLang(saved);
      const savedTheme = window.localStorage.getItem('focient-theme') || 'light';
      const prefersDark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      const effectiveDark = savedTheme === 'dark' || (savedTheme === 'system' && prefersDark);
      setIsDark(effectiveDark);
    } catch (err) {
      console.warn('[global-error] Unable to read saved preferences:', err);
    }
  }, [error]);

  const isId = lang === 'id';

  return (
    <html lang={lang} data-theme={isDark ? 'dark' : undefined} className={isDark ? 'dark' : undefined}>
      <body
        className={`min-h-screen flex flex-col items-center justify-center px-4 py-12 font-sans antialiased ${
          isDark ? 'bg-[#0B1120] text-[#EEF2F7]' : 'bg-slate-50 text-slate-900'
        }`}
      >
        <div className="max-w-md w-full text-center">
          <p className={`text-xs font-bold uppercase tracking-widest mb-3 ${isDark ? 'text-[#93B8F8]' : 'text-blue-600'}`}>
            FoCient (Focus &amp; Efficient)
          </p>
          <h1 className={`text-2xl font-extrabold tracking-tight mb-2 ${isDark ? 'text-[#EEF2F7]' : 'text-slate-900'}`}>
            {isId ? 'FoCient Perlu Dimuat Ulang' : 'FoCient Needs a Quick Refresh'}
          </h1>
          <p className={`text-sm leading-relaxed mb-8 ${isDark ? 'text-[#A8B8CE]' : 'text-slate-500'}`}>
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
              className={`w-full sm:w-auto px-5 py-2.5 rounded-xl border font-semibold text-xs transition-colors text-center ${
                isDark
                  ? 'border-[#334563] bg-[#131C2E] hover:bg-[#1E2B44] text-[#DCE4F0]'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              {isId ? 'Ke Halaman Utama' : 'Go to Home Page'}
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
