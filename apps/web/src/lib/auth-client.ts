/**
 * FoCient Auth Client
 * Hardened Authentication Client:
 * - Relies on server-issued HttpOnly, SameSite=Lax, Secure (production) cookies
 * - Never stores raw session tokens or plaintext passwords in localStorage
 * - Never writes session cookies from client-side JavaScript
 */

export interface UserSession {
  id: string;
  email: string;
  name: string;
  username?: string;
  workHourStart: string;
  workHourEnd: string;
  dailyCapacityMinutes: number;
  avatarUrl?: string;
  provider?: 'credentials' | 'google' | 'guest';
  roleArchetype?: string;
  occupancy?: string;
  workingRhythm?: string;
  schedulingStyle?: string;
  startWorkTime?: string;
  endWorkTime?: string;
  restTimePerTask?: number;
  workHoursLimit?: number;
  quietHourStart?: string;
  quietHourEnd?: string;
  quietHourEnabled?: boolean;
  weekStartDay?: 'monday' | 'sunday';
  timezone?: string;
  adaptiveRescheduleMode?: 'ask_confirmation' | 'auto_shift_non_top3';
  rescheduleTimeSavedMinutes?: number;
  isOnboardingCompleted?: boolean;
  categories?: any[];
}

export interface AuthResponse {
  success: boolean;
  user?: UserSession;
  token?: string;
  message?: string;
  isNewUser?: boolean;
}

export interface PendingRegistration {
  name: string;
  email: string;
  password: string;
  devCode?: string;
}

const LEGACY_TOKEN_KEY = 'focient_token';
const LEGACY_ACCOUNTS_KEY = 'focient_local_accounts';
const USER_KEY = 'focient_user';
const PENDING_REG_KEY = 'focient_pending_registration';
const COOKIE_SENTINEL = 'httpOnly_cookie_session';

