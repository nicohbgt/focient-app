'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { normalizeTimezone } from '@focient/contracts';
import {
  useFocient,
  AdaptiveRescheduleMode,
  FocusType,
  CategoryScheduleWindow,
  WorkspaceCategory,
  kOccupancyCategoryTemplates,
  kOccupancyCategoryTemplatesId,
  resolveCategoryFocusType,
  resolveCategoryIsDeepFocus,
  resolveCategoryScheduleWindow,
} from '../../state/focient-store.js';
import { calculateCapacityMinutes, WeekStartDay } from '../../lib/date-utils.js';
import { supabase } from '../../lib/supabase.js';
import { authClient } from '../../lib/auth-client.js';
import { ProfileRoleSection } from './sections/ProfileRoleSection.js';
import { RhythmCapacitySection, MAX_ANTI_BURNOUT_MINUTES } from './sections/RhythmCapacitySection.js';
import { CategoriesSection } from './sections/CategoriesSection.js';
import { NotificationsSection } from './sections/NotificationsSection.js';
import { AppearanceSection } from './sections/AppearanceSection.js';
import { AccountSection } from './sections/AccountSection.js';
import { DataPrivacySection } from './sections/DataPrivacySection.js';
import { ContextPreservationDialog } from '../../components/organism/ContextPreservationDialog.js';

