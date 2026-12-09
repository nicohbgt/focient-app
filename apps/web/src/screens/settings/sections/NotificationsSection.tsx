'use client';

import React from 'react';
import { Toggle } from '../../../components/primitive/Toggle';
import type { Language } from '../../../state/focient-store';

export interface NotificationsSectionProps {
  language: Language;
  focusReminders: boolean;
  setFocusReminders: (v: boolean) => void;
  capacityAlerts: boolean;
  setCapacityAlerts: (v: boolean) => void;
  rippleSuggestions: boolean;
  setRippleSuggestions: (v: boolean) => void;
  dailySummary: boolean;
  setDailySummary: (v: boolean) => void;
}

export const NotificationsSection: React.FC<NotificationsSectionProps> = ({
  language,
  focusReminders,
  setFocusReminders,
  capacityAlerts,
  setCapacityAlerts,
  rippleSuggestions,
  setRippleSuggestions,
  dailySummary,
  setDailySummary,
}) => {
  const toggles = [
    {
      id: 'notif-focus-reminders',
      titleId: 'Pengingat Sesi Fokus',
      titleEn: 'Focus Session Reminders',
      descId: 'Pengingat lembut saat sesi tugas dimulai agar Anda dapat fokus satu per satu.',
      descEn: 'Gentle reminder when it is time to start a task, helping you focus one step at a time.',
      checked: focusReminders,
      onChange: setFocusReminders,
    },
    {
      id: 'notif-capacity-alerts',
      titleId: 'Peringatan Beban Kerja Sehat',
      titleEn: 'Healthy Workload Alerts',
      descId: 'Memberi tahu Anda secara tenang saat jadwal mendekati batas kapasitas agar waktu istirahat terjaga.',
      descEn: 'Calmly notifies you when your schedule nears capacity so your recovery time stays protected.',
      checked: capacityAlerts,
      onChange: setCapacityAlerts,
    },
    {
      id: 'notif-ripple-suggestions',
      titleId: 'Saran Penyesuaian Jadwal Adaptif',
      titleEn: 'Adaptive Schedule Suggestions',
      descId: 'Membantu menata ulang sisa jadwal dengan rapi saat terjadi pergeseran waktu pengerjaan.',
      descEn: 'Helps smoothly rebalance remaining tasks whenever your focus timeline shifts.',
      checked: rippleSuggestions,
      onChange: setRippleSuggestions,
    },
    {
      id: 'notif-daily-summary',
      titleId: 'Rangkuman Refleksi Sore',
      titleEn: 'Evening Reflection Recap',
      descId: 'Ringkasan singkat dan menenangkan atas tugas yang telah Anda selesaikan hari ini.',
      descEn: 'A brief, calm overview of the focus sessions you completed today.',
      checked: dailySummary,
      onChange: setDailySummary,
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-bold text-slate-900">
          {language === 'id' ? 'Preferensi Notifikasi' : 'Notification Preferences'}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {language === 'id'
            ? 'Atur pengingat yang tenang dan tidak mengganggu agar Anda tetap fokus tanpa tekanan.'
            : 'Configure calm, non-intrusive reminders to support your focus without pressure.'}
        </p>
      </div>

      <div className="space-y-3">
        {toggles.map((item) => {
          const title = language === 'id' ? item.titleId : item.titleEn;
          const desc = language === 'id' ? item.descId : item.descEn;
          return (
            <div
              key={item.id}
              onClick={() => item.onChange(!item.checked)}
              className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50/50 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">{title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{desc}</div>
              </div>

              <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                <Toggle
                  id={item.id}
                  checked={item.checked}
                  onChange={item.onChange}
                  aria-label={title}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
