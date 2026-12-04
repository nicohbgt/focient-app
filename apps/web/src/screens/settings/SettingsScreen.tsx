'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useFocient, FocusType, resolveCategoryFocusType } from '../../state/focient-store.js';
import { TrashIcon } from '../../components/icons/index.js';
import { calculateCapacityMinutes, WeekStartDay } from '../../lib/date-utils.js';
import { TimePicker24 } from '../../components/primitive/TimePicker24.js';
import { InfoTooltip } from '../../components/primitive/InfoTooltip.js';
import { getAvatarInitial } from '../../lib/utils.js';
import { supabase } from '../../lib/supabase.js';
import { authClient } from '../../lib/auth-client.js';

export const SettingsScreen: React.FC = () => {
  const {
    user,
    language,
    setLanguage,
    categories,
    addCategory,
    removeCategory,
    dbSyncStatus,
    refreshTasksFromDb,
    logout,
    showToast,
    updateSettings,
    loadSettingsFromDb,
    notificationPrefs,
    pwaPermission,
    requestPwaPermission,
    triggerWebPushTest,
    selectedRhythm,
    setSelectedRhythm,
    selectedStyle,
    restMinutesPerTask,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
    setQuietHours,
    weekStartDay,
    setWeekStartDay,
    setDraftContext,
    themeMode,
    setThemeMode,
    themePreset,
    setThemePreset,
  } = useFocient();

  // Active sub-navigation section inside settings
  const [activeSection, setActiveSection] = useState<
    'profile' | 'rhythm' | 'categories' | 'notifications' | 'appearance' | 'security'
  >('profile');

  // Display Preferences (Color Mode & Future Theme Presets)
  const [selectedThemeMode, setSelectedThemeMode] = useState<'light' | 'dark' | 'system'>(() => themeMode || 'light');
  const [selectedThemePreset, setSelectedThemePreset] = useState<string>(() => themePreset || 'calm-default');

  // Form states initialized from user / settings
  const [name, setName] = useState(user?.name || '');
  const [email] = useState(user?.email || '');
  const [roleArchetype, setRoleArchetype] = useState(user?.roleArchetype || user?.occupancy || 'General');
  const [startWorkTime, setStartWorkTime] = useState(user?.workHourStart || '');
  const [endWorkTime, setEndWorkTime] = useState(user?.workHourEnd || '');
  const [dailyCapacityMinutes, setDailyCapacityMinutes] = useState(user?.dailyCapacityMinutes || 480);
  const [restTimePerTask, setRestTimePerTask] = useState<number>(() => user?.restTimePerTask || restMinutesPerTask || 10);
  const [isCustomRest, setIsCustomRest] = useState(false);
  const [customRestInput, setCustomRestInput] = useState('');
  const [workingRhythm, setWorkingRhythm] = useState<string>(() => user?.workingRhythm || selectedRhythm || 'Steady Pacer');
  const [schedulingStyle, setSchedulingStyle] = useState<string>(() => user?.schedulingStyle || selectedStyle || 'Structured');
  const [selectedWeekStart, setSelectedWeekStart] = useState<WeekStartDay>(() => (user?.weekStartDay || weekStartDay || 'monday') as WeekStartDay);

  // Notification Preferences
  const [focusReminders, setFocusReminders] = useState(notificationPrefs?.focusReminders ?? true);
  const [capacityAlerts, setCapacityAlerts] = useState(notificationPrefs?.capacityAlerts ?? true);
  const [rippleSuggestions, setRippleSuggestions] = useState(notificationPrefs?.rippleSuggestions ?? true);
  const [dailySummary, setDailySummary] = useState(notificationPrefs?.dailySummary ?? true);
  const [quietHoursStart, setQuietHoursStart] = useState(user?.quietHourStart || quietHourStart || notificationPrefs?.quietHoursStart || '22:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState(user?.quietHourEnd || quietHourEnd || notificationPrefs?.quietHoursEnd || '07:00');

  // New Category Form
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#2563EB');
  const [newCatFocusType, setNewCatFocusType] = useState<FocusType>('Medium');
  const [isAddingCat, setIsAddingCat] = useState(false);
  const [isPushTesting, setIsPushTesting] = useState(false);
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);

  // Check URL parameters for successful Google OAuth link
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('synced') === 'google') {
        showToast(
          language === 'id'
            ? 'Akun Google berhasil ditautkan! Foto profil dan SSO kini aktif.'
            : 'Google account linked successfully! Profile picture and SSO are now active.',
          'success'
        );
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);
      }
    }
  }, [language, showToast]);

  const handleSyncGoogle = async () => {
    setIsSyncingGoogle(true);
    try {
      const redirectUri = typeof window !== 'undefined'
        ? `${window.location.origin}/auth/callback?target=/settings`
        : '/auth/callback?target=/settings';

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUri,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) throw error;
      if (data?.url) {
        window.location.href = data.url;
        return;
      }
    } catch (err: any) {
      console.error('Failed to link Google account:', err);
      showToast(
        language === 'id'
          ? 'Koneksi akun Google belum berhasil. Silakan coba lagi.'
          : 'Could not connect your Google account. Please try again.',
        'warning'
      );
      setIsSyncingGoogle(false);
    }
  };

  // Explicit Save & Unsaved Changes State (User has full control over saving)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const isLoadedRef = React.useRef(false);
  const initialUserIdRef = React.useRef<string | null>(null);

  // Synchronization ref: always mirrors the latest user inputs synchronously
  const settingsStateRef = React.useRef({
    name,
    roleArchetype,
    startWorkTime,
    endWorkTime,
    restTimePerTask,
    workingRhythm,
    schedulingStyle,
    selectedWeekStart,
    quietHoursStart,
    quietHoursEnd,
    focusReminders,
    capacityAlerts,
    rippleSuggestions,
    dailySummary,
    selectedThemeMode,
    selectedThemePreset,
  });

  const lastSavedSnapshotRef = React.useRef<string | null>(null);

  const getSettingsSnapshot = useCallback(() => {
    return JSON.stringify({
      name,
      roleArchetype,
      startWorkTime,
      endWorkTime,
      restTimePerTask,
      workingRhythm,
      schedulingStyle,
      selectedWeekStart,
      quietHoursStart,
      quietHoursEnd,
      focusReminders,
      capacityAlerts,
      rippleSuggestions,
      dailySummary,
      selectedThemeMode,
      selectedThemePreset,
    });
  }, [
    name,
    roleArchetype,
    startWorkTime,
    endWorkTime,
    restTimePerTask,
    workingRhythm,
    schedulingStyle,
    selectedWeekStart,
    quietHoursStart,
    quietHoursEnd,
    focusReminders,
    capacityAlerts,
    rippleSuggestions,
    dailySummary,
    selectedThemeMode,
    selectedThemePreset,
  ]);

  // Keep settingsStateRef in sync with React state
  settingsStateRef.current = {
    name,
    roleArchetype,
    startWorkTime,
    endWorkTime,
    restTimePerTask,
    workingRhythm,
    schedulingStyle,
    selectedWeekStart,
    quietHoursStart,
    quietHoursEnd,
    focusReminders,
    capacityAlerts,
    rippleSuggestions,
    dailySummary,
    selectedThemeMode,
    selectedThemePreset,
  };

  // Sync state ONLY on initial load or if authenticated user changes (prevents autosave store updates from reverting inputs)
  useEffect(() => {
    if (user && (!isLoadedRef.current || initialUserIdRef.current !== user.id)) {
      initialUserIdRef.current = user.id;
      const loadedName = user.name || '';
      const loadedRole = user.roleArchetype || user.occupancy || 'General';
      const loadedStart = user.workHourStart || '09:00';
      const loadedEnd = user.workHourEnd || '17:00';
      const loadedCapacity = user.dailyCapacityMinutes || 480;
      const loadedRest = user.restTimePerTask !== undefined ? user.restTimePerTask : (restMinutesPerTask ?? 10);
      const loadedRhythm = user.workingRhythm || selectedRhythm || 'Steady Pacer';
      const loadedStyle = user.schedulingStyle || selectedStyle || 'Structured';
      const loadedQuietStart = user.quietHourStart || quietHourStart || notificationPrefs?.quietHoursStart || '22:00';
      const loadedQuietEnd = user.quietHourEnd || quietHourEnd || notificationPrefs?.quietHoursEnd || '07:00';
      const loadedWeekStart = (user.weekStartDay === 'sunday' || user.weekStartDay === 'monday') ? user.weekStartDay : (weekStartDay || 'monday');
      const loadedFocusRem = notificationPrefs?.focusReminders ?? true;
      const loadedCapAlerts = notificationPrefs?.capacityAlerts ?? true;
      const loadedRipple = notificationPrefs?.rippleSuggestions ?? true;
      const loadedSummary = notificationPrefs?.dailySummary ?? true;
      const loadedThemeMode = themeMode || 'light';
      const loadedThemePreset = themePreset || 'calm-default';

      setName(loadedName);
      setRoleArchetype(loadedRole);
      setStartWorkTime(loadedStart);
      setEndWorkTime(loadedEnd);
      setDailyCapacityMinutes(loadedCapacity);
      setRestTimePerTask(loadedRest);
      setWorkingRhythm(loadedRhythm);
      setSchedulingStyle(loadedStyle);
      setQuietHoursStart(loadedQuietStart);
      setQuietHoursEnd(loadedQuietEnd);
      setSelectedWeekStart(loadedWeekStart);
      setFocusReminders(loadedFocusRem);
      setCapacityAlerts(loadedCapAlerts);
      setRippleSuggestions(loadedRipple);
      setDailySummary(loadedSummary);
      setSelectedThemeMode(loadedThemeMode);
      setSelectedThemePreset(loadedThemePreset);

      // Snapshot initialized to strictly match initial state: prevents any automatic PUT on page load!
      lastSavedSnapshotRef.current = JSON.stringify({
        name: loadedName,
        roleArchetype: loadedRole,
        startWorkTime: loadedStart,
        endWorkTime: loadedEnd,
        restTimePerTask: loadedRest,
        workingRhythm: loadedRhythm,
        schedulingStyle: loadedStyle,
        selectedWeekStart: loadedWeekStart,
        quietHoursStart: loadedQuietStart,
        quietHoursEnd: loadedQuietEnd,
        focusReminders: loadedFocusRem,
        capacityAlerts: loadedCapAlerts,
        rippleSuggestions: loadedRipple,
        dailySummary: loadedSummary,
        selectedThemeMode: loadedThemeMode,
        selectedThemePreset: loadedThemePreset,
      });

      isLoadedRef.current = true;
    }
  }, [user?.id]);

  // Explicit User-Controlled Save Controller (Zero automatic background writes)
  const isSavingRef = React.useRef(false);

  const executeSave = useCallback(async (showFeedbackToast = true): Promise<boolean> => {
    if (!isLoadedRef.current) return false;
    if (isSavingRef.current) return false;

    isSavingRef.current = true;
    setSaveStatus('saving');

    const snap = settingsStateRef.current;
    try {
      const saved = await updateSettings(
        {
          name: snap.name,
          roleArchetype: snap.roleArchetype,
          occupancy: snap.roleArchetype,
          workingRhythm: snap.workingRhythm,
          schedulingStyle: snap.schedulingStyle,
          startWorkTime: snap.startWorkTime,
          endWorkTime: snap.endWorkTime,
          dailyCapacityMinutes: calculateCapacityMinutes(snap.startWorkTime, snap.endWorkTime),
          restTimePerTask: snap.restTimePerTask,
          weekStartDay: snap.selectedWeekStart,
          quietHourStart: snap.quietHoursStart,
          quietHourEnd: snap.quietHoursEnd,
          preferences: {
            focusReminders: snap.focusReminders,
            capacityAlerts: snap.capacityAlerts,
            rippleSuggestions: snap.rippleSuggestions,
            dailySummary: snap.dailySummary,
            quietHoursStart: snap.quietHoursStart,
            quietHoursEnd: snap.quietHoursEnd,
          },
        },
        { silent: !showFeedbackToast }
      );

      if (!saved) {
        setSaveStatus('error');
        return false;
      }

      // Persist selected color mode & theme preset
      setThemeMode(snap.selectedThemeMode);
      setThemePreset(snap.selectedThemePreset);

      // Sync saved snapshot cleanly on success
      lastSavedSnapshotRef.current = JSON.stringify({
        name: snap.name,
        roleArchetype: snap.roleArchetype,
        startWorkTime: snap.startWorkTime,
        endWorkTime: snap.endWorkTime,
        restTimePerTask: snap.restTimePerTask,
        workingRhythm: snap.workingRhythm,
        schedulingStyle: snap.schedulingStyle,
        selectedWeekStart: snap.selectedWeekStart,
        quietHoursStart: snap.quietHoursStart,
        quietHoursEnd: snap.quietHoursEnd,
        focusReminders: snap.focusReminders,
        capacityAlerts: snap.capacityAlerts,
        rippleSuggestions: snap.rippleSuggestions,
        dailySummary: snap.dailySummary,
        selectedThemeMode: snap.selectedThemeMode,
        selectedThemePreset: snap.selectedThemePreset,
      });

      setHasUnsavedChanges(false);
      setSaveStatus('saved');
      setTimeout(() => {
        setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
      }, 2000);
      return true;
    } catch {
      setSaveStatus('error');
      return false;
    } finally {
      isSavingRef.current = false;
    }
  }, [updateSettings, setThemeMode, setThemePreset]);

  const handleDiscardChanges = useCallback(() => {
    if (!lastSavedSnapshotRef.current) return;
    try {
      const prev = JSON.parse(lastSavedSnapshotRef.current);
      setName(prev.name ?? '');
      setRoleArchetype(prev.roleArchetype ?? 'General');
      setStartWorkTime(prev.startWorkTime ?? '09:00');
      setEndWorkTime(prev.endWorkTime ?? '17:00');
      setRestTimePerTask(prev.restTimePerTask ?? 10);
      setWorkingRhythm(prev.workingRhythm ?? 'Steady Pacer');
      setSchedulingStyle(prev.schedulingStyle ?? 'Structured');
      setSelectedWeekStart(prev.selectedWeekStart ?? 'monday');
      setQuietHoursStart(prev.quietHoursStart ?? '22:00');
      setQuietHoursEnd(prev.quietHoursEnd ?? '07:00');
      setFocusReminders(prev.focusReminders ?? true);
      setCapacityAlerts(prev.capacityAlerts ?? true);
      setRippleSuggestions(prev.rippleSuggestions ?? true);
      setDailySummary(prev.dailySummary ?? true);
      const prevTheme = (prev.selectedThemeMode || 'light') as 'light' | 'dark' | 'system';
      const prevPreset = prev.selectedThemePreset || 'calm-default';
      setSelectedThemeMode(prevTheme);
      setSelectedThemePreset(prevPreset);
      setThemeMode(prevTheme);
      setThemePreset(prevPreset);
      setHasUnsavedChanges(false);
      setSaveStatus('idle');
    } catch {
      // ignore parse failure
    }
  }, [setThemeMode, setThemePreset]);

  // Track dirty/unsaved state strictly without automatically submitting changes
  useEffect(() => {
    if (!isLoadedRef.current) return;
    const currentSnapshot = getSettingsSnapshot();
    if (lastSavedSnapshotRef.current === null) {
      lastSavedSnapshotRef.current = currentSnapshot;
      setHasUnsavedChanges(false);
      return;
    }
    if (currentSnapshot === lastSavedSnapshotRef.current) {
      setHasUnsavedChanges(false);
      return;
    }
    setHasUnsavedChanges(true);
    setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
  }, [getSettingsSnapshot]);

  // Warn user via in-app ContextPreservationDialog (2 buttons: Batal Simpan / Simpan Perubahan) if leaving with unsaved settings
  useEffect(() => {
    setDraftContext({
      isDirty: hasUnsavedChanges,
      draftTitle: language === 'id' ? 'Pengaturan Ruang Kerja' : 'Workspace Settings',
      onSaveDraft: () => executeSave(true),
      onDiscardDraft: handleDiscardChanges,
    });
    return () => {
      setDraftContext({
        isDirty: false,
        draftTitle: undefined,
        onSaveDraft: undefined,
        onDiscardDraft: undefined,
        pendingNavTab: null,
      });
    };
  }, [hasUnsavedChanges, language, executeSave, handleDiscardChanges, setDraftContext]);

  // Warn user if closing or reloading the browser tab while settings are unsaved
  useEffect(() => {
    if (typeof window === 'undefined' || !hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Direct selection handlers stage changes locally until user clicks Save
  const handleSelectWeekStart = (day: WeekStartDay) => {
    setSelectedWeekStart(day);
    settingsStateRef.current.selectedWeekStart = day;
  };

  const handleSelectRhythm = (rhythmId: string) => {
    setWorkingRhythm(rhythmId);
    settingsStateRef.current.workingRhythm = rhythmId;
  };

  // Add Category Handler
  const handleAddCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;

    setIsAddingCat(true);
    try {
      const newId = `cat-${Date.now()}`;
      addCategory({
        id: newId,
        name: newCatName.trim(),
        colorHex: newCatColor,
        focusType: newCatFocusType,
        isDefault: false,
      });

      // Persist to PostgreSQL
      const token = authClient.getToken();
      await fetch('/api/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          id: newId,
          name: newCatName.trim(),
          colorToken: newCatColor,
          colorHex: newCatColor,
          focusType: newCatFocusType,
        }),
      });

      setNewCatName('');
      setNewCatFocusType('Medium');
      showToast(
        language === 'id' ? 'Kategori berhasil ditambahkan' : 'Category added successfully',
        'success'
      );
    } catch {
      showToast(
        language === 'id' ? 'Kategori belum dapat ditambahkan.' : 'Could not add category.',
        'error'
      );
    } finally {
      setIsAddingCat(false);
    }
  };

  // Remove Category Handler
  const handleDeleteCategory = async (id: string) => {
    removeCategory(id);
    try {
      const token = authClient.getToken();
      await fetch(`/api/categories?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      showToast(
        language === 'id' ? 'Kategori dihapus' : 'Category removed',
        'info'
      );
    } catch {
      // Local removal already executed
    }
  };

  // Manual Refresh Database
  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await refreshTasksFromDb();
      await loadSettingsFromDb();
      showToast(
        language === 'id' ? 'Data berhasil disinkronkan dari database' : 'Data synchronized from database',
        'success'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const occupancyOptions = [
    { id: 'General', labelEn: 'General', labelId: 'Umum' },
    { id: 'Professional', labelEn: 'Professional', labelId: 'Profesional' },
    { id: 'Entrepreneur', labelEn: 'Entrepreneur', labelId: 'Wirausaha' },
    { id: 'Student', labelEn: 'Student', labelId: 'Pelajar / Mahasiswa' },
  ];

  const rhythmOptions = [
    {
      id: 'Early Bird',
      titleEn: 'Early Bird',
      titleId: 'Ritme Pagi',
      badge: '07:00 - 12:00',
      descEn: 'Most alert and focused in the morning. Great for tackling high-priority tasks early.',
      descId: 'Paling berenergi dan fokus pada pagi hari. Cocok untuk mendahulukan tugas prioritas utama.',
    },
    {
      id: 'Steady Pacer',
      titleEn: 'Steady Pacer',
      titleId: 'Ritme Stabil',
      badge: '09:00 - 15:00',
      descEn: 'Consistent energy throughout the workday with regular short pauses to stay fresh.',
      descId: 'Energi stabil sepanjang jam kerja dengan jeda istirahat teratur agar konsentrasi tetap terjaga.',
    },
    {
      id: 'Night Owl',
      titleEn: 'Night Owl',
      titleId: 'Ritme Malam',
      badge: '18:00 - 00:00',
      descEn: 'Peak focus in late afternoon and evening when interruptions decline and things quiet down.',
      descId: 'Paling fokus pada sore hingga malam hari saat suasana lebih hening dan minim gangguan.',
    },
  ];

  const schedulingStyleOptions = [
    {
      id: 'Structured',
      titleEn: 'Structured',
      titleId: 'Terstruktur',
      descEn: 'Deep work first: high-focus tasks are grouped early in your peak hours, with full freedom to set rest buffers per task.',
      descId: 'Fokus utama di awal: tugas penting dikelompokkan pada awal jam puncak. Anda bebas mengatur jeda istirahat per tugas sesuai kebutuhan.',
    },
    {
      id: 'Flexible',
      titleEn: 'Flexible',
      titleId: 'Fleksibel',
      descEn: 'Spaced pacing: balances heavy and light tasks across the day with full control over your rest buffers.',
      descId: 'Ritme mengalir: tugas berat dan ringan diselingi secara seimbang sepanjang hari dengan kendali penuh atas durasi jeda istirahat Anda.',
    },
  ];

  const categoryColorPresets = [
    { hex: '#2563EB', nameEn: 'Ocean Blue', nameId: 'Biru Samudera' },
    { hex: '#0284C7', nameEn: 'Sky Blue', nameId: 'Biru Langit' },
    { hex: '#0D9488', nameEn: 'Teal', nameId: 'Hijau Toska' },
    { hex: '#059669', nameEn: 'Emerald', nameId: 'Hijau Zamrud' },
    { hex: '#7C3AED', nameEn: 'Royal Purple', nameId: 'Ungu' },
    { hex: '#4F46E5', nameEn: 'Indigo', nameId: 'Nila' },
    { hex: '#DB2777', nameEn: 'Pink', nameId: 'Merah Muda' },
    { hex: '#E11D48', nameEn: 'Rose', nameId: 'Mawar' },
    { hex: '#DC2626', nameEn: 'Crimson Red', nameId: 'Merah' },
    { hex: '#D97706', nameEn: 'Amber', nameId: 'Kuning Kunyit' },
    { hex: '#B45309', nameEn: 'Warm Terracotta', nameId: 'Cokelat Hangat' },
    { hex: '#475569', nameEn: 'Slate Grey', nameId: 'Abu-abu Slate' },
  ];

  return (
    <div className="space-y-6 pb-24 md:pb-12 animate-fade-in max-w-6xl mx-auto w-full font-sans">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {language === 'id' ? 'Pengaturan Ruang Kerja' : 'Workspace Settings'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {language === 'id'
              ? 'Kelola profil, ritme fokus, batas kapasitas sehat, kategori, dan preferensi notifikasi Anda.'
              : 'Manage your profile, focus rhythm, healthy capacity boundaries, categories, and notification preferences.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {saveStatus === 'saving' && (
            <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold animate-fade-in">
              {language === 'id' ? 'Menyimpan...' : 'Saving...'}
            </span>
          )}
          {saveStatus === 'saved' && !hasUnsavedChanges && (
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 animate-fade-in">
              {language === 'id' ? 'Tersimpan' : 'Saved'}
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 animate-fade-in">
              {language === 'id' ? 'Belum tersinkronisasi, silakan simpan ulang' : 'Sync issue, please save again'}
            </span>
          )}
          {hasUnsavedChanges && saveStatus !== 'saving' && (
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 animate-fade-in">
              {language === 'id' ? 'Perubahan belum disimpan' : 'Unsaved changes'}
            </span>
          )}
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleDiscardChanges}
              disabled={saveStatus === 'saving'}
              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all disabled:opacity-50"
            >
              {language === 'id' ? 'Batalkan' : 'Discard'}
            </button>
          )}
          <button
            type="button"
            onClick={() => executeSave(true)}
            disabled={saveStatus === 'saving' || !hasUnsavedChanges}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold shadow-xs transition-all ${
              hasUnsavedChanges
                ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none'
            }`}
          >
            {language === 'id' ? 'Simpan Perubahan' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Main Settings Layout: Left Nav Tabs + Right Panel */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Sub-nav Navigation: Horizontal scrollable pills on Mobile (< md), vertical sidebar on Desktop (>= md) */}
        <div className="md:col-span-1 flex flex-row md:flex-col gap-1.5 overflow-x-auto no-scrollbar scrollbar-none pb-2 md:pb-0 touch-pan-x">
          <button
            type="button"
            onClick={() => setActiveSection('profile')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left ${
              activeSection === 'profile'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Profil & Peran' : 'Profile & Role'}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('rhythm')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left ${
              activeSection === 'rhythm'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Ritme & Kapasitas' : 'Rhythm & Capacity'}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('categories')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left ${
              activeSection === 'categories'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Kelola Kategori' : 'Categories'}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('notifications')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left ${
              activeSection === 'notifications'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Notifikasi' : 'Notifications'}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('appearance')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left ${
              activeSection === 'appearance'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Referensi Tampilan' : 'Display Preferences'}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('security')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left ${
              activeSection === 'security'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Akun & Bahasa' : 'Account & Language'}
          </button>
        </div>

        {/* Right Content Panel */}
        <div className="md:col-span-3 space-y-6">
          {/* ---------------- SECTION 1: PROFIL PENGGUNA ---------------- */}
          {activeSection === 'profile' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  {language === 'id' ? 'Profil Pengguna' : 'User Profile'}
                </h2>
                <p className="text-xs text-slate-500">
                  {language === 'id'
                    ? 'Atur nama dan peran kerja Anda.'
                    : 'Manage your name and work role.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="prof-name">
                    {language === 'id' ? 'Nama Lengkap' : 'Full Name'}
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="prof-email">
                    {language === 'id' ? 'Alamat Email' : 'Email Address'}
                  </label>
                  <div className="relative">
                    <input
                      id="prof-email"
                      type="email"
                      value={email}
                      disabled
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-500 cursor-not-allowed"
                    />
                    {user?.provider === 'google' && (
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-blue-600 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded-full">
                        Google
                      </span>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="prof-role">
                    {language === 'id' ? 'Profesi / Peran' : 'Occupation / Role'}
                  </label>
                  <select
                    id="prof-role"
                    value={roleArchetype}
                    onChange={(e) => setRoleArchetype(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    {occupancyOptions.map((occ) => (
                      <option key={occ.id} value={occ.id}>
                        {language === 'id' ? occ.labelId : occ.labelEn}
                      </option>
                    ))}
                    {roleArchetype && !occupancyOptions.some((o) => o.id === roleArchetype) && (
                      <option value={roleArchetype}>{roleArchetype}</option>
                    )}
                  </select>
                </div>

                {/* Google Account Linking / Sync Status */}
                <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    {language === 'id' ? 'Tautan & Sinkronisasi Akun' : 'Account Link & Sync'}
                  </label>
                  {user?.provider === 'google' ? (
                    <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-white border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
                          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                          </svg>
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                            <span>Google SSO</span>
                            <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full border border-emerald-300">
                              {language === 'id' ? 'Tersinkronisasi' : 'Connected'}
                            </span>
                          </div>
                          <p className="text-[11px] text-emerald-700 mt-0.5">
                            {language === 'id'
                              ? 'Foto profil dan autentikasi tersinkronisasi otomatis dengan akun Google Anda.'
                              : 'Profile picture and authentication are automatically synced with your Google account.'}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start sm:items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs mt-0.5 sm:mt-0">
                          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                          </svg>
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-800">
                            {language === 'id' ? 'Sinkronisasi Akun Google' : 'Sync with Google Account'}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {language === 'id'
                              ? 'Tautkan akun Google untuk menyinkronkan foto profil Google dan mengaktifkan login instan SSO.'
                              : 'Link your Google account to sync your Google profile picture and enable instant SSO.'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleSyncGoogle}
                        disabled={isSyncingGoogle}
                        className="h-8.5 px-3.5 rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 text-slate-700 font-semibold text-xs flex items-center justify-center gap-2 shadow-2xs hover:shadow-xs transition-all cursor-pointer disabled:opacity-60 shrink-0"
                      >
                        {isSyncingGoogle ? (
                          <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                          </svg>
                        )}
                        <span>{language === 'id' ? 'Hubungkan Google' : 'Connect Google'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ---------------- SECTION 2: RITME & KAPASITAS ---------------- */}
          {activeSection === 'rhythm' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  {language === 'id' ? 'Ritme Kerja dan Kapasitas' : 'Working Rhythm and Capacity'}
                </h2>
                <p className="text-xs text-slate-500">
                  {language === 'id'
                    ? 'Batas kapasitas maksimal harian menerapkan prinsip anti-burnout FoCient.'
                    : 'Maximum daily capacity enforces FoCient anti-burnout principles.'}
                </p>
              </div>

              <div className="space-y-4">
                {/* Calculated Capacity from Schedule Window */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        {language === 'id' ? 'Kapasitas Kerja Harian Terhitung' : 'Calculated Daily Work Capacity'}
                      </label>
                      <InfoTooltip
                        align="left"
                        label={language === 'id' ? 'Tentang kapasitas kerja harian' : 'About daily work capacity'}
                        text={
                          language === 'id'
                            ? 'Dihitung otomatis dari rentang jam mulai dan selesai kerja. Sistem penjadwalan menggunakan batas ini untuk mendahulukan tugas penting dan menyarankan pergeseran jika beban melebihi kapasitas.'
                            : 'Calculated from your start and end work hours. The scheduler uses this window to prioritize key tasks and recommend deferring overflow.'
                        }
                      />
                    </div>
                    <span className="text-xs font-extrabold text-blue-700 tabular-nums">
                      {(calculateCapacityMinutes(startWorkTime, endWorkTime) / 60).toFixed(1).replace('.0', '')} {language === 'id' ? 'Jam' : 'Hours'} ({calculateCapacityMinutes(startWorkTime, endWorkTime)} {language === 'id' ? 'menit' : 'mins'})
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                    <span>
                      {language === 'id'
                        ? 'Kapasitas harian dihitung secara otomatis dari jam mulai dan selesai kerja Anda tanpa batas artifisial.'
                        : 'Calculated dynamically from your configured working hours without artificial limits.'}
                    </span>
                    <span className="font-bold text-blue-700 ml-2 shrink-0">
                      {startWorkTime || '00:00'} - {endWorkTime || '00:00'}
                    </span>
                  </div>
                </div>

                {/* Work Hours Range */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="start-work">
                      {language === 'id' ? 'Jam Mulai Kerja' : 'Start Work Time'}
                    </label>
                    <TimePicker24
                      id="start-work"
                      value={startWorkTime}
                      onChange={(val) => setStartWorkTime(val)}
                      language={language}
                      size="lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="end-work">
                      {language === 'id' ? 'Jam Selesai Kerja' : 'End Work Time'}
                    </label>
                    <TimePicker24
                      id="end-work"
                      value={endWorkTime}
                      onChange={(val) => setEndWorkTime(val)}
                      language={language}
                      size="lg"
                    />
                  </div>
                </div>

                {/* Quiet Hours (Jam Tenang) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <label className="text-xs font-semibold text-slate-800">
                        {language === 'id' ? 'Jam Tenang' : 'Quiet Hours'}
                      </label>
                      <InfoTooltip
                        align="left"
                        label={language === 'id' ? 'Tentang Jam Tenang' : 'About Quiet Hours'}
                        text={
                          language === 'id'
                            ? 'Melindungi jam istirahat Anda. Penjadwalan otomatis dan pengisian tugas akan menghindari rentang jam ini agar waktu pemulihan tetap terjaga.'
                            : 'Protects your recovery window. Auto-scheduling and task creation avoid placing tasks inside this range.'
                        }
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {language === 'id'
                        ? 'Rentang waktu istirahat yang dilindungi agar tidak ada tugas yang dijadwalkan.'
                        : 'Protected rest window where no tasks can be scheduled.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {language === 'id' ? 'Mulai Jam Tenang' : 'Quiet Start Time'}
                      </label>
                      <TimePicker24
                        value={quietHoursStart}
                        onChange={(val) => setQuietHoursStart(val)}
                        language={language}
                        size="lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {language === 'id' ? 'Selesai Jam Tenang' : 'Quiet End Time'}
                      </label>
                      <TimePicker24
                        value={quietHoursEnd}
                        onChange={(val) => setQuietHoursEnd(val)}
                        language={language}
                        size="lg"
                      />
                    </div>
                  </div>
                </div>

                {/* Rest Buffer (0, 5, 10, 15, 30, 45, custom) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <label className="block text-xs font-semibold text-slate-800">
                          {language === 'id' ? 'Jeda Istirahat Otomatis per Tugas' : 'Automatic Rest Buffer per Task'}
                        </label>
                        <InfoTooltip
                          align="left"
                          label={language === 'id' ? 'Tentang jeda istirahat otomatis' : 'About automatic rest buffer'}
                          text={
                            language === 'id'
                              ? 'Durasi jeda bawaan yang otomatis disisipkan di antara tugas saat penjadwalan ulang untuk mencegah kelelahan mental.'
                              : 'Default recovery gap inserted between tasks during scheduling and rebalancing to prevent fatigue.'
                          }
                        />
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {language === 'id'
                          ? 'Waktu jeda antar tugas untuk pemulihan kognitif dan mencegah kelelahan.'
                          : 'Buffer pause between tasks for cognitive recovery and burnout prevention.'}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-blue-700 tabular-nums">
                      {restTimePerTask} {language === 'id' ? 'menit' : 'mins'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                    {[0, 5, 10, 15, 30, 45].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          setRestTimePerTask(mins);
                          setIsCustomRest(false);
                          setCustomRestInput('');
                        }}
                        className={`py-2 rounded-xl border text-xs font-bold transition-all tabular-nums ${
                          !isCustomRest && restTimePerTask === mins
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomRest(true);
                        if (!customRestInput && restTimePerTask) {
                          setCustomRestInput(String(restTimePerTask));
                        }
                      }}
                      className={`py-2 rounded-xl border text-xs font-bold transition-all ${
                        isCustomRest
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {language === 'id' ? 'Kustom' : 'Custom'}
                    </button>
                  </div>
                  {isCustomRest && (
                    <div className="flex items-center gap-2 pt-1 animate-fade-in">
                      <input
                        type="number"
                        min="0"
                        max="180"
                        autoFocus
                        value={customRestInput}
                        onChange={(e) => {
                          setCustomRestInput(e.target.value);
                          const parsed = parseInt(e.target.value, 10);
                          if (!isNaN(parsed) && parsed >= 0) {
                            setRestTimePerTask(parsed);
                          }
                        }}
                        placeholder={language === 'id' ? 'Masukkan jeda (menit)' : 'Enter buffer (minutes)'}
                        className="w-44 h-9 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                      <span className="text-xs text-slate-500 font-medium">
                        {language === 'id' ? 'Menit' : 'Minutes'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Daily Energy Rhythm Archetype (Aligned with Step 2) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <label className="block text-xs font-semibold text-slate-800">
                        {language === 'id' ? 'Ritme Energi Harian' : 'Daily Energy Rhythm'}
                      </label>
                      <InfoTooltip
                        align="left"
                        label={language === 'id' ? 'Tentang ritme energi harian' : 'About daily energy rhythm'}
                        text={
                          language === 'id'
                            ? 'Menentukan jam puncak fokus Anda. Tugas intensitas tinggi didahulukan masuk ke jam puncak, sedangkan tugas ringan ditempatkan di luar jam puncak.'
                            : 'Defines your peak focus window. High-intensity tasks are prioritized into peak hours while lighter tasks move outside peak hours.'
                        }
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {language === 'id'
                        ? 'Puncak fokus kognitif yang selaras dengan ritme biologis harian Anda.'
                        : 'Your biological peak energy window for deep cognitive work.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {rhythmOptions.map((r) => {
                      const isSelected = workingRhythm === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleSelectRhythm(r.id)}
                          className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                            isSelected
                              ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                              : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-bold text-slate-900">
                                {language === 'id' ? r.titleId : r.titleEn}
                              </span>
                              {isSelected && (
                                <span className="text-[10px] font-bold text-blue-700">
                                  {language === 'id' ? 'Dipilih' : 'Active'}
                                </span>
                              )}
                            </div>

                            <span className="inline-block text-[10px] font-bold text-blue-700 bg-blue-100/60 px-2 py-0.5 rounded-full mb-2">
                              {r.badge}
                            </span>

                            <p className="text-[11px] text-slate-500 leading-relaxed">
                              {language === 'id' ? r.descId : r.descEn}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Scheduling Style (Aligned with Step 2) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <label className="block text-xs font-semibold text-slate-800">
                        {language === 'id' ? 'Gaya Penjadwalan' : 'Scheduling Style'}
                      </label>
                      <InfoTooltip
                        align="left"
                        label={language === 'id' ? 'Tentang gaya penjadwalan' : 'About scheduling style'}
                        text={
                          language === 'id'
                            ? 'Terstruktur mengelompokkan tugas berat di awal jam puncak secara berurutan; Fleksibel menyelingi tugas berat dan ringan agar energi tidak cepat habis.'
                            : 'Structured clusters heavy tasks sequentially at peak start; Flexible alternates heavy and light tasks for balanced pacing.'
                        }
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {language === 'id'
                        ? 'Pendekatan alokasi waktu kerja yang paling sesuai dengan preferensi Anda.'
                        : 'How you prefer to sequence and structure your working blocks.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {schedulingStyleOptions.map((s) => {
                      const isSelected = schedulingStyle === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSchedulingStyle(s.id)}
                          className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between ${
                            isSelected
                              ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                              : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-900 mb-1">
                              {language === 'id' ? s.titleId : s.titleEn}
                            </div>
                            <p className="text-[11px] text-slate-500 leading-relaxed">
                              {language === 'id' ? s.descId : s.descEn}
                            </p>
                          </div>
                          {isSelected && (
                            <span className="text-[10px] font-bold text-blue-700 shrink-0 ml-2">
                              {language === 'id' ? 'Dipilih' : 'Active'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Week Start Day Setting (Awal Pekan) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      {language === 'id' ? 'Hari Awal Pekan' : 'Week Start Day'}
                    </label>
                    <p className="text-[11px] text-slate-500">
                      {language === 'id'
                        ? 'Tentukan hari pertama dalam sepekan untuk pemantauan kapasitas dan kalender.'
                        : 'Choose whether your 7-day schedule cycle begins on Monday or Sunday.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleSelectWeekStart('monday')}
                      className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between ${
                        selectedWeekStart === 'monday'
                          ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                          : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900 mb-0.5">
                          {language === 'id' ? 'Senin (Sen - Min)' : 'Monday (Mon - Sun)'}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {language === 'id' ? 'Pekan kerja standar (ISO)' : 'Standard work week cycle'}
                        </p>
                      </div>
                      {selectedWeekStart === 'monday' && (
                        <span className="text-[10px] font-bold text-blue-700 shrink-0 ml-2">
                          {language === 'id' ? 'Dipilih' : 'Active'}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectWeekStart('sunday')}
                      className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between ${
                        selectedWeekStart === 'sunday'
                          ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                          : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900 mb-0.5">
                          {language === 'id' ? 'Minggu (Min - Sab)' : 'Sunday (Sun - Sat)'}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {language === 'id' ? 'Pekan kalender tradisional' : 'Traditional calendar cycle'}
                        </p>
                      </div>
                      {selectedWeekStart === 'sunday' && (
                        <span className="text-[10px] font-bold text-blue-700 shrink-0 ml-2">
                          {language === 'id' ? 'Dipilih' : 'Active'}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- SECTION 3: KELOLA KATEGORI ---------------- */}
          {activeSection === 'categories' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
              <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {language === 'id' ? 'Kategori Fokus Harian' : 'Daily Focus Categories'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {language === 'id'
                      ? 'Kelola kategori tugas untuk menata aktivitas harian Anda.'
                      : 'Manage categories to organize your daily activities.'}
                  </p>
                </div>
              </div>

              {/* Add Category Form */}
              <form onSubmit={handleAddCategorySubmit} className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800">
                    {language === 'id' ? 'Tambah Kategori Baru' : 'Add New Category'}
                  </h3>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <input
                    type="text"
                    required
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder={
                      language === 'id'
                        ? 'Nama kategori (contoh: Riset, Tinjauan Klien)'
                        : 'Category name (e.g. Research, Client Review)'
                    }
                    className="flex-1 w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  />
                  <button
                    type="submit"
                    disabled={isAddingCat}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs hover:shadow-sm transition-all shrink-0 disabled:opacity-50"
                  >
                    {isAddingCat ? '...' : language === 'id' ? 'Tambah Kategori' : 'Add Category'}
                  </button>
                </div>

                {/* Color Selection Palette with generous spacing */}
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-600">
                    {language === 'id' ? 'Pilih Warna Kategori' : 'Select Category Color'}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {categoryColorPresets.map((preset) => {
                      const isSelected = newCatColor.toLowerCase() === preset.hex.toLowerCase();
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          onClick={() => setNewCatColor(preset.hex)}
                          title={language === 'id' ? preset.nameId : preset.nameEn}
                          className={`w-7 h-7 rounded-full transition-all relative ${
                            isSelected
                              ? 'scale-110 ring-2 ring-offset-2 ring-blue-600 shadow-xs'
                              : 'hover:scale-105 opacity-90 hover:opacity-100 ring-1 ring-black/10'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                          aria-label={preset.nameEn}
                        />
                      );
                    })}

                    {/* Custom Color Input */}
                    <label
                      title={language === 'id' ? 'Pilih warna kustom lainnya' : 'Custom color picker'}
                      className="relative w-7 h-7 rounded-full border-2 border-dashed border-slate-300 hover:border-blue-500 cursor-pointer flex items-center justify-center transition-all hover:scale-105 shrink-0"
                    >
                      <input
                        type="color"
                        value={newCatColor}
                        onChange={(e) => setNewCatColor(e.target.value)}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        aria-label={language === 'id' ? 'Pilih warna kustom' : 'Choose custom color'}
                      />
                      <span className="text-xs font-bold text-slate-400">+</span>
                    </label>
                  </div>
                </div>

                {/* Category Intensity Selection */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <span>{language === 'id' ? 'Intensitas Fokus Kategori' : 'Category Focus Intensity'}</span>
                    <InfoTooltip
                      align="left"
                      label={language === 'id' ? 'Tentang intensitas fokus kategori' : 'About category focus intensity'}
                      text={
                        language === 'id'
                          ? 'Menjadi intensitas bawaan setiap kali Anda memilih kategori ini saat membuat tugas. Intensitas Tinggi otomatis masuk kandidat 3 Prioritas Utama dan jam puncak energi.'
                          : 'Sets the default intensity when you pick this category for a new task. High intensity enters Top 3 priority and peak energy windows.'
                      }
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { type: 'Low' as FocusType, label: language === 'id' ? 'Rendah' : 'Low', active: 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20' },
                      { type: 'Medium' as FocusType, label: language === 'id' ? 'Sedang' : 'Medium', active: 'border-sky-600 bg-sky-50 text-sky-900 ring-2 ring-sky-500/20' },
                      { type: 'High' as FocusType, label: language === 'id' ? 'Tinggi' : 'High', active: 'border-red-600 bg-red-50 text-red-900 ring-2 ring-red-500/20' },
                    ].map((opt) => (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => setNewCatFocusType(opt.type)}
                        className={`py-1.5 px-2 rounded-xl border text-xs font-bold text-center transition-all ${
                          newCatFocusType === opt.type ? opt.active : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </form>

              {/* List of Real Categories */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700">
                  {language === 'id' ? 'Daftar Kategori Aktif' : 'Active Categories'} ({categories.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {categories.map((cat) => {
                    const catIntensity = resolveCategoryFocusType(cat);
                    return (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors shadow-2xs"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.colorHex }}
                          />
                          <span className="text-xs font-bold text-slate-800">{cat.name}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded font-semibold ${
                              catIntensity === 'High'
                                ? 'bg-red-50 text-red-600'
                                : catIntensity === 'Low'
                                ? 'bg-emerald-50 text-emerald-600'
                                : 'bg-sky-50 text-sky-600'
                            }`}
                          >
                            {catIntensity === 'High'
                              ? (language === 'id' ? 'Tinggi' : 'High')
                              : catIntensity === 'Low'
                              ? (language === 'id' ? 'Rendah' : 'Low')
                              : (language === 'id' ? 'Sedang' : 'Medium')}
                          </span>
                          {cat.isDefault && (
                            <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded">
                              {language === 'id' ? 'Bawaan' : 'Default'}
                            </span>
                          )}
                        </div>

                        {!cat.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                            title={language === 'id' ? 'Hapus Kategori' : 'Delete Category'}
                          >
                            <TrashIcon size="xs" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ---------------- SECTION 4: NOTIFIKASI & JAM TENANG ---------------- */}
          {activeSection === 'notifications' && (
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

              {/* PWA & Web Push Notification Status */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">
                      {language === 'id' ? 'Notifikasi PWA & Browser' : 'PWA & Browser Notifications'}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {language === 'id'
                        ? 'Pengingat latar belakang untuk desktop dan perangkat mobile PWA.'
                        : 'Background system reminders across desktop and mobile PWA installations.'}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                      pwaPermission === 'granted'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : pwaPermission === 'denied'
                        ? 'bg-slate-100 text-slate-600 border-slate-300'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {pwaPermission === 'granted'
                      ? (language === 'id' ? 'Aktif' : 'Active')
                      : pwaPermission === 'denied'
                      ? (language === 'id' ? 'Diblokir' : 'Blocked')
                      : (language === 'id' ? 'Perlu Izin' : 'Needs Permission')}
                  </span>
                </div>

                {pwaPermission === 'granted' ? (
                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isPushTesting}
                      onClick={async () => {
                        setIsPushTesting(true);
                        try {
                          const res = await triggerWebPushTest();
                          showToast(
                            language === 'id'
                              ? res.success
                                ? 'Notifikasi Web Push berhasil dikirim ke OS!'
                                : 'Pengingat uji coba terkirim secara lokal.'
                              : res.success
                              ? 'Web Push test notification sent to OS!'
                              : 'Test notification triggered locally.',
                            'success'
                          );
                        } finally {
                          setIsPushTesting(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      {isPushTesting
                        ? (language === 'id' ? 'Mengirim...' : 'Sending...')
                        : (language === 'id' ? 'Uji Web Push Latar Belakang' : 'Test Background Push')}
                    </button>
                  </div>
                ) : (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        const result = await requestPwaPermission();
                        if (result === 'granted') {
                          showToast(
                            language === 'id'
                              ? 'Notifikasi PWA berhasil diaktifkan!'
                              : 'PWA notifications enabled successfully!',
                            'success'
                          );
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs"
                    >
                      {language === 'id' ? 'Aktifkan Notifikasi Browser / PWA' : 'Enable Browser / PWA Notifications'}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <label className="flex items-start justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
                  <div className="pr-4">
                    <div className="text-xs font-bold text-slate-800">
                      {language === 'id' ? 'Pengingat Sesi Fokus' : 'Focus Session Reminders'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {language === 'id'
                        ? 'Pengingat lembut saat sesi tugas dimulai agar Anda dapat fokus satu per satu.'
                        : 'Gentle reminder when it is time to start a task, helping you focus one step at a time.'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={focusReminders}
                    onChange={(e) => setFocusReminders(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 mt-0.5"
                  />
                </label>

                <label className="flex items-start justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
                  <div className="pr-4">
                    <div className="text-xs font-bold text-slate-800">
                      {language === 'id' ? 'Peringatan Beban Kerja' : 'Workload Alerts'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {language === 'id'
                        ? 'Memberi tahu Anda saat jadwal mulai padat agar waktu istirahat tetap terjaga.'
                        : 'Notifies you when your schedule gets full, helping you protect your rest time.'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={capacityAlerts}
                    onChange={(e) => setCapacityAlerts(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 mt-0.5"
                  />
                </label>

                <label className="flex items-start justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
                  <div className="pr-4">
                    <div className="text-xs font-bold text-slate-800">
                      {language === 'id' ? 'Saran Penyesuaian Jadwal Otomatis' : 'Smart Reschedule Suggestions'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {language === 'id'
                        ? 'Membantu menata ulang sisa jadwal dengan rapi saat terjadi perubahan waktu.'
                        : 'Helps smoothly adjust remaining tasks whenever your schedule shifts.'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={rippleSuggestions}
                    onChange={(e) => setRippleSuggestions(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 mt-0.5"
                  />
                </label>

                <label className="flex items-start justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
                  <div className="pr-4">
                    <div className="text-xs font-bold text-slate-800">
                      {language === 'id' ? 'Rangkuman Harian Sore' : 'Daily Evening Recap'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {language === 'id'
                        ? 'Ringkasan singkat tugas yang telah Anda selesaikan hari ini.'
                        : 'A brief, calm overview of what you completed today.'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={dailySummary}
                    onChange={(e) => setDailySummary(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 mt-0.5"
                  />
                </label>
              </div>
            </div>
          )}

          {/* ---------------- SECTION 5: REFERENSI TAMPILAN ---------------- */}
          {activeSection === 'appearance' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
              <div className="border-b border-slate-100 pb-3">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-base font-bold text-slate-900">
                    {language === 'id' ? 'Referensi Tampilan' : 'Display Preferences'}
                  </h2>
                  <InfoTooltip
                    align="left"
                    label={language === 'id' ? 'Tentang referensi tampilan' : 'About display preferences'}
                    text={
                      language === 'id'
                        ? 'Atur mode warna dan tema antarmuka agar nyaman di mata sepanjang hari tanpa efek neon atau kontras berlebihan.'
                        : 'Configure your color mode and interface theme for calm readability without harsh glare or neon effects.'
                    }
                  />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {language === 'id'
                    ? 'Sesuaikan mode terang, mode gelap, dan dasar tema tampilan ruang kerja Anda.'
                    : 'Customize light mode, dark mode, and your workspace visual theme.'}
                </p>
              </div>

              {/* Color Mode Selection */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    {language === 'id' ? 'Mode Warna' : 'Color Mode'}
                  </label>
                  <p className="text-[11px] text-slate-500">
                    {language === 'id'
                      ? 'Seluruh mode warna dirancang bersih, tenang, dan bebas efek neon. Perubahan langsung dipratinjau sebelum Anda klik Simpan Perubahan.'
                      : 'All color modes are clean, calm, and completely free of neon effects. Changes preview live until you click Save Changes.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      id: 'light' as const,
                      titleId: 'Mode Terang',
                      titleEn: 'Light Mode',
                      descId: 'Permukaan bersih dan cerah untuk keterbacaan optimal di siang hari.',
                      descEn: 'Clean, bright surfaces for crisp daytime readability.',
                      canvasBg: '#F8FAFC',
                      cardBg: '#FFFFFF',
                      border: '#CBD5E1',
                      ink: '#0F172A',
                      muted: '#94A3B8',
                    },
                    {
                      id: 'dark' as const,
                      titleId: 'Mode Gelap',
                      titleEn: 'Dark Mode',
                      descId: 'Abu-abu gelap matte yang tenang di mata tanpa silau maupun efek neon.',
                      descEn: 'Calm matte slate surfaces for low-light focus with zero neon glare.',
                      canvasBg: '#0B1120',
                      cardBg: '#131C2E',
                      border: '#26344C',
                      ink: '#EEF2F7',
                      muted: '#64748B',
                    },
                    {
                      id: 'system' as const,
                      titleId: 'Ikuti Sistem',
                      titleEn: 'Match System',
                      descId: 'Menyesuaikan otomatis dengan preferensi tampilan perangkat Anda.',
                      descEn: 'Automatically adapts to your device operating system preference.',
                      canvasBg: '#F8FAFC',
                      cardBg: '#131C2E',
                      border: '#64748B',
                      ink: '#3B82F6',
                      muted: '#94A3B8',
                    },
                  ].map((opt) => {
                    const isSelected = selectedThemeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSelectedThemeMode(opt.id);
                          settingsStateRef.current.selectedThemeMode = opt.id;
                          setThemeMode(opt.id);
                        }}
                        className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-3 ${
                          isSelected
                            ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                            : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {/* Clean Minimalist Surface Swatch Preview */}
                        <div
                          className="w-full h-14 rounded-lg border p-2 flex flex-col justify-between overflow-hidden"
                          style={{
                            backgroundColor: opt.id === 'system' ? undefined : opt.canvasBg,
                            background:
                              opt.id === 'system'
                                ? 'linear-gradient(135deg, #F8FAFC 50%, #0B1120 50%)'
                                : opt.canvasBg,
                            borderColor: opt.border,
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className="h-2 w-10 rounded-sm"
                              style={{ backgroundColor: opt.ink, opacity: 0.85 }}
                            />
                            <span
                              className="h-2 w-4 rounded-sm"
                              style={{ backgroundColor: '#2563EB' }}
                            />
                          </div>
                          <div
                            className="h-5 rounded border px-1.5 flex items-center gap-1.5"
                            style={{ backgroundColor: opt.cardBg, borderColor: opt.border }}
                          >
                            <span className="h-1.5 w-8 rounded-sm" style={{ backgroundColor: opt.muted }} />
                            <span className="h-1.5 w-5 rounded-sm" style={{ backgroundColor: '#0D9488' }} />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold text-slate-900">
                              {language === 'id' ? opt.titleId : opt.titleEn}
                            </span>
                            {isSelected && (
                              <span className="text-[10px] font-bold text-blue-700">
                                {language === 'id' ? 'Dipilih' : 'Active'}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            {language === 'id' ? opt.descId : opt.descEn}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Extensible Theme Presets Foundation */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    {language === 'id' ? 'Tema Tampilan' : 'Visual Theme'}
                  </label>
                  <p className="text-[11px] text-slate-500">
                    {language === 'id'
                      ? 'Ruang khusus untuk personalisasi tema warna FoCient sesuai preferensi Anda.'
                      : 'Dedicated area for personalizing FoCient color themes to match your workspace preference.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedThemePreset('calm-default');
                      settingsStateRef.current.selectedThemePreset = 'calm-default';
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between ${
                      selectedThemePreset === 'calm-default'
                        ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                        : 'bg-white hover:bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 mb-0.5">
                        {language === 'id' ? 'Tenang Standar (Bawaan)' : 'Calm Standard (Default)'}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {language === 'id'
                          ? 'Palet biru kobalt dan abu-abu netral dengan keterbacaan tinggi tanpa distraksi.'
                          : 'Balanced cobalt blue and matte slate palette tuned for distraction-free clarity.'}
                      </p>
                    </div>
                    <span className="text-[10px] font-bold text-blue-700 shrink-0 ml-2">
                      {language === 'id' ? 'Aktif' : 'Active'}
                    </span>
                  </button>

                  <div className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col justify-center">
                    <div className="text-xs font-semibold text-slate-700 mb-0.5">
                      {language === 'id' ? 'Tema Tambahan (Segera Hadir)' : 'Additional Themes (Coming Soon)'}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {language === 'id'
                        ? 'Pilihan tema dekoratif tambahan yang tetap nyaman di mata akan tersedia di bagian ini.'
                        : 'Additional calm visual themes tailored to your preference will be added here.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- SECTION 6: AKUN & BAHASA ---------------- */}
          {activeSection === 'security' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6 animate-fade-in">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  {language === 'id' ? 'Akun & Bahasa' : 'Account & Language'}
                </h2>
                <p className="text-xs text-slate-500">
                  {language === 'id'
                    ? 'Atur akun dan bahasa aplikasi.'
                    : 'Manage your account and app language.'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    {user?.name || 'FoCient User'}
                  </div>
                  <div className="text-[11px] text-slate-500">{user?.email || '-'}</div>
                </div>

                <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-bold text-sm flex items-center justify-center border border-blue-200 overflow-hidden shrink-0">
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user?.name || 'User'} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    getAvatarInitial(user?.name)
                  )}
                </div>
              </div>

              {/* Google Account Linking / Sync Status */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {language === 'id' ? 'Tautan & Sinkronisasi Akun' : 'Account Link & Sync'}
                </label>
                {user?.provider === 'google' ? (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-white border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
                        <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                        </svg>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                          <span>Google SSO</span>
                          <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full border border-emerald-300">
                            {language === 'id' ? 'Tersinkronisasi' : 'Connected'}
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          {language === 'id'
                            ? 'Foto profil dan autentikasi tersinkronisasi otomatis dengan akun Google Anda.'
                            : 'Profile picture and authentication are automatically synced with your Google account.'}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs mt-0.5 sm:mt-0">
                        <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                        </svg>
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-800">
                          {language === 'id' ? 'Sinkronisasi Akun Google' : 'Sync with Google Account'}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {language === 'id'
                            ? 'Tautkan akun Google untuk menyinkronkan foto profil Google dan mengaktifkan login instan SSO.'
                            : 'Link your Google account to sync your Google profile picture and enable instant SSO.'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleSyncGoogle}
                      disabled={isSyncingGoogle}
                      className="h-8.5 px-3.5 rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 text-slate-700 font-semibold text-xs flex items-center justify-center gap-2 shadow-2xs hover:shadow-xs transition-all cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      {isSyncingGoogle ? (
                        <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                        </svg>
                      )}
                      <span>{language === 'id' ? 'Hubungkan Google' : 'Connect Google'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Language Switcher in Settings */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {language === 'id' ? 'Bahasa Antarmuka' : 'Interface Language'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setLanguage('id')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                      language === 'id'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    Bahasa Indonesia (ID)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                      language === 'en'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    English (EN)
                  </button>
                </div>
              </div>

              {/* Sign Out Action */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    {language === 'id' ? 'Keluar dari Akun' : 'Sign Out of Account'}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={logout}
                  className="px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold transition-colors"
                >
                  {language === 'id' ? 'Keluar Akun' : 'Sign Out'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
