'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useFocient } from '../../state/focient-store.js';
import { XIcon, SunIcon, MoonIcon } from '../../components/icons/index.js';
import { FoCientWordmark } from '../../components/brand/FoCientWordmark.js';
import { HeroSection } from './sections/HeroSection.js';
import { PhilosophyComparisonSection } from './sections/PhilosophyComparisonSection.js';
import { InteractiveFeaturesSection } from './sections/InteractiveFeaturesSection.js';
import { HowItWorksSection } from './sections/HowItWorksSection.js';
import { LandingFooter } from './sections/LandingFooter.js';

export interface LandingPageScreenProps {
  hideHeaderFooter?: boolean;
}

const SECTION_LIST = [
  { id: 'hero', labelEn: 'Overview', labelId: 'Ringkasan' },
  { id: 'philosophy', labelEn: 'Our Value', labelId: 'Nilai Kami' },
  { id: 'comparison', labelEn: 'Comparison', labelId: 'Perbandingan' },
  { id: 'features', labelEn: 'Features', labelId: 'Fitur Utama' },
  { id: 'feature-2', labelEn: 'Adaptive Shift', labelId: 'Geser Jadwal' },
  { id: 'feature-3', labelEn: 'Workload Limit', labelId: 'Batas Beban' },
  { id: 'feature-4', labelEn: 'Energy Peak', labelId: 'Waktu Segar' },
  { id: 'feature-5', labelEn: 'Weekly Pace', labelId: 'Hasil Mingguan' },
  { id: 'how-it-works', labelEn: 'How It Works', labelId: 'Cara Pakai' },
] as const;

