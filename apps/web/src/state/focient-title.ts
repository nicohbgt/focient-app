import type { ActiveNavTab, AuthView, Language, ScreenInspectorView } from './focient-types.js';

/**
 * Tab title naming resolution strictly following FoCient design specification:
 * - Landing page: "FoCient"
 * - All other pages: "[nama page] - FoCient"
 * - Zero decorative icons or emojis
 */
export function resolveDocumentTitle({
  authView,
  activeNavTab,
  inspectorView,
  language = 'id',
  pathname = '',
}: {
  authView?: AuthView;
  activeNavTab?: ActiveNavTab;
  inspectorView?: ScreenInspectorView;
  language?: Language;
  isAuthenticated?: boolean;
  pathname?: string;
}): string {
  if (inspectorView && inspectorView !== 'fullFlow') {
    if (inspectorView === 'landing' || inspectorView === 'welcome') {
      return 'FoCient';
    }
    let inspectorPage = '';
    switch (inspectorView) {
      case 'login':
        inspectorPage = language === 'en' ? 'Log In' : 'Masuk';
        break;
      case 'register':
        inspectorPage = language === 'en' ? 'Sign Up' : 'Daftar';
        break;
      case 'forgotPassword':
        inspectorPage = language === 'en' ? 'Forgot Password' : 'Lupa Kata Sandi';
        break;
      case 'resetPassword':
        inspectorPage = language === 'en' ? 'Reset Password' : 'Reset Kata Sandi';
        break;
      case 'step1Workspace':
      case 'step2Rhythm':
      case 'step3Time':
      case 'step4Task':
      case 'step5Review':
        inspectorPage = 'Onboarding';
        break;
      case 'dashboard':
        inspectorPage = 'Dashboard';
        break;
      case 'todayPlan':
        inspectorPage = language === 'en' ? "Today's Plan" : 'Rencana Hari Ini';
        break;
      case 'taskList':
        inspectorPage = language === 'en' ? 'Tasks' : 'Daftar Tugas';
        break;
      case 'reschedule':
        inspectorPage = language === 'en' ? 'Reschedule' : 'Penyesuaian Jadwal';
        break;
      case 'insights':
        inspectorPage = language === 'en' ? 'Insights' : 'Refleksi';
        break;
      case 'settings':
        inspectorPage = language === 'en' ? 'Settings' : 'Pengaturan';
        break;
      case 'addTask':
        inspectorPage = language === 'en' ? 'Add Task' : 'Tambah Tugas';
        break;
      default:
        inspectorPage = '';
    }
    return inspectorPage ? `${inspectorPage} - FoCient` : 'FoCient';
  }

  const cleanPath = (pathname || '').toLowerCase();

  if (cleanPath === '/' || cleanPath === '/welcome') {
    return 'FoCient';
  }
  if (authView === 'landing' || authView === 'welcome') {
    return 'FoCient';
  }

  let pageName = '';
  if (cleanPath.startsWith('/about')) {
    pageName = language === 'en' ? 'About Us' : 'Tentang Kami';
  } else if (cleanPath.startsWith('/guidance')) {
    pageName = language === 'en' ? 'Guidance' : 'Panduan';
  } else if (authView === 'login' || cleanPath.startsWith('/login') || cleanPath.startsWith('/auth/login')) {
    pageName = language === 'en' ? 'Log In' : 'Masuk';
  } else if (authView === 'register' || cleanPath.startsWith('/register') || cleanPath.startsWith('/auth/register')) {
    pageName = language === 'en' ? 'Sign Up' : 'Daftar';
  } else if (
    authView === 'forgotPassword' ||
    cleanPath.startsWith('/forgot-password') ||
    cleanPath.startsWith('/auth/forgot-password')
  ) {
    pageName = language === 'en' ? 'Forgot Password' : 'Lupa Kata Sandi';
  } else if (
    authView === 'resetPassword' ||
    cleanPath.startsWith('/reset-password') ||
    cleanPath.startsWith('/auth/reset-password')
  ) {
    pageName = language === 'en' ? 'Reset Password' : 'Reset Kata Sandi';
  } else if (
    authView === 'otp' ||
    cleanPath.startsWith('/verify-otp') ||
    cleanPath.startsWith('/auth/verify-otp') ||
    cleanPath.startsWith('/auth/otp')
  ) {
    pageName = language === 'en' ? 'Verify OTP' : 'Verifikasi OTP';
  } else if (authView === 'onboarding' || cleanPath.startsWith('/onboarding')) {
    pageName = 'Onboarding';
  } else if (activeNavTab === 'dashboard' || cleanPath.startsWith('/dashboard')) {
    pageName = 'Dashboard';
  } else if (activeNavTab === 'plan' || cleanPath.startsWith('/plan') || cleanPath.startsWith('/today')) {
    pageName = language === 'en' ? "Today's Plan" : 'Rencana Hari Ini';
  } else if (activeNavTab === 'tasks' || cleanPath.startsWith('/tasks')) {
    pageName = language === 'en' ? 'Tasks' : 'Daftar Tugas';
  } else if (activeNavTab === 'reschedule' || cleanPath.startsWith('/rescheduling')) {
    pageName = language === 'en' ? 'Reschedule' : 'Penyesuaian Jadwal';
  } else if (activeNavTab === 'insights' || cleanPath.startsWith('/insights')) {
    pageName = language === 'en' ? 'Insights' : 'Refleksi';
  } else if (activeNavTab === 'settings' || cleanPath.startsWith('/settings')) {
    pageName = language === 'en' ? 'Settings' : 'Pengaturan';
  } else if (activeNavTab === 'addTask') {
    pageName = language === 'en' ? 'Add Task' : 'Tambah Tugas';
  } else {
    pageName = 'Dashboard';
  }

  return pageName ? `${pageName} - FoCient` : 'FoCient';
}