export const authClient = {
  /**
   * Returns a non-secret sentinel when a user session is active.
   * Actual authentication proof is carried strictly by the HttpOnly session cookie.
   */
  getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return this.getUser() ? COOKIE_SENTINEL : null;
  },

  setSession(_token: string, user: UserSession): void {
    if (typeof window === 'undefined') return;
    // Scrub any legacy plaintext tokens or local passwords from localStorage
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_ACCOUNTS_KEY);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    localStorage.setItem('focient_session_created_at', Date.now().toString());
    window.dispatchEvent(new Event('focient:auth-changed'));
  },

  /**
   * Silently updates the cached user profile in localStorage without emitting
   * a full auth-changed event.
   */
  updateStoredUser(user: UserSession): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch {
      // ignore storage quota errors
    }
  },

  clearSession(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_ACCOUNTS_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem('focient_session_created_at');
    window.dispatchEvent(new Event('focient:auth-changed'));
  },

  getUser(): UserSession | null {
    if (typeof window === 'undefined') return null;
    const data = localStorage.getItem(USER_KEY);
    if (!data) return null;
    try {
      return JSON.parse(data) as UserSession;
    } catch {
      return null;
    }
  },

  isAuthenticated(): boolean {
    return Boolean(this.getUser());
  },

  setPendingRegistration(data: PendingRegistration): void {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem(PENDING_REG_KEY, JSON.stringify(data));
    } catch {
      // ignore
    }
  },

  getPendingRegistration(): PendingRegistration | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(PENDING_REG_KEY);
      return raw ? (JSON.parse(raw) as PendingRegistration) : null;
    } catch {
      return null;
    }
  },

  clearPendingRegistration(): void {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.removeItem(PENDING_REG_KEY);
    } catch {
      // ignore
    }
  },

  getAuthHeaders(): Record<string, string> {
    // Browser automatically attaches HttpOnly focient_token cookie on same-origin requests
    return {
      'Content-Type': 'application/json',
    };
  },

  /**
   * API: Dispatch 6-digit verification code to email
   */
  async sendOtp(
    email: string,
    name = ''
  ): Promise<{ success: boolean; message: string; expiresInSeconds?: number; devCode?: string; delivered?: boolean }> {
    const res = await fetch('/api/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Gagal mengirimkan kode OTP ke email.');
    }
    return data;
  },

  /**
   * API: Verify 6-digit OTP code and complete registration
   */
  async verifyOtp(email: string, code: string, name = '', password = ''): Promise<AuthResponse> {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code, name, password }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Verifikasi kode OTP gagal.');
    }
    if (data.user) {
      this.setSession(COOKIE_SENTINEL, data.user);
      this.clearPendingRegistration();
    }
    return data;
  },

  getGoogleOAuthUrl(): string {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
    const redirectUri =
      typeof window !== 'undefined'
        ? `${window.location.origin}/api/auth/google`
        : 'http://localhost:3000/api/auth/google';
    const scope = encodeURIComponent('openid email profile');
    return `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${scope}&prompt=select_account`;
  },

  /**
   * API: Forgot Password (dispatches 6-digit recovery OTP; anti-enumeration safe)
   */
  async forgotPassword(email: string): Promise<{ success: boolean; message: string; devCode?: string }> {
    const cleanEmail = email.trim().toLowerCase();
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Gagal memproses permintaan lupa kata sandi.');
    }
    return data;
  },

  /**
   * API: Reset Password (requires verified 6-digit PASSWORD_RESET OTP)
   */
  async resetPassword(
    email: string,
    newPassword: string,
    otpCode: string
  ): Promise<{ success: boolean; message: string }> {
    const cleanEmail = email.trim().toLowerCase();
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, otpCode: otpCode.trim(), newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Gagal memperbarui kata sandi.');
    }
    return data;
  },

  /**
   * API: Login with Email & Password (strict server verification, zero client password cache)
   */
  async login(email: string, password = ''): Promise<AuthResponse> {
    const cleanEmail = email.trim().toLowerCase();
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success && data.user) {
      this.setSession(COOKIE_SENTINEL, data.user);
      return data;
    }
    throw new Error(data.message || 'Email atau kata sandi tidak cocok.');
  },

  /**
   * API: Register new user with Email, Name & Password
   */
  async register(name: string, email: string, password = '', overwrite = false): Promise<AuthResponse> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleanName, email: cleanEmail, password, overwrite }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success && data.user) {
      this.setSession(COOKIE_SENTINEL, data.user);
      return data;
    }
    throw new Error(data.message || 'Gagal memproses pendaftaran.');
  },

  /**
   * API: Exchange verified Google OIDC ID Token or Supabase access token for a FoCient session
   */
  async loginWithGoogle(payload?: {
    credential?: string;
    supabaseAccessToken?: string;
  }): Promise<AuthResponse> {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Autentikasi Google gagal.');
    }
    if (data.user) {
      this.setSession(COOKIE_SENTINEL, data.user);
    }
    return data;
  },

  /**
   * API: Logout and Revoke Session (clears server HttpOnly cookie)
   */
  async logout(): Promise<void> {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });
    } catch {
      // Ignore network errors on logout
    } finally {
      this.clearSession();
    }
  },

  async deleteAccount(): Promise<{ success: boolean; message?: string }> {
    try {
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success !== false) {
        this.clearSession();
        return { success: true, message: data?.message };
      }
      return {
        success: false,
        message: data?.message || 'Could not delete account.',
      };
    } catch {
      return {
        success: false,
        message: 'Network error while deleting account.',
      };
    }
  },

  /**
   * DEV UTILITY: Clean specific test user and all relational records (disabled in production)
   */
  async cleanUser(email: string): Promise<boolean> {
    const cleanEmail = email.trim().toLowerCase();
    try {
      const res = await fetch('/api/dev/clean-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json();
      return Boolean(res.ok && data.success);
    } catch {
      return false;
    }
  },

  /**
   * DEV UTILITY: Reset database in development environment (disabled in production)
   */
  async resetDb(): Promise<boolean> {
    try {
      const res = await fetch('/api/dev/reset-db', { method: 'POST' });
      const data = await res.json();
      return Boolean(res.ok && data.success);
    } catch {
      return false;
    }
  },
};