export const LandingPageScreen: React.FC<LandingPageScreenProps> = ({ hideHeaderFooter = false }) => {
  const router = useRouter();
  const {
    language,
    setLanguage,
    setAuthView,
    startOnboarding,
    loginAsGuest,
    setIsTermsOpen,
    resolvedTheme,
    setThemeMode,
  } = useFocient();

  const [activeSection, setActiveSection] = useState<string>('hero');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleStartOnboarding = () => {
    startOnboarding();
    router.push('/register');
  };

  const handleLoginAsGuest = async () => {
    await loginAsGuest({ startOnboarding: true });
    router.push('/onboarding');
  };

  const handleNavigateLogin = () => {
    router.push('/login');
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const advanceSection = (direction: 'next' | 'prev') => {
    const ids = SECTION_LIST.map((s) => s.id);
    const currentIndex = ids.indexOf(activeSection as (typeof SECTION_LIST)[number]['id']);
    if (direction === 'next' && currentIndex < ids.length - 1) {
      scrollToSection(ids[currentIndex + 1]);
    } else if (direction === 'prev' && currentIndex > 0) {
      scrollToSection(ids[currentIndex - 1]);
    }
  };

  useEffect(() => {
    const observerCallback: IntersectionObserverCallback = (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setActiveSection(entry.target.id);
        }
      });
    };

    const observer = new IntersectionObserver(observerCallback, {
      root: null,
      rootMargin: '-35% 0px -45% 0px',
      threshold: 0,
    });

    SECTION_LIST.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        advanceSection('next');
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        advanceSection('prev');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeSection]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900 scroll-smooth">
      {!hideHeaderFooter && (
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 transition-all">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <div
              className="flex items-center cursor-pointer py-1"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              <FoCientWordmark height={16} className="transition-opacity hover:opacity-80" />
            </div>

            <nav className="hidden md:flex items-center gap-1 p-1 rounded-full bg-slate-100/90 border border-slate-200/80 text-xs font-semibold text-slate-600">
              <button
                type="button"
                onClick={() => scrollToSection('philosophy')}
                className={`px-3.5 py-1.5 rounded-full transition-all duration-200 ${
                  activeSection === 'philosophy'
                    ? 'bg-white text-blue-600 font-bold shadow-xs'
                    : 'hover:text-slate-900 hover:bg-white/60 text-slate-600'
                }`}
              >
                {language === 'id' ? 'Nilai Kami' : 'Our Value'}
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('comparison')}
                className={`px-3.5 py-1.5 rounded-full transition-all duration-200 ${
                  activeSection === 'comparison'
                    ? 'bg-white text-blue-600 font-bold shadow-xs'
                    : 'hover:text-slate-900 hover:bg-white/60 text-slate-600'
                }`}
              >
                {language === 'id' ? 'Perbandingan' : 'Comparison'}
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('features')}
                className={`px-3.5 py-1.5 rounded-full transition-all duration-200 flex items-center gap-1.5 ${
                  ['features', 'feature-2', 'feature-3', 'feature-4', 'feature-5'].includes(activeSection)
                    ? 'bg-white text-blue-600 font-bold shadow-xs'
                    : 'hover:text-slate-900 hover:bg-white/60 text-slate-600'
                }`}
              >
                <span>{language === 'id' ? 'Fitur Utama' : 'Features'}</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('how-it-works')}
                className={`px-3.5 py-1.5 rounded-full transition-all duration-200 ${
                  activeSection === 'how-it-works'
                    ? 'bg-white text-blue-600 font-bold shadow-xs'
                    : 'hover:text-slate-900 hover:bg-white/60 text-slate-600'
                }`}
              >
                {language === 'id' ? 'Cara Pakai' : 'How It Works'}
              </button>
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setThemeMode(resolvedTheme === 'dark' ? 'light' : 'dark')}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:scale-95 transition-all flex items-center justify-center"
                title={
                  resolvedTheme === 'dark'
                    ? language === 'id' ? 'Ganti ke Mode Terang' : 'Switch to Light Mode'
                    : language === 'id' ? 'Ganti ke Mode Gelap' : 'Switch to Dark Mode'
                }
                aria-label={
                  resolvedTheme === 'dark'
                    ? language === 'id' ? 'Ganti ke Mode Terang' : 'Switch to Light Mode'
                    : language === 'id' ? 'Ganti ke Mode Gelap' : 'Switch to Dark Mode'
                }
              >
                {resolvedTheme === 'dark' ? <SunIcon size="xs" /> : <MoonIcon size="xs" />}
              </button>

              <button
                type="button"
                onClick={() => setLanguage(language === 'en' ? 'id' : 'en')}
                className="text-xs font-bold px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 active:scale-95 transition-all uppercase"
                title={language === 'en' ? 'Ganti ke Bahasa Indonesia' : 'Switch to English'}
              >
                {language}
              </button>

              <button
                type="button"
                onClick={handleLoginAsGuest}
                className="hidden sm:inline-flex px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 active:scale-[0.98] text-slate-700 font-bold text-xs shadow-2xs transition-all"
              >
                <span>Demo</span>
              </button>

              <button
                type="button"
                onClick={handleNavigateLogin}
                className="hidden sm:inline-flex px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
              >
                {language === 'id' ? 'Masuk' : 'Log In'}
              </button>

              <button
                type="button"
                onClick={() => setAuthView('register')}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold text-xs shadow-sm transition-all"
              >
                <span>{language === 'id' ? 'Daftar' : 'Sign Up'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Toggle navigation menu"
              >
                {isMobileMenuOpen ? (
                  <XIcon size="sm" />
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="4" x2="20" y1="12" y2="12" />
                    <line x1="4" x2="20" y1="6" y2="6" />
                    <line x1="4" x2="20" y1="18" y2="18" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {isMobileMenuOpen && (
            <div className="md:hidden bg-white border-b border-slate-200 px-4 py-4 space-y-3 animate-fade-in text-sm font-semibold">
              {[
                { id: 'philosophy', idLabel: 'Nilai Kami', enLabel: 'Our Value' },
                { id: 'comparison', idLabel: 'Perbandingan', enLabel: 'Comparison' },
                { id: 'features', idLabel: 'Fitur Utama', enLabel: 'Core Features' },
                { id: 'how-it-works', idLabel: 'Cara Pakai (3 Langkah)', enLabel: 'How It Works (3 Steps)' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    scrollToSection(item.id);
                  }}
                  className="block w-full text-left py-1 text-slate-700 hover:text-blue-600"
                >
                  {language === 'id' ? item.idLabel : item.enLabel}
                </button>
              ))}
              <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setIsMobileMenuOpen(false);
                    await handleLoginAsGuest();
                  }}
                  className="w-full py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-center font-bold text-xs transition-colors"
                >
                  <span>Demo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    handleNavigateLogin();
                  }}
                  className="w-full py-2.5 rounded-xl border border-slate-200 text-slate-700 text-center font-bold text-xs hover:bg-slate-50 transition-colors"
                >
                  {language === 'id' ? 'Masuk' : 'Log In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setAuthView('register');
                  }}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-center font-bold text-xs transition-colors"
                >
                  <span>{language === 'id' ? 'Daftar' : 'Sign Up'}</span>
                </button>
              </div>
            </div>
          )}
        </header>
      )}

      <HeroSection
        language={language}
        onStartOnboarding={handleStartOnboarding}
        onLoginAsGuest={handleLoginAsGuest}
        onScrollToSection={scrollToSection}
      />

      <PhilosophyComparisonSection language={language} />

      <InteractiveFeaturesSection language={language} />

      <HowItWorksSection language={language} onStartOnboarding={handleStartOnboarding} />

      {!hideHeaderFooter && (
        <LandingFooter
          language={language}
          setLanguage={setLanguage}
          onLoginAsGuest={handleLoginAsGuest}
          onOpenAuth={setAuthView}
          onOpenTerms={() => setIsTermsOpen(true)}
        />
      )}
    </div>
  );
};
