'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFocient } from '../../../state/focient-store';
import { SparklesIcon, CheckIcon, TargetIcon, ClockIcon, ActivityIcon, ChevronDownIcon, ChevronUpIcon } from '../../../components/icons';

export default function GuidancePage() {
  const router = useRouter();
  const { language, loginAsGuest } = useFocient();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handleDemo = async () => {
    await loginAsGuest({ startOnboarding: true });
    router.push('/onboarding');
  };

  const steps = [
    {
      step: '01',
      titleId: 'Pilih Maksimal 3 Prioritas Utama',
      titleEn: 'Choose Up to 3 Top Priorities',
      descId: 'Setiap pagi, pilih maksimal 3 tugas terpenting untuk dikerjakan. Tugas lainnya tersimpan rapi di Antrean Tugas agar pandangan Anda tetap jernih.',
      descEn: 'Each morning, choose up to 3 important tasks to focus on. Keep the rest safely in your Later List so your day stays clear and uncluttered.',
      icon: <TargetIcon size="md" />,
      color: 'bg-blue-50 text-blue-600',
    },
    {
      step: '02',
      titleId: 'Pantau Meter Kapasitas Harian',
      titleEn: 'Monitor Your Daily Capacity Meter',
      descId: 'FoCient otomatis menghitung durasi tugas beserta jeda istirahat. Saat jadwal mendekati batas kerja harian, meter kapasitas dengan lembut menyarankan memindahkan tugas tambahan ke hari lain.',
      descEn: 'FoCient automatically totals your task time plus rest breaks. When your day approaches your daily work limit, the capacity meter gently suggests moving extra tasks to another day.',
      icon: <ClockIcon size="md" />,
      color: 'bg-emerald-50 text-emerald-600',
    },
    {
      step: '03',
      titleId: 'Fokus pada Satu Tugas Sekaligus',
      titleEn: 'Focus on One Task at a Time',
      descId: 'Kerjakan satu tugas hingga tuntas tanpa harus berpindah-pindah. Hindari multitasking yang melelahkan dan nikmati kepuasan menyelesaikan setiap langkah dengan tenang.',
      descEn: 'Work through one task at a time without juggling multiple tabs. Avoid tiring multitasking and enjoy finishing each step calmly.',
      icon: <SparklesIcon size="md" />,
      color: 'bg-purple-50 text-purple-600',
    },
    {
      step: '04',
      titleId: 'Sesuaikan Jadwal Tanpa Rasa Bersalah',
      titleEn: 'Reschedule Calmly Without Guilt',
      descId: 'Ada rapat mendadak atau keperluan darurat? Cukup klik "Penyesuaian Jadwal" dan FoCient akan mencarikan waktu kosong berikutnya tanpa label "Terlambat".',
      descEn: 'Unexpected meeting or urgent call? Tap "Reschedule" and FoCient will find the next open slot without any "Overdue" labels.',
      icon: <ActivityIcon size="md" />,
      color: 'bg-amber-50 text-amber-600',
    },
  ];

  const faqs = [
    {
      qId: 'Mengapa FoCient membatasi hanya 3 tugas utama?',
      qEn: 'Why does FoCient limit to only 3 top priorities?',
      aId: 'Riset menunjukkan pikiran cepat lelah saat dihadapkan pada terlalu banyak pilihan sekaligus. Tiga prioritas utama menjaga keseimbangan antara pencapaian bermakna dan ketenangan pikiran.',
      aEn: 'Research shows our minds tire quickly when juggling too many choices at once. Three main priorities strike a healthy balance between meaningful progress and peace of mind.',
    },
    {
      qId: 'Bagaimana jika saya memiliki lebih dari 3 tugas?',
      qEn: 'What if I have more than 3 tasks to do today?',
      aId: 'Anda tetap dapat menambahkan tugas tambahan dengan prioritas Normal atau Rendah. Tugas tersebut akan tersusun rapi setelah 3 prioritas utama Anda selesai dikerjakan.',
      aEn: 'You can add extra tasks marked as Normal or Low priority. They stay neatly organized right after your Top 3 priorities.',
    },
    {
      qId: 'Apakah data tugas saya aman dan bisa dipakai offline?',
      qEn: 'Are my tasks safe and accessible offline?',
      aId: 'Ya! Tugas Anda langsung tersimpan aman di perangkat, sehingga FoCient tetap dapat digunakan saat offline dan otomatis tercadangkan kembali saat Anda terhubung ke internet.',
      aEn: 'Yes! Your tasks are saved directly on your device right away, so you can keep using FoCient offline and they will back up automatically once you are back online.',
    },
  ];

  return (
    <div className="py-12 sm:py-16 bg-[#F8FAFC]">
      {/* 1. Header */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200/60 text-blue-700 text-xs font-semibold shadow-2xs">
          <SparklesIcon size="xs" />
          <span>{language === 'id' ? 'Panduan Penggunaan' : 'User Guidance'}</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight max-w-3xl mx-auto">
          {language === 'id' ? (
            <>
              Cara Menggunakan FoCient untuk <span className="text-blue-600">Fokus Tenang Tanpa Beban</span>
            </>
          ) : (
            <>
              How to Use FoCient for <span className="text-blue-600">Calm, Guilt-Free Focus</span>
            </>
          )}
        </h1>

        <p className="text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
          {language === 'id'
            ? 'Pelajari alur kerja sederhana yang dirancang untuk membantu Anda menyelesaikan pekerjaan penting setiap hari dengan ritme tenang dan konsisten.'
            : 'Learn a simple daily workflow designed to help you finish meaningful work every day at a calm, steady pace.'}
        </p>
      </section>

      {/* 2. Step by step workflow */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 mt-16 sm:mt-20">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
          {steps.map((item) => (
            <div
              key={item.step}
              className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold ${item.color}`}>
                    {item.icon}
                  </div>
                  <span className="text-2xl font-black text-slate-200 tracking-tight">{item.step}</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-2">
                  {language === 'id' ? item.titleId : item.titleEn}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {language === 'id' ? item.descId : item.descEn}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. FAQ Section */}
      <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 mt-20 sm:mt-24">
        <div className="text-center mb-10">
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            {language === 'id' ? 'Pertanyaan yang Sering Diajukan' : 'Frequently Asked Questions'}
          </h2>
          <p className="text-sm text-slate-500 mt-2">
            {language === 'id' ? 'Jawaban cepat untuk membantu Anda memaksimalkan penggunaan FoCient.' : 'Quick answers to help you get the most out of FoCient.'}
          </p>
        </div>

        <div className="space-y-3">
          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={idx}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-6 py-4 flex items-center justify-between text-left text-sm font-bold text-slate-900 hover:text-blue-600 transition-colors"
                >
                  <span>{language === 'id' ? faq.qId : faq.qEn}</span>
                  {isOpen ? <ChevronUpIcon size="xs" /> : <ChevronDownIcon size="xs" />}
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 pt-1 text-xs sm:text-sm text-slate-600 leading-relaxed border-t border-slate-100">
                    {language === 'id' ? faq.aId : faq.aEn}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Bottom CTA Section */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mt-20 sm:mt-24 text-center">
        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-3xl p-8 sm:p-12 text-white shadow-xl relative overflow-hidden">
          <div className="relative z-10 space-y-4 max-w-xl mx-auto">
            <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {language === 'id' ? 'Coba FoCient Gratis Tanpa Daftar' : 'Try FoCient Free, No Sign-Up Needed'}
            </h3>
            <p className="text-xs sm:text-sm text-blue-100 leading-relaxed">
              {language === 'id'
                ? 'Jelajahi demo interaktif dengan contoh tugas, atau buat akun untuk mulai merencanakan hari Anda.'
                : 'Explore our interactive demo with sample tasks, or create an account to start planning your day.'}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-3">
              <button
                type="button"
                onClick={handleDemo}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-white text-blue-700 font-bold text-xs hover:bg-blue-50 active:scale-95 transition-all shadow-sm"
              >
                {language === 'id' ? 'Buka Versi Demo' : 'Open Live Demo'}
              </button>
              <Link
                href="/register"
                className="w-full sm:w-auto px-6 py-3 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-all text-center"
              >
                {language === 'id' ? 'Daftar Gratis' : 'Sign Up Free'}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
