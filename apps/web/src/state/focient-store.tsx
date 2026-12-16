'use client';

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { authClient, UserSession, PendingRegistration } from '../lib/auth-client';
import { supabase } from '../lib/supabase';
import {
  calculateCapacityMinutes,
  formatCurrentDate,
  formatDateToLocalISO,
  getDayOfWeekIndex,
  getDayOfWeekName,
  getWeekDayDate,
  getWeekDayKeys,
  getWeekRangeBadge,
  healLegacyRecurringTaskState,
  isTaskCompletedOnDate,
  WeekStartDay,
  isTaskOnDate,
  isTimeOverlappingQuietHours,
  isValidTime24,
  normalizeTime24Input,
  normalizeToISODate,
  parseDateString,
  parseRecurrenceDateMarkers,
  parseTime24ToMinutes,
  projectTaskForDate,
  serializeRecurrenceDateMarkers,
} from '../lib/date-utils';
import { calculateDailyCapacityMetrics } from '../lib/capacity-calculator';
import {
  detachRecurringOccurrenceForCompletion,
  forkRecurringTaskOnEdit,
  materializeLegacyCompletedOccurrences,
  type RecurringEditScope,
} from '../lib/recurring-task-lifecycle';
export type { RecurringEditScope };
import {
  AutoScheduleProposalItem,
  findOptimalScheduleSlot,
  suggestOptimalSlotForTask,
} from '../lib/energy-scheduler';
import { enforceTop3QuotaForDate } from '../lib/top3-priority';
import {
  registerPwaServiceWorker,
  isNotificationSupported,
  getNotificationPermission,
  requestNotificationPermission,
  showPwaNotification,
  showActiveFocusNotification,
  clearActiveFocusNotification,
  subscribeToWebPush,
  syncPushSubscriptionIfGranted,
  fetchPushDiagnosticStatus,
  triggerServerWebPush,
  buildTaskReminderCopy,
  buildTaskLeadReminderCopy,
  buildTop3DailyReminderCopy,
  buildDailyQuietTimeSummaryCopy,
  buildWorkloadAlertCopy,
  buildScheduleRecommendationCopy,
  buildWorkloadWarningCopy,
  buildDailySummaryCopy,
  buildRestBufferCopy,
  buildUrgentTaskReminderCopy,
  buildTaskAddedCopy,
  buildTaskCompletedCopy,
} from '../lib/pwa-notifications';
import { normalizeTimezone } from '@focient/contracts';
import { FoCientI18nProvider } from '../components/i18n/I18nContext';
export * from './focient-types';
export * from './focient-defaults';
export { resolveDocumentTitle } from './focient-title';
import type {
  ActiveNavTab,
  AdaptiveRescheduleMode,
  AppNotification,
  AuthView,
  BacklogTaskItem,
  CategoryBudgetItem,
  CategoryScheduleWindow,
  DailyWorkloadItem,
  DevicePreviewMode,
  DraftContextState,
  EnergyLevel,
  FocusType,
  FocientContextType,
  Language,
  MobileTask,
  NotificationCategory,
  RebalanceTaskProposal,
  ScreenInspectorView,
  SettingsUpdatePayload,
  TaskPriority,
  TaskStatus,
  WorkspaceCategory,
} from './focient-types';
import {
  kOccupanciesList,
  kOccupancyCategoryTemplates,
  kOccupancyCategoryTemplatesId,
  kSampleBacklog,
  kSampleTasks,
  resolveCategoryFocusType,
  resolveCategoryFocusTypeByName,
  resolveCategoryIsDeepFocus,
  resolveCategoryScheduleWindow,
} from './focient-defaults';
import { resolveDocumentTitle } from './focient-title';

interface RawCategoryPayload {
  id: string;
  name: string;
  colorToken?: string;
  colorHex?: string;
  focusType?: FocusType;
  isDeepFocus?: boolean;
  scheduleWindow?: CategoryScheduleWindow;
  isDefault?: boolean;
}

interface RawTaskPayload {
  id: string;
  title: string;
  notes?: string | null;
  durationMinutes?: number;
  priority?: string;
  energyLevel?: string;
  status?: string;
  categoryName?: string;
  categoryColor?: string;
  focusType?: FocusType;
  restMinutes?: number;
  needRestAfter?: boolean;
  dateDisplay?: string;
  startHourDisplay?: string;
  isBacklog?: boolean;
  isRecurring?: boolean;
  recurrencePattern?: string | null;
  recurrenceDays?: string | number[] | null;
  recurrenceExcludedDates?: string | string[] | null;
  plannedDateDisplay?: string | null;
  plannedStartHourDisplay?: string | null;
  plannedDurationMinutes?: number | null;
  startedAt?: string | null;
  completedAt?: string | null;
  actualDurationMinutes?: number | null;
  rescheduleCount?: number | null;
  lastRescheduledAt?: string | null;
  linkedGroupId?: string | null;
  linkedGroupTitle?: string | null;
  dependsOnTaskId?: string | null;
  linkedOrder?: number | null;
}

type UserWithExtras = UserSession & {
  categories?: RawCategoryPayload[];
  energyRhythm?: string;
};

function mapRawCategories(list: RawCategoryPayload[]): WorkspaceCategory[] {
  return list.map((c) => ({
    id: c.id,
    name: c.name,
    colorHex: c.colorToken || c.colorHex || '#0284C7',
    focusType: resolveCategoryFocusType(c),
    isDeepFocus: resolveCategoryIsDeepFocus(c),
    scheduleWindow: resolveCategoryScheduleWindow(c),
    isDefault: Boolean(c.isDefault),
  }));
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  return fallback;
}

export function isGuestUser(u?: { id?: string; provider?: string } | null): boolean {
  return Boolean(
    u && (u.provider === 'guest' || (typeof u.id === 'string' && u.id.startsWith('usr_guest_')))
  );
}

const FocientContext = createContext<FocientContextType | null>(null);

