'use client';

import React, { useEffect, useState } from 'react';
import { Toggle } from '../../../components/primitive/Toggle';
import { BellIcon, CheckCircleIcon } from '../../../components/icons';
import { authClient } from '../../../lib/auth-client';
import {
  fetchPushDiagnosticStatus,
  showPwaNotification,
  type WebPushDiagnosticReport,
} from '../../../lib/pwa-notifications';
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
  onSendTestPush?: () => Promise<WebPushDiagnosticReport>;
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
  testPushButtonLabel,
  onRequestPushPermission,
  onSendTestPush,
  onNotifyToast,
}) => {
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [diagnostics, setDiagnostics] = useState<{
    registeredDeviceCount: number | null;
    browserPermission: NotificationPermission;
    vapidConfigured: boolean;
    vapidWarning: string | null;
    lastTestMessage: string | null;
    lastSentCount: number | null;
  }>({
    registeredDeviceCount: null,
    browserPermission: pwaPermission,
    vapidConfigured: true,
    vapidWarning: null,
    lastTestMessage: null,
    lastSentCount: null,
  });

  useEffect(() => {
    let active = true;
    const token = authClient.getToken() || undefined;
    fetchPushDiagnosticStatus(token)
      .then((res) => {
        if (!active) return;
        setDiagnostics((prev) => ({
          ...prev,
          registeredDeviceCount: res.registeredDeviceCount,
          browserPermission: pwaPermission,
          vapidConfigured: res.vapidConfigured,
          vapidWarning: res.vapidWarning,
        }));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [pwaPermission]);

  const handleEnablePush = async () => {
    if (!onRequestPushPermission) return;
    const perm = await onRequestPushPermission();
    const token = authClient.getToken() || undefined;
    const latestDiag = await fetchPushDiagnosticStatus(token);
    setDiagnostics((prev) => ({
      ...prev,
      registeredDeviceCount: latestDiag.registeredDeviceCount,
      browserPermission: perm,
      vapidConfigured: latestDiag.vapidConfigured,
      vapidWarning: latestDiag.vapidWarning,
    }));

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
          ? 'Izin notifikasi diblokir di pengaturan browser Anda.'
          : 'Notification permission is blocked in your browser settings.',
        'warning'
      );
    }
  };

  const handleTestPush = async () => {
    if (!onSendTestPush) return;
    setIsSendingTest(true);
    try {
      const report = await onSendTestPush();
      const resolvedPerm = report.browserPermission || pwaPermission;
      const resolvedDevices =
        typeof report.registeredDeviceCount === 'number'
          ? report.registeredDeviceCount
          : diagnostics.registeredDeviceCount ?? 0;
      const resolvedVapid = report.vapidConfigured !== false;
      const resolvedWarning =
        report.vapidWarning ??
        (!resolvedVapid
          ? language === 'id'
            ? 'VAPID_PRIVATE_KEY belum dikonfigurasi di server.'
            : 'VAPID_PRIVATE_KEY is not configured on the server yet.'
          : null);

      const summaryMsg =
        report.message ||
        (report.success
          ? language === 'id'
            ? 'Notifikasi uji coba dikirim. Periksa panel notifikasi perangkat Anda.'
            : 'Test notification sent. Check your device notification panel.'
          : language === 'id'
          ? 'Pemeriksaan diagnostik push selesai. Tinjau status izin dan konfigurasi di bawah.'
          : 'Push diagnostic check completed. Review permission and configuration status below.');

      setDiagnostics({
        registeredDeviceCount: resolvedDevices,
        browserPermission: resolvedPerm,
        vapidConfigured: resolvedVapid,
        vapidWarning: resolvedWarning,
        lastTestMessage: summaryMsg,
        lastSentCount: typeof report.sentCount === 'number' ? report.sentCount : 0,
      });

      onNotifyToast?.(
        resolvedVapid && report.success
          ? language === 'id'
            ? 'Notifikasi uji coba dikirim. Periksa banner notifikasi perangkat Anda.'
            : 'Test notification sent. Check your device notification banner.'
          : summaryMsg,
        resolvedVapid && report.success ? 'success' : 'warning'
      );
    } finally {
      setIsSendingTest(false);
    }
  };

  const resolvedButtonLabel =
    testPushButtonLabel ||
    (language === 'id' ? 'Kirim Notifikasi Uji Coba' : 'Send Test Notification');

  const effectivePermission = diagnostics.browserPermission || pwaPermission;
  const deviceCountDisplay =
    diagnostics.registeredDeviceCount === null ? 0 : diagnostics.registeredDeviceCount;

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

      {/* Device Push Delivery Status & Diagnostic Verification */}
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
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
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
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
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

          <div className="shrink-0 flex flex-wrap items-center gap-2">
            {effectivePermission === 'default' && (
              <button
                type="button"
                onClick={handleEnablePush}
                className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
              >
                {language === 'id' ? 'Aktifkan Push' : 'Enable Push'}
              </button>
            )}
            <button
              type="button"
              onClick={handleTestPush}
              disabled={isSendingTest}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isSendingTest
                ? language === 'id'
                  ? 'Mengirim Uji Coba...'
                  : 'Sending Test...'
                : resolvedButtonLabel}
            </button>
          </div>
        </div>

        {/* PWA Push Diagnostic Status Grid */}
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl bg-white/90 border border-slate-200/80 p-3 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
            <div className="flex items-center justify-between sm:flex-col sm:items-start gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50/80 border border-slate-100">
              <span className="text-slate-500 font-medium">
                {language === 'id' ? 'Perangkat PWA Terdaftar' : 'Registered PWA Devices'}
              </span>
              <span className="font-bold text-slate-900 tabular-nums">
                {diagnostics.registeredDeviceCount === null
                  ? language === 'id'
                    ? 'Memeriksa...'
                    : 'Checking...'
                  : language === 'id'
                  ? `${deviceCountDisplay} perangkat`
                  : `${deviceCountDisplay} ${deviceCountDisplay === 1 ? 'device' : 'devices'}`}
              </span>
            </div>

            <div className="flex items-center justify-between sm:flex-col sm:items-start gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50/80 border border-slate-100">
              <span className="text-slate-500 font-medium">
                {language === 'id' ? 'Status Izin Browser' : 'Browser Permission'}
              </span>
              <span
                className={`font-bold ${
                  effectivePermission === 'granted'
                    ? 'text-[#0D9488]'
                    : effectivePermission === 'denied'
                    ? 'text-[#D97706]'
                    : 'text-[#2563EB]'
                }`}
              >
                {effectivePermission === 'granted'
                  ? language === 'id'
                    ? 'Diizinkan (granted)'
                    : 'Allowed (granted)'
                  : effectivePermission === 'denied'
                  ? language === 'id'
                    ? 'Diblokir (denied)'
                    : 'Blocked (denied)'
                  : language === 'id'
                  ? 'Belum Diizinkan (default)'
                  : 'Prompt Required (default)'}
              </span>
            </div>

            <div className="flex items-center justify-between sm:flex-col sm:items-start gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50/80 border border-slate-100">
              <span className="text-slate-500 font-medium">
                {language === 'id' ? 'Kunci VAPID Server' : 'Server VAPID Key'}
              </span>
              <span
                className={`font-bold ${
                  diagnostics.vapidConfigured ? 'text-[#0D9488]' : 'text-[#D97706]'
                }`}
              >
                {diagnostics.vapidConfigured
                  ? language === 'id'
                    ? 'Terkonfigurasi'
                    : 'Configured'
                  : language === 'id'
                  ? 'Belum Diset'
                  : 'Not Set'}
              </span>
            </div>
          </div>

          {!diagnostics.vapidConfigured && (
            <div className="rounded-lg bg-amber-50/90 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 leading-relaxed">
              <span className="font-bold text-[#D97706]">
                {language === 'id' ? 'Catatan Konfigurasi VAPID: ' : 'VAPID Configuration Note: '}
              </span>
              {diagnostics.vapidWarning ||
                (language === 'id'
                  ? 'VAPID_PRIVATE_KEY belum diset di environment server. Pengingat latar belakang saat aplikasi ditutup memerlukan VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY.'
                  : 'VAPID_PRIVATE_KEY is not set in server environment variables. Background push delivery when the app is closed requires VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.')}
            </div>
          )}

          {diagnostics.lastTestMessage && diagnostics.vapidConfigured && (
            <div className="rounded-lg bg-teal-50/70 border border-teal-200/80 px-3 py-2 text-[11px] text-slate-700 leading-relaxed flex flex-wrap items-center justify-between gap-2">
              <span>{diagnostics.lastTestMessage}</span>
              {typeof diagnostics.lastSentCount === 'number' && (
                <span className="font-bold text-[#0D9488] tabular-nums shrink-0">
                  {language === 'id'
                    ? `Terkirim: ${diagnostics.lastSentCount}`
                    : `Delivered: ${diagnostics.lastSentCount}`}
                </span>
              )}
            </div>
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
