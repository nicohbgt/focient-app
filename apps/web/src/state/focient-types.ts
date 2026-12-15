import type React from 'react';
import type { UserSession, PendingRegistration } from '../lib/auth-client.js';
import type { WeekStartDay } from '../lib/date-utils.js';
import type { AutoScheduleProposalItem } from '../lib/energy-scheduler.js';

export type TaskStatus = 'todo' | 'inProgress' | 'completed';
export type TaskPriority = 'top3' | 'normal' | 'low';
export type EnergyLevel = 'low' | 'medium' | 'high';
export type FocusType = 'Low' | 'Medium' | 'High' | 'Light' | 'Deep Focus';
export type CategoryScheduleWindow = 'active_hours' | 'outside_active_hours';
export type AdaptiveRescheduleMode = 'ask_confirmation' | 'auto_shift_non_top3';
export type RecurrencePattern = 'daily' | 'weekdays' | 'weekly' | 'custom';
export type NotificationCategory = 'task' | 'workload' | 'summary' | 'rest';

export type AuthView =
  | 'landing'
  | 'welcome'
  | 'login'
  | 'register'
  | 'otp'
  | 'forgotPassword'
  | 'resetPassword'
  | 'onboarding'
  | 'dashboard';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  createdAt: string;
  read: boolean;
  actionUrl?: string;
  actionLabel?: string;
}

export interface WorkspaceCategory {
  id: string;
  name: string;
  colorHex: string;
  focusType?: FocusType;
  isDeepFocus?: boolean;
  scheduleWindow?: CategoryScheduleWindow;
  isDefault?: boolean;
}

export interface MobileTask {
  id: string;
  title: string;
  notes?: string;
  durationMinutes: number;
  priority: TaskPriority;
  energyLevel: EnergyLevel;
  status: TaskStatus;
  categoryName: string;
  categoryColor: string;
  restMinutes: number;
  dateDisplay: string;
  startHourDisplay: string;
  focusType: FocusType;
  isBacklog?: boolean;
  needRestAfter?: boolean;
  isRecurring?: boolean;
  recurrencePattern?: RecurrencePattern;
  recurrenceDays?: number[];
  /** ISO calendar dates ('YYYY-MM-DD') skipped/deleted for this single occurrence without deleting the recurring series. */
  recurrenceExcludedDates?: string[];
  /** ISO calendar dates ('YYYY-MM-DD') completed independently for this recurring task without marking future days complete. */
  recurrenceCompletedDates?: string[];
  /** Snapshot of original planned schedule when created (for Plan vs Actual evaluation). */
  plannedDateDisplay?: string;
  plannedStartHourDisplay?: string;
  plannedDurationMinutes?: number;
  /** Real execution timestamps & actual measured duration. */
  startedAt?: string;
  completedAt?: string;
  actualDurationMinutes?: number;
  /** Accumulated focus seconds preserved across pause/resume cycles (never reset on pause). */
  accumulatedFocusSeconds?: number;
  /** True when this task's active focus session is paused (can be resumed without restarting). */
  isFocusPaused?: boolean;
  /** Number of times start time or date was adjusted (manual or auto-reschedule). */
  rescheduleCount?: number;
  lastRescheduledAt?: string;
  /** Linked / sequential task group metadata so auto-rescheduler preserves order & grouping. */
  linkedGroupId?: string;
  linkedGroupTitle?: string;
  dependsOnTaskId?: string;
  linkedOrder?: number;
}

export interface CategoryBudgetItem {
  name: string;
  allocatedMinutes: number;
  maxMinutes?: number;
  colorHex?: string;
}

export type CapacityTier =
  | 'EMPTY'
  | 'OUTSIDE_ACTIVE'
  | 'LIGHT'
  | 'OPTIMAL'
  | 'NEAR_CAPACITY'
  | 'FULL'
  | 'OVER_CAPACITY';

export interface DailyWorkloadItem {
  dayKey: string;
  fullDayName: string;
  percentage: number;
  activeCategoryMinutes?: number;
  outsideCategoryMinutes?: number;
  overtimeMinutes?: number;
  effectiveRestMinutes?: number;
  statusTier?: CapacityTier;
}

export interface RebalanceTaskProposal {
  id: string;
  title: string;
  previousSchedule: string;
  newSchedule: string;
  taskDurationMinutes: number;
  restDurationMinutes: number;
  categoryName: string;
  categoryColor: string;
}

export interface BacklogTaskItem {
  id: string;
  title: string;
  durationMinutes: number;
  categoryName: string;
  categoryColor: string;
  focusType: FocusType;
  restMinutes?: number;
}

