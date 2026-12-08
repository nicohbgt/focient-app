'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFocient } from '../../state/focient-store';
import { FoCientWordmark } from '../../components/brand/FoCientWordmark';

export const MarketingFooter: React.FC = () => {
  const router = useRouter();
  const { language, setLanguage, loginAsGuest, setIsTermsOpen } = useFocient();

  const handleDemoClick = async () => {
    await loginAsGuest({ startOnboarding: true });
    router.push('/onboarding');
  };

  return (
    <footer className="focient-marketing-footer py-12 font-sans mt-auto transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-8 mb-12">
          {/* Col 1 & 2: Brand & Mission */}
          <div className="md:col-span-2 space-y-4">
            <Link href="/" className="inline-block py-1 transition-opacity hover:opacity-85" aria-label="FoCient">
              <FoCientWordmark height={20} />
            </Link>
            <p className="text-xs leading-relaxed max-w-sm">
              {language === 'id'
                ? 'Perencana fokus harian yang tenang dengan 3 prioritas utama, batas jam kerja sehat, dan penyesuaian jadwal tanpa rasa bersalah, dirancang untuk kejernihan dan ketenangan pikiran.'
                : 'A calm daily focus planner built around Top 3 priorities, healthy daily work limits, and guilt-free rescheduling, designed for clarity and peace of mind.'}
            </p>
          </div>

          {/* Col 3: Produk */}
          <div className="space-y-3 text-xs">
            <h5 className="font-bold focient-footer-heading text-xs uppercase tracking-wider">
              {language === 'id' ? 'Produk' : 'Product'}
            </h5>
            <ul className="space-y-2">
              <li>
                <Link href="/#features" className="focient-footer-link">
                  {language === 'id' ? 'Fitur Utama' : 'Features'}
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={handleDemoClick}
                  className="focient-footer-link text-left"
                >
                  {language === 'id' ? 'Coba Demo' : 'Try Demo'}
                </button>
              </li>
              <li>
                <Link href="/guidance" className="focient-footer-link">
                  {language === 'id' ? 'Panduan Penggunaan' : 'User Guidance'}
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Filosofi & Perusahaan */}
          <div className="space-y-3 text-xs">
            <h5 className="font-bold focient-footer-heading text-xs uppercase tracking-wider">
              {language === 'id' ? 'Perusahaan' : 'Company'}
            </h5>
            <ul className="space-y-2">
              <li>
                <Link href="/about" className="focient-footer-link">
                  {language === 'id' ? 'Tentang Kami' : 'About Us'}
                </Link>
              </li>
              <li>
                <Link href="/#philosophy" className="focient-footer-link">
                  {language === 'id' ? 'Nilai & Filosofi' : 'Our Values'}
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(true)}
                  className="focient-footer-link text-left"
                >
                  {language === 'id' ? 'Prinsip Fokus Tenang' : 'Our Calm Philosophy'}
                </button>
              </li>
            </ul>
          </div>

          {/* Col 5: Akses & Akun */}
          <div className="space-y-3 text-xs">
            <h5 className="font-bold focient-footer-heading text-xs uppercase tracking-wider">
              {language === 'id' ? 'Akses' : 'Access'}
            </h5>
            <ul className="space-y-2">
              <li>
                <Link href="/login" className="focient-footer-link">
                  {language === 'id' ? 'Masuk' : 'Log In'}
                </Link>
              </li>
              <li>
                <Link href="/register" className="focient-footer-link">
                  {language === 'id' ? 'Daftar Gratis' : 'Sign Up Free'}
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(true)}
                  className="focient-footer-link text-left"
                >
                  {language === 'id' ? 'Syarat Layanan' : 'Terms of Service'}
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Copyright & Status */}
        <div className="pt-8 border-t focient-footer-divider flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] focient-footer-meta">
          <div>
            FoCient (Focus &amp; Efficient)
          </div>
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
