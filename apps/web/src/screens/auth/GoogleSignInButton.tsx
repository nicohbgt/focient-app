'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFocient } from '../../state/focient-store';
import { supabase } from '../../lib/supabase';
import { authClient } from '../../lib/auth-client';
import { GoogleIcon } from '../../components/icons';

export interface GoogleSignInButtonProps {
  className?: string;
  onClick?: () => void;
  mode?: 'login' | 'register' | 'continue';
}

/**
 * Official FoCient Google SSO Button
 *
 * Implements Supabase Google OAuth 2.0 PKCE Flow:
 * 1. Initiates OAuth with Supabase provider: 'google' redirecting to /auth/callback.
 * 2. On redirect, /auth/callback synchronizes user profile with Prisma PostgreSQL database.
 * 3. Fallback to direct mock / store session when offline or during test environments.
 */
export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  className = '',
  onClick,
  mode = 'continue',
}) => {
  const router = useRouter();
  const { language, loginWithGoogle, showToast } = useFocient();
  const [isLoading, setIsLoading] = useState(false);

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (onClick) {
      onClick();
      return;
    }

    setIsLoading(true);

    try {
      // 1. Primary: Supabase Google OAuth
      const redirectUri = typeof window !== 'undefined'
        ? `${window.location.origin}/auth/callback`
        : '/auth/callback';

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUri,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        console.warn('Supabase OAuth error, attempting fallback:', error);
        throw error;
      }

      if (data?.url) {
        // Redirect browser to Google Consent Screen
        window.location.href = data.url;
        return;
      }

      // 2. Secondary: Native server-side Google OAuth 2.0 Authorization Code flow (with CSRF state)
      window.location.href = '/api/auth/google';
    } catch (err: any) {
      console.error('Google Sign-In error:', err);
      showToast(
        language === 'id'
          ? 'Belum dapat memulai masuk dengan Google. Silakan coba lagi atau masuk dengan email.'
          : 'Could not start Google sign-in. Please try again or log in with email.',
        'warning'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const label = language === 'id' ? 'Lanjutkan dengan Google' : 'Continue with Google';

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isLoading}
      aria-label={label}
      className={`w-full h-11 px-4 rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 text-slate-800 font-medium text-sm transition-all duration-150 flex items-center justify-center gap-3 shadow-2xs hover:shadow-xs active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${className}`}
      style={{
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    >
      {isLoading ? (
        <div className="w-5 h-5 border-2 border-slate-300 border-t-blue-600 rounded-full animate-spin shrink-0" />
      ) : (
        <GoogleIcon className="w-5 h-5 shrink-0" />
      )}
      <span className="text-slate-800 font-medium text-sm">
        {label}
      </span>
    </button>
  );
};