export type ScreenInspectorView =
  | 'fullFlow'
  | 'landing'
  | 'welcome'
  | 'login'
  | 'register'
  | 'otp'
  | 'forgotPassword'
  | 'resetPassword'
  | 'step1Workspace'
  | 'step2Rhythm'
  | 'step3Time'
  | 'step4Task'
  | 'step5Review'
  | 'dashboard'
  | 'todayPlan'
  | 'taskList'
  | 'addTask'
  | 'taskDetail'
  | 'reschedule'
  | 'insights'
  | 'settings';

export type ActiveNavTab =
  | 'dashboard'
  | 'plan'
  | 'addTask'
  | 'tasks'
  | 'insights'
  | 'reschedule'
  | 'settings';
export type DevicePreviewMode = 'responsive' | 'mobile' | 'tablet' | 'desktop';
export type Language = 'en' | 'id';

export interface NotificationPrefsState {
  focusReminders: boolean;
  capacityAlerts: boolean;
  rippleSuggestions: boolean;
  dailySummary: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

export interface SettingsUpdatePayload {
  name?: string;
  roleArchetype?: string;
  occupancy?: string;
  startWorkTime?: string;
  endWorkTime?: string;
  workHourStart?: string;
  workHourEnd?: string;
  dailyCapacityMinutes?: number;
  restTimePerTask?: number;
  workingRhythm?: string;
  schedulingStyle?: string;
  adaptiveRescheduleMode?: AdaptiveRescheduleMode;
  timezone?: string;
  weekStartDay?: WeekStartDay;
  quietHourStart?: string;
  quietHourEnd?: string;
  quietHourEnabled?: boolean;
  themeMode?: 'light' | 'dark' | 'system';
  themePreset?: string;
  notificationPrefs?: Partial<NotificationPrefsState>;
  preferences?: Partial<NotificationPrefsState>;
  [key: string]: unknown;
}

export interface DraftContextState {
  isDirty: boolean;
  draftTitle?: string;
  onSaveDraft?: () => Promise<boolean> | void;
  onDiscardDraft?: () => void;
  pendingNavTab?: ActiveNavTab | null;
}

export interface FocientContextType {
  // Auth
  user: UserSession | null;
  isAuthenticated: boolean;
  isOtpPending: boolean;
  otpEmail: string;
  setOtpEmail: (email: string) => void;
  otpPurpose: 'register' | 'forgotPassword';
  setOtpPurpose: (purpose: 'register' | 'forgotPassword') => void;
  pendingRegistration: PendingRegistration | null;
  sendRegistrationOtp: (name: string, email: string, password?: string) => Promise<boolean>;
  resendOtp: () => Promise<boolean>;
  isResetPasswordPending: boolean;
  authView: AuthView;
  startOnboarding: () => void;
  login: (email: string, password?: string) => Promise<boolean>;
  loginAsGuest: (options?: { startOnboarding?: boolean } | React.MouseEvent) => Promise<void>;
  loginWithGoogle: (payload?: { credential?: string; supabaseAccessToken?: string }) => Promise<boolean>;
  startGoogleOAuth: (mode?: 'login' | 'register') => void;
  isGoogleAuthModalOpen: boolean;
  openGoogleAuthModal: (mode?: 'login' | 'register') => void;
  closeGoogleAuthModal: () => void;
  googleAuthMode: 'login' | 'register';
  register: (name: string, email: string, password?: string, overwrite?: boolean) => Promise<boolean>;
  cleanUser: (email: string) => Promise<boolean>;
  resetDb: () => Promise<boolean>;
  verifyOtp: (code: string) => Promise<boolean>;
  forgotPassword: (email: string) => Promise<boolean>;
  resetPassword: (newPassword: string, otpCode?: string) => Promise<boolean>;
  cancelOtp: () => void;
  logout: () => void;
  deleteAccount: () => Promise<boolean>;
  setAuthView: (view: AuthView) => void;

  // Onboarding
  onboardingStep: number;
  onboardingUsername: string;
  selectedOccupancy: string | null;
  categories: WorkspaceCategory[];
  setCategories: (cats: WorkspaceCategory[]) => void;
  selectedRhythm: string | null;
  selectedStyle: string | null;
  startHour: string;
  endHour: string;
  focusHourStart: string;
  focusHourEnd: string;
  quietHourStart: string;
  quietHourEnd: string;
  quietHourEnabled: boolean;
  restMinutesPerTask: number;
  setOnboardingStep: (step: number) => void;
  setOnboardingUsername: (name: string) => void;
  setSelectedOccupancy: (occ: string | null) => void;
  addCategory: (cat: WorkspaceCategory) => void;
  updateCategory: (cat: WorkspaceCategory) => void;
  removeCategory: (id: string) => void;
  setSelectedRhythm: (rhythm: string | null) => void;
  setSelectedStyle: (style: string | null) => void;
  setQuietHours: (start: string, end: string, enabled?: boolean) => void;
  setTimeAllocation: (
    start: string,
    end: string,
    rest: number,
    focusStart?: string,
    focusEnd?: string,
    quietStart?: string,
    quietEnd?: string,
    quietEnabled?: boolean
  ) => void;
  completeOnboarding: () => void;

