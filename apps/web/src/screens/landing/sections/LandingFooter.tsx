'use client';

import React from 'react';
import type { Language } from '../../../state/focient-store.js';
import { FoCientWordmark } from '../../../components/brand/FoCientWordmark.js';

export interface LandingFooterProps {
  language: Language;
  setLanguage: (lang: Language) => void;
  onLoginAsGuest: () => void;
  onOpenAuth: (view: 'login' | 'register') => void;
  onOpenTerms: () => void;
}

export const LandingFooter: React.FC<LandingFooterProps> = ({
  language,
  setLanguage,
  onLoginAsGuest,
  onOpenAuth,
  onOpenTerms,
}) => {
  return (
    <footer className="focient-marketing-footer py-16 text-xs transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8">
          {/* Brand & Mission */}
          <div className="lg:col-span-2 space-y-4">
            <div className="py-1">
              <FoCientWordmark height={18} className="mb-1" />
            </div>
            <p className="text-xs leading-relaxed max-w-sm">
              {language === 'id'
                ? 'FoCient adalah aplikasi pengatur fokus harian yang membantu Anda menyelesaikan pekerjaan dengan tenang, tanpa rasa cemas, dan tanpa lembur berlebihan.'
                : 'FoCient is a calm productivity system that helps you get work done smoothly, without anxiety or endless overwork.'}
            </p>
          </div>

          {/* Product */}
          <div className="space-y-3">
            <h5 className="font-bold focient-footer-heading text-xs uppercase tracking-wider">
              {language === 'id' ? 'Produk' : 'Product'}
            </h5>
            <ul className="space-y-2">
              <li>
                <a href="#features" className="focient-footer-link">
                  {language === 'id' ? 'Fitur Utama' : 'Features'}
                </a>
              </li>
              <li>
                <button type="button" onClick={onLoginAsGuest} className="focient-footer-link">
                  {language === 'id' ? 'Coba Demo' : 'Try Demo'}
                </button>
              </li>
            </ul>
          </div>

          {/* Philosophy */}
          <div className="space-y-3">
            <h5 className="font-bold focient-footer-heading text-xs uppercase tracking-wider">
              {language === 'id' ? 'Filosofi' : 'Philosophy'}
            </h5>
            <ul className="space-y-2">
              <li>
                <a href="#philosophy" className="focient-footer-link">
                  {language === 'id' ? 'Nilai Kami' : 'Our Value'}
                </a>
              </li>
              <li>
                <a href="#comparison" className="focient-footer-link">
                  {language === 'id' ? 'Perbandingan' : 'Comparison'}
                </a>
              </li>
              <li>
                <button type="button" onClick={onOpenTerms} className="focient-footer-link text-left">
                  {language === 'id' ? 'Ketentuan Waktu' : 'Schedule Policy'}
                </button>
              </li>
            </ul>
          </div>

          {/* Access & Legal */}
          <div className="space-y-3">
            <h5 className="font-bold focient-footer-heading text-xs uppercase tracking-wider">
              {language === 'id' ? 'Akun' : 'Account'}
            </h5>
            <ul className="space-y-2">
              <li>
                <button type="button" onClick={() => onOpenAuth('login')} className="focient-footer-link">
                  {language === 'id' ? 'Masuk' : 'Log In'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onOpenAuth('register')} className="focient-footer-link">
                  {language === 'id' ? 'Daftar Gratis' : 'Sign Up Free'}
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenTerms} className="focient-footer-link">
                  {language === 'id' ? 'Syarat Layanan' : 'Terms of Service'}
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Copyright & Status */}
        <div className="pt-8 border-t focient-footer-divider flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] focient-footer-meta">
          <div>FoCient (Focus &amp; Efficient)</div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
              <span>
                {language === 'id' ? 'Status: Semua Sistem Beroperasi Normal' : 'Status: All Systems Operational'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'id' : 'en')}
              className="focient-footer-link underline uppercase"
            >
              {language === 'en' ? 'Bahasa Indonesia' : 'English'}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
