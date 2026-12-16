'use client';

import React, { useEffect, useState } from 'react';
import { SETTINGS_DESCRIPTION_CLASS, SETTINGS_HEADER_CLASS, SETTINGS_SECTION_CLASS, SETTINGS_TITLE_CLASS } from './settings-design-tokens.js';
import { Toggle } from '../../../components/primitive/Toggle';
import { BellIcon, CheckCircleIcon } from '../../../components/icons';
import type { Language } from '../../../state/focient-store';

export interface NotificationsSectionProps {
  language: Language;
  focusReminders: boolean;
  setFocusReminders: (v: boolean) => void;
  capacityAlerts?: boolean;
  setCapacityAlerts?: (v: boolean) => void;
  rippleSuggestions: boolean;
  setRippleSuggestions: (v: boolean) => void;
  dailySummary: boolean;
  setDailySummary: (v: boolean) => void;
  pwaPermission?: NotificationPermission;
  testPushButtonLabel?: string;
  onRequestPushPermission?: () => Promise<NotificationPermission>;
  onSendTestPush?: () => Promise<unknown>;
  onNotifyToast?: (message: string, type?: 'success' | 'warning' | 'error' | 'info') => void;
}

export const NotificationsSection: React.FC<NotificationsSectionProps> = ({
  language,
  focusReminders,
  setFocusReminders,
  rippleSuggestions,
  setRippleSuggestions,
  dailySummary,
  setDailySummary,
  pwaPermission = 'default',
  onRequestPushPermission,
  onNotifyToast,
}) => {
  const [effectivePermission, setEffectivePermission] = useState<NotificationPermission>(pwaPermission);

  useEffect(() => {
    setEffectivePermission(pwaPermission);
  }, [pwaPermission]);

  const handleEnablePush = async () => {
    if (!onRequestPushPermission) return;
    const perm = await onRequestPushPermission();
    setEffectivePermission(perm);

    if (perm === 'granted') {
      onNotifyToast?.(
        language === 'id'
          ? 'Push notifikasi berhasil diaktifkan di perangkat Anda.'
          : 'Push notifications enabled on your device.',
        'success'
      );
    } else if (perm === 'denied') {
      onNotifyToast?.(
        language === 'id'
          ? 'Izin notifikasi diblokir di pengaturan browser Anda.'
          : 'Notification permission is blocked in your browser settings.',
        'warning'
      );
    }
  };

  const toggles = [
    {
      id: 'notif-focus-reminders',
      titleId: 'Pengingat Sesi Fokus',
      titleEn: 'Focus Session Reminders',
      descId: 'Pengingat tepat waktu saat sesi tugas dimulai serta ringkasan 3 Prioritas Utama di pagi hari.',
      descEn: 'Timely reminder when a scheduled task begins plus a calm morning Top 3 summary.',
      checked: focusReminders,
      onChange: setFocusReminders,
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
      descId: 'Ringkasan singkat dan menenangkan atas tugas yang telah Anda selesaikan menjelang jam tenang.',
      descEn: 'A brief, calm overview of the focus sessions you completed as quiet hours begin.',
      checked: dailySummary,
      onChange: setDailySummary,
    },
  ];

  return (
    <div className={SETTINGS_SECTION_CLASS}>
      <div className={SETTINGS_HEADER_CLASS}>
        <h2 className={SETTINGS_TITLE_CLASS}>
          {language === 'id' ? 'Preferensi Notifikasi' : 'Notification Preferences'}
        </h2>
        <p className={SETTINGS_DESCRIPTION_CLASS}>
          {language === 'id'
            ? 'Hanya pengingat penting yang relevan dengan jadwal fokus Anda, bebas spam.'
            : 'Only essential reminders tied to your focus schedule, completely spam-free.'}
        </p>
      </div>

      {/* Device Push Permission */}
      <div
        className={`p-4 rounded-xl border space-y-4 ${
          effectivePermission === 'granted'
            ? 'bg-teal-50/60 border-teal-200'
            : effectivePermission === 'denied'
            ? 'bg-amber-50/60 border-amber-200'
            : 'bg-blue-50/60 border-blue-200'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                effectivePermission === 'granted'
                  ? 'bg-white text-[#0D9488] border-teal-200'
                  : effectivePermission === 'denied'
                  ? 'bg-white text-[#D97706] border-amber-200'
                  : 'bg-white text-[#2563EB] border-blue-200'
              }`}
            >
              {effectivePermission === 'granted' ? <CheckCircleIcon size="xs" /> : <BellIcon size="xs" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-900">
                  {language === 'id' ? 'Push Notifikasi Perangkat' : 'Device Push Delivery'}
                </span>
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                    effectivePermission === 'granted'
                      ? 'bg-teal-100/80 text-teal-800 border-teal-200'
                      : effectivePermission === 'denied'
                      ? 'bg-amber-100/80 text-amber-800 border-amber-200'
                      : 'bg-blue-100/80 text-blue-800 border-blue-200'
                  }`}
                >
                  {effectivePermission === 'granted'
                    ? language === 'id'
                      ? 'Aktif'
                      : 'Active'
                    : effectivePermission === 'denied'
                    ? language === 'id'
                      ? 'Diblokir Browser'
                      : 'Blocked in Browser'
                    : language === 'id'
                    ? 'Belum Diizinkan'
                    : 'Not Enabled'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {effectivePermission === 'granted'
                  ? language === 'id'
                    ? 'Perangkat Anda siap menampilkan banner pengingat saat tugas dimulai, termasuk ketika aplikasi ditutup.'
                    : 'Your device is ready to display reminder banners when scheduled tasks begin, even when the app is closed.'
                  : effectivePermission === 'denied'
                  ? language === 'id'
                    ? 'Ubah izin Notifikasi menjadi Izinkan melalui ikon kunci di bilah alamat browser Anda.'
                    : 'Allow Notifications via the site permissions icon in your browser address bar.'
                  : language === 'id'
                  ? 'Izinkan push notifikasi agar pengingat sesi fokus muncul langsung di layar perangkat Anda.'
                  : 'Allow push notifications so focus reminders appear directly on your device screen.'}
              </p>
            </div>
          </div>

          {effectivePermission === 'default' && (
            <button
              type="button"
              onClick={handleEnablePush}
              className="shrink-0 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
            >
              {language === 'id' ? 'Aktifkan Push' : 'Enable Push'}
            </button>
          )}
        </div>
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
                <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">{desc}</div>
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