  // Tasks
  tasks: MobileTask[];
  addTask: (task: Omit<MobileTask, 'id'> & { id?: string }) => boolean;
  updateTask: (
    task: MobileTask,
    options?: {
      recurringEditScope?: 'this_occurrence' | 'this_and_future';
      occurrenceDateISO?: string;
    }
  ) => boolean;
  removeTask: (id: string) => void;
  skipRecurringTaskOnDate: (id: string, dateISO?: string) => boolean;
  startTask: (id: string) => void;
  pauseTask: (id: string) => void;
  resumeTask: (id: string) => void;
  stopFocusSession: (id: string) => void;
  quickShiftTask: (id: string, mode: 'plus15m' | 'tomorrow') => boolean;
  updateTaskActualDuration: (id: string, actualMinutes: number) => void;
  toggleTaskComplete: (
    id: string,
    options?: { actualDurationMinutes?: number; occurrenceDateISO?: string }
  ) => void;
  selectedCalendarDay: number;
  setSelectedCalendarDay: (day: number) => void;
  selectedDateTitle: string;
  selectedTaskForDetail: MobileTask | null;
  selectedTaskOccurrenceDate: string;
  setSelectedTaskForDetail: (task: MobileTask | null, occurrenceDateISO?: string) => void;
  detailModalFocusActualDuration: boolean;
  openTaskDetailForDurationEdit: (task: MobileTask) => void;
  clearDetailModalFocusActualDuration: () => void;

  // Planning & Rebalancer
  weeklyWorkloads: DailyWorkloadItem[];
  weekStartDay: WeekStartDay;
  setWeekStartDay: (day: WeekStartDay) => void;
  categoryBudgets: CategoryBudgetItem[];
  backlogTasks: BacklogTaskItem[];
  rebalanceProposal: RebalanceTaskProposal | null;
  rescheduleOverloadedTasks: () => void;
  applyAutoSchedule: (proposals: AutoScheduleProposalItem[]) => void;
  suggestOptimalTaskSlot: (
    durationMinutes: number,
    focusType?: FocusType | null,
    targetDateStr?: string,
    restMinutes?: number,
    scheduleWindow?: CategoryScheduleWindow,
    excludeTaskId?: string | null,
    dependsOnTaskId?: string | null
  ) => string;
  suggestOptimalScheduleSlot: (
    durationMinutes: number,
    focusType?: FocusType | null,
    targetDateStr?: string,
    restMinutes?: number,
    scheduleWindow?: CategoryScheduleWindow,
    excludeTaskId?: string | null,
    dependsOnTaskId?: string | null
  ) => { startTime: string; dateISO: string; shiftedDays: number; found: boolean };
  keepCurrentSchedule: () => void;
  scheduleBacklogTask: (id: string, targetTime: string) => void;

  // Dashboard Reschedule Suggestion Alert
  rescheduleAlertResolved: boolean;
  rescheduleAlertDismissed: boolean;
  resolveRescheduleNow: () => void;
  dismissRescheduleLater: () => void;

  // UI state
  activeNavTab: ActiveNavTab;
  setActiveNavTab: (tab: ActiveNavTab) => void;
  inspectorView: ScreenInspectorView;
  setInspectorView: (view: ScreenInspectorView) => void;
  emptyStateMode: boolean;
  setEmptyStateMode: (empty: boolean) => void;
  devicePreview: DevicePreviewMode;
  setDevicePreview: (mode: DevicePreviewMode) => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  isTermsOpen: boolean;
  setIsTermsOpen: (open: boolean) => void;
  isAddTaskModalOpen: boolean;
  setIsAddTaskModalOpen: (open: boolean) => void;
  taskToEdit: MobileTask | null;
  initialTaskDate: string;
  setInitialTaskDate: (date: string) => void;
  openAddTaskModal: (taskToEdit?: MobileTask, defaultDate?: string) => void;
  closeAddTaskModal: () => void;

