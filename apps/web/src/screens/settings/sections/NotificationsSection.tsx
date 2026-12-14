'use client';

import React, { useState } from 'react';
import { Toggle } from '../../../components/primitive/Toggle';
import { BellIcon, CheckCircleIcon } from '../../../components/icons';
import { showPwaNotification } from '../../../lib/pwa-notifications';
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
  onRequestPushPermission?: () => Promise<NotificationPermission>;
  onSendTestPush?: () => Promise<{ success: boolean; sentCount?: number; message?: string }>;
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
  onSendTestPush,
  onNotifyToast,
}) => {
  const [isSendingTest, setIsSendingTest] = useState(false);

  const handleEnablePush = async () => {
    if (!onRequestPushPermission) return;
    const perm = await onRequestPushPermission();
    if (perm === 'granted') {
      await showPwaNotification({
        title: language === 'id' ? 'Notifikasi FoCient Aktif' : 'FoCient Notifications Active',
        body:
          language === 'id'
            ? 'Pengingat sesi fokus dan rangkuman sore siap dikirim ke perangkat Anda.'
            : 'Focus session reminders and evening recaps are ready on this device.',
        url: '/settings',
        tag: `focient-push-ready-${Date.now()}`,
      });
      onNotifyToast?.(
        language === 'id'
          ? 'Push notifikasi berhasil diaktifkan di perangkat Anda.'
          : 'Push notifications enabled on your device.',
        'success'
      );
    } else if (perm === 'denied') {
      onNotifyToast?.(
        language === 'id'
          ? 'Izin notifikasi ditolak di pengaturan browser Anda.'
          : 'Notification permission is blocked in your browser settings.',
        'warning'
      );
    }
  };

  const handleTestPush = async () => {
    if (!onSendTestPush) return;
    setIsSendingTest(true);
    try {
      await onSendTestPush();
      onNotifyToast?.(
        language === 'id'
          ? 'Notifikasi uji dikirim. Periksa banner notifikasi perangkat Anda.'
          : 'Test notification sent. Check your device notification banner.',
        'success'
      );
    } finally {
      setIsSendingTest(false);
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
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-bold text-slate-900">
          {language === 'id' ? 'Preferensi Notifikasi' : 'Notification Preferences'}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {language === 'id'
            ? 'Hanya pengingat penting yang relevan dengan jadwal fokus Anda, bebas spam.'
            : 'Only essential reminders tied to your focus schedule, completely spam-free.'}
        </p>
      </div>

      {/* Device Push Delivery Status & Instant Verification */}
      <div
        className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          pwaPermission === 'granted'
            ? 'bg-teal-50/60 border-teal-200'
            : pwaPermission === 'denied'
            ? 'bg-amber-50/60 border-amber-200'
            : 'bg-blue-50/60 border-blue-200'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              pwaPermission === 'granted'
                ? 'bg-white text-[#0D9488] border-teal-200'
                : pwaPermission === 'denied'
                ? 'bg-white text-[#D97706] border-amber-200'
                : 'bg-white text-[#2563EB] border-blue-200'
            }`}
          >
            {pwaPermission === 'granted' ? <CheckCircleIcon size="xs" /> : <BellIcon size="xs" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-900">
                {language === 'id' ? 'Push Notifikasi Perangkat' : 'Device Push Delivery'}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  pwaPermission === 'granted'
                    ? 'bg-teal-100/80 text-teal-800 border-teal-200'
                    : pwaPermission === 'denied'
                    ? 'bg-amber-100/80 text-amber-800 border-amber-200'
                    : 'bg-blue-100/80 text-blue-800 border-blue-200'
                }`}
              >
                {pwaPermission === 'granted'
                  ? language === 'id'
                    ? 'Aktif'
                    : 'Active'
                  : pwaPermission === 'denied'
                  ? language === 'id'
                    ? 'Diblokir Browser'
                    : 'Blocked in Browser'
                  : language === 'id'
                  ? 'Belum Diizinkan'
                  : 'Not Enabled'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
              {pwaPermission === 'granted'
                ? language === 'id'
                  ? 'Perangkat Anda siap menampilkan banner pengingat saat tugas dimulai.'
                  : 'Your device is ready to display reminder banners when scheduled tasks begin.'
                : pwaPermission === 'denied'
                ? language === 'id'
                  ? 'Ubah izin Notifikasi menjadi Izinkan melalui ikon kunci di bilah alamat browser Anda.'
                  : 'Allow Notifications via the site permissions icon in your browser address bar.'
                : language === 'id'
                ? 'Izinkan push notifikasi agar pengingat sesi fokus muncul langsung di layar perangkat Anda.'
                : 'Allow push notifications so focus reminders appear directly on your device screen.'}
            </p>
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-2">
          {pwaPermission === 'granted' ? (
            <button
              type="button"
              onClick={handleTestPush}
              disabled={isSendingTest}
              className="px-3.5 py-2 rounded-xl border border-teal-300 bg-white hover:bg-teal-50 text-teal-800 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isSendingTest
                ? language === 'id'
                  ? 'Mengirim...'
                  : 'Sending...'
                : language === 'id'
                ? 'Kirim Uji Push'
                : 'Send Test Push'}
            </button>
          ) : pwaPermission === 'default' ? (
            <button
              type="button"
              onClick={handleEnablePush}
              className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
            >
              {language === 'id' ? 'Aktifkan Push' : 'Enable Push'}
            </button>
          ) : null}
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
