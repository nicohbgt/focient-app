'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { authClient } from '../../../lib/auth-client';
import { FoCientWordmark } from '../../../components/brand/FoCientWordmark';
import { AlertCircleIcon } from '../../../components/icons';

function AuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lang, setLang] = useState<'id' | 'en'>('id');
  const hasStartedRef = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('focient_language');
      if (saved === 'en' || saved === 'id') setLang(saved);
    } catch (err) {
      console.warn('[auth/callback] Unable to read saved language preference:', err);
    }
  }, []);

  useEffect(() => {
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;

    let isMounted = true;
    let activeTimeoutId: ReturnType<typeof setTimeout> | null = null;
    let activeUnsubscribe: (() => void) | null = null;
    let resolvedLang: 'id' | 'en' = 'id';
    try {
      const saved = window.localStorage.getItem('focient_language');
      if (saved === 'en' || saved === 'id') resolvedLang = saved;
    } catch (err) {
      console.warn('[auth/callback] Unable to resolve language:', err);
    }
    const isId = resolvedLang === 'id';

    async function handleAuth() {
      // 1. Check for URL error query parameters
      const errorParam = searchParams.get('error');
      const errorDesc = searchParams.get('error_description');

      if (errorParam) {
        if (isMounted) {
          setErrorMessage(
            errorDesc ||
              (isId
                ? 'Masuk dengan Google dibatalkan atau belum berhasil. Silakan coba lagi.'
                : 'Sign-in with Google was cancelled or did not complete. Please try again.')
          );
        }
        return;
      }

      try {
        const code = searchParams.get('code');
        let user: { id?: string; email?: string } | null = null;
        let supabaseAccessToken = '';

        // 2. When a fresh OAuth PKCE `?code=` is present, exchange it FIRST so a stale
        //    Supabase session from an earlier Google account can never hijack the callback.
        if (code) {
          try {
            const { data: exchangeData, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
            if (!exchangeError && exchangeData?.session?.user && exchangeData.session.access_token) {
              user = exchangeData.session.user;
              supabaseAccessToken = exchangeData.session.access_token;
            } else if (exchangeError) {
              console.warn('exchangeCodeForSession warning:', exchangeError);
              // Re-check session in case Supabase detectSessionInUrl already consumed this code concurrently
              const { data: afterExchangeSession } = await supabase.auth.getSession();
              if (afterExchangeSession?.session?.user && afterExchangeSession?.session?.access_token) {
                user = afterExchangeSession.session.user;
                supabaseAccessToken = afterExchangeSession.session.access_token;
              }
            }
          } catch (codeErr) {
            console.warn('Code exchange exception:', codeErr);
          }
        }

        // 3. Fallback: check existing session if no PKCE code was in the URL (e.g., already consumed)
        if (!supabaseAccessToken) {
          const { data: initialSessionData } = await supabase.auth.getSession();
          if (initialSessionData?.session?.user && initialSessionData?.session?.access_token) {
            user = initialSessionData.session.user;
            supabaseAccessToken = initialSessionData.session.access_token;
          }
        }

        // 4. Hash Fragment Handler: If URL contains #access_token=...&refresh_token=...
        if (!supabaseAccessToken && typeof window !== 'undefined' && window.location.hash) {
          try {
            const hashParams = new URLSearchParams(window.location.hash.substring(1));
            const accessToken = hashParams.get('access_token');
            const refreshToken = hashParams.get('refresh_token');
            if (accessToken && refreshToken) {
              const { data: hashData } = await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });
              if (hashData?.user) {
                user = hashData.user;
                supabaseAccessToken = hashData.session?.access_token || accessToken;
              }
            }
          } catch (hashErr) {
            console.warn('Hash session parse warning:', hashErr);
          }
        }

        // 5. If still resolving, attach one-time listener with clean teardown
        if (!supabaseAccessToken) {
          let resolved = false;
          const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
            if (newSession?.user && newSession?.access_token && isMounted && !resolved) {
              resolved = true;
              if (activeTimeoutId) clearTimeout(activeTimeoutId);
              authListener.subscription.unsubscribe();
              activeUnsubscribe = null;
              await synchronizeUser(newSession.access_token);
            }
          });
          activeUnsubscribe = () => authListener.subscription.unsubscribe();

          // Timeout guard (4 seconds)
          activeTimeoutId = setTimeout(async () => {
            if (isMounted && !resolved && !user) {
              authListener.subscription.unsubscribe();
              activeUnsubscribe = null;
              const { data: retryData } = await supabase.auth.getSession();
              if (retryData?.session?.access_token) {
                await synchronizeUser(retryData.session.access_token);
              } else {
                setErrorMessage(
                  isId
                    ? 'Waktu verifikasi habis. Silakan coba masuk kembali dengan Google.'
                    : 'Verification timed out. Please try signing in with Google again.'
                );
              }
            }
          }, 4000);
          return;
        }

        await synchronizeUser(supabaseAccessToken);
      } catch (err: unknown) {
        console.error('Supabase auth callback error:', err);
        const errMessage = err instanceof Error ? err.message : '';
        if (isMounted) {
          setErrorMessage(
            errMessage ||
              (isId
                ? 'Gagal menghubungkan akun Google dengan FoCient. Silakan coba lagi.'
                : 'Could not connect your Google account with FoCient. Please try again.')
          );
        }
      }
    }

    async function synchronizeUser(accessToken: string) {
      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            supabaseAccessToken: accessToken,
          }),
        });

        const data = await res.json();

        if (res.ok && data.success && data.user) {
          authClient.setSession('httpOnly_cookie_session', data.user);
          const targetParam = searchParams.get('target');
          const isSafeTarget =
            Boolean(targetParam) &&
            targetParam!.startsWith('/') &&
            !targetParam!.startsWith('//') &&
            !targetParam!.includes('://');
          if (isSafeTarget) {
            const separator = targetParam!.includes('?') ? '&' : '?';
            window.location.href = `${targetParam}${separator}synced=google`;
            return;
          }
          const isNewOrNotOnboarded = Boolean(data.isNewUser || !data.user?.isOnboardingCompleted);
          const target = isNewOrNotOnboarded ? '/onboarding' : '/dashboard';
          window.location.href = target;
          return;
        }

        if (isMounted) {
          setErrorMessage(
            data?.message ||
              (isId
                ? 'Gagal memverifikasi akun Google Anda. Silakan coba masuk kembali.'
                : 'Could not verify your Google account. Please try signing in again.')
          );
        }
      } catch (apiErr) {
        console.error('Backend Google sync failed:', apiErr);
        if (isMounted) {
          setErrorMessage(
            isId
              ? 'Gagal menghubungkan akun Google. Silakan periksa koneksi lalu coba lagi.'
              : 'Could not connect your Google account. Please check your connection and try again.'
          );
        }
      }
    }

    handleAuth();

    return () => {
      isMounted = false;
      if (activeTimeoutId) clearTimeout(activeTimeoutId);
      if (activeUnsubscribe) activeUnsubscribe();
    };
  }, [router, searchParams]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center animate-fade-in">
        <div className="flex justify-center mb-6">
          <FoCientWordmark height={24} />
        </div>

        {errorMessage ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2.5 text-left">
              <AlertCircleIcon size="xs" className="shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => router.replace('/login')}
              className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-semibold text-xs transition-all flex items-center justify-center cursor-pointer shadow-xs"
            >
              {lang === 'id' ? 'Kembali ke Halaman Masuk' : 'Back to Sign In'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="inline-block w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <h2 className="text-sm font-semibold text-slate-800">
              {lang === 'id' ? 'Menghubungkan Akun Google' : 'Connecting Google Account'}
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              {lang === 'id'
                ? 'Mohon tunggu sebentar, kami sedang menyiapkan ruang fokus harianmu...'
                : 'Please wait a moment while we prepare your daily focus workspace...'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <AuthCallbackContent />
    </Suspense>
  );
}
