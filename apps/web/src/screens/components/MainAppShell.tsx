'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useFocient, ActiveNavTab } from '../../state/focient-store.js';
import {
  LayoutDashboardIcon,
  CalendarIcon,
  PlusIcon,
  ClockIcon,
  SparklesIcon,
  TagIcon,
  ActivityIcon,
  RefreshCcwIcon,
  AlertTriangleIcon,
  BellIcon,
} from '../../components/icons/index.js';
import { SideNavBar, SideNavItem } from '../../components/organism/NavBar.js';
import { CommandPalette } from '../../components/organism/CommandPalette.js';
import { ContextPreservationDialog } from '../../components/organism/ContextPreservationDialog.js';
import { ActiveFocusBar } from '../../components/organism/ActiveFocusBar.js';
import { GlobalToastHost } from '../../components/organism/GlobalToastHost.js';
import { NotificationCenterModal } from './NotificationCenterModal.js';
import { calculateCapacityMinutes } from '../../lib/date-utils.js';
import { FoCientWordmark } from '../../components/brand/FoCientWordmark.js';
import { getAvatarInitial } from '../../lib/utils.js';
import { authClient } from '../../lib/auth-client.js';
import {
  getNotificationPermission,
  registerPwaServiceWorker,
  syncPushSubscriptionIfGranted,
} from '../../lib/pwa-notifications.js';

export interface MainAppShellProps {
  children: React.ReactNode;
}