  // Toast
  toast: {
    message: string;
    type: 'success' | 'warning' | 'error' | 'info';
    undoAction?: () => void;
    secondaryAction?: { label: string; onClick: () => void };
  } | null;
  showToast: (
    message: string,
    type?: 'success' | 'warning' | 'error' | 'info',
    undoAction?: () => void,
    options?: {
      secondaryAction?: { label: string; onClick: () => void };
      durationMs?: number;
    }
  ) => void;
  hideToast: () => void;

  // Navigation & Low-Friction Interaction
  isSidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  isScrolled: boolean;
  setIsScrolled: (scrolled: boolean) => void;
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  isMobileKeyboardActive: boolean;
  setIsMobileKeyboardActive: (active: boolean) => void;
  calendarOffsetDays: number;
  activeCalendarDate: string;
  navigateDate: (direction: 'prev' | 'next' | 'today') => void;
  badgeCounts: {
    todayPlan: number;
    tasks: number;
    reschedule: number;
    insights: number;
    notifications: number;
  };
  draftContext: DraftContextState;
  setDraftContext: (ctx: DraftContextState | ((prev: DraftContextState) => DraftContextState)) => void;
  isPreservationDialogOpen: boolean;
  setIsPreservationDialogOpen: (open: boolean) => void;
  safeNavigate: (tab: ActiveNavTab, event?: { preventDefault: () => void }) => void;
  registerRouteNavigator: (fn: ((path: string) => void) | null) => void;
  confirmPendingNavigation: (action: 'save' | 'discard' | 'cancel') => Promise<void>;

  // Display Preferences & Theme Engine
  themeMode: 'light' | 'dark' | 'system';
  resolvedTheme: 'light' | 'dark';
  themePreset: string;
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  setThemePreset: (preset: string) => void;

  // Real-Time Data & Database Sync
  dbSyncStatus: 'connected' | 'syncing' | 'offline';
  isLiveDbSync: boolean;
  refreshTasksFromDb: () => Promise<void>;
  allocatedMinutes: number;
  dailyCapacityMetrics: {
    capacityMinutes: number;
    activeCategoryMinutes: number;
    completedActiveCategoryMinutes: number;
    remainingActiveCategoryMinutes: number;
    inProgressMinutes: number;
    effectiveRestMinutes: number;
    outsideCategoryMinutes: number;
    overtimeMinutes: number;
    overtimeTaskCount: number;
    effectivePercentage: number;
    statusTier: CapacityTier;
    isOverCapacity: boolean;
    hasOvertime: boolean;
    flexibleGapMinutes: number;
  };

  // Settings & Real Database Preferences
  userTimezone: string;
  adaptiveRescheduleMode: AdaptiveRescheduleMode;
  notificationPrefs: NotificationPrefsState;
  loadSettingsFromDb: () => Promise<void>;
  updateSettings: (newSettings: SettingsUpdatePayload, options?: { silent?: boolean }) => Promise<boolean>;

  // PWA & Web Notifications Engine
  notifications: AppNotification[];
  isNotificationPanelOpen: boolean;
  pwaPermission: NotificationPermission;
  unreadNotificationCount: number;
  openNotificationPanel: () => void;
  closeNotificationPanel: () => void;
  toggleNotificationPanel: () => void;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  deleteNotification: (id: string) => void;
  addAppNotification: (notification: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => void;
  requestPwaPermission: () => Promise<NotificationPermission>;
  triggerTaskReminder: (taskTitle: string, startHour: string, durationMinutes: number) => Promise<boolean>;
  triggerTaskLeadReminder: (taskTitle: string, startHour: string, leadHours: 1 | 3 | 6) => Promise<boolean>;
  triggerTop3DailyReminder: (top3Tasks: Array<{ title: string }>) => Promise<boolean>;
  triggerDailyQuietTimeSummary: (completedCount: number, restMinutes: number) => Promise<boolean>;
  triggerScheduleRecommendation: (
    workloadPercent: number,
    allocatedMinutes: number,
    capacityMinutes: number
  ) => Promise<boolean>;
  triggerWorkloadAlert: (
    workloadPercent: number,
    allocatedMinutes: number,
    capacityMinutes: number,
    type?: 'high' | 'low'
  ) => Promise<boolean>;
  triggerDailySummary: (completedCount: number, restMinutes: number) => Promise<boolean>;
  triggerRestBufferAlert: (restMinutes: number) => Promise<boolean>;
  triggerWebPushTest: () => Promise<{
    success: boolean;
    sentCount?: number;
    registeredDeviceCount?: number;
    browserPermission?: NotificationPermission;
    vapidConfigured?: boolean;
    vapidWarning?: string | null;
    localFallbackShown?: boolean;
    message?: string;
  }>;
}
