'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  useFocient,
  FocusType,
  CategoryScheduleWindow,
  WorkspaceCategory,
  resolveCategoryScheduleWindow,
} from '../../state/focient-store.js';
import { calculateCapacityMinutes, WeekStartDay } from '../../lib/date-utils.js';
import { supabase } from '../../lib/supabase.js';
import { authClient } from '../../lib/auth-client.js';
import { GoogleAccountCard } from './sections/GoogleAccountCard.js';
import { RhythmCapacitySection } from './sections/RhythmCapacitySection.js';
import { CategoriesSection } from './sections/CategoriesSection.js';
import { NotificationsSection } from './sections/NotificationsSection.js';
import { AppearanceSection } from './sections/AppearanceSection.js';
import { AccountLanguageSection } from './sections/AccountLanguageSection.js';
import { ContextPreservationDialog } from '../../components/organism/ContextPreservationDialog.js';

export const SettingsScreen: React.FC = () => {
  const {
    user,
    language,
    setLanguage,
    categories,
    setCategories,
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
  type SettingsSectionId = 'profile' | 'rhythm' | 'categories' | 'notifications' | 'appearance' | 'security';
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('profile');
  const [pendingSection, setPendingSection] = useState<SettingsSectionId | null>(null);

  // Display Preferences & Language (staged for confirmation)
  const [selectedThemeMode, setSelectedThemeMode] = useState<'light' | 'dark' | 'system'>(() => themeMode || 'light');
  const [selectedThemePreset, setSelectedThemePreset] = useState<string>(() => themePreset || 'calm-default');
  const [selectedLanguage, setSelectedLanguage] = useState<'id' | 'en'>(() => language || 'id');

  // Categories staged draft (requires Save Changes / Discard confirmation just like all other sections)
  const [draftCategories, setDraftCategories] = useState<WorkspaceCategory[]>(() => categories.map((c) => ({ ...c })));
  const savedCategoriesRef = React.useRef<WorkspaceCategory[]>(categories.map((c) => ({ ...c })));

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
  const [newCatScheduleWindow, setNewCatScheduleWindow] = useState<CategoryScheduleWindow>('active_hours');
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
            ? 'Akun Google berhasil terhubung! Foto profil dan akses masuk Google kini aktif.'
            : 'Google account connected! Your profile photo and Google sign-in are now active.',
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

  const normalizeCategoriesForSnapshot = useCallback(
    (list: WorkspaceCategory[]) =>
      list.map((c) => ({
        id: c.id,
        name: c.name,
        colorHex: c.colorHex,
        focusType: c.focusType || 'Medium',
        scheduleWindow: resolveCategoryScheduleWindow(c),
        isDefault: Boolean(c.isDefault),
      })),
    []
  );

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
    selectedLanguage,
    draftCategories,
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
      selectedLanguage,
      categories: normalizeCategoriesForSnapshot(draftCategories),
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
    selectedLanguage,
    draftCategories,
    normalizeCategoriesForSnapshot,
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
    selectedLanguage,
    draftCategories,
  };

  // Keep draftCategories hydrated if store categories load asynchronously while form is still clean
  useEffect(() => {
    if (!hasUnsavedChanges && categories.length > 0 && draftCategories.length === 0) {
      const cloned = categories.map((c) => ({ ...c }));
      setDraftCategories(cloned);
      savedCategoriesRef.current = cloned;
      if (lastSavedSnapshotRef.current) {
        try {
          const parsed = JSON.parse(lastSavedSnapshotRef.current);
          parsed.categories = normalizeCategoriesForSnapshot(cloned);
          lastSavedSnapshotRef.current = JSON.stringify(parsed);
        } catch (err) {
          console.warn('[SettingsScreen] Snapshot category sync skipped:', err);
        }
      }
    }
  }, [categories, draftCategories.length, hasUnsavedChanges, normalizeCategoriesForSnapshot]);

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
      const loadedLanguage = language || 'id';
      const loadedCategories = categories.map((c) => ({ ...c }));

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
      setSelectedLanguage(loadedLanguage);
      setDraftCategories(loadedCategories);
      savedCategoriesRef.current = loadedCategories;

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
        selectedLanguage: loadedLanguage,
        categories: normalizeCategoriesForSnapshot(loadedCategories),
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
      // 1. Persist staged category additions, mode updates, and deletions BEFORE updateSettings
      //    so any subsequent GET /api/settings immediately reads the updated scheduleWindow from PostgreSQL
      const prevCats = savedCategoriesRef.current;
      const nextCats = snap.draftCategories;
      const prevById = new Map(prevCats.map((c) => [c.id, c]));
      const nextById = new Map(nextCats.map((c) => [c.id, c]));
      const isGuest = user?.provider === 'guest' || Boolean(user?.id?.startsWith('usr_guest_'));

      if (!isGuest) {
        const token = authClient.getToken();
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };

        // 1a. Deleted categories
        for (const oldCat of prevCats) {
          if (!nextById.has(oldCat.id)) {
            await fetch(`/api/categories?id=${encodeURIComponent(oldCat.id)}`, {
              method: 'DELETE',
              credentials: 'include',
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            }).catch((err) => console.warn('[SettingsScreen] Category delete sync warning:', err));
          }
        }

        // 1b. Added or updated categories
        for (const nextCat of nextCats) {
          const prevCat = prevById.get(nextCat.id);
          if (!prevCat) {
            await fetch('/api/categories', {
              method: 'POST',
              credentials: 'include',
              headers,
              body: JSON.stringify({
                id: nextCat.id,
                name: nextCat.name,
                colorToken: nextCat.colorHex,
                colorHex: nextCat.colorHex,
                focusType: nextCat.focusType || 'Medium',
                scheduleWindow: resolveCategoryScheduleWindow(nextCat),
              }),
            }).catch((err) => console.warn('[SettingsScreen] Category create sync warning:', err));
          } else if (
            resolveCategoryScheduleWindow(prevCat) !== resolveCategoryScheduleWindow(nextCat)
          ) {
            await fetch('/api/categories', {
              method: 'PATCH',
              credentials: 'include',
              headers,
              body: JSON.stringify({
                id: nextCat.id,
                name: nextCat.name,
                colorHex: nextCat.colorHex,
                isDefault: Boolean(nextCat.isDefault),
                scheduleWindow: resolveCategoryScheduleWindow(nextCat),
              }),
            }).catch((err) => console.warn('[SettingsScreen] Category patch sync warning:', err));
          }
        }
      }

      const clonedNextCats = nextCats.map((c) => ({ ...c }));
      setCategories(clonedNextCats);
      savedCategoriesRef.current = clonedNextCats;

      // 2. Persist profile, rhythm, work/quiet hours, rest break, and notification preferences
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

      // Sync cached user categories so full-page reload immediately sees updated scheduleWindow
      const cachedUser = authClient.getUser();
      if (cachedUser) {
        authClient.updateStoredUser({
          ...cachedUser,
          categories: clonedNextCats,
        } as typeof cachedUser);
      }

      // Persist selected color mode, theme preset, and interface language
      setThemeMode(snap.selectedThemeMode);
      setThemePreset(snap.selectedThemePreset);
      setLanguage(snap.selectedLanguage);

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
        selectedLanguage: snap.selectedLanguage,
        categories: normalizeCategoriesForSnapshot(nextCats),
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
  }, [
    updateSettings,
    setCategories,
    setThemeMode,
    setThemePreset,
    setLanguage,
    normalizeCategoriesForSnapshot,
    user?.id,
    user?.provider,
  ]);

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
      const prevLang = (prev.selectedLanguage === 'en' ? 'en' : 'id') as 'id' | 'en';
      setSelectedThemeMode(prevTheme);
      setSelectedThemePreset(prevPreset);
      setSelectedLanguage(prevLang);
      setThemeMode(prevTheme);
      setThemePreset(prevPreset);
      setLanguage(prevLang);
      const restoredCats = savedCategoriesRef.current.map((c) => ({ ...c }));
      setDraftCategories(restoredCats);
      setCategories(restoredCats);
      setHasUnsavedChanges(false);
      setSaveStatus('idle');
    } catch (err) {
      console.warn('[SettingsScreen] Unable to restore settings snapshot:', err);
    }
  }, [setThemeMode, setThemePreset, setLanguage, setCategories]);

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

  // Stage Category Additions locally until user confirms Save Changes
  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;

    if (draftCategories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      showToast(
        language === 'id' ? 'Kategori dengan nama tersebut sudah ada.' : 'A category with that name already exists.',
        'warning'
      );
      return;
    }

    const newCat: WorkspaceCategory = {
      id: `cat-${Date.now()}`,
      name: trimmed,
      colorHex: newCatColor,
      focusType: newCatFocusType,
      scheduleWindow: newCatScheduleWindow,
      isDefault: false,
    };

    setDraftCategories((prev) => [...prev, newCat]);
    setNewCatName('');
    setNewCatFocusType('Medium');
    setNewCatScheduleWindow('active_hours');
  };

  // Stage Category Active Hours vs Outside Active Hours Mode toggle locally until Save Changes
  const handleToggleCategoryWindow = (cat: WorkspaceCategory) => {
    const currentWindow = resolveCategoryScheduleWindow(cat);
    const nextWindow: CategoryScheduleWindow =
      currentWindow === 'active_hours' ? 'outside_active_hours' : 'active_hours';

    setDraftCategories((prev) =>
      prev.map((item) => (item.id === cat.id ? { ...item, scheduleWindow: nextWindow } : item))
    );
  };

  // Stage Category Removal locally (allows removing default categories while enforcing min 1 category)
  const handleDeleteCategory = (id: string) => {
    if (draftCategories.length <= 1) {
      showToast(
        language === 'id'
          ? 'Minimal 1 kategori harus tetap ada.'
          : 'At least 1 category must remain.',
        'warning'
      );
      return;
    }
    setDraftCategories((prev) => prev.filter((c) => c.id !== id));
  };

  // Guard Settings sub-section switching when unsaved changes exist
  const handleSectionSelect = (nextSection: SettingsSectionId) => {
    if (nextSection === activeSection) return;
    if (hasUnsavedChanges) {
      setPendingSection(nextSection);
      return;
    }
    setActiveSection(nextSection);
  };

  // Manual Refresh Database
  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await refreshTasksFromDb();
      await loadSettingsFromDb();
      showToast(
        language === 'id' ? 'Data Anda berhasil diperbarui.' : 'Your data is up to date.',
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
      titleEn: 'Morning Rhythm',
      titleId: 'Ritme Pagi',
      badge: '07:00 - 12:00',
      descEn: 'Most alert and focused in the morning. Great for tackling high-priority tasks early.',
      descId: 'Paling berenergi dan fokus pada pagi hari. Cocok untuk mendahulukan tugas prioritas utama.',
    },
    {
      id: 'Steady Pacer',
      titleEn: 'Steady Rhythm',
      titleId: 'Ritme Stabil',
      badge: '09:00 - 15:00',
      descEn: 'Consistent energy throughout the workday with regular short pauses to stay fresh.',
      descId: 'Energi stabil sepanjang jam kerja dengan jeda istirahat teratur agar konsentrasi tetap terjaga.',
    },
    {
      id: 'Night Owl',
      titleEn: 'Evening Rhythm',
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
      descEn: 'Deep work first: high-focus tasks are grouped early in your peak hours, with full freedom to set rest breaks per task.',
      descId: 'Fokus utama di awal: tugas penting dikelompokkan pada awal jam puncak. Anda bebas mengatur jeda istirahat per tugas sesuai kebutuhan.',
    },
    {
      id: 'Flexible',
      titleEn: 'Flexible',
      titleId: 'Fleksibel',
      descEn: 'Spaced pacing: balances heavy and light tasks across the day with full control over your rest breaks.',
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
      {/* Sticky Header Bar (stays visible across all sections when unsaved changes exist) */}
      <div className="sticky top-14 md:top-16 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white/95 backdrop-blur-xs p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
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
              {language === 'id' ? 'Perubahan belum tersimpan. Silakan coba simpan lagi.' : 'Could not save yet. Please try again.'}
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

      {/* Sub-nav Navigation: Horizontal scrollable pills on Mobile (< md), vertical sidebar on Desktop (>= md) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="md:col-span-1 flex flex-row md:flex-col gap-1.5 overflow-x-auto no-scrollbar scrollbar-none pb-2 md:pb-0 touch-pan-x">
          <button
            type="button"
            onClick={() => handleSectionSelect('profile')}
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
            onClick={() => handleSectionSelect('rhythm')}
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
            onClick={() => handleSectionSelect('categories')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left ${
              activeSection === 'categories'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Kategori' : 'Categories'}
          </button>

          <button
            type="button"
            onClick={() => handleSectionSelect('notifications')}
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
            onClick={() => handleSectionSelect('appearance')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left ${
              activeSection === 'appearance'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Preferensi Tampilan' : 'Display Preferences'}
          </button>

          <button
            type="button"
            onClick={() => handleSectionSelect('security')}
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

                {/* Google Account Connection Status */}
                <GoogleAccountCard
                  language={language}
                  isConnected={user?.provider === 'google'}
                  isSyncingGoogle={isSyncingGoogle}
                  onConnectGoogle={handleSyncGoogle}
                  wrapperClassName="sm:col-span-2 pt-2 border-t border-slate-100"
                />
              </div>
            </div>
          )}

          {/* ---------------- SECTION 2: RITME & KAPASITAS ---------------- */}
          {activeSection === 'rhythm' && (
            <RhythmCapacitySection
              language={language}
              startWorkTime={startWorkTime}
              setStartWorkTime={setStartWorkTime}
              endWorkTime={endWorkTime}
              setEndWorkTime={setEndWorkTime}
              quietHoursStart={quietHoursStart}
              setQuietHoursStart={setQuietHoursStart}
              quietHoursEnd={quietHoursEnd}
              setQuietHoursEnd={setQuietHoursEnd}
              restTimePerTask={restTimePerTask}
              setRestTimePerTask={setRestTimePerTask}
              isCustomRest={isCustomRest}
              setIsCustomRest={setIsCustomRest}
              customRestInput={customRestInput}
              setCustomRestInput={setCustomRestInput}
              workingRhythm={workingRhythm}
              onSelectRhythm={handleSelectRhythm}
              schedulingStyle={schedulingStyle}
              setSchedulingStyle={setSchedulingStyle}
              selectedWeekStart={selectedWeekStart}
              onSelectWeekStart={handleSelectWeekStart}
              rhythmOptions={rhythmOptions}
              schedulingStyleOptions={schedulingStyleOptions}
            />
          )}

          {/* ---------------- SECTION 3: KELOLA KATEGORI ---------------- */}
          {activeSection === 'categories' && (
            <CategoriesSection
              language={language}
              categories={draftCategories}
              startWorkTime={startWorkTime}
              endWorkTime={endWorkTime}
              quietHoursStart={quietHoursStart}
              quietHoursEnd={quietHoursEnd}
              newCatName={newCatName}
              setNewCatName={setNewCatName}
              newCatColor={newCatColor}
              setNewCatColor={setNewCatColor}
              newCatFocusType={newCatFocusType}
              setNewCatFocusType={setNewCatFocusType}
              newCatScheduleWindow={newCatScheduleWindow}
              setNewCatScheduleWindow={setNewCatScheduleWindow}
              isAddingCat={isAddingCat}
              categoryColorPresets={categoryColorPresets}
              onAddCategorySubmit={handleAddCategorySubmit}
              onToggleCategoryWindow={handleToggleCategoryWindow}
              onDeleteCategory={handleDeleteCategory}
            />
          )}

          {/* ---------------- SECTION 4: NOTIFIKASI & JAM TENANG ---------------- */}
          {activeSection === 'notifications' && (
            <NotificationsSection
              language={language}
              focusReminders={focusReminders}
              setFocusReminders={setFocusReminders}
              capacityAlerts={capacityAlerts}
              setCapacityAlerts={setCapacityAlerts}
              rippleSuggestions={rippleSuggestions}
              setRippleSuggestions={setRippleSuggestions}
              dailySummary={dailySummary}
              setDailySummary={setDailySummary}
            />
          )}

          {/* ---------------- SECTION 5: REFERENSI TAMPILAN ---------------- */}
          {activeSection === 'appearance' && (
            <AppearanceSection
              language={language}
              selectedThemeMode={selectedThemeMode}
              selectedThemePreset={selectedThemePreset}
              onSelectThemeMode={(mode) => {
                setSelectedThemeMode(mode);
                settingsStateRef.current.selectedThemeMode = mode;
                setThemeMode(mode);
              }}
              onSelectThemePreset={(preset) => {
                setSelectedThemePreset(preset);
                settingsStateRef.current.selectedThemePreset = preset;
              }}
            />
          )}

          {/* ---------------- SECTION 6: AKUN & BAHASA ---------------- */}
          {activeSection === 'security' && (
            <AccountLanguageSection
              language={selectedLanguage}
              setLanguage={(lang) => {
                setSelectedLanguage(lang);
                settingsStateRef.current.selectedLanguage = lang;
                setLanguage(lang);
              }}
              user={user}
              isSyncingGoogle={isSyncingGoogle}
              onConnectGoogle={handleSyncGoogle}
              onLogout={logout}
            />
          )}
        </div>
      </div>

      {/* Confirmation dialog when switching Settings sub-tabs with unsaved changes */}
      <ContextPreservationDialog
        isOpen={Boolean(pendingSection)}
        draftTitle={language === 'id' ? 'Pengaturan Ruang Kerja' : 'Workspace Settings'}
        onSave={async () => {
          const target = pendingSection;
          const ok = await executeSave(true);
          if (ok && target) {
            setPendingSection(null);
            setActiveSection(target);
          }
        }}
        onDiscard={() => {
          const target = pendingSection;
          handleDiscardChanges();
          setPendingSection(null);
          if (target) setActiveSection(target);
        }}
        onCancel={() => setPendingSection(null)}
      />
    </div>
  );
};