export const MainAppShell: React.FC<MainAppShellProps> = ({ children }) => {
  const {
    activeNavTab,
    safeNavigate,
    registerRouteNavigator,
    openAddTaskModal,
    language,
    user,
    isAuthenticated,
    badgeCounts,
    isScrolled,
    activeCalendarDate,
    navigateDate,
    toggleCommandPalette,
    isMobileKeyboardActive,
    isSidebarCollapsed,
    toggleSidebar,
    allocatedMinutes,
    dailyCapacityMetrics,
    tasks,
    refreshTasksFromDb,
    devicePreview,
    openNotificationPanel,
    unreadNotificationCount,
  } = useFocient();

  const [isSyncing, setIsSyncing] = useState(false);
  const router = useRouter();

  // Register Next.js App Router navigator so safeNavigate('settings' | 'plan' | 'tasks' | ...) always changes URL
  useEffect(() => {
    registerRouteNavigator((path: string) => {
      router.push(path);
    });
    return () => registerRouteNavigator(null);
  }, [registerRouteNavigator, router]);

  // Automatic PWA Service Worker registration & PushSubscription sync (including standalone Android/iOS Home Screen launches)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncSwAndPush = () => {
      registerPwaServiceWorker();
      if (!isAuthenticated) return;
      const activeUser = user || authClient.getUser();
      const isGuest =
        Boolean(activeUser?.id && activeUser.id.startsWith('guest')) ||
        activeUser?.provider === 'guest';
      if (!isGuest && getNotificationPermission() === 'granted') {
        const token = authClient.getToken() || undefined;
        syncPushSubscriptionIfGranted(token).catch(() => {});
      }
    };

    syncSwAndPush();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncSwAndPush();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isAuthenticated, user?.id]);

  // Auth guard: If user is unauthenticated inside MainAppShell, redirect cleanly to /login
  React.useEffect(() => {
    if (typeof window !== 'undefined' && !isAuthenticated) {
      const token = authClient.getToken();
      const savedUser = authClient.getUser();
      if (!token || !savedUser) {
        if (!window.location.pathname.startsWith('/auth') && window.location.pathname !== '/login' && window.location.pathname !== '/') {
          window.history.replaceState(null, '', '/login');
          window.location.replace('/login');
        }
      }
    }
  }, [isAuthenticated]);

  // Manual DB Refresh handler with visual feedback
  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await refreshTasksFromDb();
    } finally {
      setTimeout(() => setIsSyncing(false), 500);
    }
  };

  const pathname = usePathname();

  const isDashboardActive = pathname === '/dashboard' || pathname.startsWith('/dashboard');
  const isTodayActive = pathname === '/today' || pathname.startsWith('/today') || pathname === '/plan';
  const isTasksActive = pathname.startsWith('/tasks');
  const isInsightsActive = pathname.startsWith('/insights');
  const isSettingsActive = pathname.startsWith('/settings');

  // Workload percentage calculation (dynamically tailored to user's active hours + overtime detection)
  const capacityMinutes = dailyCapacityMetrics.capacityMinutes || calculateCapacityMinutes(user?.workHourStart || '09:00', user?.workHourEnd || '17:00');
  const workloadPercent = dailyCapacityMetrics.effectivePercentage;

  // Active Screen Titles for Header dynamically based on URL pathname
  const getScreenTitle = () => {
    if (isDashboardActive) {
      return language === 'id' ? 'Beranda' : 'Dashboard';
    }
    if (isTasksActive) {
      return language === 'id' ? 'Daftar Tugas' : 'Task List';
    }
    if (isInsightsActive) {
      return language === 'id' ? 'Refleksi' : 'Insights';
    }
    if (isSettingsActive) {
      return language === 'id' ? 'Pengaturan' : 'Settings';
    }
    return language === 'id' ? 'Rencana Hari Ini' : "Today's Plan";
  };

  // Nav Items configured for SideNavBar organism with canonical URLs
  const sideNavItems: SideNavItem[] = [
    {
      id: 'dashboard',
      label: language === 'id' ? 'Beranda' : 'Dashboard',
      href: '/dashboard',
      icon: <LayoutDashboardIcon size="sm" />,
      active: isDashboardActive,
      badgeCount: 0,
      onClick: (e) => safeNavigate('dashboard', e),
    },
    {
      id: 'plan',
      label: language === 'id' ? 'Rencana Hari Ini' : "Today's Plan",
      href: '/today',
      icon: <SparklesIcon size="sm" />,
      active: isTodayActive,
      badgeCount: badgeCounts.todayPlan,
      onClick: (e) => safeNavigate('plan', e),
    },
    {
      id: 'tasks',
      label: language === 'id' ? 'Daftar Tugas' : 'Task List',
      href: '/tasks',
      icon: <CalendarIcon size="sm" />,
      active: isTasksActive,
      badgeCount: badgeCounts.tasks,
      onClick: (e) => safeNavigate('tasks', e),
    },
    {
      id: 'insights',
      label: language === 'id' ? 'Refleksi' : 'Insights',
      href: '/insights',
      icon: <ActivityIcon size="sm" />,
      active: isInsightsActive,
      badgeCount: 0,
      onClick: (e) => safeNavigate('insights', e),
    },
    {
      id: 'settings',
      label: language === 'id' ? 'Pengaturan' : 'Settings',
      href: '/settings',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
      active: isSettingsActive,
      badgeCount: 0,
      onClick: (e) => safeNavigate('settings', e),
    },
  ];

  // Pure responsive design for commercial release
  const isForcedMobile = false;
  const hasActiveFocusTask = tasks.some((t) => !t.isBacklog && t.status === 'inProgress');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row relative font-sans antialiased text-slate-900 overflow-x-clip">
      {/* -------------------------------------------------------------
          1. DESKTOP & TABLET: SIDE NAVBAR
          Expanded 260px (desktop) / Collapsed 72px rail (tablet).
          Active Cobalt indicator bar (3px solid #2563EB).
          Anti-flicker 300ms delay tooltips on rail mode.
          Integrated DailyCapacityMeter + User Profile.
          ------------------------------------------------------------- */}
      {!isForcedMobile && (
        <div className="hidden md:flex shrink-0">
          <SideNavBar
            items={sideNavItems}
            collapsed={isSidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            allocatedMinutes={allocatedMinutes}
            totalCapacityMinutes={capacityMinutes}
            effectivePercentage={workloadPercent}
            overtimeMinutes={dailyCapacityMetrics.overtimeMinutes}
          />
        </div>
      )}

      {/* -------------------------------------------------------------
          2. RIGHT COLUMN: STICKY TOP BAR + MAIN SCROLLABLE VIEWPORT
          ------------------------------------------------------------- */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* DESKTOP & TABLET STICKY TOP BAR */}
        {!isForcedMobile && (
          <header
            className={`hidden md:flex items-center justify-between px-6 py-3.5 bg-white border-b sticky top-0 z-30 transition-all ${
              isScrolled
                ? 'border-slate-300 shadow-xs bg-white/95 backdrop-blur-md'
                : 'border-slate-200 shadow-none'
            }`}
          >
            {/* Left: Active Screen Title */}
            <div className="flex items-center gap-4">
              <h1 className="text-lg lg:text-xl font-extrabold text-slate-900 tracking-tight">
                {getScreenTitle()}
              </h1>
            </div>

            {/* Right: Refresh + Notification + CTA */}
            <div className="flex items-center gap-3">
              {/* Refresh Action Button */}
              <button
                type="button"
                onClick={handleManualSync}
                disabled={isSyncing}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                title={language === 'id' ? 'Segarkan Data' : 'Refresh Data'}
                aria-label={language === 'id' ? 'Segarkan data' : 'Refresh data'}
              >
                <RefreshCcwIcon size="xs" className={isSyncing ? 'animate-spin text-blue-600' : ''} />
              </button>

              {/* Notification Center Trigger */}
              <button
                type="button"
                onClick={openNotificationPanel}
                className="w-9 h-9 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors relative flex items-center justify-center cursor-pointer"
                title={language === 'id' ? 'Notifikasi' : 'Notifications'}
                aria-label={language === 'id' ? 'Notifikasi' : 'Notifications'}
              >
                <BellIcon size={18} />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold tabular-nums flex items-center justify-center ring-2 ring-white">
                    {unreadNotificationCount}
                  </span>
                )}
              </button>

              {/* Add Task Primary CTA */}
              <button
                type="button"
                onClick={() => openAddTaskModal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs hover:shadow-sm transition-all"
              >
                <PlusIcon size="xs" />
                <span>{language === 'id' ? 'Tambah Tugas' : 'Add Task'}</span>
              </button>

              {/* User Avatar & Settings Trigger */}
              <Link
                href="/settings"
                onClick={(e) => safeNavigate('settings', e)}
                className="w-8 h-8 rounded-full bg-blue-100 hover:bg-blue-200 text-blue-800 font-bold text-xs flex items-center justify-center border border-blue-200 transition-colors cursor-pointer overflow-hidden"
                title={user?.name ? `${user.name} (${language === 'id' ? 'Buka Pengaturan' : 'Open Settings'})` : 'Settings'}
                aria-label="Settings"
              >
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user?.name || 'User'} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  getAvatarInitial(user?.name)
                )}
              </Link>
            </div>
          </header>
        )}

        {/* -------------------------------------------------------------
            3. MOBILE STICKY TOP HEADER (< 768px or Mobile Device Preview)
            ------------------------------------------------------------- */}
        {(isForcedMobile || true) && (
          <header
            className={`items-center justify-between px-4 py-2.5 bg-white border-b sticky top-0 z-30 transition-all ${
              isForcedMobile ? 'flex' : 'flex md:hidden'
            } ${
              isScrolled
                ? 'border-slate-300 shadow-xs bg-white/95 backdrop-blur-md'
                : 'border-slate-200 shadow-none'
            }`}
          >
            {/* Brand Wordmark + Active Feature Context */}
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/dashboard"
                className="flex items-center cursor-pointer py-1 shrink-0"
                onClick={(e) => safeNavigate('dashboard', e)}
                aria-label="FoCient Dashboard"
              >
                <FoCientWordmark height={16} className="transition-opacity hover:opacity-85" />
              </Link>
              <span className="h-3.5 w-px bg-slate-200 shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-slate-700 truncate">
                {getScreenTitle()}
              </span>
            </div>

            {/* Mobile Header Actions: Prominent Notification Bell (Language is strictly managed in Settings) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openNotificationPanel}
                className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:text-slate-900 hover:bg-slate-100 active:scale-95 transition-all relative flex items-center justify-center shadow-2xs cursor-pointer"
                title={language === 'id' ? 'Notifikasi' : 'Notifications'}
                aria-label={language === 'id' ? 'Notifikasi' : 'Notifications'}
              >
                <BellIcon size={20} />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-white">
                    {unreadNotificationCount}
                  </span>
                )}
              </button>
            </div>
          </header>
        )}

        {/* -------------------------------------------------------------
            4. MAIN VIEWPORT CONTENT (Fluid & Responsive)
            ------------------------------------------------------------- */}
        <main
          className={`flex-1 min-w-0 p-3 sm:p-5 md:p-6 lg:p-8 max-w-7xl w-full mx-auto ${
            hasActiveFocusTask
              ? 'pb-40 md:pb-24'
              : isForcedMobile
                ? 'pb-24'
                : 'pb-24 md:pb-8'
          }`}
        >
          {children}
        </main>
      </div>

      {/* -------------------------------------------------------------
          5. MOBILE-ONLY THUMB-ZONE FLOATING ACTION BUTTON (< 768px)
          Strictly hidden on tablet/desktop (md:hidden) where the
          Sidebar + Sticky Top Bar "+ Add Task" button already exist.
          ------------------------------------------------------------- */}
      {!isSettingsActive && (
        <button
          type="button"
          onClick={() => openAddTaskModal()}
          style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
          className={`fixed right-4 ${
            hasActiveFocusTask ? 'bottom-[152px]' : 'bottom-[84px]'
          } z-40 w-14 h-14 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white flex md:hidden items-center justify-center shadow-lg shadow-blue-600/25 transition-all focus-visible:outline-2 focus-visible:outline-blue-400 ${
            isMobileKeyboardActive ? 'opacity-0 pointer-events-none translate-y-4' : 'opacity-100 translate-y-0'
          }`}
          aria-label={language === 'id' ? 'Tambah Tugas' : 'Add Task'}
          title={language === 'id' ? 'Tambah Tugas' : 'Add Task'}
        >
          <PlusIcon size="md" strokeWidth={2.5} />
        </button>
      )}

      {/* -------------------------------------------------------------
          6. MOBILE-ONLY FIXED BOTTOM NAVIGATION BAR (< 768px)
          Strictly hidden on tablet/desktop (md:hidden) where the
          Desktop SideNavBar is active. Uses a standard 5-tab grid
          (Jakob's Law + Fitts's Law + Hick's Law + Nielsen #4).
          ------------------------------------------------------------- */}
      <nav
        className={`fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 pt-1.5 grid grid-cols-5 md:hidden items-center z-40 shadow-lg transition-transform duration-200 focient-mobile-bottom-nav ${
          isMobileKeyboardActive ? 'translate-y-full pointer-events-none' : 'translate-y-0'
        }`}
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 8px)' }}
        aria-label="Mobile Navigation"
      >
        {/* 1. Home / Dashboard Tab */}
        <Link
          href="/dashboard"
          onClick={(e) => safeNavigate('dashboard', e)}
          aria-current={isDashboardActive ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[52px] rounded-xl text-[10px] transition-all active:scale-95 ${
            isDashboardActive ? 'text-blue-600 font-bold' : 'text-slate-500 font-medium hover:text-slate-800'
          }`}
          aria-label={language === 'id' ? 'Beranda' : 'Home'}
        >
          <span
            className={`px-3 py-1 rounded-full transition-colors ${
              isDashboardActive ? 'bg-blue-50 text-blue-600' : ''
            }`}
          >
            <LayoutDashboardIcon size="sm" />
          </span>
          <span className="mt-0.5 truncate max-w-full px-0.5">{language === 'id' ? 'Beranda' : 'Home'}</span>
        </Link>

        {/* 2. Plan Tab */}
        <Link
          href="/today"
          onClick={(e) => safeNavigate('plan', e)}
          aria-current={isTodayActive ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[52px] rounded-xl text-[10px] transition-all active:scale-95 relative ${
            isTodayActive ? 'text-blue-600 font-bold' : 'text-slate-500 font-medium hover:text-slate-800'
          }`}
          aria-label={language === 'id' ? 'Rencana' : 'Plan'}
        >
          <span
            className={`relative px-3 py-1 rounded-full transition-colors ${
              isTodayActive ? 'bg-blue-50 text-blue-600' : ''
            }`}
          >
            <SparklesIcon size="sm" />
            {badgeCounts.todayPlan > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-blue-600 text-white text-[9px] font-bold tabular-nums shrink-0 px-1 rounded-full min-w-[16px] h-[16px] flex items-center justify-center leading-none ring-2 ring-white">
                {badgeCounts.todayPlan}
              </span>
            )}
          </span>
          <span className="mt-0.5 truncate max-w-full px-0.5">{language === 'id' ? 'Rencana' : 'Plan'}</span>
        </Link>

        {/* 3. Tasks Tab */}
        <Link
          href="/tasks"
          onClick={(e) => safeNavigate('tasks', e)}
          aria-current={isTasksActive ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[52px] rounded-xl text-[10px] transition-all active:scale-95 relative ${
            isTasksActive ? 'text-blue-600 font-bold' : 'text-slate-500 font-medium hover:text-slate-800'
          }`}
          aria-label={language === 'id' ? 'Tugas' : 'Tasks'}
        >
          <span
            className={`relative px-3 py-1 rounded-full transition-colors ${
              isTasksActive ? 'bg-blue-50 text-blue-600' : ''
            }`}
          >
            <CalendarIcon size="sm" />
            {badgeCounts.tasks > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-blue-600 text-white text-[9px] font-bold tabular-nums shrink-0 px-1 rounded-full min-w-[16px] h-[16px] flex items-center justify-center leading-none ring-2 ring-white">
                {badgeCounts.tasks}
              </span>
            )}
          </span>
          <span className="mt-0.5 truncate max-w-full px-0.5">{language === 'id' ? 'Tugas' : 'Tasks'}</span>
        </Link>

        {/* 4. Insights Tab */}
        <Link
          href="/insights"
          onClick={(e) => safeNavigate('insights', e)}
          aria-current={isInsightsActive ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[52px] rounded-xl text-[10px] transition-all active:scale-95 ${
            isInsightsActive ? 'text-blue-600 font-bold' : 'text-slate-500 font-medium hover:text-slate-800'
          }`}
          aria-label={language === 'id' ? 'Refleksi' : 'Insights'}
        >
          <span
            className={`px-3 py-1 rounded-full transition-colors ${
              isInsightsActive ? 'bg-blue-50 text-blue-600' : ''
            }`}
          >
            <ActivityIcon size="sm" />
          </span>
          <span className="mt-0.5 truncate max-w-full px-0.5">{language === 'id' ? 'Refleksi' : 'Insights'}</span>
        </Link>

        {/* 5. Profile / Settings Tab (Instagram-style user avatar icon) */}
        <Link
          href="/settings"
          onClick={(e) => safeNavigate('settings', e)}
          aria-current={isSettingsActive ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[52px] rounded-xl text-[10px] transition-all active:scale-95 ${
            isSettingsActive ? 'text-blue-600 font-bold' : 'text-slate-500 font-medium hover:text-slate-800'
          }`}
          aria-label={language === 'id' ? 'Pengaturan' : 'Settings'}
        >
          <span
            className={`px-3 py-1 rounded-full transition-colors flex items-center justify-center ${
              isSettingsActive ? 'bg-blue-50' : ''
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center overflow-hidden transition-all ${
                isSettingsActive ? 'ring-2 ring-blue-600 ring-offset-1' : 'ring-1 ring-slate-300'
              }`}
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user?.name || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                getAvatarInitial(user?.name)
              )}
            </span>
          </span>
          <span className="mt-0.5 truncate max-w-full px-0.5">{language === 'id' ? 'Pengaturan' : 'Settings'}</span>
        </Link>
      </nav>

      {/* Global Active Focus Bar, Toast Host, Command Palette, Notification Center & Context Preservation Dialog */}
      <ActiveFocusBar />
      <GlobalToastHost />
      <CommandPalette />
      <ContextPreservationDialog />
      <NotificationCenterModal />
    </div>
  );
};