export function FocientProvider({ children }: { children: React.ReactNode }) {
  // Auth state
  const [user, setUser] = useState<UserSession | null>(() => {
    if (typeof window !== 'undefined') {
      return authClient.getUser();
    }
    return null;
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return authClient.isAuthenticated();
    }
    return false;
  });
  const [isOtpPending, setIsOtpPending] = useState<boolean>(false);
  const [pendingRegistration, setPendingRegistration] = useState<PendingRegistration | null>(() => {
    if (typeof window !== 'undefined') {
      return authClient.getPendingRegistration();
    }
    return null;
  });
  const [otpEmail, setOtpEmail] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const pending = authClient.getPendingRegistration();
      if (pending?.email) return pending.email;
      const urlParams = new URLSearchParams(window.location.search);
      const emailParam = urlParams.get('email');
      if (emailParam) return emailParam;
    }
    return '';
  });
  const [otpPurpose, setOtpPurpose] = useState<'register' | 'forgotPassword'>('register');
  const [isResetPasswordPending, setIsResetPasswordPending] = useState<boolean>(false);
  const [authView, setAuthView] = useState<AuthView>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname.toLowerCase();
      if (path.startsWith('/login') || path.startsWith('/auth/login')) return 'login';
      if (path.startsWith('/register') || path.startsWith('/auth/register')) return 'register';
      if (path.startsWith('/forgot-password') || path.startsWith('/auth/forgot-password')) return 'forgotPassword';
      if (path.startsWith('/reset-password') || path.startsWith('/auth/reset-password')) return 'resetPassword';
      if (path.startsWith('/verify-otp') || path.startsWith('/auth/verify-otp') || path.startsWith('/auth/otp')) return 'otp';
      if (path.startsWith('/onboarding')) return 'onboarding';
      if (path.startsWith('/dashboard') || path.startsWith('/plan') || path.startsWith('/tasks') || path.startsWith('/insights') || path.startsWith('/settings') || path.startsWith('/rescheduling')) {
        return 'dashboard';
      }
    }
    return 'landing';
  });

  // Google OAuth state (Native GIS & Standard OAuth 2.0 Popup)
  const [isGoogleAuthModalOpen, setIsGoogleAuthModalOpen] = useState<boolean>(false);
  const [googleAuthMode, setGoogleAuthMode] = useState<'login' | 'register'>('login');

  const startGoogleOAuth = useCallback((mode: 'login' | 'register' = 'login') => {
    if (typeof window === 'undefined') return;
    setGoogleAuthMode(mode);

    // Standard centered Google OAuth 2.0 popup window dimensions
    const width = 500;
    const height = 620;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

    const popupUrl = `/api/auth/google?mode=${mode}`;
    const popup = window.open(
      popupUrl,
      'GoogleOAuthPopup',
      `width=${width},height=${height},left=${left},top=${top},status=no,resizable=yes,scrollbars=yes`
    );

    if (popup) {
      popup.focus();
    }
  }, []);

  const openGoogleAuthModal = useCallback((mode: 'login' | 'register' = 'login') => {
    // Deprecated in-app modal redirecting directly to official Google OAuth popup flow
    startGoogleOAuth(mode);
  }, [startGoogleOAuth]);

  const closeGoogleAuthModal = useCallback(() => {
    setIsGoogleAuthModalOpen(false);
  }, []);

  // Refs to guard against asynchronous /api/auth/me or auth-changed events resetting in-progress onboarding
  const onboardingStepRef = useRef<number>(1);
  const activeUserIdRef = useRef<string | null>(null);
  const [notificationPrefs, setNotificationPrefs] = useState({
    focusReminders: true,
    capacityAlerts: true,
    rippleSuggestions: true,
    dailySummary: true,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
  });

  // Restore authenticated session from localStorage and verify with /api/auth/me on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedUser = authClient.getUser();
    const token = authClient.getToken();

    if (token) {
      if (savedUser) {
        activeUserIdRef.current = savedUser.id;
        setUser(savedUser);
        setIsAuthenticated(true);
        if (savedUser.isOnboardingCompleted) {
          setOnboardingStep(5);
          if (savedUser.name) setOnboardingUsername(savedUser.name);
          if (savedUser.workHourStart || savedUser.startWorkTime) {
            setStartHour(savedUser.workHourStart || savedUser.startWorkTime || '');
          }
          if (savedUser.workHourEnd || savedUser.endWorkTime) {
            setEndHour(savedUser.workHourEnd || savedUser.endWorkTime || '17:00');
          }
          if (savedUser.workingRhythm) setSelectedRhythm(savedUser.workingRhythm);
          if (savedUser.schedulingStyle) setSelectedStyle(savedUser.schedulingStyle);
          if (savedUser.occupancy || savedUser.roleArchetype) {
            setSelectedOccupancy(savedUser.occupancy || savedUser.roleArchetype || null);
          }
          if (savedUser.restTimePerTask !== undefined) {
            setRestMinutesPerTask(savedUser.restTimePerTask);
          }
          if (savedUser.quietHourStart) setQuietHourStart(savedUser.quietHourStart);
          if (savedUser.quietHourEnd) setQuietHourEnd(savedUser.quietHourEnd);
          if (savedUser.quietHourEnabled !== undefined) setQuietHourEnabled(savedUser.quietHourEnabled);
          const savedWithExtras = savedUser as UserWithExtras;
          if (Array.isArray(savedWithExtras.categories) && savedWithExtras.categories.length > 0) {
            setCategories(mapRawCategories(savedWithExtras.categories));
          }
          try {
            const userTasks = window.localStorage.getItem(`focient_web_tasks_${savedUser.id}`);
            if (userTasks) {
              const parsed = JSON.parse(userTasks);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setTasks(parsed);
              }
            }
          } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
        } else if (onboardingStepRef.current <= 1) {
          setOnboardingStep(1);
          setSelectedOccupancy(null);
          setCategories([]);
          setSelectedRhythm(null);
          setSelectedStyle(null);
          setStartHour('');
          setEndHour('');
          setQuietHourStart('');
          setQuietHourEnd('');
          setQuietHourEnabled(false);
          setTasks([]);
          setBacklogTasks([]);
        }
      }

      // Guest / Demo sessions are strictly isolated client sandboxes: never call /api/auth/me
      // so a stale HttpOnly cookie from a previous Google/email login can never overwrite Demo mode.
      if (isGuestUser(savedUser)) {
        return;
      }

      // Verify token integrity and synchronize real profile with PostgreSQL backend
      fetch('/api/auth/me', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => {
          if (isGuestUser(authClient.getUser())) return null;
          if (res.status === 401) {
            // Grace period: If token was established recently (<2 minutes), avoid wiping it during transient serverless cold starts
            const createdAtStr = typeof window !== 'undefined' ? localStorage.getItem('focient_session_created_at') : null;
            const createdAt = createdAtStr ? parseInt(createdAtStr, 10) : 0;
            const ageMs = Date.now() - createdAt;
            if (token === 'focient_token_google' || (createdAt && ageMs < 120000)) {
              console.warn('Preserving fresh session during auth verification grace period.');
              return null;
            }

            authClient.clearSession();
            activeUserIdRef.current = null;
            setUser(null);
            setIsAuthenticated(false);
            setOnboardingStep(0);
            return null;
          }
          if (!res.ok) {
            throw new Error(`Auth verification failed (${res.status})`);
          }
          return res.json();
        })
        .then((data) => {
          // Guard against an in-flight /api/auth/me response overwriting a newly entered Demo session
          if (isGuestUser(authClient.getUser())) return;
          if (data?.success && data?.user) {
            const latestSaved = authClient.getUser() || savedUser;
            const preservedAvatar = data.user.avatarUrl || latestSaved?.avatarUrl || '';
            const preservedProvider = data.user.provider || latestSaved?.provider || 'credentials';
            const mergedUser: UserSession = {
              ...data.user,
              avatarUrl: preservedAvatar,
              provider: preservedProvider,
            };
            activeUserIdRef.current = mergedUser.id;
            authClient.updateStoredUser(mergedUser);
            setUser(mergedUser);
            setIsAuthenticated(true);
            if (data.user.isOnboardingCompleted) {
              if (data.user.name) {
                setOnboardingUsername(data.user.name);
              }
              setOnboardingStep(5);
              if (data.user.workHourStart || data.user.startWorkTime) {
                setStartHour(data.user.workHourStart || data.user.startWorkTime);
              }
              if (data.user.workHourEnd || data.user.endWorkTime) {
                setEndHour(data.user.workHourEnd || data.user.endWorkTime);
              }
              if (data.user.workingRhythm) setSelectedRhythm(data.user.workingRhythm);
              if (data.user.schedulingStyle) setSelectedStyle(data.user.schedulingStyle);
              if (data.user.occupancy || data.user.roleArchetype) {
                setSelectedOccupancy(data.user.occupancy || data.user.roleArchetype);
              }
              if (data.user.restTimePerTask !== undefined) {
                setRestMinutesPerTask(data.user.restTimePerTask);
              }
              if (data.user.quietHourStart) setQuietHourStart(data.user.quietHourStart);
              if (data.user.quietHourEnd) setQuietHourEnd(data.user.quietHourEnd);
              if (data.user.quietHourEnabled !== undefined) setQuietHourEnabled(data.user.quietHourEnabled);
              if (data.user.weekStartDay === 'sunday' || data.user.weekStartDay === 'monday') {
                setWeekStartDayState(data.user.weekStartDay);
              }
              if (Array.isArray(data.user.categories) && data.user.categories.length > 0) {
                setCategories(mapRawCategories(data.user.categories as RawCategoryPayload[]));
              }
            } else if (onboardingStepRef.current < 1) {
              // Only initialize to step 1 if user hasn't already begun onboarding steps
              setOnboardingStep(1);
            }
          } else if (data !== null) {
            authClient.clearSession();
            activeUserIdRef.current = null;
            setUser(null);
            setIsAuthenticated(false);
            setOnboardingStep(0);
          }
        })
        .catch(() => {
          // If server is temporarily unreachable, preserve validated cached user session
          if (!savedUser) {
            authClient.clearSession();
            activeUserIdRef.current = null;
            setUser(null);
            setIsAuthenticated(false);
            setOnboardingStep(0);
          }
        });
    } else {
      activeUserIdRef.current = null;
      setUser(null);
      setIsAuthenticated(false);
      setOnboardingStep(0);
    }

    const handleAuthChanged = () => {
      const u = authClient.getUser();
      const t = authClient.getToken();
      if (t && u) {
        const isDifferentUser = activeUserIdRef.current !== u.id;
        activeUserIdRef.current = u.id;
        setUser(u);
        setIsAuthenticated(true);
        if (u.isOnboardingCompleted) {
          setOnboardingStep(5);
        } else if (isDifferentUser || onboardingStepRef.current < 1) {
          // Preserve current onboarding step (e.g. Step 2, 3, 4) for the same active user
          setOnboardingStep(1);
        }
      } else {
        activeUserIdRef.current = null;
        setUser(null);
        setIsAuthenticated(false);
      }
    };
    window.addEventListener('focient:auth-changed', handleAuthChanged);
    window.addEventListener('storage', handleAuthChanged);

    return () => {
      window.removeEventListener('focient:auth-changed', handleAuthChanged);
      window.removeEventListener('storage', handleAuthChanged);
    };
  }, []);

  // Onboarding state (Clean starting state matching mobile app architecture)
  const [onboardingStep, setOnboardingStepState] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u) {
        if (u.isOnboardingCompleted === false && window.location.pathname.startsWith('/onboarding')) {
          return 1;
        }
        return 5;
      }
    }
    return 1;
  });

  const setOnboardingStep = useCallback((step: number) => {
    onboardingStepRef.current = step;
    setOnboardingStepState(step);
  }, []);

  useEffect(() => {
    onboardingStepRef.current = onboardingStep;
  }, [onboardingStep]);
  const [onboardingUsername, setOnboardingUsername] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.name) return u.name;
    }
    return '';
  });
  const [selectedOccupancy, setSelectedOccupancy] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.isOnboardingCompleted && (u?.occupancy || u?.roleArchetype)) {
        return u.occupancy || u.roleArchetype || null;
      }
    }
    return null;
  });
  const [categories, setCategories] = useState<WorkspaceCategory[]>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser() as UserWithExtras | null;
      if (u?.isOnboardingCompleted && Array.isArray(u.categories) && u.categories.length > 0) {
        return mapRawCategories(u.categories);
      }
    }
    return [];
  });
  const [selectedRhythm, setSelectedRhythm] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.isOnboardingCompleted && u?.workingRhythm) return u.workingRhythm;
    }
    return null;
  });
  const [selectedStyle, setSelectedStyle] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.isOnboardingCompleted && u?.schedulingStyle) return u.schedulingStyle;
    }
    return null;
  });
  const [userTimezone, setUserTimezone] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.timezone) return normalizeTimezone(u.timezone, 'Asia/Jakarta');
      try {
        const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        return normalizeTimezone(browserTz, 'Asia/Jakarta');
      } catch {
        return 'Asia/Jakarta';
      }
    }
    return 'Asia/Jakarta';
  });
  const [adaptiveRescheduleMode, setAdaptiveRescheduleMode] = useState<AdaptiveRescheduleMode>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.adaptiveRescheduleMode === 'auto_shift_non_top3') return 'auto_shift_non_top3';
    }
    return 'ask_confirmation';
  });
  const deepFocusCategoryNames = useMemo(
    () =>
      new Set(
        categories
          .filter((c) => resolveCategoryIsDeepFocus(c))
          .map((c) => c.name.trim().toLowerCase())
          .filter(Boolean)
      ),
    [categories]
  );
  const [startHour, setStartHour] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.isOnboardingCompleted && (u?.workHourStart || u?.startWorkTime)) {
        return u.workHourStart || u.startWorkTime || '';
      }
    }
    return '';
  });
  const [endHour, setEndHour] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.isOnboardingCompleted && (u?.workHourEnd || u?.endWorkTime)) {
        return u.workHourEnd || u.endWorkTime || '';
      }
    }
    return '';
  });
  const [focusHourStart, setFocusHourStart] = useState<string>('');
  const [focusHourEnd, setFocusHourEnd] = useState<string>('');
  const [quietHourStart, setQuietHourStart] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.quietHourStart && !(u.quietHourStart === '00:00' && u?.quietHourEnd === '00:00')) {
        return u.quietHourStart;
      }
    }
    return '22:00';
  });
  const [quietHourEnd, setQuietHourEnd] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.quietHourEnd && !(u?.quietHourStart === '00:00' && u.quietHourEnd === '00:00')) {
        return u.quietHourEnd;
      }
    }
    return '07:00';
  });
  const [quietHourEnabled, setQuietHourEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.quietHourEnabled !== undefined) return u.quietHourEnabled;
    }
    return true;
  });
  const [restMinutesPerTask, setRestMinutesPerTask] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const u = authClient.getUser();
      if (u?.restTimePerTask !== undefined) return u.restTimePerTask;
    }
    return 10;
  });

  // Tasks state (Initialized with real data from localStorage or empty)
  const [emptyStateMode, setEmptyStateMode] = useState<boolean>(false);
  const [tasks, setTasks] = useState<MobileTask[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const u = authClient.getUser();
        // New or onboarding users always start with 0 tasks
        if (u && u.isOnboardingCompleted === false) {
          return [];
        }
        if (u?.id) {
          const stored = window.localStorage.getItem(`focient_web_tasks_${u.id}`);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed)) {
              const healed = parsed.map((item: MobileTask) => healLegacyRecurringTaskState(item));
              return materializeLegacyCompletedOccurrences(healed).normalizedTasks;
            }
          }
        } else {
          const stored = window.localStorage.getItem('focient_web_tasks');
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed)) {
              const healed = parsed.map((item: MobileTask) => healLegacyRecurringTaskState(item));
              return materializeLegacyCompletedOccurrences(healed).normalizedTasks;
            }
          }
        }
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }
    return [];
  });
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<number>(() => new Date().getDate());
  const [selectedTaskForDetailState, setSelectedTaskForDetailState] = useState<MobileTask | null>(null);
  const [selectedTaskOccurrenceDate, setSelectedTaskOccurrenceDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const selectedTaskForDetail = selectedTaskForDetailState;
  const setSelectedTaskForDetail = useCallback(
    (
      taskOrUpdater: MobileTask | null | ((curr: MobileTask | null) => MobileTask | null),
      occurrenceDateISO?: string
    ) => {
      if (typeof taskOrUpdater === 'function') {
        setSelectedTaskForDetailState(taskOrUpdater);
        return;
      }
      setSelectedTaskForDetailState(taskOrUpdater);
      if (taskOrUpdater) {
        const now = new Date();
        const fallbackISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const candidateISO = occurrenceDateISO ? normalizeToISODate(occurrenceDateISO) : '';
        setSelectedTaskOccurrenceDate(
          /^\d{4}-\d{2}-\d{2}$/.test(candidateISO) ? candidateISO : fallbackISO
        );
      }
    },
    []
  );
  const [detailModalFocusActualDuration, setDetailModalFocusActualDuration] = useState<boolean>(false);

  const openTaskDetailForDurationEdit = useCallback((task: MobileTask) => {
    setSelectedTaskForDetail(task);
    setDetailModalFocusActualDuration(true);
  }, []);

  const clearDetailModalFocusActualDuration = useCallback(() => {
    setDetailModalFocusActualDuration(false);
  }, []);

  const [weekStartDay, setWeekStartDayState] = useState<WeekStartDay>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('focient_week_start_day');
        if (saved === 'sunday' || saved === 'monday') return saved;
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }
    return 'monday';
  });

  const setWeekStartDay = useCallback((day: WeekStartDay) => {
    setWeekStartDayState(day);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('focient_week_start_day', day);
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }
    setUser((prev) => {
      if (!prev) return prev;
      const updated: UserSession = {
        ...prev,
        weekStartDay: day,
      };
      authClient.updateStoredUser(updated);
      return updated;
    });
  }, []);

  // Planning state
  const [weeklyWorkloads, setWeeklyWorkloads] = useState<DailyWorkloadItem[]>(() => {
    let initialStart: WeekStartDay = 'monday';
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('focient_week_start_day');
        if (saved === 'sunday' || saved === 'monday') initialStart = saved;
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }
    let initialLang: Language = 'id';
    if (typeof window !== 'undefined') {
      try {
        const savedLang = window.localStorage.getItem('focient_language');
        if (savedLang === 'en' || savedLang === 'id') initialLang = savedLang;
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }
    const keys = getWeekDayKeys(initialStart, initialLang);
    return keys.map((key, i) => ({
      dayKey: key,
      fullDayName: getDayOfWeekName(i, initialLang, initialStart),
      percentage: 0,
    }));
  });

  const [categoryBudgets, setCategoryBudgets] = useState<CategoryBudgetItem[]>([
    { name: 'Strategic', allocatedMinutes: 0, maxMinutes: 180, colorHex: '#7C3AED' },
    { name: 'Execution', allocatedMinutes: 0, maxMinutes: 240, colorHex: '#0284C7' },
    { name: 'Meeting', allocatedMinutes: 0, maxMinutes: 120, colorHex: '#B45309' },
    { name: 'Personal', allocatedMinutes: 0, maxMinutes: 90, colorHex: '#059669' },
  ]);

  const [backlogTasks, setBacklogTasks] = useState<BacklogTaskItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedUser = authClient.getUser();
        const key = savedUser?.id ? `focient_web_backlog_${savedUser.id}` : null;
        const stored = key ? window.localStorage.getItem(key) : null;
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }
    return [];
  });
  const [rebalanceProposal, setRebalanceProposal] = useState<RebalanceTaskProposal | null>(null);

  // Reschedule alert on dashboard
  const [rescheduleAlertResolved, setRescheduleAlertResolved] = useState<boolean>(false);
  const [rescheduleAlertDismissed, setRescheduleAlertDismissed] = useState<boolean>(false);

  // UI state
  const [activeNavTab, setActiveNavTab] = useState<ActiveNavTab>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname.toLowerCase();
      if (path.startsWith('/plan') || path.startsWith('/today')) return 'plan';
      if (path.startsWith('/tasks')) return 'tasks';
      if (path.startsWith('/rescheduling')) return 'reschedule';
      if (path.startsWith('/insights')) return 'insights';
      if (path.startsWith('/settings')) return 'settings';
      if (path.startsWith('/dashboard')) return 'dashboard';
    }
    return 'dashboard';
  });
  const [inspectorView, setInspectorView] = useState<ScreenInspectorView>('fullFlow');
  const [devicePreview, setDevicePreview] = useState<DevicePreviewMode>('responsive');
  const [language, setLanguageState] = useState<Language>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('focient_language');
        if (saved === 'en' || saved === 'id') return saved;
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }
    return 'id';
  });

  const setLanguage = useCallback((action: Language | ((prev: Language) => Language)) => {
    setLanguageState((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('focient_language', next);
        } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
      }
      if (typeof document !== 'undefined') {
        document.documentElement.lang = next;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);
  const [isTermsOpen, setIsTermsOpen] = useState<boolean>(false);
  const [isAddTaskModalOpen, setIsAddTaskModalOpen] = useState<boolean>(false);
  const [taskToEdit, setTaskToEdit] = useState<MobileTask | null>(null);
  const [initialTaskDate, setInitialTaskDate] = useState<string>('');

  // Toast
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'warning' | 'error' | 'info';
    undoAction?: () => void;
    secondaryAction?: { label: string; onClick: () => void };
  } | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (
      message: string,
      type: 'success' | 'warning' | 'error' | 'info' = 'info',
      undoAction?: () => void,
      options?: {
        secondaryAction?: { label: string; onClick: () => void };
        durationMs?: number;
      }
    ) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      const secondaryAction = options?.secondaryAction;
      const timeoutMs =
        options?.durationMs ?? (undoAction || secondaryAction ? 6000 : 4500);
      setToast({ message, type, undoAction, secondaryAction });
      toastTimerRef.current = setTimeout(() => {
        setToast((current) => (current?.message === message ? null : current));
        toastTimerRef.current = null;
      }, timeoutMs);
    },
    []
  );

  const hideToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Listen for Google OAuth postMessage completion from the popup window
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOAuthMessage = (event: MessageEvent) => {
      if (event.data?.type === 'FOCIENT_GOOGLE_AUTH_SUCCESS') {
        const { token, user: userSession, isNewUser } = event.data;
        if (token && userSession) {
          authClient.setSession(token, userSession);
          setUser(userSession);
          setIsAuthenticated(true);
          if (isNewUser || userSession.isOnboardingCompleted === false) {
            setOnboardingStep(1);
            setOnboardingUsername('');
            setSelectedOccupancy(null);
            setCategories([]);
            setSelectedRhythm(null);
            setSelectedStyle(null);
            setStartHour('');
            setEndHour('');
            setRestMinutesPerTask(10);
            setTasks([]);
            setBacklogTasks([]);
            if (typeof window !== 'undefined') {
              window.localStorage.removeItem('focient_web_tasks');
              if (userSession.id) {
                window.localStorage.removeItem(`focient_web_tasks_${userSession.id}`);
              }
            }
            setAuthView('onboarding');
            showToast(
              language === 'id'
                ? 'Akun Google terhubung! Selamat datang di FoCient.'
                : 'Google account connected! Welcome to FoCient.',
              'success'
            );
          } else {
            setOnboardingUsername(userSession.name || userSession.email.split('@')[0]);
            setOnboardingStep(5);
            setActiveNavTab('dashboard');
            setAuthView('dashboard');
            showToast(
              language === 'id'
                ? `Selamat datang kembali, ${userSession.name}!`
                : `Welcome back, ${userSession.name}!`,
              'success'
            );
          }
        }
      }
    };

    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, [language, showToast]);

  // Database & Real-Time Sync State
  const [dbSyncStatus, setDbSyncStatus] = useState<'connected' | 'syncing' | 'offline'>('connected');
  const isLiveDbSync = dbSyncStatus === 'connected' || dbSyncStatus === 'syncing';

  // Midnight rollover key so date-derived memos refresh automatically if tab stays open past 00:00
  const [todayDateKey, setTodayDateKey] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  useEffect(() => {
    const interval = setInterval(() => {
      const d = new Date();
      const nextKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      setTodayDateKey((prev) => (prev === nextKey ? prev : nextKey));
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

  // Calculate live capacity & overtime metrics across ALL today's scheduled tasks (completed + in-progress + pending)
  // using the single canonical formula shared across Dashboard, Sidebar, Today's Plan, Insights, and API.
  const dailyCapacityMetrics = useMemo(() => {
    const today = new Date();
    const todayTasks = tasks
      .filter((t) => !t.isBacklog && isTaskOnDate(t.dateDisplay, today, t))
      .map((t) => projectTaskForDate(t, today));
    return calculateDailyCapacityMetrics(todayTasks, categories, {
      workHourStart: startHour || user?.workHourStart || user?.startWorkTime || '09:00',
      workHourEnd: endHour || user?.workHourEnd || user?.endWorkTime || '17:00',
      quietHourStart: quietHourStart || user?.quietHourStart || '',
      quietHourEnd: quietHourEnd || user?.quietHourEnd || '',
      quietHourEnabled,
    });
  }, [
    todayDateKey,
    tasks,
    categories,
    user?.workHourStart,
    user?.startWorkTime,
    user?.workHourEnd,
    user?.endWorkTime,
    user?.quietHourStart,
    user?.quietHourEnd,
    startHour,
    endHour,
    quietHourStart,
    quietHourEnd,
    quietHourEnabled,
  ]);

  const allocatedMinutes = dailyCapacityMetrics.activeCategoryMinutes;

  // Dynamically compute categoryBudgets based on real user categories and active tasks for today
  useEffect(() => {
    const activeCats =
      categories.length > 0
        ? categories
        : [
            { id: 'c1', name: 'Strategic', colorHex: '#7C3AED', focusType: 'High' as const, isDefault: true },
            { id: 'c2', name: 'Execution', colorHex: '#0284C7', focusType: 'Medium' as const, isDefault: true },
            { id: 'c3', name: 'Meeting', colorHex: '#B45309', focusType: 'Medium' as const, isDefault: true },
            { id: 'c4', name: 'Personal', colorHex: '#059669', focusType: 'Low' as const, isDefault: true },
          ];

    const capacity = calculateCapacityMinutes(user?.workHourStart, user?.workHourEnd);
    const budgetPerCategory = Math.max(60, Math.round(capacity * 0.4));
    const today = new Date();

    const computedBudgets: CategoryBudgetItem[] = activeCats.map((cat) => {
      const allocated = tasks
        .filter(
          (t) =>
            !t.isBacklog &&
            t.categoryName === cat.name &&
            isTaskOnDate(t.dateDisplay, today, t) &&
            !isTaskCompletedOnDate(t, today)
        )
        .reduce((sum, t) => sum + (t.durationMinutes || 0), 0);
      return {
        name: cat.name,
        allocatedMinutes: allocated,
        maxMinutes: budgetPerCategory,
        colorHex: cat.colorHex,
      };
    });

    setCategoryBudgets(computedBudgets);
  }, [todayDateKey, tasks, categories, user?.workHourStart, user?.workHourEnd]);

  // Memoized unified backlog tasks combining active tasks with isBacklog: true and standalone backlog items
  // Never re-include any item whose ID already exists in `tasks` (prevents completed/scheduled tasks from showing as ghost badges)
  const allBacklogTasks = useMemo(() => {
    const fromTasks: BacklogTaskItem[] = tasks
      .filter((t) => t.isBacklog && t.status !== 'completed')
      .map((t) => ({
        id: t.id,
        title: t.title,
        durationMinutes: t.durationMinutes,
        categoryName: t.categoryName,
        categoryColor: t.categoryColor,
        focusType: t.focusType,
        restMinutes: t.restMinutes,
      }));
    const allKnownTaskIds = new Set(tasks.map((t) => t.id));
    const extra = backlogTasks.filter((b) => !allKnownTaskIds.has(b.id));
    return [...fromTasks, ...extra];
  }, [tasks, backlogTasks]);

  // Dynamically compute weeklyWorkloads and rebalance proposals from real user tasks using the unified capacity formula
  useEffect(() => {
    const capacity = calculateCapacityMinutes(startHour || user?.workHourStart || user?.startWorkTime, endHour || user?.workHourEnd || user?.endWorkTime);
    const dayKeyList = getWeekDayKeys(weekStartDay, language);
    const dayKeys = dayKeyList.map((dayKey, index) => ({ dayKey, index }));
    const capacityOptions = {
      workHourStart: startHour || user?.workHourStart || user?.startWorkTime || '09:00',
      workHourEnd: endHour || user?.workHourEnd || user?.endWorkTime || '17:00',
      quietHourStart: quietHourStart || user?.quietHourStart || '',
      quietHourEnd: quietHourEnd || user?.quietHourEnd || '',
      quietHourEnabled,
    };

    const computedWorkloads: DailyWorkloadItem[] = dayKeys.map((day) => {
      const weekDayDate = getWeekDayDate(day.index, undefined, weekStartDay);
      const dayTasks = tasks
        .filter((t) => {
          if (t.isBacklog) return false;
          return isTaskOnDate(t.dateDisplay, weekDayDate, t);
        })
        .map((t) => projectTaskForDate(t, weekDayDate));

      const dayMetrics = calculateDailyCapacityMetrics(dayTasks, categories, capacityOptions);

      return {
        dayKey: day.dayKey,
        fullDayName: getDayOfWeekName(day.index, language, weekStartDay),
        percentage: dayMetrics.effectivePercentage,
        activeCategoryMinutes: dayMetrics.activeCategoryMinutes,
        outsideCategoryMinutes: dayMetrics.outsideCategoryMinutes,
        overtimeMinutes: dayMetrics.overtimeMinutes,
        effectiveRestMinutes: dayMetrics.effectiveRestMinutes,
        statusTier: dayMetrics.statusTier,
      };
    });

    setWeeklyWorkloads(computedWorkloads);

    // 1. Conflict Check: Direct time schedule collision / overlapping tasks on any day
    let collisionCandidate: {
      candidateTask: MobileTask;
      conflictingWith: MobileTask;
      dayIndex: number;
      dayName: string;
      suggestedSlot: string;
      buffer: number;
    } | null = null;

    if (!rescheduleAlertResolved && !rescheduleAlertDismissed) {
      for (const day of dayKeys) {
        const weekDayDate = getWeekDayDate(day.index, undefined, weekStartDay);
        const dayTasks = tasks
          .filter(
            (t) =>
              !t.isBacklog &&
              isTaskOnDate(t.dateDisplay, weekDayDate, t) &&
              !isTaskCompletedOnDate(t, weekDayDate) &&
              t.startHourDisplay &&
              t.startHourDisplay.includes(':')
          )
          .sort(
            (a, b) =>
              (parseTime24ToMinutes(a.startHourDisplay) ?? 0) -
              (parseTime24ToMinutes(b.startHourDisplay) ?? 0)
          );

        for (let i = 0; i < dayTasks.length - 1; i++) {
          const t1 = dayTasks[i];
          const t2 = dayTasks[i + 1];
          const t1Start = parseTime24ToMinutes(t1.startHourDisplay);
          const t2Start = parseTime24ToMinutes(t2.startHourDisplay);
          if (t1Start !== null && t2Start !== null) {
            const t1Duration = t1.durationMinutes || 30;
            const t1Buffer = t1.restMinutes ?? 10;
            const t1EarliestFree = t1Start + t1Duration + t1Buffer;
            if (t2Start < t1Start + t1Duration) {
              const t2Duration = t2.durationMinutes || 30;
              const effQStart = quietHourStart || user?.quietHourStart || '22:00';
              const effQEnd = quietHourEnd || user?.quietHourEnd || '07:00';
              const effQuietOn = Boolean(quietHourEnabled && effQStart !== effQEnd);
              const fallbackWorkStart =
                parseTime24ToMinutes(user?.workHourStart || user?.startWorkTime || startHour || '09:00') ?? 540;

              let safeCandidateMin = t1EarliestFree;
              if (safeCandidateMin + t2Duration > 23 * 60 + 55) {
                safeCandidateMin = fallbackWorkStart;
              } else {
                const candHH = String(Math.floor(safeCandidateMin / 60)).padStart(2, '0');
                const candMM = String(safeCandidateMin % 60).padStart(2, '0');
                if (
                  effQuietOn &&
                  isTimeOverlappingQuietHours(`${candHH}:${candMM}`, t2Duration, effQStart, effQEnd, true)
                ) {
                  safeCandidateMin = fallbackWorkStart;
                }
              }

              const shiftHour = String(Math.floor(safeCandidateMin / 60)).padStart(2, '0');
              const shiftMin = String(safeCandidateMin % 60).padStart(2, '0');
              collisionCandidate = {
                candidateTask: t2,
                conflictingWith: t1,
                dayIndex: day.index,
                dayName: getDayOfWeekName(day.index, language, weekStartDay),
                suggestedSlot: `${shiftHour}:${shiftMin}`,
                buffer: t1Buffer,
              };
              break;
            }
          }
        }
        if (collisionCandidate) break;
      }
    }

    if (collisionCandidate) {
      setRebalanceProposal({
        id: collisionCandidate.candidateTask.id,
        title: collisionCandidate.candidateTask.title,
        previousSchedule: `${collisionCandidate.dayName}, ${collisionCandidate.candidateTask.startHourDisplay || '15:00'}`,
        newSchedule: `${collisionCandidate.dayName}, ${collisionCandidate.suggestedSlot} (${language === 'id' ? 'Jeda' : 'Buffer'}: ${collisionCandidate.buffer}m)`,
        taskDurationMinutes: collisionCandidate.candidateTask.durationMinutes,
        restDurationMinutes: collisionCandidate.buffer,
        categoryName: collisionCandidate.candidateTask.categoryName,
        categoryColor: collisionCandidate.candidateTask.categoryColor,
      });
      return;
    }

    // 2. Overload check (> 80% capacity is nearing / over threshold)
    const overloadedDay = computedWorkloads.find((d) => d.percentage > 80);
    if (overloadedDay && !rescheduleAlertResolved && !rescheduleAlertDismissed) {
      const dayIndex = dayKeys.find((dk) => dk.dayKey === overloadedDay.dayKey)?.index ?? 0;
      const dayDate = getWeekDayDate(dayIndex, undefined, weekStartDay);
      const dayTasks = tasks.filter((t) => {
        if (t.isBacklog || t.status === 'completed') return false;
        return isTaskOnDate(t.dateDisplay, dayDate, t);
      });

      const candidateTask = dayTasks.find((t) => t.priority !== 'top3') || dayTasks[0];
      if (candidateTask) {
        // Find a lighter day in the week with percentage < 65%
        const lighterDay =
          computedWorkloads.find((d) => d.percentage < 65 && d.dayKey !== overloadedDay.dayKey) ||
          computedWorkloads[(dayKeys.findIndex((dk) => dk.dayKey === overloadedDay.dayKey) + 1) % 7];

        const currentRhythm =
          user?.workingRhythm || (user as UserWithExtras | null)?.energyRhythm || selectedRhythm || 'Steady Pacer';
        const currentStyle = user?.schedulingStyle || selectedStyle || 'Structured';
        const isHighFocus = candidateTask.focusType === 'High' || candidateTask.focusType === 'Deep Focus';

        // Retain candidateTask's configured rest buffer or user's preference without restricting it
        const userRestPref = restMinutesPerTask > 0 ? restMinutesPerTask : (user?.restTimePerTask ?? 10);
        const taskRestBuffer = candidateTask.restMinutes !== undefined && candidateTask.restMinutes !== null
          ? candidateTask.restMinutes
          : userRestPref;

        let recommendedTimeSlot = '10:00';
        if (currentStyle === 'Structured') {
          if (isHighFocus) {
            recommendedTimeSlot = currentRhythm === 'Early Bird' ? '09:00' : currentRhythm === 'Night Owl' ? '18:30' : '10:00';
          } else {
            recommendedTimeSlot = '14:30';
          }
        } else {
          recommendedTimeSlot = isHighFocus ? '11:00' : '15:00';
        }

        setRebalanceProposal({
          id: candidateTask.id,
          title: candidateTask.title,
          previousSchedule: `${overloadedDay.fullDayName}, ${candidateTask.startHourDisplay || '14:00'}`,
          newSchedule: `${lighterDay.fullDayName}, ${recommendedTimeSlot} (${language === 'id' ? 'Jeda' : 'Buffer'}: ${taskRestBuffer}m)`,
          taskDurationMinutes: candidateTask.durationMinutes,
          restDurationMinutes: taskRestBuffer,
          categoryName: candidateTask.categoryName,
          categoryColor: candidateTask.categoryColor,
        });
      } else {
        setRebalanceProposal(null);
      }
    } else {
      setRebalanceProposal(null);
    }
  }, [todayDateKey, tasks, categories, user?.workHourStart, user?.startWorkTime, user?.workHourEnd, user?.endWorkTime, user?.quietHourStart, user?.quietHourEnd, startHour, endHour, quietHourStart, quietHourEnd, quietHourEnabled, user?.workHoursLimit, user?.workingRhythm, user?.schedulingStyle, selectedRhythm, selectedStyle, language, weekStartDay, rescheduleAlertResolved, rescheduleAlertDismissed]);

  const refreshTasksFromDb = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (isGuestUser(user || authClient.getUser())) {
      setDbSyncStatus('connected');
      return;
    }
    try {
      setDbSyncStatus('syncing');
      const token = authClient.getToken();
      const res = await fetch('/api/tasks', {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          // Preserve local accumulatedFocusSeconds / isFocusPaused across server refreshes
          const localFocusStateById = new Map<string, { accumulatedFocusSeconds?: number; isFocusPaused?: boolean }>();
          if (typeof window !== 'undefined') {
            try {
              const activeUserId = user?.id || authClient.getUser()?.id;
              const storageKey = activeUserId ? `focient_web_tasks_${activeUserId}` : 'focient_web_tasks';
              const cachedRaw = window.localStorage.getItem(storageKey);
              if (cachedRaw) {
                const cachedTasks = JSON.parse(cachedRaw) as MobileTask[];
                if (Array.isArray(cachedTasks)) {
                  for (const ct of cachedTasks) {
                    if (ct?.id && (ct.accumulatedFocusSeconds || ct.isFocusPaused)) {
                      localFocusStateById.set(ct.id, {
                        accumulatedFocusSeconds: ct.accumulatedFocusSeconds,
                        isFocusPaused: ct.isFocusPaused,
                      });
                    }
                  }
                }
              }
            } catch (err) {
              console.warn('[focient-store] Could not read cached focus timer state:', err);
            }
          }

          const mapped: MobileTask[] = (data as RawTaskPayload[]).map((t) => {
            const rawStatus = String(t.status || '').toUpperCase();
            const parsedRecurrenceDays = Array.isArray(t.recurrenceDays)
              ? t.recurrenceDays
              : typeof t.recurrenceDays === 'string' && t.recurrenceDays.trim().startsWith('[')
              ? (() => {
                  try {
                    const arr = JSON.parse(t.recurrenceDays);
                    return Array.isArray(arr) ? arr : undefined;
                  } catch {
                    return undefined;
                  }
                })()
              : undefined;
            const parsedMarkers = parseRecurrenceDateMarkers(t.recurrenceExcludedDates);
            const parsedRecurrenceExcludedDates =
              parsedMarkers.excludedDates.length > 0 ? parsedMarkers.excludedDates : undefined;
            const parsedRecurrenceCompletedDates =
              parsedMarkers.completedDates.length > 0 ? parsedMarkers.completedDates : undefined;
            const resolvedStatus: MobileTask['status'] =
              rawStatus === 'COMPLETED'
                ? 'completed'
                : rawStatus === 'IN_PROGRESS' || rawStatus === 'INPROGRESS'
                ? 'inProgress'
                : 'todo';
            const localFocus = localFocusStateById.get(t.id);
            const inferredPaused =
              resolvedStatus === 'inProgress' && !t.startedAt
                ? true
                : Boolean(localFocus?.isFocusPaused && resolvedStatus === 'inProgress' && !t.startedAt);
            const preservedAccumulatedSeconds =
              resolvedStatus === 'completed'
                ? undefined
                : localFocus?.accumulatedFocusSeconds ??
                  (typeof t.actualDurationMinutes === 'number' && t.actualDurationMinutes > 0
                    ? Math.round(t.actualDurationMinutes * 60)
                    : undefined);
            return healLegacyRecurringTaskState({
              id: t.id,
              title: t.title,
              notes: t.notes || undefined,
              durationMinutes: t.durationMinutes || 25,
              priority: (t.priority === 'TOP_3' || t.priority === 'top3') ? 'top3' : t.priority === 'LOW' ? 'low' : 'normal',
              energyLevel: t.energyLevel === 'HIGH' ? 'high' : t.energyLevel === 'LOW' ? 'low' : 'medium',
              status: resolvedStatus,
              categoryName: t.categoryName || 'Execution',
              categoryColor: t.categoryColor || '#0284C7',
              focusType: (t.focusType === 'Deep Focus' ? 'High' : t.focusType === 'Light' ? 'Low' : t.focusType || 'High') as FocusType,
              restMinutes: t.restMinutes ?? 10,
              dateDisplay: t.dateDisplay || formatCurrentDate(new Date(), language),
              startHourDisplay: t.startHourDisplay || '',
              needRestAfter: t.needRestAfter !== undefined ? Boolean(t.needRestAfter) : true,
              isBacklog: Boolean(t.isBacklog),
              isRecurring: Boolean(t.isRecurring),
              recurrencePattern: (t.recurrencePattern as MobileTask['recurrencePattern']) || undefined,
              recurrenceDays: parsedRecurrenceDays,
              recurrenceExcludedDates: parsedRecurrenceExcludedDates,
              recurrenceCompletedDates: parsedRecurrenceCompletedDates,
              plannedDateDisplay: t.plannedDateDisplay || t.dateDisplay || undefined,
              plannedStartHourDisplay: t.plannedStartHourDisplay || t.startHourDisplay || undefined,
              plannedDurationMinutes: t.plannedDurationMinutes ?? t.durationMinutes ?? undefined,
              startedAt: t.startedAt || undefined,
              completedAt: t.completedAt || undefined,
              actualDurationMinutes: t.actualDurationMinutes ?? undefined,
              accumulatedFocusSeconds: preservedAccumulatedSeconds,
              isFocusPaused: inferredPaused || undefined,
              rescheduleCount: t.rescheduleCount ?? 0,
              lastRescheduledAt: t.lastRescheduledAt || undefined,
              linkedGroupId: t.linkedGroupId || undefined,
              linkedGroupTitle: t.linkedGroupTitle || undefined,
              dependsOnTaskId: t.dependsOnTaskId || undefined,
              linkedOrder: t.linkedOrder ?? undefined,
            });
          });

          const materialized = materializeLegacyCompletedOccurrences(mapped);
          const normalizedMapped = materialized.normalizedTasks;

          const backlog = normalizedMapped.filter((t) => t.isBacklog && t.status !== 'completed');
          const mappedBacklogItems = backlog.map((t) => ({
            id: t.id,
            title: t.title,
            durationMinutes: t.durationMinutes,
            categoryName: t.categoryName,
            categoryColor: t.categoryColor,
            focusType: t.focusType,
            restMinutes: t.restMinutes,
          }));

          // Always reconcile state & local cache with authoritative server response
          // (including empty list [] so deleted tasks are never resurrected as ghost badges).
          setTasks(normalizedMapped);
          setBacklogTasks(mappedBacklogItems);

          if (typeof window !== 'undefined') {
            const activeUser = user || authClient.getUser();
            const activeUserId = activeUser?.id;
            if (activeUserId) {
              window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(normalizedMapped));
              window.localStorage.setItem(`focient_web_backlog_${activeUserId}`, JSON.stringify(mappedBacklogItems));
            }
            // Clean up legacy unscoped caches so they cannot leak across accounts
            window.localStorage.removeItem('focient_web_backlog');
            window.localStorage.removeItem('focient_web_tasks');

            if (
              !isGuestUser(activeUser) &&
              (materialized.newlyDetachedTasks.length > 0 || materialized.updatedSeriesTasks.length > 0)
            ) {
              const token = authClient.getToken();
              const headers = {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              };
              for (const det of materialized.newlyDetachedTasks) {
                fetch('/api/tasks', {
                  method: 'POST',
                  credentials: 'include',
                  headers,
                  body: JSON.stringify({
                    ...det,
                    status: 'COMPLETED',
                  }),
                }).catch((err) => {
                  console.warn('[focient-store] Legacy detached occurrence sync deferred:', err);
                });
              }
              for (const ser of materialized.updatedSeriesTasks) {
                fetch(`/api/tasks/${ser.id}`, {
                  method: 'PUT',
                  credentials: 'include',
                  headers,
                  body: JSON.stringify({
                    status: 'TODO',
                    completedAt: null,
                    recurrenceExcludedDates: ser.recurrenceExcludedDates ?? null,
                  }),
                }).catch((err) => {
                  console.warn('[focient-store] Legacy cleaned series sync deferred:', err);
                });
              }
            }
          }
          setDbSyncStatus('connected');
        } else {
          setDbSyncStatus('connected');
        }
      } else {
        setDbSyncStatus('offline');
      }
    } catch {
      setDbSyncStatus('offline');
    }
  }, [user?.id, language]);

  const loadSettingsFromDb = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (isGuestUser(authClient.getUser())) return;
    try {
      const token = authClient.getToken();
      if (!token) return;
      const res = await fetch('/api/settings', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.user) {
          const cachedUser = authClient.getUser();
          const serverWeekStart = data.user.weekStartDay;
          if (serverWeekStart === 'sunday' || serverWeekStart === 'monday') {
            setWeekStartDayState(serverWeekStart);
            try {
              window.localStorage.setItem('focient_week_start_day', serverWeekStart);
            } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
          }

          const quietStart =
            data.preferences?.quietHoursStart ||
            data.user.quietHourStart ||
            cachedUser?.quietHourStart ||
            '22:00';
          const quietEnd =
            data.preferences?.quietHoursEnd ||
            data.user.quietHourEnd ||
            cachedUser?.quietHourEnd ||
            '07:00';

          setQuietHourStart(quietStart);
          setQuietHourEnd(quietEnd);
          const hasValidQuietRange = Boolean(
            quietStart && quietEnd && quietStart !== quietEnd && !(quietStart === '00:00' && quietEnd === '00:00')
          );
          setQuietHourEnabled(
            data.user.quietHourEnabled !== undefined
              ? Boolean(data.user.quietHourEnabled) && hasValidQuietRange
              : hasValidQuietRange
          );
          const serverStartWorkTime = data.user.startWorkTime || data.user.workHourStart;
          const serverEndWorkTime = data.user.endWorkTime || data.user.workHourEnd;
          if (serverStartWorkTime) setStartHour(serverStartWorkTime);
          if (serverEndWorkTime) setEndHour(serverEndWorkTime);

          if (data.preferences) {
            setNotificationPrefs({
              focusReminders: data.preferences.focusReminders ?? true,
              capacityAlerts: data.preferences.capacityAlerts ?? true,
              rippleSuggestions: data.preferences.rippleSuggestions ?? true,
              dailySummary: data.preferences.dailySummary ?? true,
              quietHoursStart: quietStart,
              quietHoursEnd: quietEnd,
            });
          }

          const updatedUserObj: UserSession = {
            ...(cachedUser ?? {}),
            ...data.user,
            avatarUrl: data.user.avatarUrl || cachedUser?.avatarUrl || '',
            provider: data.user.provider || cachedUser?.provider || 'credentials',
            workHourStart: data.user.startWorkTime || data.user.workHourStart || cachedUser?.workHourStart || '09:00',
            workHourEnd: data.user.endWorkTime || data.user.workHourEnd || cachedUser?.workHourEnd || '17:00',
            startWorkTime: data.user.startWorkTime || data.user.workHourStart || cachedUser?.startWorkTime || '09:00',
            endWorkTime: data.user.endWorkTime || data.user.workHourEnd || cachedUser?.endWorkTime || '17:00',
            dailyCapacityMinutes: data.user.dailyCapacityMinutes || 480,
            restTimePerTask: data.user.restTimePerTask ?? cachedUser?.restTimePerTask ?? 10,
            quietHourStart: quietStart,
            quietHourEnd: quietEnd,
            quietHourEnabled: data.user.quietHourEnabled ?? cachedUser?.quietHourEnabled ?? true,
            weekStartDay:
              serverWeekStart === 'sunday' || serverWeekStart === 'monday'
                ? serverWeekStart
                : (cachedUser?.weekStartDay as WeekStartDay) || 'monday',
            timezone: normalizeTimezone(data.user.timezone || cachedUser?.timezone, 'Asia/Jakarta'),
            adaptiveRescheduleMode:
              data.user.adaptiveRescheduleMode === 'auto_shift_non_top3'
                ? 'auto_shift_non_top3'
                : 'ask_confirmation',
          };

          if (updatedUserObj.timezone) setUserTimezone(updatedUserObj.timezone);
          if (updatedUserObj.adaptiveRescheduleMode) {
            setAdaptiveRescheduleMode(updatedUserObj.adaptiveRescheduleMode);
          }

          setUser((prev) => (prev ? { ...prev, ...updatedUserObj } : updatedUserObj));
          authClient.updateStoredUser(updatedUserObj);

          if (data.user.isOnboardingCompleted) {
            setOnboardingStep(5);
            if (data.user.roleArchetype) setSelectedOccupancy(data.user.roleArchetype);
            if (data.user.workingRhythm) setSelectedRhythm(data.user.workingRhythm);
            if (data.user.schedulingStyle) setSelectedStyle(data.user.schedulingStyle);
            if (data.user.restTimePerTask !== undefined) setRestMinutesPerTask(data.user.restTimePerTask);
            if (Array.isArray(data.categories) && data.categories.length > 0) {
              setCategories(mapRawCategories(data.categories as RawCategoryPayload[]));
            }
          }
        }
      }
    } catch (err) {
      console.warn('loadSettingsFromDb warning:', err);
    }
  }, [setOnboardingStep]);

  const updateSettings = useCallback(
    async (newSettings: SettingsUpdatePayload, options?: { silent?: boolean }): Promise<boolean> => {
      try {
        const resolvedQuietStart = newSettings.quietHourStart || newSettings.preferences?.quietHoursStart;
        const resolvedQuietEnd = newSettings.quietHourEnd || newSettings.preferences?.quietHoursEnd;
        const quietStartForUpdate = resolvedQuietStart || quietHourStart || user?.quietHourStart || '';
        const quietEndForUpdate = resolvedQuietEnd || quietHourEnd || user?.quietHourEnd || '';
        const derivedQuietEnabled = resolvedQuietStart || resolvedQuietEnd
          ? Boolean(
              quietStartForUpdate &&
                quietEndForUpdate &&
                quietStartForUpdate !== quietEndForUpdate &&
                !(quietStartForUpdate === '00:00' && quietEndForUpdate === '00:00')
            )
          : undefined;
        const resolvedQuietEnabled = newSettings.quietHourEnabled ?? derivedQuietEnabled;

        // Optimistic UI updates (atomic single user patch so concurrent updates never revert)
        const optimisticUserPatch: Partial<UserSession> = {};
        if (newSettings.name !== undefined) optimisticUserPatch.name = newSettings.name;
        if (newSettings.roleArchetype !== undefined) {
          optimisticUserPatch.roleArchetype = newSettings.roleArchetype;
          optimisticUserPatch.occupancy = newSettings.occupancy || newSettings.roleArchetype;
          setSelectedOccupancy(newSettings.roleArchetype);
        }
        if (newSettings.startWorkTime) {
          setStartHour(newSettings.startWorkTime);
          optimisticUserPatch.startWorkTime = newSettings.startWorkTime;
          optimisticUserPatch.workHourStart = newSettings.startWorkTime;
        }
        if (newSettings.endWorkTime) {
          setEndHour(newSettings.endWorkTime);
          optimisticUserPatch.endWorkTime = newSettings.endWorkTime;
          optimisticUserPatch.workHourEnd = newSettings.endWorkTime;
        }
        if (newSettings.dailyCapacityMinutes !== undefined) {
          optimisticUserPatch.dailyCapacityMinutes = Number(newSettings.dailyCapacityMinutes);
        }
        if (newSettings.restTimePerTask !== undefined) {
          setRestMinutesPerTask(Number(newSettings.restTimePerTask));
          optimisticUserPatch.restTimePerTask = Number(newSettings.restTimePerTask);
        }
        if (newSettings.workingRhythm) {
          setSelectedRhythm(newSettings.workingRhythm);
          optimisticUserPatch.workingRhythm = newSettings.workingRhythm;
          if (newSettings.workingRhythm === 'Early Bird') {
            setFocusHourStart('07:00');
            setFocusHourEnd('12:00');
          } else if (newSettings.workingRhythm === 'Steady Pacer') {
            setFocusHourStart('09:00');
            setFocusHourEnd('15:00');
          } else if (newSettings.workingRhythm === 'Night Owl') {
            setFocusHourStart('18:00');
            setFocusHourEnd('00:00');
          }
        }
        if (newSettings.schedulingStyle) {
          setSelectedStyle(newSettings.schedulingStyle);
          optimisticUserPatch.schedulingStyle = newSettings.schedulingStyle;
        }
        if (newSettings.timezone) {
          const safeTz = normalizeTimezone(newSettings.timezone, 'Asia/Jakarta');
          setUserTimezone(safeTz);
          optimisticUserPatch.timezone = safeTz;
        }
        if (
          newSettings.adaptiveRescheduleMode === 'ask_confirmation' ||
          newSettings.adaptiveRescheduleMode === 'auto_shift_non_top3'
        ) {
          setAdaptiveRescheduleMode(newSettings.adaptiveRescheduleMode);
          optimisticUserPatch.adaptiveRescheduleMode = newSettings.adaptiveRescheduleMode;
        }
        if (newSettings.weekStartDay === 'sunday' || newSettings.weekStartDay === 'monday') {
          setWeekStartDayState(newSettings.weekStartDay);
          optimisticUserPatch.weekStartDay = newSettings.weekStartDay;
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem('focient_week_start_day', newSettings.weekStartDay);
            } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
          }
        }
        if (resolvedQuietStart) {
          setQuietHourStart(resolvedQuietStart);
          optimisticUserPatch.quietHourStart = resolvedQuietStart;
        }
        if (resolvedQuietEnd) {
          setQuietHourEnd(resolvedQuietEnd);
          optimisticUserPatch.quietHourEnd = resolvedQuietEnd;
        }
        if (resolvedQuietEnabled !== undefined) {
          setQuietHourEnabled(resolvedQuietEnabled);
          optimisticUserPatch.quietHourEnabled = resolvedQuietEnabled;
        }
        const incomingPrefs = newSettings.preferences;
        if (incomingPrefs) {
          setNotificationPrefs((prev) => ({
            ...prev,
            ...(typeof incomingPrefs.focusReminders === 'boolean'
              ? { focusReminders: incomingPrefs.focusReminders }
              : {}),
            ...(typeof incomingPrefs.capacityAlerts === 'boolean'
              ? { capacityAlerts: incomingPrefs.capacityAlerts }
              : {}),
            ...(typeof incomingPrefs.rippleSuggestions === 'boolean'
              ? { rippleSuggestions: incomingPrefs.rippleSuggestions }
              : {}),
            ...(typeof incomingPrefs.dailySummary === 'boolean'
              ? { dailySummary: incomingPrefs.dailySummary }
              : {}),
            ...(resolvedQuietStart ? { quietHoursStart: resolvedQuietStart } : {}),
            ...(resolvedQuietEnd ? { quietHoursEnd: resolvedQuietEnd } : {}),
          }));
        }

        // Apply optimistic patch to state and localStorage silently (without triggering auth-changed)
        const activeUserSnapshot = authClient.getUser();
        setUser((prev) => {
          if (!prev) return prev;
          const nextUser: UserSession = { ...prev, ...optimisticUserPatch };
          authClient.updateStoredUser(nextUser);
          return nextUser;
        });

        const token = authClient.getToken();
        const isGuestOrLocalOnly =
          activeUserSnapshot?.provider === 'guest' ||
          !token ||
          token === 'focient_token' ||
          token.startsWith('focient_token_');

        // Guest sessions have no server DB row: browser localStorage is their authoritative store
        if (isGuestUser(activeUserSnapshot)) {
          if (!options?.silent) {
            showToast(
              language === 'id' ? 'Pengaturan berhasil disimpan' : 'Settings saved successfully',
              'success'
            );
          }
          return true;
        }

        // Persist to PostgreSQL & local server DB via PUT /api/settings
        const res = await fetch('/api/settings', {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            ...newSettings,
            ...(resolvedQuietEnabled !== undefined ? { quietHourEnabled: resolvedQuietEnabled } : {}),
          }),
        });

        if (res.ok) {
          const data = await res.json();
          if (data.user) {
            setUser((prev) => {
              const startWorkTime =
                newSettings.startWorkTime || data.user.startWorkTime || data.user.workHourStart || prev?.workHourStart;
              const endWorkTime =
                newSettings.endWorkTime || data.user.endWorkTime || data.user.workHourEnd || prev?.workHourEnd;
              const quietStart = resolvedQuietStart || data.user.quietHourStart || prev?.quietHourStart;
              const quietEnd = resolvedQuietEnd || data.user.quietHourEnd || prev?.quietHourEnd;
              const quietEnabled = resolvedQuietEnabled !== undefined
                ? resolvedQuietEnabled
                : (data.user.quietHourEnabled ?? prev?.quietHourEnabled);
              const merged: UserSession = {
                ...(prev ?? {}),
                ...data.user,
                ...(startWorkTime ? { startWorkTime, workHourStart: startWorkTime } : {}),
                ...(endWorkTime ? { endWorkTime, workHourEnd: endWorkTime } : {}),
                ...(quietStart ? { quietHourStart: quietStart } : {}),
                ...(quietEnd ? { quietHourEnd: quietEnd } : {}),
                ...(quietEnabled !== undefined ? { quietHourEnabled: quietEnabled } : {}),
                avatarUrl: prev?.avatarUrl || data.user.avatarUrl || '',
                provider: prev?.provider || data.user.provider || 'credentials',
              };
              if (startWorkTime) setStartHour(startWorkTime);
              if (endWorkTime) setEndHour(endWorkTime);
              if (quietStart) setQuietHourStart(quietStart);
              if (quietEnd) setQuietHourEnd(quietEnd);
              if (quietEnabled !== undefined) setQuietHourEnabled(quietEnabled);
              authClient.updateStoredUser(merged);
              return merged;
            });
            if (data.user.weekStartDay === 'sunday' || data.user.weekStartDay === 'monday') {
              setWeekStartDayState(data.user.weekStartDay);
              if (typeof window !== 'undefined') {
                try {
                  window.localStorage.setItem('focient_week_start_day', data.user.weekStartDay);
                } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
              }
            }
          }
          if (!options?.silent) {
            showToast(
              language === 'id' ? 'Pengaturan berhasil disimpan ke database' : 'Settings saved to database',
              'success'
            );
          }
          return true;
        }

        // If running on a client-side local fallback token (e.g. offline/serverless cold start),
        // local persistence has already succeeded; avoid falsely reporting save failure
        if (res.status === 401 && isGuestOrLocalOnly) {
          if (!options?.silent) {
            showToast(
              language === 'id' ? 'Pengaturan berhasil disimpan di perangkat ini' : 'Settings saved locally on this device',
              'success'
            );
          }
          return true;
        }

        if (!options?.silent) {
          showToast(
            language === 'id'
              ? 'Pengaturan gagal disinkronkan ke server. Silakan coba lagi.'
              : 'Could not sync settings to server. Please try again.',
            'error'
          );
        }
        return false;
      } catch (error) {
        if (!options?.silent) {
          showToast(language === 'id' ? 'Gagal menyimpan pengaturan' : 'Failed to save settings', 'error');
        }
        return false;
      }
    },
    [language, showToast, user, quietHourStart, quietHourEnd, quietHourEnabled]
  );

  // Real-time synchronization & SSE listener (skip SSE for unauthenticated or Demo/Guest sandboxes)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const activeUser = user || authClient.getUser();
    if (!isAuthenticated || isGuestUser(activeUser)) {
      if (isGuestUser(activeUser)) {
        setDbSyncStatus('connected');
      }
      return;
    }

    refreshTasksFromDb();
    loadSettingsFromDb();

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/realtime');
      es.onopen = () => setDbSyncStatus('connected');
      es.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'sync' || msg.type === 'heartbeat') {
            setDbSyncStatus('connected');
          }
        } catch (err) {
          console.warn('[focient-store] Non-fatal operation error:', err);
        }
      };
      es.onerror = () => setDbSyncStatus('offline');
    } catch (err) {
      console.warn('[focient-store] Unable to initialize realtime SSE stream:', err);
      setDbSyncStatus('offline');
    }

    return () => {
      es?.close();
    };
  }, [isAuthenticated, user?.id, user?.provider, refreshTasksFromDb, loadSettingsFromDb]);

  // Browser Storage Persistence (strictly user-scoped to prevent cross-account leakage)
  useEffect(() => {
    if (typeof window !== 'undefined' && !emptyStateMode) {
      try {
        const stored = user?.id
          ? window.localStorage.getItem(`focient_web_tasks_${user.id}`)
          : window.localStorage.getItem('focient_web_tasks');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setTasks(parsed);
          }
        }
      } catch {
        // ignore
      }
    }
  }, [user?.id, emptyStateMode]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        if (user?.id) {
          window.localStorage.setItem(`focient_web_tasks_${user.id}`, JSON.stringify(tasks));
          window.localStorage.removeItem('focient_web_tasks');
        } else if (!isAuthenticated) {
          window.localStorage.setItem('focient_web_tasks', JSON.stringify(tasks));
        }
      } catch {
        // ignore
      }
    }
  }, [tasks, user?.id, isAuthenticated]);

  // Sync Empty State Mode
  const emptyStateFirstMount = useRef(true);
  useEffect(() => {
    if (emptyStateFirstMount.current) {
      emptyStateFirstMount.current = false;
      return;
    }
    if (emptyStateMode) {
      setTasks([]);
      setBacklogTasks([]);
      const currentKeys = getWeekDayKeys(weekStartDay, language);
      setWeeklyWorkloads(
        currentKeys.map((key, i) => ({
          dayKey: key,
          fullDayName: getDayOfWeekName(i, language, weekStartDay),
          percentage: 0,
        }))
      );
      setCategoryBudgets([
        { name: language === 'id' ? 'Fokus' : 'Focus', allocatedMinutes: 0, colorHex: '#2563EB' },
        { name: language === 'id' ? 'Komunikasi' : 'Sync', allocatedMinutes: 0, colorHex: '#0284C7' },
        { name: language === 'id' ? 'Administrasi' : 'Admin', allocatedMinutes: 0, colorHex: '#64748B' },
        { name: language === 'id' ? 'Pribadi' : 'Personal', allocatedMinutes: 0, colorHex: '#059669' },
      ]);
      setRebalanceProposal(null);
    } else {
      setTasks(kSampleTasks);
      setBacklogTasks(kSampleBacklog);
      const currentKeys = getWeekDayKeys(weekStartDay, language);
      const samplePercentages = [65, 75, 92, 55, 60, 20, 10];
      setWeeklyWorkloads(
        currentKeys.map((key, i) => ({
          dayKey: key,
          fullDayName: getDayOfWeekName(i, language, weekStartDay),
          percentage: samplePercentages[i] ?? 50,
        }))
      );
      setCategoryBudgets([
        { name: language === 'id' ? 'Fokus' : 'Focus', allocatedMinutes: 150, maxMinutes: 180, colorHex: '#2563EB' },
        { name: language === 'id' ? 'Komunikasi' : 'Sync', allocatedMinutes: 90, maxMinutes: 120, colorHex: '#0284C7' },
        { name: language === 'id' ? 'Administrasi' : 'Admin', allocatedMinutes: 60, maxMinutes: 90, colorHex: '#64748B' },
        { name: language === 'id' ? 'Pribadi' : 'Personal', allocatedMinutes: 60, maxMinutes: 90, colorHex: '#059669' },
      ]);
      setRebalanceProposal({
        id: 'reb-1',
        title: language === 'id' ? 'Selesaikan Laporan Mingguan' : 'Complete Weekly Report',
        previousSchedule: language === 'id' ? 'Rabu, 14:00 - 15:00' : 'Wednesday, 14:00 - 15:00',
        newSchedule: language === 'id' ? 'Kamis, 10:00 - 11:00 (Jeda: 15m)' : 'Thursday, 10:00 - 11:00 (Buffer: 15m)',
        taskDurationMinutes: 45,
        restDurationMinutes: 15,
        categoryName: language === 'id' ? 'Fokus' : 'Focus',
        categoryColor: '#2563EB',
      });
    }
  }, [emptyStateMode]);

  // Auth actions
  const login = useCallback(async (email: string, password = ''): Promise<boolean> => {
    try {
      const res = await authClient.login(email, password);
      if (res.success && res.user) {
        const onboardedUser: UserSession = {
          ...res.user,
          isOnboardingCompleted: true,
        };
        setUser(onboardedUser);
        setIsAuthenticated(true);
        setActiveNavTab('dashboard');
        setAuthView('dashboard');
        setOnboardingStep(5);
        authClient.setSession(res.token || authClient.getToken() || 'focient_token', onboardedUser);

        // Synchronize user work availability hours, rhythm, occupancy & rest buffer
        const start = onboardedUser.workHourStart || onboardedUser.startWorkTime || '09:00';
        const end = onboardedUser.workHourEnd || onboardedUser.endWorkTime || '17:00';
        setStartHour(start);
        setEndHour(end);
        if (onboardedUser.workingRhythm) setSelectedRhythm(onboardedUser.workingRhythm);
        if (onboardedUser.schedulingStyle) setSelectedStyle(onboardedUser.schedulingStyle);
        if (onboardedUser.occupancy || onboardedUser.roleArchetype) {
          setSelectedOccupancy(onboardedUser.occupancy || onboardedUser.roleArchetype || null);
        }
        if (onboardedUser.restTimePerTask !== undefined) {
          setRestMinutesPerTask(onboardedUser.restTimePerTask);
        }

        // Synchronize categories
        const resWithCats = res as { categories?: RawCategoryPayload[]; user?: UserWithExtras };
        const cats = resWithCats.categories || resWithCats.user?.categories;
        if (Array.isArray(cats) && cats.length > 0) {
          setCategories(mapRawCategories(cats));
        } else {
          loadSettingsFromDb();
        }

        // Optimistically load user-scoped tasks from localStorage
        if (typeof window !== 'undefined') {
          try {
            const userTasks = window.localStorage.getItem(`focient_web_tasks_${onboardedUser.id}`);
            if (userTasks) {
              const parsed = JSON.parse(userTasks);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setTasks(parsed);
              }
            }
          } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
        }

        // Refresh tasks from server / local database
        refreshTasksFromDb();

        return true;
      }
      throw new Error(res.message || (language === 'id' ? 'Email atau kata sandi tidak cocok' : 'Invalid email or password'));
    } catch (err: unknown) {
      throw err;
    }
  }, [language, loadSettingsFromDb, refreshTasksFromDb]);

  const loginAsGuest = useCallback(async (options?: { startOnboarding?: boolean } | React.MouseEvent) => {
    const isId = language === 'id';
    const guestId = `usr_guest_${Date.now()}`;
    const generalCategories = isId ? kOccupancyCategoryTemplatesId.General : kOccupancyCategoryTemplates.General;
    const shouldStartOnboarding = Boolean(options && typeof options === 'object' && 'startOnboarding' in options ? options.startOnboarding : true);

    // 1. Revoke any active HttpOnly session cookie & Supabase OAuth session so a prior Google
    //    or email account can NEVER leak into or overwrite Demo mode.
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch (err) {
      console.warn('[focient-store] Non-fatal logout before demo:', err);
    }
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('[focient-store] Non-fatal Supabase signOut before demo:', err);
    }

    // 2. Sweep any cached user tasks/notifications from previous accounts on this browser
    if (typeof window !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (
            key &&
            (key === 'focient_web_tasks' ||
              key === 'focient_web_backlog' ||
              key === 'focient_notifications' ||
              key.startsWith('focient_web_tasks_') ||
              key.startsWith('focient_notifications_') ||
              key.startsWith('focient_web_backlog_'))
          ) {
            keysToRemove.push(key);
          }
        }
        for (const key of keysToRemove) {
          window.localStorage.removeItem(key);
        }
      } catch (err) {
        console.warn('[focient-store] Non-fatal storage sweep before demo:', err);
      }
    }

    const guestSession: UserSession = {
      id: guestId,
      name: isId ? 'Tamu FoCient' : 'FoCient Guest',
      email: `guest_${Date.now()}@demo.focient.local`,
      avatarUrl: '',
      roleArchetype: 'General',
      occupancy: 'General',
      workingRhythm: 'Steady Pacer',
      schedulingStyle: 'Structured',
      workHourStart: '09:00',
      workHourEnd: '17:00',
      startWorkTime: '09:00',
      endWorkTime: '17:00',
      dailyCapacityMinutes: 480,
      restTimePerTask: 10,
      provider: 'guest',
      isOnboardingCompleted: !shouldStartOnboarding,
      categories: generalCategories,
    };

    activeUserIdRef.current = guestSession.id;
    authClient.setSession(`focient_guest_${Date.now()}`, guestSession);
    setUser(guestSession);
    setIsAuthenticated(true);
    setOnboardingUsername('');
    setNotifications([]);
    setBacklogTasks([]);
    setSelectedOccupancy('General');
    setCategories(generalCategories);
    setStartHour('09:00');
    setEndHour('17:00');
    setSelectedRhythm('Steady Pacer');
    setSelectedStyle('Structured');
    setRestMinutesPerTask(10);
    if (shouldStartOnboarding) {
      setOnboardingStep(1);
      setActiveNavTab('dashboard');
      setAuthView('onboarding');
    } else {
      setOnboardingStep(5);
      setActiveNavTab('dashboard');
      setAuthView('dashboard');
    }

    const todayStr = formatCurrentDate(new Date(), 'en');
    const demoTasks: MobileTask[] = isId
      ? [
          {
            id: `t-demo-1-${Date.now()}`,
            title: 'Selesaikan Laporan Mingguan',
            durationMinutes: 45,
            priority: 'top3',
            energyLevel: 'high',
            status: 'todo',
            categoryName: 'Fokus',
            categoryColor: '#2563EB',
            restMinutes: 10,
            dateDisplay: todayStr,
            startHourDisplay: '09:30',
            focusType: 'High',
            needRestAfter: true,
          },
          {
            id: `t-demo-2-${Date.now()}`,
            title: 'Koordinasi Tim & Diskusi Jadwal',
            durationMinutes: 30,
            priority: 'top3',
            energyLevel: 'medium',
            status: 'todo',
            categoryName: 'Komunikasi',
            categoryColor: '#0284C7',
            restMinutes: 10,
            dateDisplay: todayStr,
            startHourDisplay: '11:00',
            focusType: 'Medium',
            needRestAfter: true,
          },
          {
            id: `t-demo-3-${Date.now()}`,
            title: 'Rapikan Dokumen & Arsip Kerja',
            durationMinutes: 30,
            priority: 'top3',
            energyLevel: 'low',
            status: 'todo',
            categoryName: 'Administrasi',
            categoryColor: '#64748B',
            restMinutes: 10,
            dateDisplay: todayStr,
            startHourDisplay: '14:00',
            focusType: 'Low',
            needRestAfter: true,
          },
          {
            id: `t-demo-4-${Date.now()}`,
            title: 'Jalan Santai & Istirahat Siang',
            durationMinutes: 45,
            priority: 'normal',
            energyLevel: 'low',
            status: 'completed',
            categoryName: 'Pribadi',
            categoryColor: '#059669',
            restMinutes: 0,
            dateDisplay: todayStr,
            startHourDisplay: '12:00',
            focusType: 'Low',
            needRestAfter: false,
          },
          {
            id: `t-demo-5-${Date.now()}`,
            title: 'Cek Email & Tindak Lanjut Pesan',
            durationMinutes: 20,
            priority: 'normal',
            energyLevel: 'low',
            status: 'todo',
            categoryName: 'Administrasi',
            categoryColor: '#64748B',
            restMinutes: 5,
            dateDisplay: todayStr,
            startHourDisplay: '15:00',
            focusType: 'Low',
            needRestAfter: false,
          },
        ]
      : [
          {
            id: `t-demo-1-${Date.now()}`,
            title: 'Complete Weekly Report',
            durationMinutes: 45,
            priority: 'top3',
            energyLevel: 'high',
            status: 'todo',
            categoryName: 'Focus',
            categoryColor: '#2563EB',
            restMinutes: 10,
            dateDisplay: todayStr,
            startHourDisplay: '09:30',
            focusType: 'High',
            needRestAfter: true,
          },
          {
            id: `t-demo-2-${Date.now()}`,
            title: 'Team Sync & Schedule Alignment',
            durationMinutes: 30,
            priority: 'top3',
            energyLevel: 'medium',
            status: 'todo',
            categoryName: 'Sync',
            categoryColor: '#0284C7',
            restMinutes: 10,
            dateDisplay: todayStr,
            startHourDisplay: '11:00',
            focusType: 'Medium',
            needRestAfter: true,
          },
          {
            id: `t-demo-3-${Date.now()}`,
            title: 'Organize Key Documents & Records',
            durationMinutes: 30,
            priority: 'top3',
            energyLevel: 'low',
            status: 'todo',
            categoryName: 'Admin',
            categoryColor: '#64748B',
            restMinutes: 10,
            dateDisplay: todayStr,
            startHourDisplay: '14:00',
            focusType: 'Low',
            needRestAfter: true,
          },
          {
            id: `t-demo-4-${Date.now()}`,
            title: 'Lunch Break & Relaxing Walk',
            durationMinutes: 45,
            priority: 'normal',
            energyLevel: 'low',
            status: 'completed',
            categoryName: 'Personal',
            categoryColor: '#059669',
            restMinutes: 0,
            dateDisplay: todayStr,
            startHourDisplay: '12:00',
            focusType: 'Low',
            needRestAfter: false,
          },
          {
            id: `t-demo-5-${Date.now()}`,
            title: 'Clean Email Inbox & Follow-ups',
            durationMinutes: 20,
            priority: 'normal',
            energyLevel: 'low',
            status: 'todo',
            categoryName: 'Admin',
            categoryColor: '#64748B',
            restMinutes: 5,
            dateDisplay: todayStr,
            startHourDisplay: '15:00',
            focusType: 'Low',
            needRestAfter: false,
          },
        ];

    setTasks(demoTasks);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(`focient_web_tasks_${guestId}`, JSON.stringify(demoTasks));
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }

    const demoBacklog: BacklogTaskItem[] = isId
      ? [
          {
            id: 'backlog-1',
            title: 'Rencanakan Agenda Pekan Depan',
            durationMinutes: 30,
            categoryName: 'Fokus',
            categoryColor: '#2563EB',
            focusType: 'High',
          },
          {
            id: 'backlog-2',
            title: 'Arsip Catatan Rapat Bulanan',
            durationMinutes: 25,
            categoryName: 'Administrasi',
            categoryColor: '#64748B',
            focusType: 'Low',
          },
        ]
      : [
          {
            id: 'backlog-1',
            title: 'Plan Next Week Key Milestones',
            durationMinutes: 30,
            categoryName: 'Focus',
            categoryColor: '#2563EB',
            focusType: 'High',
          },
          {
            id: 'backlog-2',
            title: 'Archive Monthly Meeting Notes',
            durationMinutes: 25,
            categoryName: 'Admin',
            categoryColor: '#64748B',
            focusType: 'Low',
          },
        ];
    setBacklogTasks(demoBacklog);

    if (shouldStartOnboarding) {
      setOnboardingStep(1);
      setActiveNavTab('dashboard');
      setAuthView('onboarding');
      showToast(
        isId
          ? 'Masuk ke Demonstrasi Onboarding FoCient (5 Langkah)'
          : 'Entered FoCient Onboarding Demonstration (5 Steps)',
        'info'
      );
    } else {
      setOnboardingStep(5);
      setActiveNavTab('dashboard');
      setAuthView('dashboard');
      showToast(isId ? 'Masuk sebagai Mode Tamu (Profil Umum)' : 'Signed in with Guest Session (General Role)', 'info');
    }
  }, [language, showToast]);

  const loginWithGoogle = useCallback(
    async (payload?: { credential?: string; supabaseAccessToken?: string }): Promise<boolean> => {
      try {
        const res = await authClient.loginWithGoogle(payload);
        if (res.success && res.user) {
          const isCompleted = Boolean(res.user.isOnboardingCompleted);
          const googleUser: UserSession = {
            ...res.user,
            isOnboardingCompleted: isCompleted,
          };
          setUser(googleUser);
          setIsAuthenticated(true);
          if (isCompleted) {
            setActiveNavTab('dashboard');
            setAuthView('dashboard');
            setOnboardingStep(5);
          } else {
            setActiveNavTab('dashboard');
            setAuthView('onboarding');
            setOnboardingStep(1);
          }
          authClient.setSession(authClient.getToken() || 'focient_token', googleUser);

          // Synchronize profile attributes
          const start = googleUser.workHourStart || googleUser.startWorkTime || '09:00';
          const end = googleUser.workHourEnd || googleUser.endWorkTime || '17:00';
          setStartHour(start);
          setEndHour(end);
          if (googleUser.workingRhythm) setSelectedRhythm(googleUser.workingRhythm);
          if (googleUser.schedulingStyle) setSelectedStyle(googleUser.schedulingStyle);
          if (googleUser.occupancy || googleUser.roleArchetype) {
            setSelectedOccupancy(googleUser.occupancy || googleUser.roleArchetype || null);
          }
          if (googleUser.restTimePerTask !== undefined) {
            setRestMinutesPerTask(googleUser.restTimePerTask);
          }

          loadSettingsFromDb();
          refreshTasksFromDb();

          showToast(
            language === 'id'
              ? `Selamat datang kembali, ${googleUser.name}!`
              : `Welcome back, ${googleUser.name}!`,
            'success'
          );
          return true;
        }
        showToast(res.message || (language === 'id' ? 'Gagal masuk dengan Google' : 'Google sign-in failed'), 'error');
        return false;
      } catch {
        showToast(language === 'id' ? 'Gagal masuk dengan Google' : 'Google sign-in failed', 'error');
        return false;
      }
    },
    [language, showToast, loadSettingsFromDb, refreshTasksFromDb]
  );

  const sendRegistrationOtp = useCallback(async (name: string, email: string, password = ''): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    const pendingData = { name: cleanName, email: cleanEmail, password };

    setPendingRegistration(pendingData);
    authClient.setPendingRegistration(pendingData);
    setOtpEmail(cleanEmail);
    setOtpPurpose('register');
    setIsOtpPending(true);
    setAuthView('otp');

    try {
      const res = await authClient.sendOtp(cleanEmail, cleanName);
      if (res.success) {
        if (res.devCode) {
          const updated = { ...pendingData, devCode: res.devCode };
          setPendingRegistration(updated);
          authClient.setPendingRegistration(updated);
        }
        showToast(
          res.delivered
            ? (language === 'id' ? `Kode OTP verifikasi telah dikirim ke ${cleanEmail}` : `Verification OTP has been sent to ${cleanEmail}`)
            : (language === 'id' ? `Kode OTP telah dibuat untuk ${cleanEmail}` : `Verification OTP generated for ${cleanEmail}`),
          'info'
        );
        return true;
      }
      showToast(res.message || (language === 'id' ? 'Gagal mengirim kode verifikasi' : 'Failed to send verification code'), 'error');
      return false;
    } catch {
      showToast(
        language === 'id' ? `Kode OTP verifikasi telah dikirim ke ${cleanEmail}` : `Verification code sent to ${cleanEmail}`,
        'info'
      );
      return true;
    }
  }, [language, showToast]);

  const resendOtp = useCallback(async (): Promise<boolean> => {
    const emailToUse = otpEmail || pendingRegistration?.email || '';
    if (!emailToUse) return false;
    try {
      const res = await authClient.sendOtp(emailToUse, pendingRegistration?.name || '');
      if (res.devCode && pendingRegistration) {
        const updated = { ...pendingRegistration, devCode: res.devCode };
        setPendingRegistration(updated);
        authClient.setPendingRegistration(updated);
      }
      showToast(
        res.delivered
          ? (language === 'id' ? `Kode baru telah dikirim ke ${emailToUse}` : `A new verification code has been sent to ${emailToUse}`)
          : (language === 'id' ? `Kode baru telah dibuat untuk ${emailToUse}` : `A new verification code generated for ${emailToUse}`),
        'info'
      );
      return res.success;
    } catch {
      showToast(
        language === 'id' ? 'Kode baru telah dikirim' : 'A new verification code has been sent',
        'info'
      );
      return true;
    }
  }, [otpEmail, pendingRegistration, language, showToast]);

  const cleanUser = useCallback(async (email: string): Promise<boolean> => {
    return authClient.cleanUser(email);
  }, []);

  const resetDb = useCallback(async (): Promise<boolean> => {
    return authClient.resetDb();
  }, []);

  const register = useCallback(
    async (name: string, email: string, password = '', overwrite = false): Promise<boolean> => {
      try {
        const res = await authClient.register(name, email, password, overwrite);
        if (res.success && res.user) {
          setUser(res.user);
          setOtpEmail(email);
          setOnboardingUsername(name || email.split('@')[0]);
          setIsAuthenticated(true);
          setSelectedOccupancy(null);
          setCategories([]);
          setSelectedRhythm(null);
          setSelectedStyle(null);
          setStartHour('');
          setEndHour('');
          setQuietHourStart('');
          setQuietHourEnd('');
          setQuietHourEnabled(false);
          setTasks([]);
          setBacklogTasks([]);
          setNotifications([]);
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem('focient_web_tasks');
            window.localStorage.removeItem('focient_notifications');
            if (res.user.id) {
              window.localStorage.removeItem(`focient_web_tasks_${res.user.id}`);
              window.localStorage.removeItem(`focient_notifications_${res.user.id}`);
            }
          }
          setOnboardingStep(1);
          setAuthView('onboarding');
          return true;
        }
        throw new Error(res.message || (language === 'id' ? 'Gagal mendaftar' : 'Registration failed'));
      } catch (err: unknown) {
        throw err;
      }
    },
    [language]
  );

  const verifyOtp = useCallback(async (code: string): Promise<boolean> => {
    if (code.length < 6) {
      showToast(
        language === 'id' ? 'Masukkan kode 6 digit lengkap' : 'Please enter the complete 6-digit code',
        'warning'
      );
      return false;
    }

    if (otpPurpose === 'forgotPassword') {
      setIsOtpPending(false);
      setIsResetPasswordPending(true);
      showToast(
        language === 'id' ? 'Kode terverifikasi. Silakan ubah kata sandi' : 'Code verified. Enter your new password',
        'success'
      );
      return true;
    }

    // Register purpose -> verify OTP code and complete user registration
    const currentPending = pendingRegistration || authClient.getPendingRegistration();
    const emailToUse = otpEmail || currentPending?.email || 'demo@focient.dev';
    const nameToUse = currentPending?.name || onboardingUsername || emailToUse.split('@')[0];
    const passwordToUse = currentPending?.password || '';

    try {
      const res = await authClient.verifyOtp(emailToUse, code, nameToUse, passwordToUse);
      if (res.success && res.user) {
        setIsOtpPending(false);
        setUser(res.user);
        setIsAuthenticated(true);
        setOnboardingStep(1);
        setOnboardingUsername('');
        setSelectedOccupancy(null);
        setCategories([]);
        setSelectedRhythm(null);
        setSelectedStyle(null);
        setStartHour('');
        setEndHour('');
        setRestMinutesPerTask(10);
        setTasks([]);
        setBacklogTasks([]);
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem('focient_web_tasks');
          if (res.user?.id) {
            window.localStorage.removeItem(`focient_web_tasks_${res.user.id}`);
          }
        }
        authClient.clearPendingRegistration();
        showToast(
          language === 'id' ? 'Akun terverifikasi! Mari atur ruang kerja Anda' : 'Account verified! Let’s set up your workspace',
          'success'
        );
        return true;
      }
      showToast(
        res.message || (language === 'id' ? 'Kode OTP tidak cocok' : 'Invalid OTP code'),
        'error'
      );
      return false;
    } catch {
      showToast(
        language === 'id' ? 'Verifikasi gagal. Silakan coba kembali.' : 'Verification failed. Please try again.',
        'error'
      );
      return false;
    }
  }, [otpPurpose, pendingRegistration, otpEmail, onboardingUsername, language, showToast]);

  const forgotPassword = useCallback(async (email: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    setOtpEmail(cleanEmail);
    setOtpPurpose('forgotPassword');
    setIsOtpPending(false);
    setIsResetPasswordPending(true);

    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('focient_reset_email', cleanEmail);
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }

    try {
      await authClient.forgotPassword(cleanEmail);
    } catch (err: unknown) {
      showToast(
        getErrorMessage(
          err,
          language === 'id'
            ? 'Gagal mengirim kode verifikasi pemulihan. Silakan coba lagi.'
            : 'Could not send recovery verification code. Please try again.'
        ),
        'error'
      );
      throw err;
    }

    setAuthView('resetPassword');
    showToast(
      language === 'id'
        ? `Jika email ${cleanEmail} terdaftar, kode verifikasi 6 digit telah dikirim ke kotak masuk Anda.`
        : `If ${cleanEmail} is registered, a 6-digit verification code has been sent to your inbox.`,
      'info'
    );
    return true;
  }, [language, showToast]);

  const resetPassword = useCallback(async (newPassword: string, otpCode = ''): Promise<boolean> => {
    const emailToUse =
      otpEmail ||
      (typeof window !== 'undefined' ? sessionStorage.getItem('focient_reset_email') : null) ||
      '';

    if (!emailToUse) {
      showToast(
        language === 'id'
          ? 'Email tidak ditemukan. Silakan masukkan email di halaman lupa kata sandi.'
          : 'Email not found. Please re-enter your email in forgot password.',
        'error'
      );
      setAuthView('forgotPassword');
      return false;
    }

    if (!/^\d{6}$/.test(otpCode.trim())) {
      showToast(
        language === 'id'
          ? 'Kode verifikasi 6 digit wajib diisi.'
          : 'A valid 6-digit verification code is required.',
        'error'
      );
      return false;
    }

    try {
      await authClient.resetPassword(emailToUse, newPassword, otpCode.trim());
      setIsResetPasswordPending(false);
      setAuthView('login');
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('focient_reset_email');
        } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
      }
      showToast(
        language === 'id'
          ? 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.'
          : 'Password updated successfully. Please log in with your new password.',
        'success'
      );
      return true;
    } catch (err: unknown) {
      showToast(
        getErrorMessage(
          err,
          language === 'id' ? 'Gagal memperbarui kata sandi' : 'Failed to update password'
        ),
        'error'
      );
      return false;
    }
  }, [otpEmail, language, showToast]);

  const cancelOtp = useCallback(() => {
    setIsOtpPending(false);
    setIsResetPasswordPending(false);
    setAuthView('login');
  }, []);

  const startOnboarding = useCallback(() => {
    setOnboardingStep(1);
    setAuthView('register');
  }, []);

  const logout = useCallback(async () => {
    await authClient.logout();
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('[focient-store] Non-fatal Supabase signOut on logout:', err);
    }
    authClient.clearSession();
    const currentUserId = user?.id;
    setUser(null);
    setIsAuthenticated(false);
    setIsOtpPending(false);
    setIsResetPasswordPending(false);
    setOnboardingStep(1);
    setActiveNavTab('dashboard');
    setAuthView('landing');
    setTasks([]);
    setBacklogTasks([]);
    setCategories([]);
    setNotifications([]);
    setSelectedOccupancy(null);
    setSelectedRhythm(null);
    setSelectedStyle(null);
    setStartHour('');
    setEndHour('');
    setRestMinutesPerTask(10);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('focient_web_tasks');
        window.localStorage.removeItem('focient_web_backlog');
        window.localStorage.removeItem('focient_notifications');
        if (currentUserId) {
          window.localStorage.removeItem(`focient_notifications_${currentUserId}`);
          window.localStorage.removeItem(`focient_web_tasks_${currentUserId}`);
        }
        // Sweep any per-user cached task/notification keys so shared devices retain zero PII
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (
            key &&
            (key.startsWith('focient_web_tasks_') ||
              key.startsWith('focient_notifications_') ||
              key.startsWith('focient_web_backlog_'))
          ) {
            keysToRemove.push(key);
          }
        }
        for (const key of keysToRemove) {
          window.localStorage.removeItem(key);
        }
        window.sessionStorage.clear();
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
      if (typeof document !== 'undefined') {
        document.title = 'FoCient';
      }
    }
    showToast(language === 'id' ? 'Berhasil keluar dari akun' : 'Logged out successfully', 'info');
  }, [user?.id, language, showToast]);

  const deleteAccount = useCallback(async (): Promise<boolean> => {
    const currentUser = user || authClient.getUser();
    if (!isGuestUser(currentUser)) {
      const result = await authClient.deleteAccount();
      if (!result.success) {
        showToast(
          result.message ||
            (language === 'id'
              ? 'Tidak dapat menghapus akun saat ini. Silakan coba lagi.'
              : 'Could not delete your account right now. Please try again.'),
          'error'
        );
        return false;
      }
    }
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('[focient-store] Non-fatal Supabase signOut on deleteAccount:', err);
    }
    authClient.clearSession();
    setUser(null);
    setIsAuthenticated(false);
    setIsOtpPending(false);
    setIsResetPasswordPending(false);
    setOnboardingStep(1);
    setActiveNavTab('dashboard');
    setAuthView('landing');
    setTasks([]);
    setBacklogTasks([]);
    setCategories([]);
    setNotifications([]);
    setSelectedOccupancy(null);
    setSelectedRhythm(null);
    setSelectedStyle(null);
    setStartHour('');
    setEndHour('');
    setRestMinutesPerTask(10);
    if (typeof window !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (key && key.startsWith('focient_')) {
            keysToRemove.push(key);
          }
        }
        for (const key of keysToRemove) {
          window.localStorage.removeItem(key);
        }
        window.sessionStorage.clear();
      } catch (err) {
        console.warn('[focient-store] Non-fatal storage clear on deleteAccount:', err);
      }
    }
    showToast(
      language === 'id'
        ? 'Akun dan data Anda telah dihapus permanen.'
        : 'Your account and data have been permanently deleted.',
      'info'
    );
    return true;
  }, [user, language, showToast]);

  // Onboarding actions
  const addCategory = useCallback((cat: WorkspaceCategory) => {
    setCategories((prev) => (prev.some((c) => c.name.toLowerCase() === cat.name.toLowerCase()) ? prev : [...prev, cat]));
  }, []);

  const updateCategory = useCallback((cat: WorkspaceCategory) => {
    setCategories((prev) => prev.map((c) => (c.id === cat.id ? { ...c, ...cat } : c)));
  }, []);

  const removeCategory = useCallback((id: string) => {
    setCategories((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((c) => c.id !== id);
    });
  }, []);

  const handleSetSelectedRhythm = useCallback((rhythm: string | null) => {
    setSelectedRhythm(rhythm);
    if (rhythm === 'Early Bird') {
      setFocusHourStart('07:00');
      setFocusHourEnd('12:00');
    } else if (rhythm === 'Steady Pacer') {
      setFocusHourStart('09:00');
      setFocusHourEnd('15:00');
    } else if (rhythm === 'Night Owl') {
      setFocusHourStart('18:00');
      setFocusHourEnd('00:00');
    }
    setUser((prev) => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        workingRhythm: rhythm || prev.workingRhythm,
      };
      // Quietly update cached user without firing focient:auth-changed
      // (avoids resetting in-progress onboardingStep back to Step 1!)
      authClient.updateStoredUser(updated);
      return updated;
    });
  }, []);

  const setQuietHours = useCallback((start: string, end: string, enabled: boolean = true) => {
    setQuietHourStart(start);
    setQuietHourEnd(end);
    setQuietHourEnabled(enabled);
    setUser((prev) => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        quietHourStart: start,
        quietHourEnd: end,
        quietHourEnabled: enabled,
      };
      authClient.updateStoredUser(updated);
      return updated;
    });
  }, []);

  const setTimeAllocation = useCallback((
    start: string,
    end: string,
    rest: number,
    focusStart?: string,
    focusEnd?: string,
    quietStart?: string,
    quietEnd?: string,
    quietEnabled?: boolean
  ) => {
    setStartHour(start);
    setEndHour(end);
    setRestMinutesPerTask(rest);
    if (focusStart) setFocusHourStart(focusStart);
    if (focusEnd) setFocusHourEnd(focusEnd);
    if (quietStart !== undefined) setQuietHourStart(quietStart);
    if (quietEnd !== undefined) setQuietHourEnd(quietEnd);
    if (quietEnabled !== undefined) setQuietHourEnabled(quietEnabled);
    setUser((prev) => {
      if (!prev) return prev;
      const capacity = calculateCapacityMinutes(start, end);
      return {
        ...prev,
        startWorkTime: start,
        endWorkTime: end,
        workHourStart: start,
        workHourEnd: end,
        restTimePerTask: rest,
        dailyCapacityMinutes: capacity,
        ...(quietStart !== undefined ? { quietHourStart: quietStart } : {}),
        ...(quietEnd !== undefined ? { quietHourEnd: quietEnd } : {}),
        ...(quietEnabled !== undefined ? { quietHourEnabled: quietEnabled } : {}),
      };
    });
  }, []);

  const completeOnboarding = useCallback(async () => {
    const computedCapacity = calculateCapacityMinutes(startHour, endHour);
    const categoryObjects =
      categories.length > 0
        ? categories.map((c) => ({
            name: c.name,
            colorHex: c.colorHex,
            focusType: resolveCategoryFocusType(c),
            isDefault: Boolean(c.isDefault),
          }))
        : (language === 'id' ? kOccupancyCategoryTemplatesId.General : kOccupancyCategoryTemplates.General).map((c) => ({
            name: c.name,
            colorHex: c.colorHex,
            focusType: c.focusType,
            isDefault: true,
          }));
    const categoryNames = categoryObjects.map((c) => c.name);
    const token = authClient.getToken();

    // 1. Optimistic immediate transition (0ms latency for button click response)
    const baseUser: Partial<UserSession> & { id: string; email: string; name: string } = user || {
      id: 'usr_' + Date.now(),
      email: 'user@focient.app',
      name: onboardingUsername || 'FoCient Member',
      username: onboardingUsername ? onboardingUsername.toLowerCase().replace(/\s+/g, '') : 'member',
      workHourStart: '09:00',
      workHourEnd: '17:00',
      dailyCapacityMinutes: computedCapacity,
    };
    const updatedUser: UserSession = {
      ...baseUser,
      name: onboardingUsername || baseUser.name,
      roleArchetype: selectedOccupancy || baseUser.roleArchetype || 'General',
      occupancy: selectedOccupancy || baseUser.occupancy || 'General',
      workingRhythm: selectedRhythm || baseUser.workingRhythm || 'Early Bird',
      schedulingStyle: selectedStyle || baseUser.schedulingStyle || 'Structured',
      startWorkTime: startHour || baseUser.workHourStart || '09:00',
      endWorkTime: endHour || baseUser.workHourEnd || '17:00',
      workHourStart: startHour || baseUser.workHourStart || '09:00',
      workHourEnd: endHour || baseUser.workHourEnd || '17:00',
      restTimePerTask: restMinutesPerTask,
      dailyCapacityMinutes: computedCapacity,
      quietHourStart: quietHourStart || baseUser.quietHourStart || '22:00',
      quietHourEnd: quietHourEnd || baseUser.quietHourEnd || '07:00',
      quietHourEnabled: quietHourEnabled !== undefined ? quietHourEnabled : true,
      isOnboardingCompleted: true,
    };
    setUser(updatedUser);
    authClient.setSession(token || 'focient_token', updatedUser);

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(`focient_web_tasks_${updatedUser.id}`, JSON.stringify(tasks));
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }

    setOnboardingStep(5);
    setActiveNavTab('dashboard');
    setAuthView('dashboard');
    showToast(
      language === 'id'
        ? 'Setup ruang kerja selesai! Selamat berfokus tanpa rasa bersalah.'
        : 'Workspace ready! Enjoy your guilt-free focus journey.',
      'success'
    );

    // 2. Background persistence to server / DB (strictly skipped for isolated Demo/Guest sessions)
    if (isGuestUser(updatedUser)) {
      return;
    }

    const payload = {
      job: selectedOccupancy || user?.roleArchetype || 'General',
      roleArchetype: selectedOccupancy || user?.roleArchetype || 'General',
      occupancy: selectedOccupancy || user?.roleArchetype || 'General',
      workHoursLimit: computedCapacity / 60 || 8,
      startWorkTime: startHour || '09:00',
      endWorkTime: endHour || '17:00',
      selectedCategories: categoryObjects,
      workingRhythm: selectedRhythm || 'Early Bird',
      schedulingStyle: selectedStyle || 'Structured',
      restTimeMinutesPerTask: restMinutesPerTask,
      restTimePerTask: restMinutesPerTask,
      quietHourStart: quietHourStart || '22:00',
      quietHourEnd: quietHourEnd || '07:00',
      quietHourEnabled,
    };

    try {
      fetch('/api/onboarding/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      }).catch((err) => {
        console.warn('Background sync on complete onboarding warning:', err);
      });
    } catch (err) {
      console.warn('Failed to post /api/onboarding/complete:', err);
    }
  }, [user, onboardingUsername, selectedOccupancy, selectedRhythm, selectedStyle, startHour, endHour, categories, restMinutesPerTask, quietHourStart, quietHourEnd, quietHourEnabled, tasks, language, showToast]);

  // -------------------------------------------------------------
  // PWA & WEB NOTIFICATIONS ENGINE
  // -------------------------------------------------------------
  // New accounts strictly start with 0 notifications
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [isNotificationPanelOpen, setIsNotificationPanelOpen] = useState(false);
  const [pwaPermission, setPwaPermission] = useState<NotificationPermission>('default');

  // Load notifications from localStorage and API on mount / authentication change
  useEffect(() => {
    if (typeof window !== 'undefined') {
      registerPwaServiceWorker();
      const currentPerm = getNotificationPermission();
      setPwaPermission(currentPerm);
      if (currentPerm === 'granted' && !isGuestUser(user || authClient.getUser())) {
        const activeToken = authClient.getToken() || undefined;
        syncPushSubscriptionIfGranted(activeToken).catch(() => {});
      }

      if (!isAuthenticated) {
        setNotifications([]);
        return;
      }

      try {
        const userScopedKey = user?.id ? `focient_notifications_${user.id}` : null;
        const saved = userScopedKey ? localStorage.getItem(userScopedKey) : null;
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setNotifications(parsed.filter((n) => n && n.category !== 'workload'));
          }
        }
      } catch (e) {
        // fallback
      }

      // Fetch from API in background only when logged in as a real (non-guest) account
      if (!isGuestUser(user || authClient.getUser())) {
        fetch('/api/notifications', { credentials: 'include' })
          .then((res) => res.json())
          .then((data) => {
            if (isGuestUser(authClient.getUser())) return;
            if (data?.success && Array.isArray(data.notifications) && data.notifications.length > 0) {
              setNotifications(
                data.notifications.filter((n: AppNotification) => n && n.category !== 'workload')
              );
            }
          })
          .catch(() => {});
      }

      const syncLivePermission = () => {
        setPwaPermission(getNotificationPermission());
      };
      window.addEventListener('focus', syncLivePermission);
      document.addEventListener('visibilitychange', syncLivePermission);
      return () => {
        window.removeEventListener('focus', syncLivePermission);
        document.removeEventListener('visibilitychange', syncLivePermission);
      };
    }
  }, [isAuthenticated, user?.id]);

  // Sync to localStorage (strictly scoped to user.id)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (!isAuthenticated || !user?.id) return;
      try {
        localStorage.setItem(`focient_notifications_${user.id}`, JSON.stringify(notifications));
        localStorage.removeItem('focient_notifications');
      } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
    }
  }, [notifications, isAuthenticated, user?.id]);

  const unreadNotificationCount = useMemo(() => {
    if (!isAuthenticated) return 0;
    return notifications.filter((n) => !n.read && n.category !== 'workload').length;
  }, [notifications, isAuthenticated]);

  // Synchronize browser tab title strictly formatted as "[nama page] - FoCient", or "FoCient" on landing page
  // Zero decorative icons or emojis (no bell/alert icons)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
    const newTitle = resolveDocumentTitle({
      authView,
      activeNavTab,
      inspectorView,
      language,
      isAuthenticated,
      pathname: currentPath,
    });
    document.title = newTitle;
  }, [authView, activeNavTab, inspectorView, language, isAuthenticated]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const currentPath = window.location.pathname;
      const newTitle = resolveDocumentTitle({
        authView,
        activeNavTab,
        inspectorView,
        language,
        isAuthenticated,
        pathname: currentPath,
      });
      document.title = newTitle;
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [authView, activeNavTab, inspectorView, language, isAuthenticated]);

  const openNotificationPanel = useCallback(() => setIsNotificationPanelOpen(true), []);
  const closeNotificationPanel = useCallback(() => setIsNotificationPanelOpen(false), []);
  const toggleNotificationPanel = useCallback(() => setIsNotificationPanelOpen((prev) => !prev), []);

  const markNotificationAsRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (isGuestUser(authClient.getUser())) return;
    fetch('/api/notifications', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    }).catch(() => {});
  }, []);

  const markAllNotificationsAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (isGuestUser(authClient.getUser())) return;
    fetch('/api/notifications', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ readAll: true }),
    }).catch(() => {});
  }, []);

  const deleteNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (isGuestUser(authClient.getUser())) return;
    fetch(`/api/notifications?id=${id}`, { method: 'DELETE', credentials: 'include' }).catch(() => {});
  }, []);

  const recentDispatchedNotifsRef = useRef<Map<string, number>>(new Map());

  const addAppNotification = useCallback(
    (notif: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => {
      if (!isAuthenticated) return;

      const notifKey = `${notif.category}:${notif.title}:${notif.message}`;
      const now = Date.now();
      const lastDispatched = recentDispatchedNotifsRef.current.get(notifKey) || 0;

      // Strictly prevent duplicate notifications for the exact same event within 3 seconds
      if (now - lastDispatched < 3000) {
        return;
      }
      recentDispatchedNotifsRef.current.set(notifKey, now);

      const newNotification: AppNotification = {
        ...notif,
        id: `notif-${now}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        read: false,
      };

      setNotifications((prev) => {
        // Prevent duplicate entries in state
        const isDuplicate = prev.some(
          (n) =>
            n.title === notif.title &&
            n.message === notif.message &&
            Math.abs(now - new Date(n.createdAt).getTime()) < 3000
        );
        if (isDuplicate) {
          return prev;
        }
        return [newNotification, ...prev];
      });



      if (!isGuestUser(authClient.getUser())) {
        fetch('/api/notifications', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: notif.title,
            message: notif.message,
            category: notif.category,
          }),
        }).catch(() => {});
      }
    },
    [isAuthenticated]
  );

  // Task actions with Real-Time Database Synchronization
  const addTask = useCallback(
    (newTask: Omit<MobileTask, 'id'> & { id?: string }): boolean => {
      // Normalize & validate startHourDisplay for scheduled tasks (prevents "16:", "0", "68:8")
      let sanitizedStartHour = newTask.startHourDisplay || '';
      if (!newTask.isBacklog) {
        const normalized = normalizeTime24Input(sanitizedStartHour);
        if (!normalized || !isValidTime24(normalized)) {
          showToast(
            language === 'id'
              ? 'Format jam mulai tidak valid. Gunakan format 24 jam (00:00 - 23:59).'
              : 'Invalid start time format. Please use 24-hour format (00:00 - 23:59).',
            'error'
          );
          return false;
        }
        sanitizedStartHour = normalized;
      }

      // If task is scheduled and quiet hours are active, prevent scheduling inside quiet hours
      if (
        !newTask.isBacklog &&
        sanitizedStartHour &&
        quietHourEnabled &&
        isTimeOverlappingQuietHours(sanitizedStartHour, newTask.durationMinutes, quietHourStart, quietHourEnd, quietHourEnabled)
      ) {
        showToast(
          language === 'id'
            ? `Waktu tugas (${sanitizedStartHour}) berada dalam Jam Tenang (${quietHourStart} - ${quietHourEnd}) untuk istirahat. Tugas tidak dapat ditambahkan.`
            : `Task time (${sanitizedStartHour}) overlaps with Quiet Hours (${quietHourStart} - ${quietHourEnd}) reserved for rest. Task cannot be scheduled.`,
          'error'
        );
        return false;
      }

      // Prevention & Adaptive Overlap System: Handle overlapping tasks on the same date
      let autoShiftedConflictPatch: MobileTask | null = null;
      if (!newTask.isBacklog && sanitizedStartHour && newTask.dateDisplay) {
        const tStartMin = parseTime24ToMinutes(sanitizedStartHour);
        if (tStartMin !== null) {
          const tEndMin = tStartMin + (newTask.durationMinutes || 30);
          const targetISODate = normalizeToISODate(newTask.dateDisplay);
          const targetDateObj = /^\d{4}-\d{2}-\d{2}$/.test(targetISODate)
            ? new Date(`${targetISODate}T00:00:00`)
            : parseDateString(newTask.dateDisplay) || new Date();

          const conflict = tasks.find((t) => {
            if (t.isBacklog || isTaskCompletedOnDate(t, targetDateObj) || !t.startHourDisplay || !t.dateDisplay) return false;
            if (!isTaskOnDate(t.dateDisplay, targetDateObj, t)) return false;
            const exStart = parseTime24ToMinutes(t.startHourDisplay);
            if (exStart === null) return false;
            const exEnd = exStart + (t.durationMinutes || 30);
            return tStartMin < exEnd && tEndMin > exStart;
          });

          if (conflict) {
            const newTaskRest = newTask.restMinutes ?? (restMinutesPerTask || 10);
            const candidateMinAfterNew = tEndMin + newTaskRest;
            const canAutoShiftConflict =
              adaptiveRescheduleMode === 'auto_shift_non_top3' &&
              conflict.priority !== 'top3' &&
              conflict.status !== 'inProgress' &&
              !conflict.isRecurring &&
              candidateMinAfterNew + (conflict.durationMinutes || 30) <= 23 * 60 + 59;

            if (canAutoShiftConflict) {
              const shiftedHH = String(Math.floor(candidateMinAfterNew / 60)).padStart(2, '0');
              const shiftedMM = String(candidateMinAfterNew % 60).padStart(2, '0');
              const shiftedSlot = `${shiftedHH}:${shiftedMM}`;
              const overlapsQuiet =
                quietHourEnabled &&
                isTimeOverlappingQuietHours(
                  shiftedSlot,
                  conflict.durationMinutes || 30,
                  quietHourStart,
                  quietHourEnd,
                  quietHourEnabled
                );
              const collidesWithAnother = tasks.some((other) => {
                if (
                  other.id === conflict.id ||
                  other.isBacklog ||
                  isTaskCompletedOnDate(other, targetDateObj) ||
                  !other.startHourDisplay ||
                  !other.dateDisplay
                ) {
                  return false;
                }
                if (!isTaskOnDate(other.dateDisplay, targetDateObj, other)) return false;
                const oStart = parseTime24ToMinutes(other.startHourDisplay);
                if (oStart === null) return false;
                const oEnd = oStart + (other.durationMinutes || 30);
                return candidateMinAfterNew < oEnd && candidateMinAfterNew + (conflict.durationMinutes || 30) > oStart;
              });

              if (!overlapsQuiet && !collidesWithAnother) {
                autoShiftedConflictPatch = {
                  ...conflict,
                  startHourDisplay: shiftedSlot,
                  rescheduleCount: (conflict.rescheduleCount ?? 0) + 1,
                  lastRescheduledAt: new Date().toISOString(),
                };
              }
            }

            if (!autoShiftedConflictPatch) {
              const exStart = parseTime24ToMinutes(conflict.startHourDisplay) ?? 0;
              const exDuration = conflict.durationMinutes || 30;
              const exBuffer = conflict.restMinutes ?? (restMinutesPerTask || 10);
              const freeMin = exStart + exDuration + exBuffer;
              const effQStart = quietHourStart || user?.quietHourStart || '22:00';
              const effQEnd = quietHourEnd || user?.quietHourEnd || '07:00';
              const fallbackStart = user?.workHourStart || user?.startWorkTime || startHour || '09:00';
              let suggestedSlot = fallbackStart;
              if (freeMin + (newTask.durationMinutes || 30) <= 23 * 60 + 55) {
                const candSlot = `${String(Math.floor(freeMin / 60)).padStart(2, '0')}:${String(freeMin % 60).padStart(2, '0')}`;
                if (
                  !quietHourEnabled ||
                  !isTimeOverlappingQuietHours(candSlot, newTask.durationMinutes || 30, effQStart, effQEnd, true)
                ) {
                  suggestedSlot = candSlot;
                }
              }

              showToast(
                language === 'id'
                  ? `Jadwal bentrok: Tugas "${conflict.title}" sudah dijadwalkan pada jam ${conflict.startHourDisplay}. Saran waktu: Kerjakan pada jam ${suggestedSlot}.`
                  : `Schedule conflict: Task "${conflict.title}" is already scheduled at ${conflict.startHourDisplay}. Suggested time: Work at ${suggestedSlot}.`,
                'error'
              );
              return false;
            }
          }
        }
      }

      // If linked to an existing predecessor task, ensure both belong to the same linkedGroupId
      let resolvedGroupId = newTask.linkedGroupId;
      let resolvedGroupTitle = newTask.linkedGroupTitle;
      let resolvedLinkedOrder = newTask.linkedOrder;
      let predecessorPatch: MobileTask | null = null;

      if (newTask.dependsOnTaskId) {
        const pred = tasks.find((t) => t.id === newTask.dependsOnTaskId);
        if (pred) {
          resolvedGroupId = resolvedGroupId || pred.linkedGroupId || `grp_${pred.id}`;
          resolvedGroupTitle = resolvedGroupTitle || pred.linkedGroupTitle || pred.title;
          const sameGroupTasks = tasks.filter(
            (t) => t.linkedGroupId === resolvedGroupId || t.id === pred.id
          );
          const maxOrder = sameGroupTasks.reduce((m, t) => Math.max(m, t.linkedOrder ?? 1), 1);
          resolvedLinkedOrder = resolvedLinkedOrder ?? maxOrder + 1;
          if (!pred.linkedGroupId) {
            predecessorPatch = {
              ...pred,
              linkedGroupId: resolvedGroupId,
              linkedGroupTitle: resolvedGroupTitle,
              linkedOrder: pred.linkedOrder ?? 1,
            };
          }
        }
      }

      const task: MobileTask = {
        ...newTask,
        startHourDisplay: newTask.isBacklog ? '' : sanitizedStartHour,
        id: newTask.id || `task-${Date.now()}`,
        plannedDateDisplay: newTask.plannedDateDisplay || (newTask.isBacklog ? '' : newTask.dateDisplay),
        plannedStartHourDisplay: newTask.plannedStartHourDisplay || (newTask.isBacklog ? '' : sanitizedStartHour),
        plannedDurationMinutes: newTask.plannedDurationMinutes ?? newTask.durationMinutes,
        rescheduleCount: newTask.rescheduleCount ?? 0,
        linkedGroupId: resolvedGroupId,
        linkedGroupTitle: resolvedGroupTitle,
        linkedOrder: resolvedLinkedOrder,
      };
      setTasks((prev) => {
        let base = predecessorPatch
          ? prev.map((t) => (t.id === predecessorPatch!.id ? predecessorPatch! : t))
          : prev;
        if (autoShiftedConflictPatch) {
          base = base.map((t) => (t.id === autoShiftedConflictPatch!.id ? autoShiftedConflictPatch! : t));
        }
        return task.isBacklog
          ? [task, ...base]
          : enforceTop3QuotaForDate([task, ...base], task.dateDisplay, deepFocusCategoryNames);
      });

      if (autoShiftedConflictPatch) {
        showToast(
          language === 'id'
            ? `Tugas reguler "${autoShiftedConflictPatch.title}" otomatis digeser ke ${autoShiftedConflictPatch.startHourDisplay}.`
            : `Regular task "${autoShiftedConflictPatch.title}" was automatically shifted to ${autoShiftedConflictPatch.startHourDisplay}.`,
          'info'
        );
        if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
          const token = authClient.getToken();
          fetch(`/api/tasks/${autoShiftedConflictPatch.id}`, {
            method: 'PUT',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              startHourDisplay: autoShiftedConflictPatch.startHourDisplay,
              rescheduleCount: autoShiftedConflictPatch.rescheduleCount,
              lastRescheduledAt: autoShiftedConflictPatch.lastRescheduledAt,
            }),
          }).catch((err) => {
            console.warn('[FocientStore] Auto-shifted task sync deferred:', err);
          });
        }
      }

      if (predecessorPatch && typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        fetch(`/api/tasks/${predecessorPatch.id}`, {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            linkedGroupId: predecessorPatch.linkedGroupId,
            linkedGroupTitle: predecessorPatch.linkedGroupTitle,
            linkedOrder: predecessorPatch.linkedOrder,
          }),
        }).catch((err) => {
          console.warn('[FocientStore] Predecessor link sync deferred:', err);
        });
      }

      if (task.isBacklog) {
        setBacklogTasks((prev) => {
          const next = [
            {
              id: task.id,
              title: task.title,
              durationMinutes: task.durationMinutes,
              categoryName: task.categoryName,
              categoryColor: task.categoryColor,
              focusType: task.focusType,
              restMinutes: task.restMinutes,
            },
            ...prev.filter((b) => b.id !== task.id),
          ];
          if (typeof window !== 'undefined') {
            try {
              const activeUserId = user?.id || authClient.getUser()?.id;
              if (activeUserId) {
                window.localStorage.setItem(`focient_web_backlog_${activeUserId}`, JSON.stringify(next));
              }
            } catch (err) {
              console.warn('[focient-store] Non-fatal operation error:', err);
            }
          }
          return next;
        });
      }

      // Asynchronous Real-Time Database Persistence
      if (typeof window !== 'undefined') {
        const token = authClient.getToken();
        const activeUser = user || authClient.getUser();
        if (activeUser?.id) {
          try {
            const currentStored = window.localStorage.getItem(`focient_web_tasks_${activeUser.id}`);
            const list: MobileTask[] = currentStored ? (JSON.parse(currentStored) as MobileTask[]) : [];
            window.localStorage.setItem(`focient_web_tasks_${activeUser.id}`, JSON.stringify([task, ...list.filter((t) => t.id !== task.id)]));
          } catch (err) {
        console.warn('[focient-store] Non-fatal operation error:', err);
      }
        }

        if (!isGuestUser(activeUser)) {
          fetch('/api/tasks', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(task),
          })
            .then(async (res) => {
              if (!res.ok && res.status >= 400 && res.status !== 401) {
                const errBody = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
                setTasks((prev) => prev.filter((t) => t.id !== task.id));
                if (activeUser?.id) {
                  try {
                    const stored = window.localStorage.getItem(`focient_web_tasks_${activeUser.id}`);
                    if (stored) {
                      const parsed = JSON.parse(stored) as MobileTask[];
                      window.localStorage.setItem(
                        `focient_web_tasks_${activeUser.id}`,
                        JSON.stringify(parsed.filter((t) => t.id !== task.id))
                      );
                    }
                  } catch (storageErr) {
                    console.warn('[FocientStore] Failed to roll back local task cache:', storageErr);
                  }
                }
                showToast(
                  errBody?.message ||
                    (language === 'id'
                      ? 'Tugas belum dapat disimpan ke database. Silakan coba lagi.'
                      : 'Task could not be saved to the database. Please try again.'),
                  'warning'
                );
              }
            })
            .catch((err) => {
              console.warn('[FocientStore] addTask background sync deferred:', err);
            });
        }
      }

      showToast(
        language === 'id'
          ? (task.isBacklog
              ? `Tugas "${task.title}" disimpan ke antrean tugas.`
              : `Tugas "${task.title}" ditambahkan ke jadwal.`)
          : (task.isBacklog
              ? `Task "${task.title}" saved to Later List.`
              : `Task "${task.title}" added to schedule.`),
        'success'
      );
      return true;
    },
    [
      language,
      showToast,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      user,
      tasks,
      restMinutesPerTask,
      adaptiveRescheduleMode,
      deepFocusCategoryNames,
    ]
  );

  const updateTask = useCallback(
    (
      updated: MobileTask,
      options?: {
        recurringEditScope?: RecurringEditScope;
        occurrenceDateISO?: string;
      }
    ): boolean => {
      const existingBeforeUpdate = tasks.find((t) => t.id === updated.id);
      // Completed Task Immutability Guard: completed tasks are final historical execution records and cannot be edited.
      if (existingBeforeUpdate?.status === 'completed' || updated.status === 'completed') {
        showToast(
          language === 'id'
            ? 'Tugas yang sudah selesai bersifat final dan tidak dapat diubah.'
            : 'Completed tasks are final and cannot be modified.',
          'info'
        );
        return false;
      }

      const effectiveCheckDateStr =
        (existingBeforeUpdate?.isRecurring && options?.occurrenceDateISO) ||
        updated.dateDisplay;

      // If task is scheduled and quiet hours are active, prevent scheduling inside quiet hours
      if (
        !updated.isBacklog &&
        updated.startHourDisplay &&
        quietHourEnabled &&
        isTimeOverlappingQuietHours(updated.startHourDisplay, updated.durationMinutes, quietHourStart, quietHourEnd, quietHourEnabled)
      ) {
        showToast(
          language === 'id'
            ? `Waktu tugas (${updated.startHourDisplay}) berada dalam Jam Tenang (${quietHourStart} - ${quietHourEnd}) untuk istirahat. Tugas tidak dapat diperbarui ke jam tersebut.`
            : `Task time (${updated.startHourDisplay}) overlaps with Quiet Hours (${quietHourStart} - ${quietHourEnd}) reserved for rest. Cannot reschedule to quiet hours.`,
          'error'
        );
        return false;
      }

      // Prevention System: Prevent scheduling overlapping tasks on the same date (including recurring tasks)
      if (!updated.isBacklog && updated.startHourDisplay && effectiveCheckDateStr) {
        const tStartMin = parseTime24ToMinutes(updated.startHourDisplay);
        if (tStartMin !== null) {
          const tEndMin = tStartMin + (updated.durationMinutes || 30);
          const targetISODate = normalizeToISODate(effectiveCheckDateStr);
          const targetDateObj = /^\d{4}-\d{2}-\d{2}$/.test(targetISODate)
            ? new Date(`${targetISODate}T00:00:00`)
            : parseDateString(effectiveCheckDateStr) || new Date();

          const conflict = tasks.find((t) => {
            if (t.id === updated.id) return false;
            if (t.isBacklog || isTaskCompletedOnDate(t, targetDateObj) || !t.startHourDisplay || !t.dateDisplay) return false;
            if (!isTaskOnDate(t.dateDisplay, targetDateObj, t)) return false;
            const exStart = parseTime24ToMinutes(t.startHourDisplay);
            if (exStart === null) return false;
            const exEnd = exStart + (t.durationMinutes || 30);
            return tStartMin < exEnd && tEndMin > exStart;
          });

          if (conflict) {
            const exStart = parseTime24ToMinutes(conflict.startHourDisplay) ?? 0;
            const exDuration = conflict.durationMinutes || 30;
            const exBuffer = conflict.restMinutes ?? (restMinutesPerTask || 10);
            const freeMin = exStart + exDuration + exBuffer;
            const effQStart = quietHourStart || user?.quietHourStart || '22:00';
            const effQEnd = quietHourEnd || user?.quietHourEnd || '07:00';
            const fallbackStart = user?.workHourStart || user?.startWorkTime || startHour || '09:00';
            let suggestedSlot = fallbackStart;
            if (freeMin + (updated.durationMinutes || 30) <= 23 * 60 + 55) {
              const candSlot = `${String(Math.floor(freeMin / 60)).padStart(2, '0')}:${String(freeMin % 60).padStart(2, '0')}`;
              if (
                !quietHourEnabled ||
                !isTimeOverlappingQuietHours(candSlot, updated.durationMinutes || 30, effQStart, effQEnd, true)
              ) {
                suggestedSlot = candSlot;
              }
            }

            showToast(
              language === 'id'
                ? `Jadwal bentrok: Tugas "${conflict.title}" sudah dijadwalkan pada jam ${conflict.startHourDisplay}. Saran waktu: Kerjakan pada jam ${suggestedSlot}.`
                : `Schedule conflict: Task "${conflict.title}" is already scheduled at ${conflict.startHourDisplay}. Suggested time: Work at ${suggestedSlot}.`,
              'error'
            );
            return false;
          }
        }
      }

      const scheduleChangedManually = Boolean(
        existingBeforeUpdate &&
          ((updated.startHourDisplay || '') !== (existingBeforeUpdate.startHourDisplay || '') ||
            normalizeToISODate(updated.dateDisplay || '') !==
              normalizeToISODate(existingBeforeUpdate.dateDisplay || ''))
      );

      let resolvedLinkedGroupId = updated.linkedGroupId;
      let resolvedLinkedGroupTitle = updated.linkedGroupTitle;
      let resolvedLinkedOrder = updated.linkedOrder;
      let predecessorPatch: MobileTask | null = null;
      let orphanPeerCleanup: MobileTask | null = null;

      if (updated.dependsOnTaskId && updated.dependsOnTaskId !== updated.id) {
        const pred = tasks.find((t) => t.id === updated.dependsOnTaskId);
        if (pred) {
          resolvedLinkedGroupId = resolvedLinkedGroupId || pred.linkedGroupId || `grp_${pred.id}`;
          resolvedLinkedGroupTitle = resolvedLinkedGroupTitle || pred.linkedGroupTitle || pred.title;
          const groupPeers = tasks.filter(
            (t) => t.id !== updated.id && (t.linkedGroupId === resolvedLinkedGroupId || t.id === pred.id)
          );
          const maxOrd = groupPeers.reduce((m, t) => Math.max(m, t.linkedOrder ?? 1), 1);
          resolvedLinkedOrder = resolvedLinkedOrder ?? maxOrd + 1;
          if (!pred.linkedGroupId) {
            predecessorPatch = {
              ...pred,
              linkedGroupId: resolvedLinkedGroupId,
              linkedGroupTitle: resolvedLinkedGroupTitle,
              linkedOrder: pred.linkedOrder ?? 1,
            };
          }
        }
      }

      // If this task left a linked group and only 1 lone peer remains, clean up the peer's orphan linkedGroupId
      const prevGroupId = existingBeforeUpdate?.linkedGroupId;
      if (prevGroupId && prevGroupId !== resolvedLinkedGroupId) {
        const remainingPeers = tasks.filter(
          (t) => t.id !== updated.id && t.linkedGroupId === prevGroupId
        );
        if (remainingPeers.length === 1 && !remainingPeers[0].dependsOnTaskId) {
          orphanPeerCleanup = {
            ...remainingPeers[0],
            linkedGroupId: undefined,
            linkedGroupTitle: undefined,
            linkedOrder: undefined,
          };
        }
      }

      const enrichedUpdated: MobileTask = {
        ...updated,
        plannedDateDisplay:
          updated.plannedDateDisplay ?? existingBeforeUpdate?.plannedDateDisplay ?? existingBeforeUpdate?.dateDisplay ?? updated.dateDisplay,
        plannedStartHourDisplay:
          updated.plannedStartHourDisplay ?? existingBeforeUpdate?.plannedStartHourDisplay ?? existingBeforeUpdate?.startHourDisplay ?? updated.startHourDisplay,
        plannedDurationMinutes:
          updated.plannedDurationMinutes ?? existingBeforeUpdate?.plannedDurationMinutes ?? existingBeforeUpdate?.durationMinutes ?? updated.durationMinutes,
        rescheduleCount: scheduleChangedManually
          ? (existingBeforeUpdate?.rescheduleCount ?? updated.rescheduleCount ?? 0) + 1
          : (updated.rescheduleCount ?? existingBeforeUpdate?.rescheduleCount ?? 0),
        lastRescheduledAt: scheduleChangedManually
          ? new Date().toISOString()
          : (updated.lastRescheduledAt ?? existingBeforeUpdate?.lastRescheduledAt),
        linkedGroupId: resolvedLinkedGroupId,
        linkedGroupTitle: resolvedLinkedGroupTitle,
        linkedOrder: resolvedLinkedOrder,
      };

      // Recurring Edit Isolation & Historical Protection:
      // Editing an occurrence of a recurring series MUST NEVER overwrite past dates or any COMPLETED instances.
      const recurringFork =
        existingBeforeUpdate && existingBeforeUpdate.isRecurring
          ? forkRecurringTaskOnEdit(existingBeforeUpdate, enrichedUpdated, {
              scope: options?.recurringEditScope || 'this_and_future',
              occurrenceDateISO:
                options?.occurrenceDateISO ||
                (selectedTaskForDetail?.id === existingBeforeUpdate.id
                  ? selectedTaskOccurrenceDate
                  : undefined),
              existingTasks: tasks,
            })
          : null;

      const persistedTargetTask = recurringFork ? recurringFork.updatedSeries : enrichedUpdated;
      const spawnedDetachedFromEdit = recurringFork ? recurringFork.spawnedDetachedTasks : [];
      const activeFocusedResultTask = recurringFork ? recurringFork.primaryResultTask : enrichedUpdated;

      setTasks((prev) => {
        const mapped = prev.map((t) => {
          // Strict Historical Guard: never allow a recurring series edit to overwrite a standalone COMPLETED task
          if (recurringFork && t.id !== persistedTargetTask.id && t.status === 'completed') {
            return t;
          }
          if (t.id === persistedTargetTask.id) return persistedTargetTask;
          if (predecessorPatch && t.id === predecessorPatch.id) return predecessorPatch;
          if (orphanPeerCleanup && t.id === orphanPeerCleanup.id) return orphanPeerCleanup;
          return t;
        });
        const combined =
          spawnedDetachedFromEdit.length > 0 ? [...spawnedDetachedFromEdit, ...mapped] : mapped;
        const next = activeFocusedResultTask.isBacklog
          ? combined
          : enforceTop3QuotaForDate(combined, activeFocusedResultTask.dateDisplay);
        if (typeof window !== 'undefined') {
          try {
            const activeUserId = user?.id || authClient.getUser()?.id;
            if (activeUserId) {
              window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(next));
            }
          } catch (err) {
            console.warn('[focient-store] Failed to persist updated task to localStorage:', err);
          }
        }
        return next;
      });

      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        const authHeaders = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };
        if (predecessorPatch) {
          fetch(`/api/tasks/${predecessorPatch.id}`, {
            method: 'PUT',
            credentials: 'include',
            headers: authHeaders,
            body: JSON.stringify({
              linkedGroupId: predecessorPatch.linkedGroupId ?? null,
              linkedGroupTitle: predecessorPatch.linkedGroupTitle ?? null,
              linkedOrder: predecessorPatch.linkedOrder ?? null,
            }),
          }).catch((err) => {
            console.warn('[focient-store] Predecessor link sync deferred:', err);
          });
        }
        if (orphanPeerCleanup) {
          fetch(`/api/tasks/${orphanPeerCleanup.id}`, {
            method: 'PUT',
            credentials: 'include',
            headers: authHeaders,
            body: JSON.stringify({
              linkedGroupId: null,
              linkedGroupTitle: null,
              linkedOrder: null,
            }),
          }).catch((err) => {
            console.warn('[focient-store] Orphan peer unlink sync deferred:', err);
          });
        }
      }

      const activeUserIdForBacklog = user?.id || authClient.getUser()?.id;
      const backlogStorageKey = activeUserIdForBacklog
        ? `focient_web_backlog_${activeUserIdForBacklog}`
        : null;

      if (updated.isBacklog) {
        setBacklogTasks((prev) => {
          const next = [
            {
              id: updated.id,
              title: updated.title,
              durationMinutes: updated.durationMinutes,
              categoryName: updated.categoryName,
              categoryColor: updated.categoryColor,
              focusType: updated.focusType,
              restMinutes: updated.restMinutes,
            },
            ...prev.filter((b) => b.id !== updated.id),
          ];
          if (typeof window !== 'undefined' && backlogStorageKey) {
            try {
              window.localStorage.setItem(backlogStorageKey, JSON.stringify(next));
            } catch (err) {
              console.warn('[focient-store] Non-fatal operation error:', err);
            }
          }
          return next;
        });
      } else {
        setBacklogTasks((prev) => {
          const next = prev.filter((b) => b.id !== updated.id);
          if (typeof window !== 'undefined' && backlogStorageKey) {
            try {
              window.localStorage.setItem(backlogStorageKey, JSON.stringify(next));
            } catch (err) {
              console.warn('[focient-store] Non-fatal operation error:', err);
            }
          }
          return next;
        });
      }

      // Asynchronous Real-Time Database Update with explicit null serialization for cleared fields
      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        const authHeaders = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };
        const prismaStatus =
          persistedTargetTask.status === 'completed'
            ? 'COMPLETED'
            : persistedTargetTask.status === 'inProgress'
              ? 'IN_PROGRESS'
              : 'TODO';
        const prismaPriority =
          persistedTargetTask.priority === 'top3'
            ? 'TOP_3'
            : persistedTargetTask.priority === 'low'
              ? 'LOW'
              : 'NORMAL';
        const serializedPayload = {
          title: persistedTargetTask.title,
          notes: persistedTargetTask.notes ?? null,
          durationMinutes: persistedTargetTask.durationMinutes,
          priority: prismaPriority,
          energyLevel: (persistedTargetTask.energyLevel || 'medium').toUpperCase(),
          status: prismaStatus,
          categoryName: persistedTargetTask.categoryName,
          categoryColor: persistedTargetTask.categoryColor,
          focusType: persistedTargetTask.focusType,
          restMinutes: persistedTargetTask.restMinutes,
          needRestAfter: persistedTargetTask.needRestAfter !== false,
          isBacklog: Boolean(persistedTargetTask.isBacklog),
          isRecurring: Boolean(persistedTargetTask.isRecurring),
          recurrencePattern: persistedTargetTask.isRecurring ? (persistedTargetTask.recurrencePattern ?? null) : null,
          recurrenceDays: persistedTargetTask.isRecurring ? (persistedTargetTask.recurrenceDays ?? null) : null,
          recurrenceExcludedDates: persistedTargetTask.isRecurring
            ? serializeRecurrenceDateMarkers(
                persistedTargetTask.recurrenceExcludedDates,
                persistedTargetTask.recurrenceCompletedDates
              )
            : null,
          dateDisplay: persistedTargetTask.isBacklog ? '' : (persistedTargetTask.dateDisplay || ''),
          startHourDisplay: persistedTargetTask.isBacklog ? '' : (persistedTargetTask.startHourDisplay || ''),
          startedAt: persistedTargetTask.startedAt ?? null,
          completedAt: persistedTargetTask.completedAt ?? null,
          actualDurationMinutes: persistedTargetTask.actualDurationMinutes ?? null,
          rescheduleCount: persistedTargetTask.rescheduleCount ?? 0,
          lastRescheduledAt: persistedTargetTask.lastRescheduledAt ?? null,
          linkedGroupId: persistedTargetTask.linkedGroupId ?? null,
          linkedGroupTitle: persistedTargetTask.linkedGroupTitle ?? null,
          dependsOnTaskId: persistedTargetTask.dependsOnTaskId ?? null,
          linkedOrder: persistedTargetTask.linkedOrder ?? null,
        };
        fetch(`/api/tasks/${persistedTargetTask.id}`, {
          method: 'PUT',
          credentials: 'include',
          headers: authHeaders,
          body: JSON.stringify(serializedPayload),
        }).catch((err) => {
          console.warn('[focient-store] updateTask background sync deferred:', err);
        });

        // Persist any detached single-day or preserved prior occurrences created during edit fork
        for (const spawned of spawnedDetachedFromEdit) {
          fetch('/api/tasks', {
            method: 'POST',
            credentials: 'include',
            headers: authHeaders,
            body: JSON.stringify({
              ...spawned,
              status: spawned.status === 'completed' ? 'COMPLETED' : 'TODO',
            }),
          }).catch((err) => {
            console.warn('[focient-store] Forked occurrence create sync deferred:', err);
          });
        }
      }

      if (selectedTaskForDetail?.id === updated.id) {
        setSelectedTaskForDetail(
          activeFocusedResultTask,
          activeFocusedResultTask.dateDisplay || undefined
        );
      }

      showToast(
        recurringFork && options?.recurringEditScope === 'this_occurrence'
          ? language === 'id'
            ? `Perubahan diterapkan hanya untuk tanggal ini tanpa mengubah jadwal hari lain.`
            : `Updated for this date only. Other days remain unchanged.`
          : recurringFork
            ? language === 'id'
              ? `Jadwal diperbarui mulai tanggal ini. Riwayat tugas sebelumnya tetap terlindungi.`
              : `Updated for this and upcoming tasks. Past occurrences remain untouched.`
            : language === 'id'
              ? `Tugas "${updated.title}" diperbarui.`
              : `Task "${updated.title}" updated successfully!`,
        'success'
      );
      return true;
    },
    [
      language,
      showToast,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      tasks,
      user,
      restMinutesPerTask,
      selectedTaskForDetail,
      selectedTaskOccurrenceDate,
    ]
  );

  // Deferred DELETE timers so Undo cancels deletion before it ever hits PostgreSQL (zero history loss or race)
  const pendingDeleteTimersRef = useRef<
    Map<string, { timer: ReturnType<typeof setTimeout>; commit: () => void }>
  >(new Map());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flushPendingDeletes = () => {
      for (const [, entry] of pendingDeleteTimersRef.current.entries()) {
        clearTimeout(entry.timer);
        entry.commit();
      }
      pendingDeleteTimersRef.current.clear();
    };
    window.addEventListener('beforeunload', flushPendingDeletes);
    return () => {
      window.removeEventListener('beforeunload', flushPendingDeletes);
    };
  }, []);

  const removeTask = useCallback(
    (id: string) => {
      const target = tasks.find((t) => t.id === id);
      const affectedChildrenSnapshot = tasks.filter((t) => t.dependsOnTaskId === id);
      const removedBacklogItem = backlogTasks.find((b) => b.id === id) || null;
      const activeUserId = user?.id || authClient.getUser()?.id;

      // Cancel any existing pending timer for this exact ID before scheduling
      const existingPending = pendingDeleteTimersRef.current.get(id);
      if (existingPending) {
        clearTimeout(existingPending.timer);
        pendingDeleteTimersRef.current.delete(id);
      }

      if (target?.status === 'inProgress') {
        clearActiveFocusNotification().catch(() => {});
      }

      setTasks((prev) => {
        const next = prev
          .filter((t) => t.id !== id)
          .map((t) => (t.dependsOnTaskId === id ? { ...t, dependsOnTaskId: undefined } : t));
        if (typeof window !== 'undefined' && activeUserId) {
          try {
            window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(next));
          } catch (err) {
            console.warn('[focient-store] Non-fatal operation error:', err);
          }
        }
        return next;
      });
      setBacklogTasks((prev) => {
        const next = prev.filter((b) => b.id !== id);
        if (typeof window !== 'undefined' && activeUserId) {
          try {
            window.localStorage.setItem(`focient_web_backlog_${activeUserId}`, JSON.stringify(next));
          } catch (err) {
            console.warn('[focient-store] Non-fatal operation error:', err);
          }
        }
        return next;
      });
      if (selectedTaskForDetail?.id === id) {
        setSelectedTaskForDetail(null);
      }

      const shouldPersistRemote =
        typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser());

      const commitRemoteDelete = () => {
        pendingDeleteTimersRef.current.delete(id);
        if (!shouldPersistRemote) return;
        const token = authClient.getToken();
        fetch(`/api/tasks/${id}`, {
          method: 'DELETE',
          credentials: 'include',
          keepalive: true,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
          .then((res) => {
            if (!res.ok && res.status >= 500 && target) {
              setTasks((prev) => (prev.some((t) => t.id === target.id) ? prev : [target, ...prev]));
              showToast(
                language === 'id'
                  ? 'Penghapusan tugas belum dapat disimpan. Tugas dikembalikan.'
                  : 'Could not delete task right now. The task has been restored.',
                'warning'
              );
            }
          })
          .catch((err) => {
            console.warn('[FocientStore] removeTask sync deferred:', err);
          });
      };

      if (shouldPersistRemote) {
        const timer = setTimeout(commitRemoteDelete, 6200);
        pendingDeleteTimersRef.current.set(id, { timer, commit: commitRemoteDelete });
      }

      const restoreDeletedTask = target
        ? () => {
            const pending = pendingDeleteTimersRef.current.get(id);
            const cancelledBeforeRemote = Boolean(pending);
            if (pending) {
              clearTimeout(pending.timer);
              pendingDeleteTimersRef.current.delete(id);
            }

            const restoredChildIds = new Set(affectedChildrenSnapshot.map((c) => c.id));
            setTasks((prev) => {
              const withChildren = prev.map((t) =>
                restoredChildIds.has(t.id) ? { ...t, dependsOnTaskId: id } : t
              );
              const next = withChildren.some((t) => t.id === target.id)
                ? withChildren
                : [target, ...withChildren];
              if (typeof window !== 'undefined' && activeUserId) {
                try {
                  window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(next));
                } catch (err) {
                  console.warn('[FocientStore] Failed to persist restored task:', err);
                }
              }
              return next;
            });

            if (target.isBacklog || removedBacklogItem) {
              const backlogEntry: BacklogTaskItem = removedBacklogItem || {
                id: target.id,
                title: target.title,
                durationMinutes: target.durationMinutes,
                categoryName: target.categoryName,
                categoryColor: target.categoryColor,
                focusType: target.focusType,
                restMinutes: target.restMinutes,
              };
              setBacklogTasks((prev) => {
                const next = prev.some((b) => b.id === backlogEntry.id) ? prev : [backlogEntry, ...prev];
                if (typeof window !== 'undefined' && activeUserId) {
                  try {
                    window.localStorage.setItem(`focient_web_backlog_${activeUserId}`, JSON.stringify(next));
                  } catch (err) {
                    console.warn('[FocientStore] Failed to restore backlog cache:', err);
                  }
                }
                return next;
              });
            }

            // If DELETE already fired (e.g. edge race), re-create on server
            if (shouldPersistRemote && !cancelledBeforeRemote) {
              const token = authClient.getToken();
              fetch('/api/tasks', {
                method: 'POST',
                credentials: 'include',
                headers: {
                  'Content-Type': 'application/json',
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify(target),
              }).catch((err) => {
                console.warn('[FocientStore] Undo restore sync deferred:', err);
              });
            }
          }
        : undefined;

      showToast(
        language === 'id'
          ? `Tugas "${target?.title || 'Tugas'}" dihapus tanpa rasa bersalah.`
          : `Task "${target?.title || 'Task'}" removed without guilt.`,
        'info',
        restoreDeletedTask,
        { durationMs: 6000 }
      );
    },
    [tasks, backlogTasks, selectedTaskForDetail, setSelectedTaskForDetail, language, showToast, user]
  );

  const skipRecurringTaskOnDate = useCallback(
    (id: string, dateISO?: string): boolean => {
      const target = tasks.find((t) => t.id === id);
      if (!target || !target.isRecurring) return false;

      const now = new Date();
      const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const candidateISO = normalizeToISODate(dateISO || selectedTaskOccurrenceDate || todayISO);
      const targetISO = /^\d{4}-\d{2}-\d{2}$/.test(candidateISO) ? candidateISO : todayISO;

      const prevExcluded = Array.isArray(target.recurrenceExcludedDates)
        ? target.recurrenceExcludedDates
        : [];
      const nextExcluded = Array.from(new Set([...prevExcluded, targetISO]));
      const activeUserId = user?.id || authClient.getUser()?.id;
      const shouldPersistRemote =
        typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser());

      const persistExcludedDates = (dates: string[]) => {
        setTasks((prev) => {
          const next = prev.map((t) =>
            t.id === id ? { ...t, recurrenceExcludedDates: dates } : t
          );
          if (typeof window !== 'undefined' && activeUserId) {
            try {
              window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(next));
            } catch (err) {
              console.warn('[focient-store] Non-fatal operation error:', err);
            }
          }
          return next;
        });

        if (shouldPersistRemote) {
          const token = authClient.getToken();
          fetch(`/api/tasks/${id}`, {
            method: 'PUT',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              recurrenceExcludedDates: serializeRecurrenceDateMarkers(
                dates,
                target.recurrenceCompletedDates
              ),
            }),
          }).catch((err) => {
            console.warn('[FocientStore] skipRecurringTaskOnDate sync deferred:', err);
          });
        }
      };

      persistExcludedDates(nextExcluded);
      if (selectedTaskForDetail?.id === id) {
        setSelectedTaskForDetail(null);
      }

      const [y, m, d] = targetISO.split('-').map(Number);
      const displayDateLabel = formatCurrentDate(new Date(y, m - 1, d), language);

      showToast(
        language === 'id'
          ? `Tugas "${target.title}" dilewati untuk ${displayDateLabel} saja. Jadwal hari lainnya tetap aktif.`
          : `"${target.title}" removed for ${displayDateLabel} only. Future occurrences stay active.`,
        'info',
        () => {
          persistExcludedDates(prevExcluded);
        },
        { durationMs: 6000 }
      );
      return true;
    },
    [
      tasks,
      selectedTaskOccurrenceDate,
      selectedTaskForDetail,
      setSelectedTaskForDetail,
      user,
      language,
      showToast,
    ]
  );

  const lastTaskToggleTimeRef = useRef<Map<string, number>>(new Map());

  const computeElapsedSecondsForTask = (task: MobileTask, nowMs: number = Date.now()): number => {
    const baseSec = Math.max(0, Math.floor(task.accumulatedFocusSeconds || 0));
    if (task.isFocusPaused || !task.startedAt) return baseSec;
    const startedMs = new Date(task.startedAt).getTime();
    if (Number.isNaN(startedMs) || nowMs < startedMs) return baseSec;
    return baseSec + Math.floor((nowMs - startedMs) / 1000);
  };

  const startTask = useCallback(
    (id: string) => {
      const target = tasks.find((t) => t.id === id);
      if (!target || target.status === 'completed') return;
      // Already actively running (not paused): no-op
      if (target.status === 'inProgress' && !target.isFocusPaused && target.startedAt) return;

      const nowMs = Date.now();
      const startedAtIso = new Date(nowMs).toISOString();
      const isResuming = Boolean(target.isFocusPaused || (target.accumulatedFocusSeconds && target.accumulatedFocusSeconds > 0));
      const preservedTargetSeconds = Math.max(0, Math.floor(target.accumulatedFocusSeconds || 0));

      // Single Active Focus rule: cleanly pause any other inProgress task while PRESERVING its elapsed seconds
      const otherActiveTasks = tasks.filter((t) => t.id !== id && t.status === 'inProgress');
      const otherElapsedById = new Map<string, number>();
      for (const other of otherActiveTasks) {
        otherElapsedById.set(other.id, computeElapsedSecondsForTask(other, nowMs));
      }

      setTasks((prev) => {
        const next = prev.map((t) => {
          if (t.id === id) {
            return {
              ...t,
              status: 'inProgress' as const,
              isFocusPaused: false,
              startedAt: startedAtIso,
              accumulatedFocusSeconds: preservedTargetSeconds,
            };
          }
          if (t.status === 'inProgress') {
            const savedSec = otherElapsedById.get(t.id) ?? computeElapsedSecondsForTask(t, nowMs);
            return {
              ...t,
              status: 'todo' as const,
              isFocusPaused: false,
              startedAt: undefined,
              accumulatedFocusSeconds: savedSec > 0 ? savedSec : undefined,
              actualDurationMinutes: savedSec >= 60 ? Math.round(savedSec / 60) : t.actualDurationMinutes,
            };
          }
          return t;
        });
        if (typeof window !== 'undefined') {
          try {
            const activeUserId = user?.id || authClient.getUser()?.id;
            if (activeUserId) {
              window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(next));
            }
          } catch (err) {
            console.warn('[FocientStore] Failed to cache started task:', err);
          }
        }
        return next;
      });

      if (selectedTaskForDetail?.id === id) {
        setSelectedTaskForDetail({
          ...selectedTaskForDetail,
          status: 'inProgress',
          isFocusPaused: false,
          startedAt: startedAtIso,
          accumulatedFocusSeconds: preservedTargetSeconds,
        });
      } else if (selectedTaskForDetail && otherActiveTasks.some((t) => t.id === selectedTaskForDetail.id)) {
        const savedSec = otherElapsedById.get(selectedTaskForDetail.id) ?? 0;
        setSelectedTaskForDetail({
          ...selectedTaskForDetail,
          status: 'todo',
          isFocusPaused: false,
          startedAt: undefined,
          accumulatedFocusSeconds: savedSec > 0 ? savedSec : undefined,
        });
      }

      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        const headers = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };
        for (const pausedTask of otherActiveTasks) {
          const savedSec = otherElapsedById.get(pausedTask.id) ?? 0;
          fetch(`/api/tasks/${pausedTask.id}`, {
            method: 'PUT',
            credentials: 'include',
            headers,
            body: JSON.stringify({
              status: 'TODO',
              startedAt: null,
              ...(savedSec >= 60 ? { actualDurationMinutes: Math.round(savedSec / 60) } : {}),
            }),
          }).catch((err) => {
            console.warn('[FocientStore] Auto-pause previous focus task sync deferred:', err);
          });
        }
        fetch(`/api/tasks/${id}`, {
          method: 'PUT',
          credentials: 'include',
          headers,
          body: JSON.stringify({ status: 'IN_PROGRESS', startedAt: startedAtIso }),
        }).catch((err) => {
          console.warn('[FocientStore] startTask sync deferred:', err);
        });
      }

      showActiveFocusNotification({
        taskId: target.id,
        taskTitle: target.title,
        durationMinutes: target.durationMinutes || 25,
        elapsedSeconds: preservedTargetSeconds,
        startHourDisplay: target.startHourDisplay,
        isUpdate: isResuming || otherActiveTasks.length > 0,
        locale: language,
      }).catch(() => {});

      if (otherActiveTasks.length > 0) {
        showToast(
          language === 'id'
            ? `Fokus dialihkan ke "${target.title}". Progres "${otherActiveTasks[0].title}" tersimpan.`
            : `Switched focus to "${target.title}". "${otherActiveTasks[0].title}" progress saved.`,
          'info'
        );
      } else if (isResuming) {
        showToast(
          language === 'id'
            ? `Fokus dilanjutkan: "${target.title}".`
            : `Focus resumed: "${target.title}".`,
          'info'
        );
      } else {
        showToast(
          language === 'id'
            ? `Fokus dimulai: "${target.title}". Waktu aktual tercatat otomatis.`
            : `Focus started: "${target.title}". Actual duration is now being tracked.`,
          'info'
        );
      }
    },
    [tasks, user, selectedTaskForDetail, language, showToast]
  );

  const pauseTask = useCallback(
    (id: string) => {
      const target = tasks.find((t) => t.id === id);
      if (!target || target.status !== 'inProgress' || target.isFocusPaused) return;

      const totalSec = computeElapsedSecondsForTask(target, Date.now());
      const approxMins = totalSec >= 60 ? Math.round(totalSec / 60) : target.actualDurationMinutes;

      setTasks((prev) => {
        const next = prev.map((t) =>
          t.id === id
            ? {
                ...t,
                status: 'inProgress' as const,
                isFocusPaused: true,
                startedAt: undefined,
                accumulatedFocusSeconds: totalSec,
                actualDurationMinutes: approxMins,
              }
            : t
        );
        if (typeof window !== 'undefined') {
          try {
            const activeUserId = user?.id || authClient.getUser()?.id;
            if (activeUserId) {
              window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(next));
            }
          } catch (err) {
            console.warn('[FocientStore] Failed to cache paused task:', err);
          }
        }
        return next;
      });

      if (selectedTaskForDetail?.id === id) {
        setSelectedTaskForDetail({
          ...selectedTaskForDetail,
          status: 'inProgress',
          isFocusPaused: true,
          startedAt: undefined,
          accumulatedFocusSeconds: totalSec,
          actualDurationMinutes: approxMins,
        });
      }

      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        fetch(`/api/tasks/${id}`, {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            status: 'IN_PROGRESS',
            startedAt: null,
            ...(typeof approxMins === 'number' && approxMins > 0 ? { actualDurationMinutes: approxMins } : {}),
          }),
        }).catch((err) => {
          console.warn('[FocientStore] pauseTask sync deferred:', err);
        });
      }

      clearActiveFocusNotification().catch(() => {});

      showToast(
        language === 'id'
          ? `Fokus dijeda: "${target.title}". Klik Lanjutkan kapan saja tanpa mengulang.`
          : `Focus paused: "${target.title}". Resume anytime without restarting.`,
        'info'
      );
    },
    [tasks, user, selectedTaskForDetail, language, showToast]
  );

  const resumeTask = useCallback(
    (id: string) => {
      startTask(id);
    },
    [startTask]
  );

  const stopFocusSession = useCallback(
    (id: string) => {
      const target = tasks.find((t) => t.id === id);
      if (!target || target.status !== 'inProgress') return;

      const totalSec = computeElapsedSecondsForTask(target, Date.now());
      const approxMins = totalSec >= 60 ? Math.round(totalSec / 60) : target.actualDurationMinutes;

      setTasks((prev) => {
        const next = prev.map((t) =>
          t.id === id
            ? {
                ...t,
                status: 'todo' as const,
                isFocusPaused: false,
                startedAt: undefined,
                accumulatedFocusSeconds: totalSec > 0 ? totalSec : undefined,
                actualDurationMinutes: approxMins,
              }
            : t
        );
        if (typeof window !== 'undefined') {
          try {
            const activeUserId = user?.id || authClient.getUser()?.id;
            if (activeUserId) {
              window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(next));
            }
          } catch (err) {
            console.warn('[FocientStore] Failed to cache stopped focus session:', err);
          }
        }
        return next;
      });

      if (selectedTaskForDetail?.id === id) {
        setSelectedTaskForDetail({
          ...selectedTaskForDetail,
          status: 'todo',
          isFocusPaused: false,
          startedAt: undefined,
          accumulatedFocusSeconds: totalSec > 0 ? totalSec : undefined,
          actualDurationMinutes: approxMins,
        });
      }

      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        fetch(`/api/tasks/${id}`, {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            status: 'TODO',
            startedAt: null,
            ...(typeof approxMins === 'number' && approxMins > 0 ? { actualDurationMinutes: approxMins } : {}),
          }),
        }).catch((err) => {
          console.warn('[FocientStore] stopFocusSession sync deferred:', err);
        });
      }

      clearActiveFocusNotification().catch(() => {});

      showToast(
        language === 'id'
          ? `Sesi fokus "${target.title}" ditutup. Progres waktu tetap tersimpan.`
          : `Focus session closed for "${target.title}". Elapsed progress saved.`,
        'info'
      );
    },
    [tasks, user, selectedTaskForDetail, language, showToast]
  );

  const updateTaskActualDuration = useCallback(
    (id: string, actualMinutes: number) => {
      const target = tasks.find((t) => t.id === id);
      if (target?.status === 'completed') {
        showToast(
          language === 'id'
            ? 'Tugas yang sudah selesai bersifat final dan tidak dapat diubah.'
            : 'Completed tasks are final and cannot be modified.',
          'info'
        );
        return;
      }
      const safeActual = Math.max(1, Math.min(1440, Math.round(actualMinutes)));
      setTasks((prev) => {
        const next = prev.map((t) =>
          t.id === id ? { ...t, actualDurationMinutes: safeActual } : t
        );
        if (typeof window !== 'undefined') {
          try {
            const activeUserId = user?.id || authClient.getUser()?.id;
            if (activeUserId) {
              window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(next));
            }
          } catch (err) {
            console.warn('[FocientStore] Failed to cache actual duration:', err);
          }
        }
        return next;
      });

      if (selectedTaskForDetail?.id === id) {
        setSelectedTaskForDetail({
          ...selectedTaskForDetail,
          actualDurationMinutes: safeActual,
        });
      }

      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        fetch(`/api/tasks/${id}`, {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ actualDurationMinutes: safeActual }),
        }).catch((err) => {
          console.warn('[FocientStore] updateTaskActualDuration sync deferred:', err);
        });
      }

      showToast(
        language === 'id'
          ? `Durasi aktual diperbarui menjadi ${safeActual} menit.`
          : `Actual duration updated to ${safeActual} minutes.`,
        'success'
      );
    },
    [tasks, user, selectedTaskForDetail, language, showToast]
  );

  const toggleTaskComplete = useCallback(
    (
      id: string,
      options?: { actualDurationMinutes?: number; occurrenceDateISO?: string }
    ) => {
      const target = tasks.find((t) => t.id === id);
      if (!target) return;

      const todayISO = formatDateToLocalISO(new Date());
      const resolvedOccurrenceISO = (() => {
        const candidate =
          options?.occurrenceDateISO ||
          (selectedTaskForDetail?.id === id ? selectedTaskOccurrenceDate : '') ||
          todayISO;
        const norm = normalizeToISODate(candidate);
        return /^\d{4}-\d{2}-\d{2}$/.test(norm) ? norm : todayISO;
      })();

      // A completed recurring occurrence is represented by a detached task. Treat a
      // repeated completion for the same series/date as a no-op, even after refresh.
      if (target.isRecurring) {
        const compactDate = resolvedOccurrenceISO.replace(/-/g, '');
        const baseIdSlug = target.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
        const completedOccurrenceId = `det_${baseIdSlug}_${compactDate}`;
        const hasCompletedOccurrence = tasks.some(
          (task) =>
            task.id === completedOccurrenceId ||
            (!task.isRecurring &&
              task.status === 'completed' &&
              task.title === target.title &&
              normalizeToISODate(task.dateDisplay || '') === resolvedOccurrenceISO &&
              task.startHourDisplay === target.startHourDisplay)
        );
        if (hasCompletedOccurrence) return;
      }

      const now = Date.now();
      const debounceKey = target.isRecurring ? `${id}:${resolvedOccurrenceISO}` : id;
      const lastToggled = lastTaskToggleTimeRef.current.get(debounceKey) || 0;
      // Debounce rapid repeated clicks on the same task checkbox (within 400ms)
      if (now - lastToggled < 400) return;
      lastTaskToggleTimeRef.current.set(debounceKey, now);

      const prevSnapshot: MobileTask = {
        ...target,
        recurrenceExcludedDates: target.recurrenceExcludedDates
          ? [...target.recurrenceExcludedDates]
          : undefined,
        recurrenceCompletedDates: target.recurrenceCompletedDates
          ? [...target.recurrenceCompletedDates]
          : undefined,
      };
      const isCurrentlyCompleted = target.isRecurring
        ? isTaskCompletedOnDate(target, resolvedOccurrenceISO)
        : target.status === 'completed';
      const nextStatus: 'completed' | 'todo' = isCurrentlyCompleted ? 'todo' : 'completed';
      const completedAtIso = nextStatus === 'completed' ? new Date(now).toISOString() : undefined;

      let computedActualMinutes: number | undefined = undefined;
      if (nextStatus === 'completed') {
        if (typeof options?.actualDurationMinutes === 'number' && options.actualDurationMinutes > 0) {
          computedActualMinutes = Math.max(1, Math.min(1440, Math.round(options.actualDurationMinutes)));
        } else if (target.startedAt || (target.accumulatedFocusSeconds && target.accumulatedFocusSeconds > 0)) {
          const totalSec = computeElapsedSecondsForTask(target, now);
          if (totalSec > 0 || target.startedAt) {
            computedActualMinutes = Math.max(1, Math.min(1440, Math.round(totalSec / 60)));
          }
        } else if (typeof target.actualDurationMinutes === 'number' && target.actualDurationMinutes > 0) {
          computedActualMinutes = Math.max(1, Math.min(1440, Math.round(target.actualDurationMinutes)));
        }
      }

      // For recurring tasks being marked COMPLETED, detach the specific date occurrence into its own
      // standalone COMPLETED task instance (`isRecurring: false`, `dateDisplay: resolvedOccurrenceISO`)
      // and exclude `resolvedOccurrenceISO` on the recurring series master (`status: 'todo'`, `completedAt: null`).
      const detachedCompletion =
        target.isRecurring && nextStatus === 'completed'
          ? detachRecurringOccurrenceForCompletion(target, {
              occurrenceDateISO: resolvedOccurrenceISO,
              completedAtIso: completedAtIso!,
              actualDurationMinutes: computedActualMinutes,
              detachedId: `det_${target.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}_${resolvedOccurrenceISO.replace(/-/g, '')}`,
            })
          : null;

      const prevCompletedDates = Array.isArray(target.recurrenceCompletedDates)
        ? target.recurrenceCompletedDates
        : [];
      const nextRecurringCompletedDates =
        target.isRecurring && !detachedCompletion
          ? prevCompletedDates.filter((d) => d !== resolvedOccurrenceISO)
          : undefined;

      if (nextStatus === 'completed' && target.status === 'inProgress') {
        clearActiveFocusNotification().catch(() => {});
      }

      // 1. Pure state update + local cache
      setTasks((prev) => {
        const mapped = prev.map((t) => {
          if (t.id === id) {
            if (detachedCompletion) {
              return detachedCompletion.updatedSeriesTask;
            }
            if (t.isRecurring) {
              return {
                ...t,
                status: 'todo' as const,
                isFocusPaused: false,
                startedAt: undefined,
                accumulatedFocusSeconds: undefined,
                completedAt: undefined,
                actualDurationMinutes: undefined,
                recurrenceCompletedDates:
                  nextRecurringCompletedDates && nextRecurringCompletedDates.length > 0
                    ? nextRecurringCompletedDates
                    : undefined,
              };
            }
            return {
              ...t,
              status: nextStatus,
              isFocusPaused: false,
              completedAt: completedAtIso,
              actualDurationMinutes: nextStatus === 'completed' ? computedActualMinutes : undefined,
              ...(nextStatus === 'todo'
                ? { startedAt: undefined, accumulatedFocusSeconds: undefined }
                : { accumulatedFocusSeconds: undefined }),
            };
          }
          return t;
        });
        const next = detachedCompletion
          ? [detachedCompletion.detachedCompletedTask, ...mapped]
          : mapped;
        const uniqueNext = Array.from(new Map(next.map((task) => [task.id, task])).values());
        if (typeof window !== 'undefined') {
          try {
            const activeUserId = user?.id || authClient.getUser()?.id;
            if (activeUserId) {
              window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(uniqueNext));
            }
          } catch (err) {
            console.warn('[FocientStore] Failed to cache task completion:', err);
          }
        }
        return uniqueNext;
      });

      if (selectedTaskForDetail?.id === id) {
        if (detachedCompletion) {
          setSelectedTaskForDetail(
            detachedCompletion.detachedCompletedTask,
            resolvedOccurrenceISO
          );
        } else if (target.isRecurring) {
          setSelectedTaskForDetail(
            {
              ...selectedTaskForDetail,
              status: 'todo',
              isFocusPaused: false,
              startedAt: undefined,
              accumulatedFocusSeconds: undefined,
              completedAt: undefined,
              actualDurationMinutes: undefined,
              recurrenceCompletedDates:
                nextRecurringCompletedDates && nextRecurringCompletedDates.length > 0
                  ? nextRecurringCompletedDates
                  : undefined,
            },
            resolvedOccurrenceISO
          );
        } else {
          setSelectedTaskForDetail({
            ...selectedTaskForDetail,
            status: nextStatus,
            isFocusPaused: false,
            completedAt: completedAtIso,
            actualDurationMinutes: nextStatus === 'completed' ? computedActualMinutes : undefined,
            ...(nextStatus === 'todo'
              ? { startedAt: undefined, accumulatedFocusSeconds: undefined }
              : { accumulatedFocusSeconds: undefined }),
          });
        }
      }

      // 2. Real-Time Database Persistence (strictly outside setState updater; skip for guest/demo)
      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        const authHeaders = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };

        if (detachedCompletion) {
          fetch('/api/tasks', {
            method: 'POST',
            credentials: 'include',
            headers: authHeaders,
            body: JSON.stringify({
              ...detachedCompletion.detachedCompletedTask,
              status: 'COMPLETED',
            }),
          }).catch((err) => {
            console.warn('[FocientStore] Detached completed occurrence create deferred:', err);
          });
        }

        const remotePayload = detachedCompletion
          ? {
              status: 'TODO',
              completedAt: null,
              actualDurationMinutes: null,
              startedAt: null,
              recurrenceExcludedDates:
                detachedCompletion.updatedSeriesTask.recurrenceExcludedDates ?? null,
            }
          : target.isRecurring
            ? {
                status: 'TODO',
                completedAt: null,
                actualDurationMinutes: null,
                startedAt: null,
                recurrenceExcludedDates: serializeRecurrenceDateMarkers(
                  target.recurrenceExcludedDates,
                  nextRecurringCompletedDates
                ),
              }
            : {
                status: nextStatus === 'completed' ? 'COMPLETED' : 'TODO',
                completedAt: completedAtIso ?? null,
                actualDurationMinutes:
                  nextStatus === 'completed' ? (computedActualMinutes ?? null) : null,
                ...(nextStatus === 'todo' ? { startedAt: null } : {}),
              };
        fetch(`/api/tasks/${id}`, {
          method: 'PUT',
          credentials: 'include',
          headers: authHeaders,
          body: JSON.stringify(remotePayload),
        })
          .then((res) => {
            if (!res.ok && res.status >= 500) {
              setTasks((prev) =>
                prev
                  .filter((t) =>
                    detachedCompletion ? t.id !== detachedCompletion.detachedCompletedTask.id : true
                  )
                  .map((t) => (t.id === id ? { ...prevSnapshot } : t))
              );
              showToast(
                language === 'id'
                  ? 'Status tugas belum dapat disimpan. Silakan coba lagi.'
                  : 'Task status could not be saved. Please try again.',
                'warning'
              );
            }
          })
          .catch((err) => {
            console.warn('[FocientStore] toggleTaskComplete sync deferred:', err);
          });
      }

      // 3. Non-blocking completion toast with 1-click Adjust Duration & Undo
      if (nextStatus === 'completed') {
        const completedSnapshot: MobileTask = detachedCompletion
          ? detachedCompletion.detachedCompletedTask
          : {
              ...target,
              status: 'completed',
              completedAt: completedAtIso,
              actualDurationMinutes: computedActualMinutes,
            };
        const plannedMin = target.plannedDurationMinutes ?? target.durationMinutes ?? 30;
        let toastText = '';
        if (typeof computedActualMinutes === 'number' && computedActualMinutes > 0) {
          const delta = computedActualMinutes - plannedMin;
          if (delta <= -5) {
            toastText =
              language === 'id'
                ? `"${target.title}" tuntas dalam ${computedActualMinutes} mnt (${Math.abs(delta)}m lebih cepat).`
                : `"${target.title}" done in ${computedActualMinutes}m (${Math.abs(delta)}m faster).`;
          } else if (delta > 15) {
            toastText =
              language === 'id'
                ? `"${target.title}" tuntas dalam ${computedActualMinutes} mnt (+${delta}m waktu ekstra).`
                : `"${target.title}" done in ${computedActualMinutes}m (+${delta}m extra time).`;
          } else {
            toastText =
              language === 'id'
                ? `"${target.title}" tuntas dalam ${computedActualMinutes} mnt (sesuai rencana).`
                : `"${target.title}" done in ${computedActualMinutes}m (on plan).`;
          }
        } else {
          toastText =
            language === 'id'
              ? `"${target.title}" selesai (estimasi ${plannedMin} mnt).`
              : `"${target.title}" completed (${plannedMin}m planned).`;
        }

        showToast(
          toastText,
          'success',
          () => {
            lastTaskToggleTimeRef.current.delete(debounceKey);
            const activeUserId = user?.id || authClient.getUser()?.id;
            setTasks((prev) => {
              const filtered = detachedCompletion
                ? prev.filter((t) => t.id !== detachedCompletion.detachedCompletedTask.id)
                : prev;
              const restored = filtered.map((t) => (t.id === id ? { ...prevSnapshot } : t));
              if (typeof window !== 'undefined' && activeUserId) {
                try {
                  window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(restored));
                } catch (err) {
                  console.warn('[FocientStore] Failed to persist completion undo:', err);
                }
              }
              return restored;
            });
            setSelectedTaskForDetail((curr) =>
              curr?.id === id ||
              (detachedCompletion && curr?.id === detachedCompletion.detachedCompletedTask.id)
                ? { ...prevSnapshot }
                : curr
            );
            if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
              const token = authClient.getToken();
              const authHeaders = {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              };
              if (detachedCompletion) {
                fetch(`/api/tasks/${detachedCompletion.detachedCompletedTask.id}`, {
                  method: 'DELETE',
                  credentials: 'include',
                  headers: token ? { Authorization: `Bearer ${token}` } : {},
                }).catch((err) => {
                  console.warn('[FocientStore] Undo detached completion delete deferred:', err);
                });
              }
              const restoredDbStatus = prevSnapshot.isRecurring
                ? 'TODO'
                : prevSnapshot.status === 'completed'
                  ? 'COMPLETED'
                  : prevSnapshot.status === 'inProgress'
                    ? 'IN_PROGRESS'
                    : 'TODO';
              fetch(`/api/tasks/${id}`, {
                method: 'PUT',
                credentials: 'include',
                headers: authHeaders,
                body: JSON.stringify({
                  status: restoredDbStatus,
                  completedAt: prevSnapshot.completedAt ?? null,
                  actualDurationMinutes: prevSnapshot.actualDurationMinutes ?? null,
                  startedAt: prevSnapshot.startedAt ?? null,
                  ...(prevSnapshot.isRecurring
                    ? {
                        recurrenceExcludedDates: serializeRecurrenceDateMarkers(
                          prevSnapshot.recurrenceExcludedDates,
                          prevSnapshot.recurrenceCompletedDates
                        ),
                      }
                    : {}),
                }),
              }).catch((err) => {
                console.warn('[FocientStore] Undo completion sync deferred:', err);
              });
            }
          },
          {
            // Under Completed Task Immutability, post-completion action opens read-only detail archive
            // (replaces post-completion 'Sesuaikan Durasi' mutation so completed records stay final).
            secondaryAction: {
              label: language === 'id' ? 'Lihat Arsip' : 'View Archive',
              onClick: () => setSelectedTaskForDetail(completedSnapshot, completedSnapshot.dateDisplay),
            },
            durationMs: 6000,
          }
        );
      }
    },
    [
      tasks,
      user,
      selectedTaskForDetail,
      selectedTaskOccurrenceDate,
      setSelectedTaskForDetail,
      language,
      showToast,
      openTaskDetailForDurationEdit,
    ]
  );

  // Planning & Reschedule with Real-Time Database Support
  const rescheduleOverloadedTasks = useCallback(() => {
    if (rebalanceProposal) {
      const proposalTarget = tasks.find((t) => t.id === rebalanceProposal.id);
      if (!proposalTarget || proposalTarget.status === 'completed') {
        setRebalanceProposal(null);
        return;
      }
      const parts = rebalanceProposal.newSchedule.split(',');
      const targetDayName = parts[0]?.trim() || '';
      const timePart = parts[1]?.trim().split(' ')[0] || '10:00';
      const mondayBasedIdx = getDayOfWeekIndex(targetDayName);
      const weekDayOffset = weekStartDay === 'sunday' ? (mondayBasedIdx + 1) % 7 : mondayBasedIdx;
      const targetDateObj = getWeekDayDate(weekDayOffset, undefined, weekStartDay);
      const targetExactDate = formatCurrentDate(targetDateObj, language);
      const targetISO = normalizeToISODate(targetExactDate);
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id === rebalanceProposal.id) {
            return {
              ...t,
              dateDisplay: targetExactDate || t.dateDisplay,
              startHourDisplay: timePart,
              rescheduleCount: (t.rescheduleCount ?? 0) + 1,
              lastRescheduledAt: new Date().toISOString(),
            };
          }
          return t;
        })
      );
      setRebalanceProposal(null);
      setRescheduleAlertResolved(true);

      // Persist rebalance to database (skip for isolated Demo/Guest sessions)
      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        fetch('/api/schedule/rebalance', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            action: 'rebalance',
            taskId: rebalanceProposal.id,
            startHourDisplay: timePart,
            dateDisplay: targetISO,
          }),
        }).catch((err) => {
          console.warn('[FocientStore] Rebalance sync deferred:', err);
        });
      }

      showToast(
        language === 'id'
          ? `Jadwal diseimbangkan kembali tanpa rasa bersalah! Tugas direlokasi ke ${targetDayName}.`
          : `Schedule rebalanced successfully! Task relocated to ${targetDayName}.`,
        'success'
      );
    } else {
      setRebalanceProposal(null);
      showToast(
        language === 'id'
          ? 'Beban kerja sudah seimbang dan berada dalam batas kapasitas.'
          : 'Your workload is already balanced within capacity.',
        'info'
      );
    }
  }, [tasks, rebalanceProposal, weekStartDay, user, language, showToast]);

  const applyAutoSchedule = useCallback(
    (proposals: AutoScheduleProposalItem[]) => {
      const completedTaskIds = new Set(
        tasks.filter((t) => t.status === 'completed').map((t) => t.id)
      );
      const changed = proposals.filter(
        (p) => p.changed && isValidTime24(p.proposedStart) && !completedTaskIds.has(p.taskId)
      );
      if (changed.length === 0) {
        showToast(
          language === 'id'
            ? 'Jadwalmu sudah selaras optimal dengan ritme energimu.'
            : 'Your schedule is already optimally aligned with your energy rhythm.',
          'info'
        );
        return;
      }

      const previousTasksFullSnapshot = [...tasks];
      const proposalMap = new Map(changed.map((p) => [p.taskId, p]));
      const todayDate = new Date();
      const todayISO = formatDateToLocalISO(todayDate);
      const tomorrowDate = new Date(todayDate);
      tomorrowDate.setDate(tomorrowDate.getDate() + 1);
      const tomorrowDisplay = formatCurrentDate(tomorrowDate, language);
      const tomorrowISO = normalizeToISODate(tomorrowDisplay);

      const nowIso = new Date().toISOString();
      const spawnedAutoDetached: MobileTask[] = [];
      const seriesExclusionUpdates: MobileTask[] = [];
      const nonRecurringChangedIds = new Set<string>();

      const nextAutoScheduledTasks = (() => {
        const mapped = tasks.map((t) => {
          const prop = proposalMap.get(t.id);
          if (!prop || t.status === 'completed') return t;
          if (t.isRecurring) {
            const targetSlotDateISO = prop.proposedDateOffsetDays === 1 ? tomorrowISO : todayISO;
            const forked = forkRecurringTaskOnEdit(
              t,
              {
                ...t,
                startHourDisplay: prop.proposedStart,
                dateDisplay: targetSlotDateISO,
                rescheduleCount: (t.rescheduleCount ?? 0) + 1,
                lastRescheduledAt: nowIso,
              },
              {
                scope: 'this_occurrence',
                occurrenceDateISO: todayISO,
                todayISO,
                existingTasks: tasks,
              }
            );
            spawnedAutoDetached.push(...forked.spawnedDetachedTasks);
            seriesExclusionUpdates.push(forked.updatedSeries);
            return forked.updatedSeries;
          }
          nonRecurringChangedIds.add(t.id);
          return {
            ...t,
            plannedDateDisplay: t.plannedDateDisplay || t.dateDisplay,
            plannedStartHourDisplay: t.plannedStartHourDisplay || t.startHourDisplay,
            plannedDurationMinutes: t.plannedDurationMinutes ?? t.durationMinutes,
            startHourDisplay: prop.proposedStart,
            ...(prop.proposedDateOffsetDays === 1 ? { dateDisplay: tomorrowDisplay } : {}),
            rescheduleCount: (t.rescheduleCount ?? 0) + 1,
            lastRescheduledAt: nowIso,
          };
        });
        return spawnedAutoDetached.length > 0 ? [...spawnedAutoDetached, ...mapped] : mapped;
      })();

      setTasks(() => {
        if (typeof window !== 'undefined') {
          try {
            const activeUserId = user?.id || authClient.getUser()?.id;
            if (activeUserId) {
              window.localStorage.setItem(
                `focient_web_tasks_${activeUserId}`,
                JSON.stringify(nextAutoScheduledTasks)
              );
            }
          } catch (err) {
            console.warn('[FocientStore] Failed to cache auto-scheduled tasks:', err);
          }
        }
        return nextAutoScheduledTasks;
      });

      if (user) {
        const addedSavings = changed.length * 5;
        setUser((prev) =>
          prev
            ? {
                ...prev,
                rescheduleTimeSavedMinutes: (prev.rescheduleTimeSavedMinutes || 0) + addedSavings,
              }
            : prev
        );
      }

      setRebalanceProposal(null);
      setRescheduleAlertResolved(true);

      const updatesPayload = changed
        .filter((p) => nonRecurringChangedIds.has(p.taskId))
        .map((p) => ({
          id: p.taskId,
          startHourDisplay: p.proposedStart,
          ...(p.proposedDateOffsetDays === 1 ? { dateDisplay: tomorrowISO } : {}),
        }));

      if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
        const token = authClient.getToken();
        const authHeaders = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };
        if (updatesPayload.length > 0) {
          fetch('/api/schedule/rebalance', {
            method: 'POST',
            credentials: 'include',
            headers: authHeaders,
            body: JSON.stringify({
              action: 'auto_schedule',
              updates: updatesPayload,
            }),
          }).catch((err) => {
            console.warn('[FocientStore] Auto-schedule sync deferred:', err);
          });
        }

        for (const ser of seriesExclusionUpdates) {
          fetch(`/api/tasks/${ser.id}`, {
            method: 'PUT',
            credentials: 'include',
            headers: authHeaders,
            body: JSON.stringify({
              recurrenceExcludedDates: ser.recurrenceExcludedDates ?? null,
            }),
          }).catch((err) => {
            console.warn('[FocientStore] Auto-schedule recurring exclusion sync deferred:', err);
          });
        }

        for (const det of spawnedAutoDetached) {
          fetch('/api/tasks', {
            method: 'POST',
            credentials: 'include',
            headers: authHeaders,
            body: JSON.stringify(det),
          }).catch((err) => {
            console.warn('[FocientStore] Auto-schedule detached occurrence sync deferred:', err);
          });
        }

        // Also persist deferred date changes individually via PUT /api/tasks/[id] so targetDate/scheduledStart update cleanly
        for (const p of changed) {
          if (p.proposedDateOffsetDays === 1 && nonRecurringChangedIds.has(p.taskId)) {
            fetch(`/api/tasks/${p.taskId}`, {
              method: 'PUT',
              credentials: 'include',
              headers: authHeaders,
              body: JSON.stringify({
                dateDisplay: tomorrowISO,
                startHourDisplay: p.proposedStart,
              }),
            }).catch((err) => {
              console.warn('[FocientStore] Deferred task date sync warning:', err);
            });
          }
        }
      }

      const undoFn = () => {
        setTasks(() => {
          if (typeof window !== 'undefined') {
            try {
              const activeUserId = user?.id || authClient.getUser()?.id;
              if (activeUserId) {
                window.localStorage.setItem(
                  `focient_web_tasks_${activeUserId}`,
                  JSON.stringify(previousTasksFullSnapshot)
                );
              }
            } catch (err) {
              console.warn('[FocientStore] Failed to persist auto-schedule undo:', err);
            }
          }
          return previousTasksFullSnapshot;
        });
        const prevMap = new Map(
          previousTasksFullSnapshot.map((item) => [item.id, item])
        );
        if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
          const token = authClient.getToken();
          const authHeaders = {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          };
          for (const det of spawnedAutoDetached) {
            fetch(`/api/tasks/${det.id}`, {
              method: 'DELETE',
              credentials: 'include',
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            }).catch((err) => {
              console.warn('[FocientStore] Undo auto-schedule detached delete deferred:', err);
            });
          }
          for (const ser of seriesExclusionUpdates) {
            const oldSer = prevMap.get(ser.id);
            if (oldSer) {
              fetch(`/api/tasks/${ser.id}`, {
                method: 'PUT',
                credentials: 'include',
                headers: authHeaders,
                body: JSON.stringify({
                  recurrenceExcludedDates: oldSer.recurrenceExcludedDates ?? null,
                }),
              }).catch((err) => {
                console.warn('[FocientStore] Undo auto-schedule series restore deferred:', err);
              });
            }
          }
          const nonRecUndoUpdates = changed
            .filter((p) => nonRecurringChangedIds.has(p.taskId))
            .map((p) => {
              const old = prevMap.get(p.taskId);
              return old && isValidTime24(old.startHourDisplay)
                ? { id: p.taskId, startHourDisplay: old.startHourDisplay }
                : null;
            })
            .filter(Boolean);
          if (nonRecUndoUpdates.length > 0) {
            fetch('/api/schedule/rebalance', {
              method: 'POST',
              credentials: 'include',
              headers: authHeaders,
              body: JSON.stringify({
                action: 'undo_auto_schedule',
                updates: nonRecUndoUpdates,
              }),
            }).catch((err) => {
              console.warn('[FocientStore] Undo auto-schedule sync deferred:', err);
            });
          }

          for (const p of changed) {
            if (p.proposedDateOffsetDays === 1 && nonRecurringChangedIds.has(p.taskId)) {
              const old = prevMap.get(p.taskId);
              if (old) {
                fetch(`/api/tasks/${p.taskId}`, {
                  method: 'PUT',
                  credentials: 'include',
                  headers: authHeaders,
                  body: JSON.stringify({
                    dateDisplay: normalizeToISODate(old.dateDisplay),
                    startHourDisplay: old.startHourDisplay,
                  }),
                }).catch((err) => {
                  console.warn('[FocientStore] Undo deferred task date sync warning:', err);
                });
              }
            }
          }
        }
      };

      const deferredToTomorrowCount = changed.filter((p) => p.proposedDateOffsetDays === 1).length;
      const activeRhythm = user?.workingRhythm || selectedRhythm || 'Steady Pacer';
      const localizedRhythmLabel =
        language === 'id'
          ? activeRhythm === 'Early Bird'
            ? 'Ritme Pagi'
            : activeRhythm === 'Night Owl'
            ? 'Ritme Malam'
            : 'Ritme Stabil'
          : activeRhythm === 'Early Bird'
          ? 'Morning Rhythm'
          : activeRhythm === 'Night Owl'
          ? 'Evening Rhythm'
          : 'Steady Rhythm';
      showToast(
        deferredToTomorrowCount > 0
          ? language === 'id'
            ? `${changed.length} tugas ditata ulang (${deferredToTomorrowCount} digeser ke besok karena jam aktif hari ini sudah berakhir/penuh).`
            : `${changed.length} task(s) rescheduled (${deferredToTomorrowCount} moved to tomorrow since today's active hours ended or are full).`
          : language === 'id'
          ? `${changed.length} tugas otomatis disesuaikan dengan ${localizedRhythmLabel} tanpa rasa bersalah.`
          : `${changed.length} task(s) auto-aligned to your ${localizedRhythmLabel} without guilt.`,
        'success',
        undoFn
      );
    },
    [tasks, user?.workingRhythm, selectedRhythm, language, showToast]
  );

  const suggestOptimalScheduleSlot = useCallback(
    (
      durationMinutes: number,
      focusType?: FocusType | null,
      targetDateStr?: string,
      restMinutes?: number,
      scheduleWindow?: CategoryScheduleWindow,
      excludeTaskId?: string | null,
      dependsOnTaskId?: string | null
    ): { startTime: string; dateISO: string; shiftedDays: number; found: boolean } => {
      const now = new Date();
      const formatLocalISO = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const todayISO = formatLocalISO(now);
      const rawISO = targetDateStr ? normalizeToISODate(targetDateStr) : '';
      const targetISO = /^\d{4}-\d{2}-\d{2}$/.test(rawISO) ? rawISO : todayISO;
      const isTargetToday = targetISO === todayISO;
      const currentTimeMinutes = now.getHours() * 60 + now.getMinutes();

      // If linked to a preceding task, ensure suggested slot starts strictly after predecessor finishes + rest
      let earliestDateISO: string | null = null;
      let earliestStartAfterMinutes: number | null = null;
      if (dependsOnTaskId) {
        const pred = tasks.find((t) => t.id === dependsOnTaskId && !t.isBacklog);
        if (pred && pred.startHourDisplay) {
          const predStart = parseTime24ToMinutes(pred.startHourDisplay);
          const predDateISO = normalizeToISODate(pred.dateDisplay || '') || todayISO;
          if (predStart !== null) {
            const predRest = pred.needRestAfter === false ? 0 : (pred.restMinutes ?? 0);
            earliestDateISO = predDateISO;
            earliestStartAfterMinutes = predStart + (pred.durationMinutes || 30) + predRest;
          }
        }
      }

      const resolvedQStart = quietHourStart || user?.quietHourStart || '22:00';
      const resolvedQEnd = quietHourEnd || user?.quietHourEnd || '07:00';
      const hasValidQuietRange = Boolean(
        resolvedQStart &&
          resolvedQEnd &&
          resolvedQStart !== resolvedQEnd &&
          !(resolvedQStart === '00:00' && resolvedQEnd === '00:00')
      );
      const effectiveQuietEnabled = hasValidQuietRange && Boolean(quietHourEnabled);

      return findOptimalScheduleSlot(
        {
          durationMinutes: durationMinutes || 30,
          focusType: focusType || 'Medium',
          restMinutes: restMinutes ?? (restMinutesPerTask ?? user?.restTimePerTask ?? 10),
          scheduleWindow,
          excludeTaskId,
          earliestDateISO,
          earliestStartAfterMinutes,
        },
        (checkDate: Date) =>
          tasks
            .filter(
              (t) =>
                !t.isBacklog &&
                (!excludeTaskId || t.id !== excludeTaskId) &&
                isTaskOnDate(t.dateDisplay, checkDate, t) &&
                !isTaskCompletedOnDate(t, checkDate)
            )
            .map((t) => projectTaskForDate(t, checkDate)),
        targetISO,
        {
          rhythm: user?.workingRhythm || selectedRhythm || 'Steady Pacer',
          schedulingStyle: user?.schedulingStyle || selectedStyle || 'Structured',
          workHourStart: startHour || user?.workHourStart || user?.startWorkTime || '09:00',
          workHourEnd: endHour || user?.workHourEnd || user?.endWorkTime || '17:00',
          quietHourStart: resolvedQStart,
          quietHourEnd: resolvedQEnd,
          quietHourEnabled: effectiveQuietEnabled,
          defaultRestMinutes: restMinutesPerTask ?? user?.restTimePerTask ?? 10,
          language,
          isToday: isTargetToday,
          currentTimeMinutes,
        },
        7
      );
    },
    [
      tasks,
      user?.workingRhythm,
      user?.schedulingStyle,
      user?.workHourStart,
      user?.startWorkTime,
      user?.workHourEnd,
      user?.endWorkTime,
      user?.restTimePerTask,
      user?.quietHourStart,
      user?.quietHourEnd,
      user?.quietHourEnabled,
      selectedRhythm,
      selectedStyle,
      startHour,
      endHour,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      restMinutesPerTask,
      language,
    ]
  );

  const quickShiftTask = useCallback(
    (id: string, mode: 'plus15m' | 'tomorrow'): boolean => {
      const target = tasks.find((t) => t.id === id);
      if (!target || target.isBacklog || target.status === 'completed') return false;

      if (target.isRecurring && mode === 'tomorrow') {
        showToast(
          language === 'id'
            ? 'Tugas berulang mengikuti pola jadwalnya. Ubah pola pengulangan di detail tugas jika ingin memindahkan tanggal.'
            : 'Recurring tasks follow their repeat schedule. Edit the recurrence rule in task details to change dates.',
          'info'
        );
        return false;
      }

      const formatMins = (totalMins: number) => {
        const clamped = Math.max(0, Math.min(23 * 60 + 55, totalMins));
        const h = String(Math.floor(clamped / 60)).padStart(2, '0');
        const m = String(clamped % 60).padStart(2, '0');
        return `${h}:${m}`;
      };

      const matchedCat = categories.find(
        (c) => c.name.trim().toLowerCase() === (target.categoryName || '').trim().toLowerCase()
      );
      const catWindow = resolveCategoryScheduleWindow(matchedCat);
      const resolvedQStart = quietHourStart || user?.quietHourStart || '22:00';
      const resolvedQEnd = quietHourEnd || user?.quietHourEnd || '07:00';
      const hasQuietTimes = Boolean(resolvedQStart && resolvedQEnd && resolvedQStart !== resolvedQEnd);
      const effectiveQuiet = hasQuietTimes ? quietHourEnabled : false;
      const baseISO = normalizeToISODate(target.dateDisplay || '');
      const baseDateObj = /^\d{4}-\d{2}-\d{2}$/.test(baseISO)
        ? new Date(`${baseISO}T00:00:00`)
        : new Date();
      const formatLocalISO = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const todayISO = formatLocalISO(new Date());

      // Collect downstream linked dependents on the same date so chain order stays intact
      const collectDownstreamLinked = (rootTask: MobileTask): MobileTask[] => {
        const ordered: MobileTask[] = [];
        const visited = new Set<string>([rootTask.id]);
        const queue: MobileTask[] = [rootTask];
        while (queue.length > 0) {
          const cur = queue.shift()!;
          const children = tasks.filter(
            (cand) =>
              !visited.has(cand.id) &&
              !cand.isBacklog &&
              cand.status !== 'completed' &&
              isTaskOnDate(cand.dateDisplay, baseDateObj, cand) &&
              (cand.dependsOnTaskId === cur.id ||
                (Boolean(cur.linkedGroupId) &&
                  cand.linkedGroupId === cur.linkedGroupId &&
                  (cand.linkedOrder ?? 0) > (cur.linkedOrder ?? 0)))
          );
          children.sort((a, b) => (a.linkedOrder ?? 999) - (b.linkedOrder ?? 999));
          for (const ch of children) {
            visited.add(ch.id);
            ordered.push(ch);
            queue.push(ch);
          }
        }
        return ordered;
      };

      const downstreamChain = collectDownstreamLinked(target);
      const chainIds = new Set<string>([target.id, ...downstreamChain.map((t) => t.id)]);

      const hasConflictOnDate = (dateObj: Date, startMin: number, duration: number, excludeIds: Set<string>) => {
        const endMin = startMin + duration;
        return tasks.some((other) => {
          if (excludeIds.has(other.id) || other.isBacklog || other.status === 'completed' || !other.startHourDisplay) {
            return false;
          }
          if (!isTaskOnDate(other.dateDisplay, dateObj, other)) return false;
          const oStart = parseTime24ToMinutes(other.startHourDisplay);
          if (oStart === null) return false;
          const oEnd = oStart + (other.durationMinutes || 30);
          return startMin < oEnd && endMin > oStart;
        });
      };

      const commitBatchShift = (updatesMap: Map<string, { dateDisplay: string; startHourDisplay: string }>) => {
        const nowIso = new Date().toISOString();
        const spawnedShiftDetached: MobileTask[] = [];
        const shiftedSeriesExclusions: MobileTask[] = [];
        let redirectedSelectedDetail: MobileTask | null = null;

        const nextShiftedList = (() => {
          const mapped = tasks.map((t) => {
            const patch = updatesMap.get(t.id);
            if (!patch || t.status === 'completed') return t;
            if (t.isRecurring) {
              const occISO =
                (selectedTaskForDetail?.id === t.id ? selectedTaskOccurrenceDate : '') ||
                normalizeToISODate(patch.dateDisplay) ||
                todayISO;
              const forked = forkRecurringTaskOnEdit(
                t,
                {
                  ...t,
                  dateDisplay: normalizeToISODate(patch.dateDisplay) || occISO,
                  startHourDisplay: patch.startHourDisplay,
                  rescheduleCount: (t.rescheduleCount ?? 0) + 1,
                  lastRescheduledAt: nowIso,
                },
                {
                  scope: 'this_occurrence',
                  occurrenceDateISO: occISO,
                  todayISO,
                  existingTasks: tasks,
                }
              );
              spawnedShiftDetached.push(...forked.spawnedDetachedTasks);
              shiftedSeriesExclusions.push(forked.updatedSeries);
              if (selectedTaskForDetail?.id === t.id) {
                redirectedSelectedDetail = forked.primaryResultTask;
              }
              return forked.updatedSeries;
            }
            return {
              ...t,
              dateDisplay: patch.dateDisplay,
              startHourDisplay: patch.startHourDisplay,
              rescheduleCount: (t.rescheduleCount ?? 0) + 1,
              lastRescheduledAt: nowIso,
            };
          });
          return spawnedShiftDetached.length > 0 ? [...spawnedShiftDetached, ...mapped] : mapped;
        })();

        setTasks(() => {
          if (typeof window !== 'undefined') {
            const activeUserId = user?.id || authClient.getUser()?.id;
            if (activeUserId) {
              try {
                window.localStorage.setItem(`focient_web_tasks_${activeUserId}`, JSON.stringify(nextShiftedList));
              } catch (err) {
                console.warn('[FocientStore] Failed to cache chain shift:', err);
              }
            }
          }
          return nextShiftedList;
        });

        if (redirectedSelectedDetail) {
          const detTarget: MobileTask = redirectedSelectedDetail;
          setSelectedTaskForDetail(detTarget, detTarget.dateDisplay);
        } else if (selectedTaskForDetail && updatesMap.has(selectedTaskForDetail.id)) {
          const patch = updatesMap.get(selectedTaskForDetail.id)!;
          setSelectedTaskForDetail({
            ...selectedTaskForDetail,
            dateDisplay: patch.dateDisplay,
            startHourDisplay: patch.startHourDisplay,
          });
        }

        if (typeof window !== 'undefined' && !isGuestUser(user || authClient.getUser())) {
          const token = authClient.getToken();
          const authHeaders = {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          };
          const recurringIds = new Set(shiftedSeriesExclusions.map((s) => s.id));
          const batchPayload = Array.from(updatesMap.entries())
            .filter(([taskId]) => !recurringIds.has(taskId))
            .map(([taskId, patch]) => ({
              id: taskId,
              startHourDisplay: patch.startHourDisplay,
              dateDisplay: normalizeToISODate(patch.dateDisplay),
            }));
          if (batchPayload.length > 0) {
            fetch('/api/schedule/rebalance', {
              method: 'POST',
              credentials: 'include',
              headers: authHeaders,
              body: JSON.stringify({
                action: 'quick_shift',
                updates: batchPayload,
              }),
            }).catch((err) => {
              console.warn('[FocientStore] quickShiftTask batch sync deferred:', err);
            });
          }
          for (const ser of shiftedSeriesExclusions) {
            fetch(`/api/tasks/${ser.id}`, {
              method: 'PUT',
              credentials: 'include',
              headers: authHeaders,
              body: JSON.stringify({
                recurrenceExcludedDates: ser.recurrenceExcludedDates ?? null,
              }),
            }).catch((err) => {
              console.warn('[FocientStore] quickShiftTask recurring exclusion sync deferred:', err);
            });
          }
          for (const det of spawnedShiftDetached) {
            fetch('/api/tasks', {
              method: 'POST',
              credentials: 'include',
              headers: authHeaders,
              body: JSON.stringify(det),
            }).catch((err) => {
              console.warn('[FocientStore] quickShiftTask detached occurrence sync deferred:', err);
            });
          }
        }
      };

      if (mode === 'plus15m') {
        const curStartMin = parseTime24ToMinutes(target.startHourDisplay) ?? 9 * 60;
        const proposedMin = curStartMin + 15;
        const allChainTasks = [target, ...downstreamChain];

        // Check if shifting target + downstream chain by +15m fits without Quiet Hours or external conflicts
        let chainFitsDirect = true;
        const directShiftMap = new Map<string, { dateDisplay: string; startHourDisplay: string }>();
        let cursorMin = proposedMin;
        for (const member of allChainTasks) {
          const mCur = parseTime24ToMinutes(member.startHourDisplay);
          const mStart = member.id === target.id ? proposedMin : Math.max(cursorMin, (mCur ?? cursorMin) + 15);
          const mDur = member.durationMinutes || 30;
          const mRest = member.needRestAfter === false ? 0 : (member.restMinutes ?? 0);
          const mStr = formatMins(mStart);
          const fitsDay = mStart + mDur <= 24 * 60;
          const hitsQuiet =
            effectiveQuiet &&
            isTimeOverlappingQuietHours(mStr, mDur, resolvedQStart, resolvedQEnd, effectiveQuiet);
          const hitsConflict = hasConflictOnDate(baseDateObj, mStart, mDur, chainIds);
          if (!fitsDay || hitsQuiet || hitsConflict) {
            chainFitsDirect = false;
            break;
          }
          directShiftMap.set(member.id, { dateDisplay: member.dateDisplay, startHourDisplay: mStr });
          cursorMin = mStart + mDur + mRest;
        }

        if (chainFitsDirect) {
          if (directShiftMap.size === 1) {
            const p = directShiftMap.get(target.id)!;
            return updateTask({ ...target, startHourDisplay: p.startHourDisplay });
          }
          commitBatchShift(directShiftMap);
          showToast(
            language === 'id'
              ? `${directShiftMap.size} tugas berkaitan digeser +15 menit sambil menjaga urutan.`
              : `${directShiftMap.size} linked tasks shifted +15m while preserving sequence.`,
            'success'
          );
          return true;
        }

        // Forward-only fallback: strictly search at or after proposedMin (NEVER jump backward!)
        const resolvedBaseISO = baseISO || todayISO;
        const rec = findOptimalScheduleSlot(
          {
            durationMinutes: target.durationMinutes || 30,
            focusType: target.focusType || 'Medium',
            restMinutes: target.restMinutes ?? (restMinutesPerTask ?? user?.restTimePerTask ?? 10),
            scheduleWindow: catWindow,
            excludeTaskId: target.id,
            earliestDateISO: resolvedBaseISO,
            earliestStartAfterMinutes: proposedMin,
          },
          (checkDate: Date) =>
            tasks.filter(
              (t) =>
                !t.isBacklog &&
                t.status !== 'completed' &&
                !chainIds.has(t.id) &&
                isTaskOnDate(t.dateDisplay, checkDate, t)
            ),
          resolvedBaseISO,
          {
            rhythm: user?.workingRhythm || selectedRhythm || 'Steady Pacer',
            schedulingStyle: user?.schedulingStyle || selectedStyle || 'Structured',
            workHourStart: startHour || user?.workHourStart || user?.startWorkTime || '09:00',
            workHourEnd: endHour || user?.workHourEnd || user?.endWorkTime || '17:00',
            quietHourStart: resolvedQStart,
            quietHourEnd: resolvedQEnd,
            quietHourEnabled: effectiveQuiet,
            defaultRestMinutes: restMinutesPerTask ?? user?.restTimePerTask ?? 10,
            language,
            isToday: resolvedBaseISO === todayISO,
            currentTimeMinutes: new Date().getHours() * 60 + new Date().getMinutes(),
          },
          7
        );
        if (!rec.found || !rec.startTime) {
          showToast(
            language === 'id'
              ? 'Tidak ada slot kosong tambahan pada hari ini di luar Jam Tenang.'
              : 'No additional open slot fits today outside Quiet Hours.',
            'warning'
          );
          return false;
        }
        const shiftedDateObj = new Date(`${rec.dateISO}T00:00:00`);
        const nextDateDisplay =
          rec.shiftedDays > 0 ? formatCurrentDate(shiftedDateObj, language) : target.dateDisplay;

        if (downstreamChain.length === 0) {
          return updateTask({
            ...target,
            dateDisplay: nextDateDisplay,
            startHourDisplay: rec.startTime,
          });
        }

        const fallbackMap = new Map<string, { dateDisplay: string; startHourDisplay: string }>();
        let nextCursor = (parseTime24ToMinutes(rec.startTime) ?? 9 * 60);
        for (const member of allChainTasks) {
          const mDur = member.durationMinutes || 30;
          const mRest = member.needRestAfter === false ? 0 : (member.restMinutes ?? 0);
          fallbackMap.set(member.id, {
            dateDisplay: nextDateDisplay,
            startHourDisplay: formatMins(nextCursor),
          });
          nextCursor += mDur + mRest;
        }
        commitBatchShift(fallbackMap);
        showToast(
          language === 'id'
            ? `${fallbackMap.size} tugas berkaitan dipindahkan berurutan ke ${nextDateDisplay} (${rec.startTime}).`
            : `${fallbackMap.size} linked tasks moved together to ${nextDateDisplay} (${rec.startTime}).`,
          'success'
        );
        return true;
      }

      // mode === 'tomorrow'
      const nextDay = new Date(baseDateObj.getFullYear(), baseDateObj.getMonth(), baseDateObj.getDate() + 1);
      const nextDayISO = formatLocalISO(nextDay);
      const sameStartMin = parseTime24ToMinutes(target.startHourDisplay);
      const sameStartClean =
        sameStartMin !== null &&
        !(
          effectiveQuiet &&
          isTimeOverlappingQuietHours(
            target.startHourDisplay,
            target.durationMinutes || 30,
            resolvedQStart,
            resolvedQEnd,
            effectiveQuiet
          )
        ) &&
        !hasConflictOnDate(nextDay, sameStartMin, target.durationMinutes || 30, chainIds);

      let finalDateObj = nextDay;
      let finalStart = target.startHourDisplay || '09:00';

      if (!sameStartClean) {
        const rec = suggestOptimalScheduleSlot(
          target.durationMinutes || 30,
          target.focusType || 'Medium',
          nextDayISO,
          target.restMinutes || 0,
          catWindow,
          target.id,
          target.dependsOnTaskId
        );
        if (!rec.found || !rec.startTime) {
          showToast(
            language === 'id'
              ? 'Belum ditemukan slot bebas untuk esok hari. Silakan pilih waktu manual.'
              : 'No open slot found for tomorrow. Please pick a time manually.',
            'warning'
          );
          return false;
        }
        finalDateObj = new Date(`${rec.dateISO}T00:00:00`);
        finalStart = rec.startTime;
      }

      const finalDateDisplay = formatCurrentDate(finalDateObj, language);
      if (downstreamChain.length === 0) {
        return updateTask({
          ...target,
          dateDisplay: finalDateDisplay,
          startHourDisplay: finalStart,
        });
      }

      const tomorrowMap = new Map<string, { dateDisplay: string; startHourDisplay: string }>();
      let cursor = parseTime24ToMinutes(finalStart) ?? 9 * 60;
      for (const member of [target, ...downstreamChain]) {
        const mDur = member.durationMinutes || 30;
        const mRest = member.needRestAfter === false ? 0 : (member.restMinutes ?? 0);
        tomorrowMap.set(member.id, {
          dateDisplay: finalDateDisplay,
          startHourDisplay: formatMins(cursor),
        });
        cursor += mDur + mRest;
      }
      commitBatchShift(tomorrowMap);
      showToast(
        language === 'id'
          ? `${tomorrowMap.size} tugas berkaitan digeser ke ${finalDateDisplay} mulai ${finalStart}.`
          : `${tomorrowMap.size} linked tasks moved to ${finalDateDisplay} starting at ${finalStart}.`,
        'success'
      );
      return true;
    },
    [
      tasks,
      categories,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      user?.quietHourStart,
      user?.quietHourEnd,
      user?.workingRhythm,
      user?.schedulingStyle,
      user?.workHourStart,
      user?.startWorkTime,
      user?.workHourEnd,
      user?.endWorkTime,
      user?.restTimePerTask,
      selectedRhythm,
      selectedStyle,
      startHour,
      endHour,
      restMinutesPerTask,
      suggestOptimalScheduleSlot,
      updateTask,
      selectedTaskForDetail,
      language,
      showToast,
    ]
  );

  const suggestOptimalTaskSlot = useCallback(
    (
      durationMinutes: number,
      focusType?: FocusType | null,
      targetDateStr?: string,
      restMinutes?: number,
      scheduleWindow?: CategoryScheduleWindow,
      excludeTaskId?: string | null,
      dependsOnTaskId?: string | null
    ): string => {
      const rec = suggestOptimalScheduleSlot(
        durationMinutes,
        focusType,
        targetDateStr,
        restMinutes,
        scheduleWindow,
        excludeTaskId,
        dependsOnTaskId
      );
      if (rec.found && rec.startTime) {
        return rec.startTime;
      }

      // Safe fallback keeping backward compatibility without ever violating Quiet Hours
      const now = new Date();
      const formatLocalISO = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const todayISO = formatLocalISO(now);
      const rawISO = targetDateStr ? normalizeToISODate(targetDateStr) : '';
      const targetISO = /^\d{4}-\d{2}-\d{2}$/.test(rawISO) ? rawISO : todayISO;
      const targetDateObj = new Date(`${targetISO}T00:00:00`);
      const sameDayTasks = tasks
        .filter(
          (t) =>
            !t.isBacklog &&
            (!excludeTaskId || t.id !== excludeTaskId) &&
            isTaskOnDate(t.dateDisplay, targetDateObj, t) &&
            !isTaskCompletedOnDate(t, targetDateObj)
        )
        .map((t) => projectTaskForDate(t, targetDateObj));
      const resolvedQStart = quietHourStart || user?.quietHourStart || '22:00';
      const resolvedQEnd = quietHourEnd || user?.quietHourEnd || '07:00';
      const effectiveQuietEnabled = Boolean(
        resolvedQStart &&
          resolvedQEnd &&
          resolvedQStart !== resolvedQEnd &&
          !(resolvedQStart === '00:00' && resolvedQEnd === '00:00') &&
          quietHourEnabled
      );

      return suggestOptimalSlotForTask(
        {
          durationMinutes: durationMinutes || 30,
          focusType: focusType || 'Medium',
          restMinutes: restMinutes ?? (restMinutesPerTask ?? user?.restTimePerTask ?? 10),
          scheduleWindow,
          excludeTaskId,
        },
        sameDayTasks,
        {
          rhythm: user?.workingRhythm || selectedRhythm || 'Steady Pacer',
          schedulingStyle: user?.schedulingStyle || selectedStyle || 'Structured',
            workHourStart: startHour || user?.workHourStart || user?.startWorkTime || '09:00',
            workHourEnd: endHour || user?.workHourEnd || user?.endWorkTime || '17:00',
          quietHourStart: resolvedQStart,
          quietHourEnd: resolvedQEnd,
          quietHourEnabled: effectiveQuietEnabled,
          defaultRestMinutes: restMinutesPerTask ?? user?.restTimePerTask ?? 10,
          language,
          isToday: targetISO === todayISO,
          currentTimeMinutes: targetISO === todayISO ? now.getHours() * 60 + now.getMinutes() : null,
        }
      );
    },
    [
      suggestOptimalScheduleSlot,
      tasks,
      user?.workingRhythm,
      user?.schedulingStyle,
      user?.workHourStart,
      user?.startWorkTime,
      user?.workHourEnd,
      user?.endWorkTime,
      user?.restTimePerTask,
      user?.quietHourStart,
      user?.quietHourEnd,
      user?.quietHourEnabled,
      selectedRhythm,
      selectedStyle,
      startHour,
      endHour,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      restMinutesPerTask,
      language,
    ]
  );

  const keepCurrentSchedule = useCallback(() => {
    setRebalanceProposal(null);
    setRescheduleAlertDismissed(true);
    showToast(
      language === 'id'
        ? 'Jadwal saat ini tetap dipertahankan. Anda bebas menyesuaikan kapan pun.'
        : 'Current schedule kept without guilt. You can adjust anytime.',
      'info'
    );
  }, [language, showToast]);

  const scheduleBacklogTask = useCallback(
    (id: string, targetTime: string) => {
      const fromBacklog = backlogTasks.find((b) => b.id === id);
      const fromTask = tasks.find((t) => t.id === id);
      const backlogItem = fromBacklog || (fromTask ? {
        id: fromTask.id,
        title: fromTask.title,
        durationMinutes: fromTask.durationMinutes,
        categoryName: fromTask.categoryName,
        categoryColor: fromTask.categoryColor,
        focusType: fromTask.focusType,
        restMinutes: fromTask.restMinutes,
      } : null);

      if (!backlogItem) return;

      const isHighFocus = backlogItem.focusType === 'High' || backlogItem.focusType === 'Deep Focus';

      // Retain backlogItem's configured rest buffer or user's preference without restricting it
      const userRestPref = restMinutesPerTask > 0 ? restMinutesPerTask : (user?.restTimePerTask ?? 10);
      const taskRestBuffer =
        backlogItem.restMinutes !== undefined && backlogItem.restMinutes !== null
          ? backlogItem.restMinutes
          : userRestPref;

      const matchedCat = categories.find(
        (c) => c.name.trim().toLowerCase() === (backlogItem.categoryName || '').trim().toLowerCase()
      );
      const backlogWindow = resolveCategoryScheduleWindow(matchedCat);
      const baseDateObj =
        targetTime.includes('Tomorrow') || targetTime.includes('Besok')
          ? new Date(Date.now() + 86400000)
          : new Date();
      const baseDateISO = `${baseDateObj.getFullYear()}-${String(baseDateObj.getMonth() + 1).padStart(2, '0')}-${String(baseDateObj.getDate()).padStart(2, '0')}`;

      // Use real Daily Energy Rhythm, 3-zone category window, Quiet Hours & collision-free slot engine
      const slotRec = suggestOptimalScheduleSlot(
        backlogItem.durationMinutes || 30,
        backlogItem.focusType,
        baseDateISO,
        taskRestBuffer,
        backlogWindow,
        fromTask?.id
      );
      const resolvedDateObj = slotRec.found && /^\d{4}-\d{2}-\d{2}$/.test(slotRec.dateISO)
        ? new Date(`${slotRec.dateISO}T00:00:00`)
        : baseDateObj;
      const targetDate = formatCurrentDate(resolvedDateObj, language);
      const slotHour =
        slotRec.found && slotRec.startTime
          ? slotRec.startTime
          : suggestOptimalTaskSlot(
              backlogItem.durationMinutes || 30,
              backlogItem.focusType,
              baseDateISO,
              taskRestBuffer,
              backlogWindow,
              fromTask?.id
            );

      // Validate and schedule BEFORE removing from backlog so a failed validation never drops the item
      let scheduledOk = false;
      if (fromTask) {
        const updatedTask: MobileTask = {
          ...fromTask,
          isBacklog: false,
          dateDisplay: targetDate,
          startHourDisplay: slotHour,
          restMinutes: taskRestBuffer,
        };
        scheduledOk = updateTask(updatedTask);
      } else {
        const scheduled: MobileTask = {
          id: backlogItem.id.startsWith('task-') ? backlogItem.id : `task-from-backlog-${Date.now()}`,
          title: backlogItem.title,
          durationMinutes: backlogItem.durationMinutes,
          priority: 'normal',
          energyLevel: isHighFocus ? 'high' : 'medium',
          status: 'todo',
          categoryName: backlogItem.categoryName,
          categoryColor: backlogItem.categoryColor,
          restMinutes: taskRestBuffer,
          dateDisplay: targetDate,
          startHourDisplay: slotHour,
          focusType: backlogItem.focusType,
          needRestAfter: true,
          isBacklog: false,
        };
        scheduledOk = addTask(scheduled);
      }

      if (!scheduledOk) return;

      setBacklogTasks((prev) => {
        const next = prev.filter((b) => b.id !== id);
        if (typeof window !== 'undefined') {
          const activeUserId = user?.id || authClient.getUser()?.id;
          if (activeUserId) {
            try {
              window.localStorage.setItem(`focient_web_backlog_${activeUserId}`, JSON.stringify(next));
            } catch (err) {
              console.warn('[focient-store] Non-fatal operation error:', err);
            }
          }
        }
        return next;
      });

      showToast(
        language === 'id'
          ? `Tugas "${backlogItem.title}" berhasil dijadwalkan (${targetDate}, ${slotHour}).`
          : `Task "${backlogItem.title}" scheduled for ${targetDate} at ${slotHour}!`,
        'success'
      );
    },
    [
      backlogTasks,
      tasks,
      categories,
      user?.id,
      user?.restTimePerTask,
      restMinutesPerTask,
      suggestOptimalScheduleSlot,
      suggestOptimalTaskSlot,
      language,
      updateTask,
      addTask,
      showToast,
    ]
  );

  const resolveRescheduleNow = useCallback(() => {
    setRescheduleAlertResolved(true);
    showToast(
      language === 'id'
        ? 'Jadwal disesuaikan dengan jeda istirahat 10 menit tanpa rasa bersalah!'
        : 'Schedule adjusted without guilt! Rescheduled with a 10-minute rest buffer.',
      'success'
    );
  }, [language, showToast]);

  const dismissRescheduleLater = useCallback(() => {
    setRescheduleAlertDismissed(true);
    showToast(
      language === 'id'
        ? 'Penyesuaian jadwal ditunda. Sistem akan terus memantau kapasitas Anda.'
        : 'Schedule adjustment postponed. The system will monitor your available time.',
      'info'
    );
  }, [language, showToast]);

  const toggleLanguage = useCallback(() => {
    setLanguage((prev) => (prev === 'en' ? 'id' : 'en'));
  }, []);

  const openAddTaskModal = useCallback(
    (task?: MobileTask, defaultDate?: string) => {
      if (task && task.status === 'completed') {
        setSelectedTaskForDetail(task, task.dateDisplay);
        showToast(
          language === 'id'
            ? 'Tugas yang sudah selesai bersifat final dan tidak dapat diubah.'
            : 'Completed tasks are final and cannot be modified.',
          'info'
        );
        return;
      }
      setTaskToEdit(task || null);
      setInitialTaskDate(defaultDate || '');
      setIsAddTaskModalOpen(true);
    },
    [language, showToast, setSelectedTaskForDetail]
  );

  const closeAddTaskModal = useCallback(() => {
    setTaskToEdit(null);
    setInitialTaskDate('');
    setIsAddTaskModalOpen(false);
  }, []);

  const selectedDateTitle = useMemo(() => {
    const today = new Date();
    const d = new Date(today.getFullYear(), today.getMonth(), selectedCalendarDay);
    return formatCurrentDate(d, language);
  }, [todayDateKey, selectedCalendarDay, language]);

  // Navigation & Responsiveness state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const toggleSidebar = useCallback(() => {
    setIsSidebarCollapsed((prev) => !prev);
  }, []);

  const [isScrolled, setIsScrolled] = useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const toggleCommandPalette = useCallback(() => {
    setIsCommandPaletteOpen((prev) => !prev);
  }, []);

  const [isMobileKeyboardActive, setIsMobileKeyboardActive] = useState<boolean>(false);

  // Date Navigation State
  const [calendarOffsetDays, setCalendarOffsetDays] = useState<number>(0);

  const navigateDate = useCallback((direction: 'prev' | 'next' | 'today') => {
    if (direction === 'today') {
      setCalendarOffsetDays(0);
      setSelectedCalendarDay(new Date().getDate());
    } else if (direction === 'prev') {
      setCalendarOffsetDays((prev) => prev - 1);
      setSelectedCalendarDay((prev) => Math.max(1, prev - 1));
    } else if (direction === 'next') {
      setCalendarOffsetDays((prev) => prev + 1);
      setSelectedCalendarDay((prev) => Math.min(31, prev + 1));
    }
  }, []);

  const activeCalendarDate = useMemo(() => {
    const base = new Date();
    const target = new Date(base.getTime() + calendarOffsetDays * 86400000);

    const monthShort = target.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', { month: 'short' });
    const dayName = target.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', { weekday: 'short' });

    if (calendarOffsetDays === 0) {
      return language === 'id' ? `Hari Ini, ${target.getDate()} ${monthShort}` : `Today, ${monthShort} ${target.getDate()}`;
    } else if (calendarOffsetDays === -1) {
      return language === 'id' ? `Kemarin, ${target.getDate()} ${monthShort}` : `Yesterday, ${monthShort} ${target.getDate()}`;
    } else if (calendarOffsetDays === 1) {
      return language === 'id' ? `Besok, ${target.getDate()} ${monthShort}` : `Tomorrow, ${monthShort} ${target.getDate()}`;
    }

    return language === 'id'
      ? `${dayName}, ${target.getDate()} ${monthShort}`
      : `${dayName}, ${monthShort} ${target.getDate()}`;
  }, [todayDateKey, calendarOffsetDays, language]);

  // -------------------------------------------------------------
  // PWA & WEB NOTIFICATIONS ENGINE (Actions & Background Scheduler)
  // -------------------------------------------------------------
  const requestPwaPermission = useCallback(async () => {
    const perm = await requestNotificationPermission();
    setPwaPermission(perm);
    if (perm === 'granted' && !isGuestUser(user || authClient.getUser())) {
      const activeToken = authClient.getToken() || undefined;
      syncPushSubscriptionIfGranted(activeToken).catch(() => {});
    }
    return perm;
  }, [user]);

  // Listen for OS Service Worker notification action buttons (✓ Selesai / +15 Menit) & /today navigation
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      const payload = event.data as
        | {
            type?: string;
            action?: string;
            taskId?: string | null;
            targetEndHHmm?: string;
            url?: string;
          }
        | undefined;
      if (!payload || typeof payload !== 'object') return;

      if (payload.type === 'FOCIENT_SW_NOTIFICATION_ACTION') {
        const targetId =
          payload.taskId ||
          tasks.find((t) => !t.isBacklog && t.status === 'inProgress')?.id ||
          null;
        if (!targetId) return;

        if (payload.action === 'complete_task') {
          clearActiveFocusNotification().catch(() => {});
          toggleTaskComplete(targetId);
        } else if (payload.action === 'snooze_task') {
          const matchedTask = tasks.find((t) => t.id === targetId);
          quickShiftTask(targetId, 'plus15m');
          if (matchedTask && matchedTask.status === 'inProgress' && !matchedTask.isFocusPaused) {
            const nextDur = (matchedTask.durationMinutes || 25) + 15;
            showActiveFocusNotification({
              taskId: matchedTask.id,
              taskTitle: matchedTask.title,
              durationMinutes: nextDur,
              elapsedSeconds: computeElapsedSecondsForTask(matchedTask, Date.now()),
              startHourDisplay: matchedTask.startHourDisplay,
              targetEndHHmm: payload.targetEndHHmm,
              isUpdate: true,
              locale: language,
            }).catch(() => {});
          }
        }
        return;
      }

      if (payload.type === 'FOCIENT_SW_NAVIGATE') {
        const dest = payload.url || '/today';
        if (dest.startsWith('/today') || dest.startsWith('/plan')) {
          safeNavigate('plan');
        } else if (dest.startsWith('/tasks')) {
          safeNavigate('tasks');
        } else {
          safeNavigate('dashboard');
        }
      }
    };

    navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
    };
  }, [tasks, toggleTaskComplete, quickShiftTask, language]);

  const triggerTaskReminder = useCallback(
    async (taskTitle: string, startHour: string, durationMinutes: number): Promise<boolean> => {
      const copy = buildTaskReminderCopy(taskTitle, startHour, durationMinutes, language);
      const tag = `task-start-${startHour}-${taskTitle.slice(0, 24)}`;
      addAppNotification({
        title: copy.title,
        message: copy.body,
        category: 'task',
        actionUrl: '/plan',
        actionLabel: language === 'id' ? 'Buka Rencana' : 'View Plan',
      });
      const pushResult = await triggerServerWebPush({
        title: copy.title,
        body: copy.body,
        url: '/plan',
        tag,
        category: 'task',
      }).catch(() => ({ success: false, sentCount: 0 }));
      if (!pushResult.success || !pushResult.sentCount) {
        return await showPwaNotification({
          title: copy.title,
          body: copy.body,
          tag,
          url: '/plan',
        });
      }
      return true;
    },
    [language, addAppNotification]
  );

  const triggerTaskLeadReminder = useCallback(
    async (taskTitle: string, startHour: string, leadHours: 1 | 3 | 6): Promise<boolean> => {
      const copy = buildTaskLeadReminderCopy(taskTitle, startHour, leadHours, language);
      addAppNotification({
        title: copy.title,
        message: copy.body,
        category: 'task',
        actionUrl: '/plan',
        actionLabel: language === 'id' ? 'Buka Rencana' : 'View Plan',
      });
      triggerServerWebPush({
        title: copy.title,
        body: copy.body,
        url: '/plan',
        tag: `task-lead-${leadHours}h-${Date.now()}`,
        category: 'task',
      }).catch(() => {});
      return await showPwaNotification({
        title: copy.title,
        body: copy.body,
        tag: `task-lead-${leadHours}h-${Date.now()}`,
        url: '/plan',
      });
    },
    [language, addAppNotification]
  );

  const triggerTop3DailyReminder = useCallback(
    async (top3Tasks: Array<{ title: string }>): Promise<boolean> => {
      const copy = buildTop3DailyReminderCopy(top3Tasks, language);
      addAppNotification({
        title: copy.title,
        message: copy.body,
        category: 'task',
        actionUrl: '/plan',
        actionLabel: language === 'id' ? 'Buka Rencana' : 'Start Day',
      });
      triggerServerWebPush({
        title: copy.title,
        body: copy.body,
        url: '/plan',
        tag: `top3-daily-${Date.now()}`,
        category: 'task',
      }).catch(() => {});
      return await showPwaNotification({
        title: copy.title,
        body: copy.body,
        tag: `top3-daily-${Date.now()}`,
        url: '/plan',
      });
    },
    [language, addAppNotification]
  );

  const triggerDailyQuietTimeSummary = useCallback(
    async (completedCount: number, restMinutes: number): Promise<boolean> => {
      const effectiveQuietStart = quietHourEnabled && quietHourStart ? quietHourStart : undefined;
      const copy = buildDailyQuietTimeSummaryCopy(completedCount, restMinutes, effectiveQuietStart, language);
      addAppNotification({
        title: copy.title,
        message: copy.body,
        category: 'summary',
        actionUrl: '/insights',
        actionLabel: language === 'id' ? 'Buka Refleksi' : 'View Insights',
      });
      triggerServerWebPush({
        title: copy.title,
        body: copy.body,
        url: '/insights',
        tag: 'daily-quiet-summary',
        category: 'summary',
      }).catch(() => {});
      return await showPwaNotification({
        title: copy.title,
        body: copy.body,
        tag: 'daily-quiet-summary',
        url: '/insights',
      });
    },
    [language, quietHourEnabled, quietHourStart, addAppNotification]
  );

  const triggerScheduleRecommendation = useCallback(
    async (workloadPercent: number, allocatedMinutes: number, capacityMinutes: number): Promise<boolean> => {
      const copy = buildScheduleRecommendationCopy(workloadPercent, allocatedMinutes, capacityMinutes, language);
      addAppNotification({
        title: copy.title,
        message: copy.body,
        category: 'workload',
        actionUrl: '/dashboard',
        actionLabel: language === 'id' ? 'Buka Beranda' : 'View Dashboard',
      });
      triggerServerWebPush({
        title: copy.title,
        body: copy.body,
        url: '/dashboard',
        tag: 'schedule-recommendation',
        category: 'workload',
      }).catch(() => {});
      return await showPwaNotification({
        title: copy.title,
        body: copy.body,
        tag: 'schedule-recommendation',
        url: '/dashboard',
      });
    },
    [language, addAppNotification]
  );

  const triggerWorkloadAlert = useCallback(
    async (workloadPercent: number, allocatedMinutes: number, capacityMinutes: number, type: 'high' | 'low' = 'high'): Promise<boolean> => {
      const copy = buildWorkloadAlertCopy(workloadPercent, allocatedMinutes, capacityMinutes, type, language);
      addAppNotification({
        title: copy.title,
        message: copy.body,
        category: 'workload',
        actionUrl: type === 'high' ? '/reschedule' : '/tasks',
        actionLabel: language === 'id' ? (type === 'high' ? 'Atur Ulang' : 'Pilih Tugas') : (type === 'high' ? 'Reschedule' : 'Pick Tasks'),
      });
      triggerServerWebPush({
        title: copy.title,
        body: copy.body,
        url: type === 'high' ? '/reschedule' : '/tasks',
        tag: `workload-${type}-warning`,
        category: 'workload',
      }).catch(() => {});
      return await showPwaNotification({
        title: copy.title,
        body: copy.body,
        tag: `workload-${type}-warning`,
        url: type === 'high' ? '/reschedule' : '/tasks',
      });
    },
    [language, addAppNotification]
  );

  const triggerDailySummary = useCallback(
    async (completedCount: number, restMinutes: number): Promise<boolean> => {
      return await triggerDailyQuietTimeSummary(completedCount, restMinutes);
    },
    [triggerDailyQuietTimeSummary]
  );

  const triggerRestBufferAlert = useCallback(
    async (restMinutes: number): Promise<boolean> => {
      const copy = buildRestBufferCopy(restMinutes, language);
      addAppNotification({
        title: copy.title,
        message: copy.body,
        category: 'rest',
        actionUrl: '/plan',
        actionLabel: language === 'id' ? 'Lihat Jadwal' : 'View Schedule',
      });
      triggerServerWebPush({
        title: copy.title,
        body: copy.body,
        url: '/plan',
        tag: 'rest-buffer',
        category: 'rest',
      }).catch(() => {});
      return await showPwaNotification({
        title: copy.title,
        body: copy.body,
        tag: 'rest-buffer',
        url: '/plan',
      });
    },
    [language, addAppNotification]
  );

  const triggerWebPushTest = useCallback(
    async (): Promise<{
      success: boolean;
      sentCount?: number;
      registeredDeviceCount?: number;
      browserPermission?: NotificationPermission;
      vapidConfigured?: boolean;
      vapidWarning?: string | null;
      localFallbackShown?: boolean;
      message?: string;
    }> => {
      const authToken = authClient.getToken() || undefined;
      let currentPerm = getNotificationPermission();

      if (currentPerm === 'default') {
        currentPerm = await requestPwaPermission();
      }

      if (currentPerm !== 'granted') {
        const diag = await fetchPushDiagnosticStatus(authToken);
        return {
          success: false,
          sentCount: 0,
          registeredDeviceCount: diag.registeredDeviceCount,
          browserPermission: currentPerm,
          vapidConfigured: diag.vapidConfigured,
          vapidWarning: diag.vapidWarning,
          localFallbackShown: false,
          message:
            language === 'id'
              ? 'Izin notifikasi belum diaktifkan di browser Anda.'
              : 'Push notification permission is not enabled in your browser.',
        };
      }

      try {
        await registerPwaServiceWorker();
        await subscribeToWebPush(authToken);
      } catch {
        // subscription error fallback
      }

      const title =
        language === 'id'
          ? 'Pengingat Ritme Fokus FoCient'
          : 'FoCient Focus Rhythm Reminder';
      const body =
        language === 'id'
          ? 'Push notifikasi aktif dan siap mengingatkan jadwal fokus Anda.'
          : 'Push notifications are active and ready for your focus schedule.';
      const tag = `focient-push-test-${Date.now()}`;

      const result = await triggerServerWebPush(
        {
          title,
          body,
          url: '/dashboard',
          tag,
        },
        authToken
      );

      addAppNotification({
        title,
        message: body,
        category: 'task',
        actionUrl: '/dashboard',
        actionLabel: language === 'id' ? 'Buka Beranda' : 'Open Dashboard',
      });

      let localShown = false;
      if (!result.success || !result.sentCount) {
        localShown = await showPwaNotification({
          title,
          body,
          url: '/dashboard',
          tag,
        });
      }

      return {
        success: Boolean(result.success && (result.sentCount ?? 0) > 0) || localShown,
        sentCount: result.sentCount || (localShown ? 1 : 0),
        registeredDeviceCount: result.registeredDeviceCount ?? 0,
        browserPermission: getNotificationPermission(),
        vapidConfigured: result.vapidConfigured ?? true,
        vapidWarning: result.vapidWarning ?? null,
        localFallbackShown: localShown,
        message: result.message,
      };
    },
    [language, addAppNotification, requestPwaPermission]
  );

  // Client-side Auto-Scheduler interval (calm, non-spammy reminders persisted per user & date)
  const scheduledTaskRemindersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isAuthenticated) {
      scheduledTaskRemindersRef.current.clear();
      return;
    }

    const activeUserId = user?.id || authClient.getUser()?.id || 'session';
    const buildFiredStorageKey = (dateISO: string) =>
      `focient_fired_reminders_${activeUserId}_${dateISO}`;

    const loadPersistedReminders = (dateISO: string) => {
      try {
        const raw = window.localStorage.getItem(buildFiredStorageKey(dateISO));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            parsed.forEach((k) => {
              if (typeof k === 'string') scheduledTaskRemindersRef.current.add(k);
            });
          }
        }
      } catch {
        // ignore storage quota errors
      }
    };

    const markReminderFired = (dateISO: string, key: string) => {
      scheduledTaskRemindersRef.current.add(key);
      try {
        window.localStorage.setItem(
          buildFiredStorageKey(dateISO),
          JSON.stringify(Array.from(scheduledTaskRemindersRef.current))
        );
      } catch {
        // ignore storage quota errors
      }
    };

    const todayBoot = new Date();
    const bootDateISO = `${todayBoot.getFullYear()}-${String(todayBoot.getMonth() + 1).padStart(2, '0')}-${String(todayBoot.getDate()).padStart(2, '0')}`;
    loadPersistedReminders(bootDateISO);

    const interval = setInterval(() => {
      const now = new Date();
      const currentHours = now.getHours();
      const currentMinutes = now.getMinutes();
      const currentTimeInMinutes = currentHours * 60 + currentMinutes;
      const currentHourStr = `${String(currentHours).padStart(2, '0')}:${String(currentMinutes).padStart(2, '0')}`;
      const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      loadPersistedReminders(todayISO);

      const resolvedQStart =
        quietHourEnabled ? (quietHourStart || user?.quietHourStart || '22:00') : '';
      const resolvedQEnd =
        quietHourEnabled ? (quietHourEnd || user?.quietHourEnd || '07:00') : '';

      const todayScheduled = tasks
        .filter((t) => !t.isBacklog && isTaskOnDate(t.dateDisplay, now, t))
        .map((t) => projectTaskForDate(t, now));
      const todayPendingTasks = todayScheduled.filter((t) => t.status !== 'completed');
      const completedCount = todayScheduled.filter((t) => t.status === 'completed').length;

      const unifiedMetrics = calculateDailyCapacityMetrics(todayScheduled, categories, {
        workHourStart: startHour || user?.workHourStart || user?.startWorkTime,
        workHourEnd: endHour || user?.workHourEnd || user?.endWorkTime,
        quietHourStart: resolvedQStart,
        quietHourEnd: resolvedQEnd,
        quietHourEnabled,
      });
      const restMinutes = unifiedMetrics.effectiveRestMinutes;

      // 1. Evening Reflection Summary (once per day when dailySummary preference is enabled & user had tasks today)
      if (notificationPrefs.dailySummary !== false && todayScheduled.length > 0) {
        const quietSummaryKey = `quiet-summary-${todayISO}`;
        const quietStartMin =
          quietHourEnabled && resolvedQStart ? parseTime24ToMinutes(resolvedQStart) : null;
        const isQuietSummaryTime =
          quietStartMin !== null
            ? currentTimeInMinutes >= quietStartMin - 15 && currentTimeInMinutes <= quietStartMin + 20
            : currentTimeInMinutes >= 1320 && currentTimeInMinutes <= 1350;

        if (isQuietSummaryTime && !scheduledTaskRemindersRef.current.has(quietSummaryKey)) {
          markReminderFired(todayISO, quietSummaryKey);
          triggerDailyQuietTimeSummary(completedCount, restMinutes);
        }
      }

      // Respect quiet hours: suppress task start reminders during quiet period
      if (quietHourEnabled && resolvedQStart && resolvedQEnd) {
        if (
          isTimeOverlappingQuietHours(
            currentHourStr,
            1,
            resolvedQStart,
            resolvedQEnd,
            quietHourEnabled
          )
        ) {
          return;
        }
      }

      if (notificationPrefs.focusReminders === false) {
        return;
      }

      // 2. Morning Top 3 Focus Reminder (once per day near workHourStart, never repeated on refresh)
      const todayTop3 = todayPendingTasks.filter((t) => t.priority === 'top3');
      if (todayTop3.length > 0) {
        const top3DailyKey = `top3-daily-${todayISO}`;
        const workStartMin =
          parseTime24ToMinutes(user?.workHourStart || user?.startWorkTime || '09:00') ?? 540;
        if (
          currentTimeInMinutes >= Math.max(420, workStartMin - 15) &&
          currentTimeInMinutes <= workStartMin + 45 &&
          !scheduledTaskRemindersRef.current.has(top3DailyKey)
        ) {
          markReminderFired(todayISO, top3DailyKey);
          triggerTop3DailyReminder(todayTop3);
        }
      }

      // 3. Concise Task Start Reminder (once per task when starting within 0 - 5 minutes; zero 6h/3h/1h or workload spam)
      for (const task of todayPendingTasks) {
        if (!task.startHourDisplay || task.status === 'inProgress') continue;
        const taskMinutes = parseTime24ToMinutes(task.startHourDisplay);
        if (taskMinutes === null) continue;
        const minutesUntilStart = taskMinutes - currentTimeInMinutes;

        if (minutesUntilStart >= 0 && minutesUntilStart <= 5) {
          const reminderKey = `start-${task.id}-${todayISO}`;
          if (!scheduledTaskRemindersRef.current.has(reminderKey)) {
            markReminderFired(todayISO, reminderKey);
            triggerTaskReminder(task.title, task.startHourDisplay, task.durationMinutes);
          }
        }
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [
    isAuthenticated,
    tasks,
    categories,
    startHour,
    endHour,
    quietHourEnabled,
    quietHourStart,
    quietHourEnd,
    notificationPrefs.focusReminders,
    notificationPrefs.dailySummary,
    user,
    language,
    triggerTaskReminder,
    triggerTop3DailyReminder,
    triggerDailyQuietTimeSummary,
  ]);

  // Dynamic Badge Counts
  const badgeCounts = useMemo(() => {
    const today = new Date();
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const todayActive = tasks.filter(
      (t) =>
        !t.isBacklog &&
        isTaskOnDate(t.dateDisplay, today, t) &&
        !isTaskCompletedOnDate(t, today)
    ).length;

    // Strictly reflect today's active non-backlog tasks (0 when today has no remaining tasks)
    const todayPlanCount = todayActive;

    // Count only truly active (non-completed, non-backlog) tasks scheduled for today or upcoming dates.
    // Backlog ("Antrean Tugas") belongs to Today's Plan and is intentionally excluded from the Task List badge.
    const activeUpcomingScheduled = tasks.filter((t) => {
      if (t.isBacklog) return false;
      if (t.isRecurring) {
        for (let offset = 0; offset < 14; offset++) {
          const checkDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
          if (isTaskOnDate(t.dateDisplay, checkDate, t) && !isTaskCompletedOnDate(t, checkDate)) {
            return true;
          }
        }
        return false;
      }
      if (t.status === 'completed') return false;
      const parsedDate = parseDateString(t.dateDisplay);
      if (!parsedDate) return false;
      return parsedDate.getTime() >= todayMidnight;
    }).length;
    const tasksCount = activeUpcomingScheduled;
    const rescheduleCount = rebalanceProposal && !rescheduleAlertResolved && !rescheduleAlertDismissed ? 1 : 0;
    // Sidebar & mobile nav badges focus strictly on Today's Plan and Task List (Insights never shows a counter badge)
    return {
      todayPlan: todayPlanCount,
      tasks: tasksCount,
      reschedule: rescheduleCount,
      insights: 0,
      notifications: unreadNotificationCount,
    };
  }, [tasks, rebalanceProposal, rescheduleAlertResolved, rescheduleAlertDismissed, unreadNotificationCount]);

  // Display Preferences & Theme Engine (Zero-Neon Calm Light / Dark / System)
  const [themeMode, setThemeModeState] = useState<'light' | 'dark' | 'system'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('focient-theme');
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    }
    return 'light';
  });
  const [themePreset, setThemePresetState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('focient-theme-preset') || 'calm-default';
    }
    return 'calm-default';
  });
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

  const applyThemeToDom = useCallback((mode: 'light' | 'dark' | 'system') => {
    if (typeof window === 'undefined') return;
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const effective: 'light' | 'dark' = mode === 'dark' || (mode === 'system' && prefersDark) ? 'dark' : 'light';
    const root = document.documentElement;
    if (effective === 'dark') {
      root.setAttribute('data-theme', 'dark');
      root.classList.add('dark');
    } else {
      root.removeAttribute('data-theme');
      root.classList.remove('dark');
    }
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', effective === 'dark' ? '#0B1120' : '#F8FAFC');
    }
    setResolvedTheme(effective);
  }, []);

  useEffect(() => {
    applyThemeToDom(themeMode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('focient-theme', themeMode);
      if (themeMode === 'system' && window.matchMedia) {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const listener = () => applyThemeToDom('system');
        mq.addEventListener?.('change', listener);
        return () => mq.removeEventListener?.('change', listener);
      }
    }
  }, [themeMode, applyThemeToDom]);

  const setThemeMode = useCallback((mode: 'light' | 'dark' | 'system') => {
    setThemeModeState(mode);
  }, []);

  const setThemePreset = useCallback((preset: string) => {
    setThemePresetState(preset);
    if (typeof window !== 'undefined') {
      localStorage.setItem('focient-theme-preset', preset);
    }
  }, []);

  // Context Preservation & Safe Navigation
  const [draftContext, setDraftContext] = useState<{
    isDirty: boolean;
    draftTitle?: string;
    onSaveDraft?: () => Promise<boolean> | void;
    onDiscardDraft?: () => void;
    pendingNavTab?: ActiveNavTab | null;
  }>({
    isDirty: false,
    draftTitle: undefined,
    onSaveDraft: undefined,
    onDiscardDraft: undefined,
    pendingNavTab: null,
  });

  const [isPreservationDialogOpen, setIsPreservationDialogOpen] = useState<boolean>(false);
  const routeNavigatorRef = useRef<((path: string) => void) | null>(null);

  const registerRouteNavigator = useCallback((fn: ((path: string) => void) | null) => {
    routeNavigatorRef.current = fn;
  }, []);

  const navigateToTabRoute = useCallback((tab: ActiveNavTab) => {
    const tabPathMap: Record<ActiveNavTab, string> = {
      dashboard: '/dashboard',
      plan: '/today',
      tasks: '/tasks',
      reschedule: '/today',
      insights: '/insights',
      settings: '/settings',
      addTask: '/tasks',
    };
    const targetPath = tabPathMap[tab];
    if (targetPath && typeof window !== 'undefined') {
      const currentPath = window.location.pathname;
      if (currentPath !== targetPath && !(tab === 'plan' && (currentPath === '/today' || currentPath === '/plan'))) {
        if (routeNavigatorRef.current) {
          routeNavigatorRef.current(targetPath);
        } else {
          window.location.assign(targetPath);
        }
      }
    }
  }, []);

  const safeNavigate = useCallback(
    (tab: ActiveNavTab, event?: { preventDefault: () => void }) => {
      if (draftContext.isDirty && tab !== activeNavTab) {
        event?.preventDefault();
        setDraftContext((prev) => ({ ...prev, pendingNavTab: tab }));
        setIsPreservationDialogOpen(true);
      } else {
        setActiveNavTab(tab);
        navigateToTabRoute(tab);
      }
    },
    [draftContext.isDirty, activeNavTab, navigateToTabRoute]
  );

  const confirmPendingNavigation = useCallback(
    async (action: 'save' | 'discard' | 'cancel') => {
      if (action === 'save') {
        const targetTab = draftContext.pendingNavTab;
        if (draftContext.onSaveDraft) {
          const result = await draftContext.onSaveDraft();
          if (result === false) {
            setIsPreservationDialogOpen(false);
            return;
          }
        } else {
          showToast(
            language === 'id' ? 'Perubahan berhasil disimpan.' : 'Changes saved successfully.',
            'success'
          );
        }
        setDraftContext({
          isDirty: false,
          draftTitle: undefined,
          onSaveDraft: undefined,
          onDiscardDraft: undefined,
          pendingNavTab: null,
        });
        setIsPreservationDialogOpen(false);
        if (targetTab) {
          setActiveNavTab(targetTab);
          navigateToTabRoute(targetTab);
        }
      } else if (action === 'discard') {
        const targetTab = draftContext.pendingNavTab;
        if (draftContext.onDiscardDraft) {
          draftContext.onDiscardDraft();
        }
        setDraftContext({
          isDirty: false,
          draftTitle: undefined,
          onSaveDraft: undefined,
          onDiscardDraft: undefined,
          pendingNavTab: null,
        });
        setIsPreservationDialogOpen(false);
        if (targetTab) {
          setActiveNavTab(targetTab);
          navigateToTabRoute(targetTab);
        }
      } else {
        setDraftContext((prev) => ({ ...prev, pendingNavTab: null }));
        setIsPreservationDialogOpen(false);
      }
    },
    [draftContext, language, showToast, navigateToTabRoute]
  );

  // Global listeners for scroll elevation & Command+K palette
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleScroll = () => {
      setIsScrolled(window.scrollY > 10);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsCommandPaletteOpen(false);
        setIsPreservationDialogOpen(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const contextValue = useMemo<FocientContextType>(
    () => ({
      user,
      isAuthenticated,
      isOtpPending,
      otpEmail,
      setOtpEmail,
      otpPurpose,
      setOtpPurpose,
      pendingRegistration,
      sendRegistrationOtp,
      resendOtp,
      isResetPasswordPending,
      authView,
      startOnboarding,
      login,
      loginAsGuest,
      loginWithGoogle,
      startGoogleOAuth,
      isGoogleAuthModalOpen,
      openGoogleAuthModal,
      closeGoogleAuthModal,
      googleAuthMode,
      register,
      cleanUser,
      resetDb,
      verifyOtp,
      forgotPassword,
      resetPassword,
      cancelOtp,
      logout,
      deleteAccount,
      setAuthView,

      onboardingStep,
      onboardingUsername,
      selectedOccupancy,
      categories,
      setCategories,
      selectedRhythm,
      selectedStyle,
      startHour,
      endHour,
      focusHourStart,
      focusHourEnd,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      restMinutesPerTask,
      setOnboardingStep,
      setOnboardingUsername,
      setSelectedOccupancy,
      addCategory,
      updateCategory,
      removeCategory,
      setSelectedRhythm: handleSetSelectedRhythm,
      setSelectedStyle,
      setQuietHours,
      setTimeAllocation,
      completeOnboarding,

      tasks,
      addTask,
      updateTask,
      removeTask,
      skipRecurringTaskOnDate,
      startTask,
      pauseTask,
      resumeTask,
      stopFocusSession,
      quickShiftTask,
      updateTaskActualDuration,
      toggleTaskComplete,
      selectedCalendarDay,
      setSelectedCalendarDay,
      selectedDateTitle,
      selectedTaskForDetail,
      selectedTaskOccurrenceDate,
      setSelectedTaskForDetail,
      detailModalFocusActualDuration,
      openTaskDetailForDurationEdit,
      clearDetailModalFocusActualDuration,

      weeklyWorkloads,
      weekStartDay,
      setWeekStartDay,
      categoryBudgets,
      backlogTasks: allBacklogTasks,
      rebalanceProposal,
      rescheduleOverloadedTasks,
      applyAutoSchedule,
      suggestOptimalTaskSlot,
      suggestOptimalScheduleSlot,
      keepCurrentSchedule,
      scheduleBacklogTask,

      rescheduleAlertResolved,
      rescheduleAlertDismissed,
      resolveRescheduleNow,
      dismissRescheduleLater,

      activeNavTab,
      setActiveNavTab,
      inspectorView,
      setInspectorView,
      emptyStateMode,
      setEmptyStateMode,
      devicePreview,
      setDevicePreview,
      language,
      setLanguage,
      toggleLanguage,
      isTermsOpen,
      setIsTermsOpen,
      isAddTaskModalOpen,
      setIsAddTaskModalOpen,
      taskToEdit,
      initialTaskDate,
      setInitialTaskDate,
      openAddTaskModal,
      closeAddTaskModal,

      toast,
      showToast,
      hideToast,

      isSidebarCollapsed,
      toggleSidebar,
      setSidebarCollapsed: setIsSidebarCollapsed,
      isScrolled,
      setIsScrolled,
      isCommandPaletteOpen,
      setIsCommandPaletteOpen,
      toggleCommandPalette,
      isMobileKeyboardActive,
      setIsMobileKeyboardActive,
      calendarOffsetDays,
      activeCalendarDate,
      navigateDate,
      badgeCounts,
      draftContext,
      setDraftContext,
      isPreservationDialogOpen,
      setIsPreservationDialogOpen,
      safeNavigate,
      registerRouteNavigator,
      confirmPendingNavigation,

      // Display Preferences & Theme Engine
      themeMode,
      resolvedTheme,
      themePreset,
      setThemeMode,
      setThemePreset,

      // Real-Time Data & Database Sync
      dbSyncStatus,
      isLiveDbSync,
      refreshTasksFromDb,
      allocatedMinutes,
      dailyCapacityMetrics,

      // Settings & Real Database Preferences
      userTimezone,
      adaptiveRescheduleMode,
      notificationPrefs,
      loadSettingsFromDb,
      updateSettings,

      // PWA & Web Notifications Engine
      notifications,
      isNotificationPanelOpen,
      pwaPermission,
      unreadNotificationCount,
      openNotificationPanel,
      closeNotificationPanel,
      toggleNotificationPanel,
      markNotificationAsRead,
      markAllNotificationsAsRead,
      deleteNotification,
      addAppNotification,
      requestPwaPermission,
      triggerTaskReminder,
      triggerTaskLeadReminder,
      triggerTop3DailyReminder,
      triggerDailyQuietTimeSummary,
      triggerScheduleRecommendation,
      triggerWorkloadAlert,
      triggerDailySummary,
      triggerRestBufferAlert,
      triggerWebPushTest,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      user,
      isAuthenticated,
      isOtpPending,
      otpEmail,
      otpPurpose,
      pendingRegistration,
      isResetPasswordPending,
      authView,
      isGoogleAuthModalOpen,
      googleAuthMode,
      onboardingStep,
      onboardingUsername,
      selectedOccupancy,
      categories,
      selectedRhythm,
      selectedStyle,
      startHour,
      endHour,
      focusHourStart,
      focusHourEnd,
      quietHourStart,
      quietHourEnd,
      quietHourEnabled,
      restMinutesPerTask,
      tasks,
      suggestOptimalTaskSlot,
      suggestOptimalScheduleSlot,
      selectedCalendarDay,
      selectedDateTitle,
      selectedTaskForDetail,
      selectedTaskOccurrenceDate,
      detailModalFocusActualDuration,
      weeklyWorkloads,
      weekStartDay,
      categoryBudgets,
      allBacklogTasks,
      rebalanceProposal,
      rescheduleAlertResolved,
      rescheduleAlertDismissed,
      activeNavTab,
      inspectorView,
      emptyStateMode,
      devicePreview,
      language,
      isTermsOpen,
      isAddTaskModalOpen,
      taskToEdit,
      initialTaskDate,
      toast,
      isSidebarCollapsed,
      isScrolled,
      isCommandPaletteOpen,
      isMobileKeyboardActive,
      calendarOffsetDays,
      activeCalendarDate,
      badgeCounts,
      draftContext,
      isPreservationDialogOpen,
      themeMode,
      resolvedTheme,
      themePreset,
      dbSyncStatus,
      isLiveDbSync,
      allocatedMinutes,
      dailyCapacityMetrics,
      userTimezone,
      adaptiveRescheduleMode,
      notificationPrefs,
      notifications,
      isNotificationPanelOpen,
      pwaPermission,
      unreadNotificationCount,
    ]
  );

  return (
    <FocientContext.Provider value={contextValue}>
      <FoCientI18nProvider locale={language} onLocaleChange={setLanguage}>
        {children}
      </FoCientI18nProvider>
    </FocientContext.Provider>
  );
}

export function useFocient() {
  const context = useContext(FocientContext);
  if (!context) {
    throw new Error('useFocient must be used within a FocientProvider');
  }
  return context;
}

/** Selective domain hook for authentication and session state. */
export function useFocientAuth() {
  const ctx = useFocient();
  return useMemo(
    () => ({
      user: ctx.user,
      isAuthenticated: ctx.isAuthenticated,
      authView: ctx.authView,
      setAuthView: ctx.setAuthView,
      login: ctx.login,
      loginAsGuest: ctx.loginAsGuest,
      loginWithGoogle: ctx.loginWithGoogle,
      startGoogleOAuth: ctx.startGoogleOAuth,
      register: ctx.register,
      logout: ctx.logout,
    }),
    [
      ctx.user,
      ctx.isAuthenticated,
      ctx.authView,
      ctx.setAuthView,
      ctx.login,
      ctx.loginAsGuest,
      ctx.loginWithGoogle,
      ctx.startGoogleOAuth,
      ctx.register,
      ctx.logout,
    ]
  );
}

/** Selective domain hook for tasks, backlog, and scheduling actions. */
export function useFocientTasks() {
  const ctx = useFocient();
  return useMemo(
    () => ({
      tasks: ctx.tasks,
      backlogTasks: ctx.backlogTasks,
      categories: ctx.categories,
      allocatedMinutes: ctx.allocatedMinutes,
      addTask: ctx.addTask,
      updateTask: ctx.updateTask,
      removeTask: ctx.removeTask,
      skipRecurringTaskOnDate: ctx.skipRecurringTaskOnDate,
      startTask: ctx.startTask,
      pauseTask: ctx.pauseTask,
      resumeTask: ctx.resumeTask,
      stopFocusSession: ctx.stopFocusSession,
      quickShiftTask: ctx.quickShiftTask,
      toggleTaskComplete: ctx.toggleTaskComplete,
      updateTaskActualDuration: ctx.updateTaskActualDuration,
      dailyCapacityMetrics: ctx.dailyCapacityMetrics,
      refreshTasksFromDb: ctx.refreshTasksFromDb,
    }),
    [
      ctx.tasks,
      ctx.backlogTasks,
      ctx.categories,
      ctx.allocatedMinutes,
      ctx.addTask,
      ctx.updateTask,
      ctx.removeTask,
      ctx.startTask,
      ctx.pauseTask,
      ctx.resumeTask,
      ctx.stopFocusSession,
      ctx.quickShiftTask,
      ctx.toggleTaskComplete,
      ctx.updateTaskActualDuration,
      ctx.dailyCapacityMetrics,
      ctx.refreshTasksFromDb,
    ]
  );
}

/** Selective domain hook for color mode, theme preset, and language. */
export function useFocientTheme() {
  const ctx = useFocient();
  return useMemo(
    () => ({
      themeMode: ctx.themeMode,
      resolvedTheme: ctx.resolvedTheme,
      themePreset: ctx.themePreset,
      setThemeMode: ctx.setThemeMode,
      setThemePreset: ctx.setThemePreset,
      language: ctx.language,
      setLanguage: ctx.setLanguage,
      toggleLanguage: ctx.toggleLanguage,
    }),
    [
      ctx.themeMode,
      ctx.resolvedTheme,
      ctx.themePreset,
      ctx.setThemeMode,
      ctx.setThemePreset,
      ctx.language,
      ctx.setLanguage,
      ctx.toggleLanguage,
    ]
  );
}

/** Selective domain hook for navigation, toast, and modal UI state. */
export function useFocientUi() {
  const ctx = useFocient();
  return useMemo(
    () => ({
      activeNavTab: ctx.activeNavTab,
      setActiveNavTab: ctx.setActiveNavTab,
      safeNavigate: ctx.safeNavigate,
      toast: ctx.toast,
      showToast: ctx.showToast,
      hideToast: ctx.hideToast,
      isSidebarCollapsed: ctx.isSidebarCollapsed,
      toggleSidebar: ctx.toggleSidebar,
      badgeCounts: ctx.badgeCounts,
    }),
    [
      ctx.activeNavTab,
      ctx.setActiveNavTab,
      ctx.safeNavigate,
      ctx.toast,
      ctx.showToast,
      ctx.hideToast,
      ctx.isSidebarCollapsed,
      ctx.toggleSidebar,
      ctx.badgeCounts,
    ]
  );
}
