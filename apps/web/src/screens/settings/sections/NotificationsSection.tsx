'use client';

import React from 'react';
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
      titleId: 'Pengingat Sesi Fokus',
      titleEn: 'Focus Session Reminders',
      descId: 'Pengingat lembut saat sesi tugas dimulai agar Anda dapat fokus satu per satu.',
      descEn: 'Gentle reminder when it is time to start a task, helping you focus one step at a time.',
      checked: focusReminders,
      onChange: setFocusReminders,
    },
    {
      titleId: 'Peringatan Beban Kerja',
      titleEn: 'Workload Alerts',
      descId: 'Memberi tahu Anda saat jadwal mulai padat agar waktu istirahat tetap terjaga.',
      descEn: 'Notifies you when your schedule gets full, helping you protect your rest time.',
      checked: capacityAlerts,
      onChange: setCapacityAlerts,
    },
    {
      titleId: 'Saran Penyesuaian Jadwal',
      titleEn: 'Smart Schedule Adjustments',
      descId: 'Membantu menata ulang sisa jadwal dengan rapi saat terjadi perubahan waktu.',
      descEn: 'Helps smoothly adjust remaining tasks whenever your schedule shifts.',
      checked: rippleSuggestions,
      onChange: setRippleSuggestions,
    },
    {
      titleId: 'Rangkuman Harian Sore',
      titleEn: 'Daily Evening Recap',
      descId: 'Ringkasan singkat tugas yang telah Anda selesaikan hari ini.',
      descEn: 'A brief, calm overview of what you completed today.',
      checked: dailySummary,
      onChange: setDailySummary,
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-3">
        <h2 className="text-base font-bold text-slate-900">
          {language === 'id' ? 'Preferensi Notifikasi' : 'Notification Preferences'}
        </h2>
        <p className="text-xs text-slate-500">
          {language === 'id'
            ? 'Atur pengingat agar Anda tetap fokus dengan tenang.'
            : 'Configure gentle reminders to help you stay focused calmly.'}
        </p>
      </div>

      <div className="space-y-4">
        {toggles.map((item) => (
          <label
            key={item.titleEn}
            className="flex items-start justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer"
          >
            <div className="pr-4">
              <div className="text-xs font-bold text-slate-800">
                {language === 'id' ? item.titleId : item.titleEn}
              </div>
              <div className="text-[11px] text-slate-500">
                {language === 'id' ? item.descId : item.descEn}
              </div>
            </div>
            <input
              type="checkbox"
              checked={item.checked}
              onChange={(e) => item.onChange(e.target.checked)}
              className="w-4 h-4 rounded text-blue-600 mt-0.5"
            />
          </label>
        ))}
      </div>
    </div>
  );
};