export const SettingsScreen: React.FC = () => {
  const {
    user,
    tasks,
    language,
    setLanguage,
    categories,
    setCategories,
    logout,
    showToast,
    updateSettings,
    notificationPrefs,
    pwaPermission,
    requestPwaPermission,
    triggerWebPushTest,
    selectedRhythm,
    selectedStyle,
    restMinutesPerTask,
    quietHourStart,
    quietHourEnd,
    weekStartDay,
    userTimezone,
    adaptiveRescheduleMode,
    setDraftContext,
    themeMode,
    setThemeMode,
    themePreset,
    setThemePreset,
  } = useFocient();

  // Active sub-navigation section inside settings
  type SettingsSectionId = 'profile' | 'rhythm' | 'categories' | 'notifications' | 'appearance' | 'data' | 'account';
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('profile');
  const [pendingSection, setPendingSection] = useState<SettingsSectionId | null>(null);

  // Display Preferences, Language & Timezone (staged for confirmation)
  const [selectedThemeMode, setSelectedThemeMode] = useState<'light' | 'dark' | 'system'>(() => themeMode || 'light');
  const [selectedThemePreset, setSelectedThemePreset] = useState<string>(() => themePreset || 'calm-default');
  const [selectedLanguage, setSelectedLanguage] = useState<'id' | 'en'>(() => language || 'id');
  const [selectedTimezone, setSelectedTimezone] = useState<string>(() =>
    normalizeTimezone(user?.timezone || userTimezone, 'Asia/Jakarta')
  );

  // Categories list (persisted immediately on instant category actions while maintaining snapshot parity)
  const [draftCategories, setDraftCategories] = useState<WorkspaceCategory[]>(() => categories.map((c) => ({ ...c })));
  const savedCategoriesRef = React.useRef<WorkspaceCategory[]>(categories.map((c) => ({ ...c })));

  // Form states initialized from user / settings
  const [name, setName] = useState(user?.name || '');
  const [email] = useState(user?.email || '');
  const [roleArchetype, setRoleArchetype] = useState(user?.roleArchetype || user?.occupancy || 'General');
  const [startWorkTime, setStartWorkTime] = useState(user?.workHourStart || '09:00');
  const [endWorkTime, setEndWorkTime] = useState(user?.workHourEnd || '17:00');
  const [restTimePerTask, setRestTimePerTask] = useState<number>(() => user?.restTimePerTask ?? restMinutesPerTask ?? 10);
  const [isCustomRest, setIsCustomRest] = useState(false);
  const [customRestInput, setCustomRestInput] = useState('');
  const [workingRhythm, setWorkingRhythm] = useState<string>(() => user?.workingRhythm || selectedRhythm || 'Steady Pacer');
  const [schedulingStyle, setSchedulingStyle] = useState<string>(() => user?.schedulingStyle || selectedStyle || 'Structured');
  const [selectedAdaptiveMode, setSelectedAdaptiveMode] = useState<AdaptiveRescheduleMode>(() =>
    user?.adaptiveRescheduleMode === 'auto_shift_non_top3' || adaptiveRescheduleMode === 'auto_shift_non_top3'
      ? 'auto_shift_non_top3'
      : 'ask_confirmation'
  );
  const [selectedWeekStart, setSelectedWeekStart] = useState<WeekStartDay>(
    () => (user?.weekStartDay || weekStartDay || 'monday') as WeekStartDay
  );

  // Notification Preferences
  const [focusReminders, setFocusReminders] = useState(notificationPrefs?.focusReminders ?? true);
  const [capacityAlerts, setCapacityAlerts] = useState(notificationPrefs?.capacityAlerts ?? true);
  const [rippleSuggestions, setRippleSuggestions] = useState(notificationPrefs?.rippleSuggestions ?? true);
  const [dailySummary, setDailySummary] = useState(notificationPrefs?.dailySummary ?? true);
  const [quietHoursStart, setQuietHoursStart] = useState(
    user?.quietHourStart || quietHourStart || notificationPrefs?.quietHoursStart || '22:00'
  );
  const [quietHoursEnd, setQuietHoursEnd] = useState(
    user?.quietHourEnd || quietHourEnd || notificationPrefs?.quietHoursEnd || '07:00'
  );

  // New Category Form (Instant Creation)
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#2563EB');
  const [newCatFocusType, setNewCatFocusType] = useState<FocusType>('Medium');
  const [newCatIsDeepFocus, setNewCatIsDeepFocus] = useState<boolean>(false);
  const [newCatScheduleWindow, setNewCatScheduleWindow] = useState<CategoryScheduleWindow>('active_hours');
  const [isAddingCat, setIsAddingCat] = useState(false);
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
      const redirectUri =
        typeof window !== 'undefined'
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
    } catch (err) {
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

  // Explicit Save & Unsaved Changes State (User has full control over saving form settings)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const isLoadedRef = React.useRef(false);
  const initialUserIdRef = React.useRef<string | null>(null);

  const normalizeCategoriesForSnapshot = useCallback(
    (list: WorkspaceCategory[]) =>
      list.map((c) => ({
        id: c.id,
        name: c.name,
        colorHex: c.colorHex,
        focusType: resolveCategoryFocusType(c),
        isDeepFocus: resolveCategoryIsDeepFocus(c),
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
    selectedAdaptiveMode,
    selectedWeekStart,
    selectedTimezone,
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
      selectedAdaptiveMode,
      selectedWeekStart,
      selectedTimezone,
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
    selectedAdaptiveMode,
    selectedWeekStart,
    selectedTimezone,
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
    selectedAdaptiveMode,
    selectedWeekStart,
    selectedTimezone,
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

  // Helper to commit an instant category list mutation to store, cached user, and saved snapshot
  const commitInstantCategoriesSync = useCallback(
    (nextCats: WorkspaceCategory[]) => {
      const cloned = nextCats.map((c) => ({ ...c }));
      setDraftCategories(cloned);
      setCategories(cloned);
      savedCategoriesRef.current = cloned;

      const cachedUser = authClient.getUser();
      if (cachedUser) {
        authClient.updateStoredUser({
          ...cachedUser,
          categories: cloned,
        } as typeof cachedUser);
      }

      if (lastSavedSnapshotRef.current) {
        try {
          const parsed = JSON.parse(lastSavedSnapshotRef.current);
          parsed.categories = normalizeCategoriesForSnapshot(cloned);
          lastSavedSnapshotRef.current = JSON.stringify(parsed);
        } catch (err) {
          console.warn('[SettingsScreen] Snapshot category sync skipped:', err);
        }
      }
    },
    [setCategories, normalizeCategoriesForSnapshot]
  );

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
      const loadedRest = user.restTimePerTask !== undefined ? user.restTimePerTask : (restMinutesPerTask ?? 10);
      const loadedRhythm = user.workingRhythm || selectedRhythm || 'Steady Pacer';
      const loadedStyle = user.schedulingStyle || selectedStyle || 'Structured';
      const loadedAdaptiveMode: AdaptiveRescheduleMode =
        user.adaptiveRescheduleMode === 'auto_shift_non_top3' || adaptiveRescheduleMode === 'auto_shift_non_top3'
          ? 'auto_shift_non_top3'
          : 'ask_confirmation';
      const loadedTimezone = normalizeTimezone(user.timezone || userTimezone, 'Asia/Jakarta');
      const loadedQuietStart = user.quietHourStart || quietHourStart || notificationPrefs?.quietHoursStart || '22:00';
      const loadedQuietEnd = user.quietHourEnd || quietHourEnd || notificationPrefs?.quietHoursEnd || '07:00';
      const loadedWeekStart =
        user.weekStartDay === 'sunday' || user.weekStartDay === 'monday'
          ? user.weekStartDay
          : (weekStartDay || 'monday');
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
      setRestTimePerTask(loadedRest);
      setWorkingRhythm(loadedRhythm);
      setSchedulingStyle(loadedStyle);
      setSelectedAdaptiveMode(loadedAdaptiveMode);
      setSelectedTimezone(loadedTimezone);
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
        selectedAdaptiveMode: loadedAdaptiveMode,
        selectedWeekStart: loadedWeekStart,
        selectedTimezone: loadedTimezone,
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

  const executeSave = useCallback(
    async (showFeedbackToast = true): Promise<boolean> => {
      if (!isLoadedRef.current) return false;
      if (isSavingRef.current) return false;

      isSavingRef.current = true;
      setSaveStatus('saving');

      const snap = settingsStateRef.current;
      try {
        // 1. Sync any unpersisted category diffs if present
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

          for (const oldCat of prevCats) {
            if (!nextById.has(oldCat.id)) {
              await fetch(`/api/categories?id=${encodeURIComponent(oldCat.id)}`, {
                method: 'DELETE',
                credentials: 'include',
                headers: token ? { Authorization: `Bearer ${token}` } : {},
              }).catch((err) => console.warn('[SettingsScreen] Category delete sync warning:', err));
            }
          }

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
                  focusType: resolveCategoryFocusType(nextCat),
                  isDeepFocus: resolveCategoryIsDeepFocus(nextCat),
                  scheduleWindow: resolveCategoryScheduleWindow(nextCat),
                }),
              }).catch((err) => console.warn('[SettingsScreen] Category create sync warning:', err));
            } else if (
              prevCat.name !== nextCat.name ||
              prevCat.colorHex !== nextCat.colorHex ||
              resolveCategoryFocusType(prevCat) !== resolveCategoryFocusType(nextCat) ||
              resolveCategoryIsDeepFocus(prevCat) !== resolveCategoryIsDeepFocus(nextCat) ||
              resolveCategoryScheduleWindow(prevCat) !== resolveCategoryScheduleWindow(nextCat)
            ) {
              await fetch('/api/categories', {
                method: 'PATCH',
                credentials: 'include',
                headers,
                body: JSON.stringify({
                  id: nextCat.id,
                  previousName: prevCat.name,
                  name: nextCat.name,
                  colorHex: nextCat.colorHex,
                  focusType: resolveCategoryFocusType(nextCat),
                  isDeepFocus: resolveCategoryIsDeepFocus(nextCat),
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

        // 2. Enforce Anti-Burnout 480-minute cap on calculated daily work capacity
        const rawCapacity = calculateCapacityMinutes(snap.startWorkTime, snap.endWorkTime);
        const cappedCapacity = Math.min(MAX_ANTI_BURNOUT_MINUTES, Math.max(60, rawCapacity));

        // 3. Persist profile, rhythm, adaptive rescheduling mode, timezone, work/quiet hours, rest break, and notification preferences
        const saved = await updateSettings(
          {
            name: snap.name,
            roleArchetype: snap.roleArchetype,
            occupancy: snap.roleArchetype,
            workingRhythm: snap.workingRhythm,
            schedulingStyle: snap.schedulingStyle,
            adaptiveRescheduleMode: snap.selectedAdaptiveMode,
            timezone: snap.selectedTimezone,
            startWorkTime: snap.startWorkTime,
            endWorkTime: snap.endWorkTime,
            dailyCapacityMinutes: cappedCapacity,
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
          { silent: true }
        );

        if (!saved) {
          setSaveStatus('error');
          if (showFeedbackToast) {
            showToast(
              snap.selectedLanguage === 'id'
                ? 'Perubahan belum tersimpan. Silakan coba simpan lagi.'
                : 'Changes could not be saved yet. Please try again.',
              'warning'
            );
          }
          return false;
        }

        const cachedUser = authClient.getUser();
        if (cachedUser) {
          authClient.updateStoredUser({
            ...cachedUser,
            categories: clonedNextCats,
            timezone: snap.selectedTimezone,
            adaptiveRescheduleMode: snap.selectedAdaptiveMode,
          } as typeof cachedUser);
        }

        setThemeMode(snap.selectedThemeMode);
        setThemePreset(snap.selectedThemePreset);
        setLanguage(snap.selectedLanguage);

        lastSavedSnapshotRef.current = JSON.stringify({
          name: snap.name,
          roleArchetype: snap.roleArchetype,
          startWorkTime: snap.startWorkTime,
          endWorkTime: snap.endWorkTime,
          restTimePerTask: snap.restTimePerTask,
          workingRhythm: snap.workingRhythm,
          schedulingStyle: snap.schedulingStyle,
          selectedAdaptiveMode: snap.selectedAdaptiveMode,
          selectedWeekStart: snap.selectedWeekStart,
          selectedTimezone: snap.selectedTimezone,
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
        if (showFeedbackToast) {
          showToast(
            snap.selectedLanguage === 'id'
              ? 'Perubahan pengaturan berhasil disimpan dengan tenang.'
              : 'Workspace settings saved calmly.',
            'success'
          );
        }
        setTimeout(() => {
          setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 2500);
        return true;
      } catch {
        setSaveStatus('error');
        return false;
      } finally {
        isSavingRef.current = false;
      }
    },
    [
      updateSettings,
      setCategories,
      setThemeMode,
      setThemePreset,
      setLanguage,
      showToast,
      normalizeCategoriesForSnapshot,
      user?.id,
      user?.provider,
    ]
  );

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
      setSelectedAdaptiveMode(
        prev.selectedAdaptiveMode === 'auto_shift_non_top3' ? 'auto_shift_non_top3' : 'ask_confirmation'
      );
      setSelectedWeekStart(prev.selectedWeekStart ?? 'monday');
      setSelectedTimezone(normalizeTimezone(prev.selectedTimezone, 'Asia/Jakarta'));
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

  // Warn user via in-app ContextPreservationDialog if leaving Settings route with unsaved changes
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

  // Direct selection handlers stage form changes locally until user clicks Save Changes
  const handleSelectWeekStart = (day: WeekStartDay) => {
    setSelectedWeekStart(day);
    settingsStateRef.current.selectedWeekStart = day;
  };

  const handleSelectRhythm = (rhythmId: string) => {
    setWorkingRhythm(rhythmId);
    settingsStateRef.current.workingRhythm = rhythmId;
  };

  const handleSelectAdaptiveMode = (mode: AdaptiveRescheduleMode) => {
    setSelectedAdaptiveMode(mode);
    settingsStateRef.current.selectedAdaptiveMode = mode;
  };

  // Apply missing preset categories for the selected Role Archetype (non-destructive merge)
  const handleApplyRoleCategoryPresets = async (roleId: string) => {
    const templatesMap = language === 'id' ? kOccupancyCategoryTemplatesId : kOccupancyCategoryTemplates;
    const presets = templatesMap[roleId] || templatesMap.General || [];
    const existingNames = new Set(draftCategories.map((c) => c.name.trim().toLowerCase()));
    const missing = presets.filter((p) => !existingNames.has(p.name.trim().toLowerCase()));

    if (missing.length === 0) {
      showToast(
        language === 'id'
          ? 'Seluruh kategori bawaan untuk peran ini sudah tersedia.'
          : 'All default categories for this role are already present.',
        'info'
      );
      return;
    }

    const isGuest = user?.provider === 'guest' || Boolean(user?.id?.startsWith('usr_guest_'));
    const createdCats: WorkspaceCategory[] = [];

    for (const preset of missing) {
      let persistedId = `${preset.id}-${Date.now()}`;
      if (!isGuest) {
        try {
          const token = authClient.getToken();
          const res = await fetch('/api/categories', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              name: preset.name,
              colorToken: preset.colorHex,
              colorHex: preset.colorHex,
              focusType: resolveCategoryFocusType(preset),
              isDeepFocus: resolveCategoryIsDeepFocus(preset),
              scheduleWindow: resolveCategoryScheduleWindow(preset),
              isDefault: true,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.id) persistedId = data.id;
          }
        } catch (err) {
          console.warn('[SettingsScreen] Role preset category sync warning:', err);
        }
      }
      createdCats.push({
        ...preset,
        id: persistedId,
        isDeepFocus: resolveCategoryIsDeepFocus(preset),
        scheduleWindow: resolveCategoryScheduleWindow(preset),
      });
    }

    const merged = [...draftCategories, ...createdCats];
    commitInstantCategoriesSync(merged);
    showToast(
      language === 'id'
        ? `${createdCats.length} kategori preset peran ditambahkan.`
        : `Added ${createdCats.length} role preset categories.`,
      'success'
    );
  };

  // Instant Action: Add Category immediately with direct persistence and calm toast feedback
  const handleAddCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed || isAddingCat) return;

    if (draftCategories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      showToast(
        language === 'id' ? 'Kategori dengan nama tersebut sudah ada.' : 'A category with that name already exists.',
        'warning'
      );
      return;
    }

    setIsAddingCat(true);
    try {
      let createdId = `cat-${Date.now()}`;
      const isGuest = user?.provider === 'guest' || Boolean(user?.id?.startsWith('usr_guest_'));

      if (!isGuest) {
        const token = authClient.getToken();
        const res = await fetch('/api/categories', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            name: trimmed,
            colorToken: newCatColor,
            colorHex: newCatColor,
            focusType: newCatFocusType,
            isDeepFocus: newCatIsDeepFocus,
            scheduleWindow: newCatScheduleWindow,
            isDefault: false,
          }),
        }).catch(() => null);

        if (res?.ok) {
          const data = await res.json().catch(() => null);
          if (data?.id) createdId = data.id;
        }
      }

      const newCat: WorkspaceCategory = {
        id: createdId,
        name: trimmed,
        colorHex: newCatColor,
        focusType: newCatFocusType,
        isDeepFocus: newCatIsDeepFocus,
        scheduleWindow: newCatScheduleWindow,
        isDefault: false,
      };

      const nextList = [...draftCategories, newCat];
      commitInstantCategoriesSync(nextList);

      setNewCatName('');
      setNewCatFocusType('Medium');
      setNewCatIsDeepFocus(false);
      setNewCatScheduleWindow('active_hours');

      showToast(
        language === 'id'
          ? `Kategori "${trimmed}" berhasil ditambahkan.`
          : `Category "${trimmed}" added.`,
        'success'
      );
    } finally {
      setIsAddingCat(false);
    }
  };

  // Instant Action: Toggle Category Inside Active vs Outside Active mode
  const handleToggleCategoryWindow = async (cat: WorkspaceCategory) => {
    const currentWindow = resolveCategoryScheduleWindow(cat);
    const nextWindow: CategoryScheduleWindow =
      currentWindow === 'active_hours' ? 'outside_active_hours' : 'active_hours';

    const nextList = draftCategories.map((item) =>
      item.id === cat.id ? { ...item, scheduleWindow: nextWindow } : item
    );
    commitInstantCategoriesSync(nextList);

    const isGuest = user?.provider === 'guest' || Boolean(user?.id?.startsWith('usr_guest_'));
    if (!isGuest) {
      const token = authClient.getToken();
      fetch('/api/categories', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          id: cat.id,
          name: cat.name,
          colorHex: cat.colorHex,
          focusType: resolveCategoryFocusType(cat),
          isDeepFocus: resolveCategoryIsDeepFocus(cat),
          isDefault: Boolean(cat.isDefault),
          scheduleWindow: nextWindow,
        }),
      }).catch((err) => console.warn('[SettingsScreen] Category mode toggle sync warning:', err));
    }

    const modeLabel =
      nextWindow === 'outside_active_hours'
        ? language === 'id'
          ? 'Di Luar Jam Aktif'
          : 'Outside Active'
        : language === 'id'
        ? 'Di Dalam Jam Aktif'
        : 'Inside Active';

    showToast(
      language === 'id'
        ? `Mode "${cat.name}" diubah ke ${modeLabel}.`
        : `"${cat.name}" switched to ${modeLabel}.`,
      'info'
    );
  };

  // Instant Action: Edit existing category (name, color, Deep Focus, intensity, mode)
  const handleUpdateCategory = async (updated: WorkspaceCategory, previousName: string) => {
    const duplicate = draftCategories.some(
      (c) => c.id !== updated.id && c.name.trim().toLowerCase() === updated.name.trim().toLowerCase()
    );
    if (duplicate) {
      showToast(
        language === 'id' ? 'Kategori dengan nama tersebut sudah ada.' : 'A category with that name already exists.',
        'warning'
      );
      return;
    }

    const nextList = draftCategories.map((item) => (item.id === updated.id ? { ...updated } : item));
    commitInstantCategoriesSync(nextList);

    const isGuest = user?.provider === 'guest' || Boolean(user?.id?.startsWith('usr_guest_'));
    if (!isGuest) {
      const token = authClient.getToken();
      fetch('/api/categories', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          id: updated.id,
          previousName,
          name: updated.name,
          colorHex: updated.colorHex,
          focusType: resolveCategoryFocusType(updated),
          isDeepFocus: resolveCategoryIsDeepFocus(updated),
          isDefault: Boolean(updated.isDefault),
          scheduleWindow: resolveCategoryScheduleWindow(updated),
        }),
      }).catch((err) => console.warn('[SettingsScreen] Category edit sync warning:', err));
    }

    showToast(
      language === 'id'
        ? `Kategori "${updated.name}" berhasil diperbarui.`
        : `Category "${updated.name}" updated.`,
      'success'
    );
  };

  // Instant Action: Delete category (enforcing min 1 category)
  const handleDeleteCategory = async (id: string) => {
    if (draftCategories.length <= 1) {
      showToast(
        language === 'id' ? 'Minimal 1 kategori harus tetap ada.' : 'At least 1 category must remain.',
        'warning'
      );
      return;
    }

    const target = draftCategories.find((c) => c.id === id);
    const nextList = draftCategories.filter((c) => c.id !== id);
    commitInstantCategoriesSync(nextList);

    const isGuest = user?.provider === 'guest' || Boolean(user?.id?.startsWith('usr_guest_'));
    if (!isGuest) {
      const token = authClient.getToken();
      fetch(`/api/categories?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }).catch((err) => console.warn('[SettingsScreen] Category delete sync warning:', err));
    }

    showToast(
      language === 'id'
        ? `Kategori "${target?.name || ''}" telah dihapus.`
        : `Category "${target?.name || ''}" removed.`,
      'info'
    );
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
      descEn:
        'Deep work first: high-focus tasks are grouped early in your peak hours, with full freedom to set rest breaks per task.',
      descId:
        'Fokus utama di awal: tugas penting dikelompokkan pada awal jam puncak. Anda bebas mengatur jeda istirahat per tugas sesuai kebutuhan.',
    },
    {
      id: 'Flexible',
      titleEn: 'Flexible',
      titleId: 'Fleksibel',
      descEn:
        'Spaced pacing: balances heavy and light tasks across the day with full control over your rest breaks.',
      descId:
        'Ritme mengalir: tugas berat dan ringan diselingi secara seimbang sepanjang hari dengan kendali penuh atas durasi jeda istirahat Anda.',
    },
  ];

  const categoryColorPresets = [
    { nameEn: 'Red', nameId: 'Merah', shades: ['#991B1B', '#DC2626', '#FECACA'] },
    { nameEn: 'Orange', nameId: 'Jingga', shades: ['#9A3412', '#EA580C', '#FED7AA'] },
    { nameEn: 'Amber', nameId: 'Ambar', shades: ['#92400E', '#D97706', '#FDE68A'] },
    { nameEn: 'Yellow', nameId: 'Kuning', shades: ['#854D0E', '#CA8A04', '#FEF08A'] },
    { nameEn: 'Lime', nameId: 'Limau', shades: ['#3F6212', '#65A30D', '#D9F99D'] },
    { nameEn: 'Green', nameId: 'Hijau', shades: ['#166534', '#16A34A', '#BBF7D0'] },
    { nameEn: 'Emerald', nameId: 'Zamrud', shades: ['#065F46', '#059669', '#A7F3D0'] },
    { nameEn: 'Teal', nameId: 'Toska', shades: ['#115E59', '#0D9488', '#99F6E4'] },
    { nameEn: 'Cyan', nameId: 'Sian', shades: ['#155E75', '#0891B2', '#A5F3FC'] },
    { nameEn: 'Sky', nameId: 'Langit', shades: ['#075985', '#0284C7', '#BAE6FD'] },
    { nameEn: 'Blue', nameId: 'Biru', shades: ['#1E40AF', '#2563EB', '#BFDBFE'] },
    { nameEn: 'Indigo', nameId: 'Nila', shades: ['#3730A3', '#4F46E5', '#C7D2FE'] },
    { nameEn: 'Violet', nameId: 'Violet', shades: ['#5B21B6', '#7C3AED', '#DDD6FE'] },
    { nameEn: 'Purple', nameId: 'Ungu', shades: ['#6B21A8', '#9333EA', '#E9D5FF'] },
    { nameEn: 'Fuchsia', nameId: 'Fuksia', shades: ['#86198F', '#C026D3', '#F5D0FE'] },
    { nameEn: 'Pink', nameId: 'Merah Muda', shades: ['#9D174D', '#DB2777', '#FBCFE8'] },
    { nameEn: 'Rose', nameId: 'Mawar', shades: ['#9F1239', '#E11D48', '#FECDD3'] },
    { nameEn: 'Terracotta', nameId: 'Terakota', shades: ['#78350F', '#B45309', '#FED7AA'] },
    { nameEn: 'Slate', nameId: 'Abu-abu Slate', shades: ['#1E293B', '#475569', '#CBD5E1'] },
  ].flatMap(({ nameEn, nameId, shades }) => [
    { hex: shades[0], nameEn: `Dark ${nameEn}`, nameId: `${nameId} Gelap` },
    { hex: shades[1], nameEn: `${nameEn} (Default)`, nameId: `${nameId} (Standar)` },
    { hex: shades[2], nameEn: `Light ${nameEn}`, nameId: `${nameId} Terang` },
  ]);

  return (
    <div className="space-y-6 pb-28 md:pb-16 animate-fade-in max-w-6xl mx-auto w-full font-sans">
      {/* Static Workspace Settings Header Bar (scrolls naturally with page) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            {language === 'id' ? 'Pengaturan Ruang Kerja' : 'Workspace Settings'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {language === 'id'
              ? 'Kelola identitas peran, ritme fokus sehat, kategori, tampilan, notifikasi, dan privasi akun.'
              : 'Manage your work role, healthy focus rhythm, categories, appearance, notifications, and account privacy.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {saveStatus === 'saving' && (
            <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold animate-fade-in">
              {language === 'id' ? 'Menyimpan...' : 'Saving...'}
            </span>
          )}
          {saveStatus === 'saved' && !hasUnsavedChanges && (
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-[#0D9488] animate-fade-in">
              {language === 'id' ? 'Tersimpan' : 'Saved'}
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[#D97706] animate-fade-in">
              {language === 'id' ? 'Belum tersimpan. Coba lagi.' : 'Could not save yet. Try again.'}
            </span>
          )}
          {hasUnsavedChanges && saveStatus !== 'saving' && (
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[#D97706] animate-fade-in">
              {language === 'id' ? 'Perubahan belum disimpan' : 'Unsaved changes'}
            </span>
          )}
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleDiscardChanges}
              disabled={saveStatus === 'saving'}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
            >
              {language === 'id' ? 'Batalkan' : 'Discard'}
            </button>
          )}
          <button
            type="button"
            onClick={() => executeSave(true)}
            disabled={saveStatus === 'saving' || !hasUnsavedChanges}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              hasUnsavedChanges
                ? 'bg-[#2563EB] hover:bg-blue-700 text-white shadow-xs cursor-pointer'
                : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none'
            }`}
          >
            {language === 'id' ? 'Simpan Perubahan' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Sub-nav Navigation: Horizontal scrollable pills on Mobile (< md), vertical sidebar on Desktop (>= md) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 min-w-0">
        <nav
          aria-label={language === 'id' ? 'Navigasi Pengaturan' : 'Settings Navigation'}
          className="md:col-span-1 min-w-0 flex flex-row md:flex-col gap-1.5 overflow-x-auto no-scrollbar scrollbar-none pb-2 md:pb-0 touch-pan-x"
        >
          <button
            type="button"
            onClick={() => handleSectionSelect('profile')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left cursor-pointer ${
              activeSection === 'profile'
                ? 'bg-blue-50 text-[#2563EB] border border-blue-200 shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Profil & Peran' : 'Profile & Role'}
          </button>

          <button
            type="button"
            onClick={() => handleSectionSelect('rhythm')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left cursor-pointer ${
              activeSection === 'rhythm'
                ? 'bg-blue-50 text-[#2563EB] border border-blue-200 shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Ritme & Kapasitas' : 'Rhythm & Capacity'}
          </button>

          <button
            type="button"
            onClick={() => handleSectionSelect('categories')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left cursor-pointer ${
              activeSection === 'categories'
                ? 'bg-blue-50 text-[#2563EB] border border-blue-200 shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Kategori' : 'Categories'}
          </button>

          <button
            type="button"
            onClick={() => handleSectionSelect('notifications')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left cursor-pointer ${
              activeSection === 'notifications'
                ? 'bg-blue-50 text-[#2563EB] border border-blue-200 shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Notifikasi' : 'Notifications'}
          </button>

          <button
            type="button"
            onClick={() => handleSectionSelect('appearance')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left cursor-pointer ${
              activeSection === 'appearance'
                ? 'bg-blue-50 text-[#2563EB] border border-blue-200 shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Preferensi Pengguna' : 'User Preferences'}
          </button>

          <button
            type="button"
            onClick={() => handleSectionSelect('data')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left cursor-pointer ${
              activeSection === 'data'
                ? 'bg-blue-50 text-[#2563EB] border border-blue-200 shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
            }`}
          >
            {language === 'id' ? 'Data & Privasi' : 'Data & Privacy'}
          </button>

          <button type="button" onClick={() => handleSectionSelect('account')} className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 md:w-full text-left cursor-pointer ${activeSection === 'account' ? 'bg-blue-50 text-[#2563EB] border border-blue-200 shadow-2xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'}`}>
            {language === 'id' ? 'Akun' : 'Account'}
          </button>
        </nav>

        {/* Right Content Panel */}
        <div className="md:col-span-3 min-w-0 space-y-6">
          {/* ---------------- SECTION 1: PROFILE & ROLE ---------------- */}
          {activeSection === 'profile' && (
            <ProfileRoleSection
              language={language}
              name={name}
              setName={setName}
              email={email}
              provider={user?.provider}
              roleArchetype={roleArchetype}
              setRoleArchetype={setRoleArchetype}
              roleFieldLabel={language === 'id' ? 'Profesi / Peran' : 'Occupation / Role'}
              onApplyRoleCategoryPresets={handleApplyRoleCategoryPresets}
            />
          )}

          {/* ---------------- SECTION 2: RHYTHM & CAPACITY ---------------- */}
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
              adaptiveRescheduleMode={selectedAdaptiveMode}
              onSelectAdaptiveRescheduleMode={handleSelectAdaptiveMode}
              rhythmOptions={rhythmOptions}
              schedulingStyleOptions={schedulingStyleOptions}
            />
          )}

          {/* ---------------- SECTION 3: CATEGORIES ---------------- */}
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
              newCatIsDeepFocus={newCatIsDeepFocus}
              setNewCatIsDeepFocus={setNewCatIsDeepFocus}
              newCatScheduleWindow={newCatScheduleWindow}
              setNewCatScheduleWindow={setNewCatScheduleWindow}
              isAddingCat={isAddingCat}
              categoryColorPresets={categoryColorPresets}
              onAddCategorySubmit={handleAddCategorySubmit}
              onToggleCategoryWindow={handleToggleCategoryWindow}
              onUpdateCategory={handleUpdateCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          )}

          {/* ---------------- SECTION 4: NOTIFICATIONS ---------------- */}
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
              pwaPermission={pwaPermission}
              testPushButtonLabel={
                language === 'id' ? 'Kirim Notifikasi Uji Coba' : 'Send Test Notification'
              }
              onRequestPushPermission={requestPwaPermission}
              onSendTestPush={triggerWebPushTest}
              onNotifyToast={showToast}
            />
          )}

          {/* ---------------- SECTION 5: DISPLAY PREFERENCES ---------------- */}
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
              selectedLanguage={selectedLanguage}
              onSelectLanguage={(lang) => {
                setSelectedLanguage(lang);
                settingsStateRef.current.selectedLanguage = lang;
                setLanguage(lang);
              }}
              selectedTimezone={selectedTimezone}
              onSelectTimezone={(tz) => {
                setSelectedTimezone(tz);
                settingsStateRef.current.selectedTimezone = tz;
              }}
              onAutoDetectTimezone={() => {
                const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
                if (detected) {
                  setSelectedTimezone(detected);
                  settingsStateRef.current.selectedTimezone = detected;
                  showToast(language === 'id' ? `Zona waktu terdeteksi: ${detected}. Klik Simpan Perubahan untuk menyimpan.` : `Detected timezone: ${detected}. Click Save Changes to persist.`, 'info');
                }
              }}
              selectedWeekStart={selectedWeekStart}
              onSelectWeekStart={handleSelectWeekStart}
            />
          )}

          {activeSection === 'data' && (
            <DataPrivacySection language={language} tasks={tasks} user={user} timezone={selectedTimezone} onNotifyToast={showToast} />
          )}

          {activeSection === 'account' && (
            <AccountSection
              language={language}
              user={user}
              isSyncingGoogle={isSyncingGoogle}
              onConnectGoogle={handleSyncGoogle}
              onLogout={logout}
            />
          )}
        </div>
      </div>

      {/* Sticky Bottom Unsaved Changes Bar (appears only when form state is dirty) */}
      {hasUnsavedChanges && (
        <div
          role="region"
          aria-label={language === 'id' ? 'Bilah perubahan belum disimpan' : 'Unsaved changes bar'}
          className="sticky bottom-20 md:bottom-4 z-30 mx-auto max-w-3xl bg-white/95 backdrop-blur-md border border-amber-300 shadow-lg rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97706] shrink-0" aria-hidden="true" />
            <div className="text-xs font-semibold text-slate-800 truncate">
              {language === 'id'
                ? 'Ada perubahan pengaturan yang belum disimpan.'
                : 'You have unsaved workspace setting changes.'}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDiscardChanges}
              disabled={saveStatus === 'saving'}
              className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
            >
              {language === 'id' ? 'Batalkan' : 'Discard'}
            </button>
            <button
              type="button"
              onClick={() => executeSave(true)}
              disabled={saveStatus === 'saving'}
              className="px-4 py-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-all disabled:opacity-60 cursor-pointer"
            >
              {saveStatus === 'saving'
                ? language === 'id'
                  ? 'Menyimpan...'
                  : 'Saving...'
                : language === 'id'
                ? 'Simpan Perubahan'
                : 'Save Changes'}
            </button>
          </div>
        </div>
      )}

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
