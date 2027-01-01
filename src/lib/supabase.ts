import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { persistentAuthStorage } from './authStorage';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const CALENDAR_SUPABASE_STORAGE_KEY = 'heimdal-calendar-oauth-session';
const CALENDAR_OAUTH_PENDING_KEY = 'heimdal:calendar-oauth-pending';
const CALENDAR_OAUTH_TTL_MS = 10 * 60 * 1000;

function isValidSupabaseUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isForbiddenBrowserSupabaseKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('sb_secret_')) return true;
  const parts = trimmed.split('.');
  if (parts.length === 3 && parts[1]) {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
      const decoded =
        typeof atob === 'function'
          ? atob(padded)
          : Buffer.from(padded, 'base64').toString('utf8');
      const payload = JSON.parse(decoded) as { role?: unknown };
      return payload.role === 'service_role';
    } catch {
      return false;
    }
  }
  return false;
}

const hasForbiddenAnonKey = isForbiddenBrowserSupabaseKey(rawAnonKey);
if (hasForbiddenAnonKey && typeof console !== 'undefined') {
  console.error(
    '[heimdal] VITE_SUPABASE_ANON_KEY appears to contain a service_role/secret key. Refusing to initialize browser Supabase client. Replace it with your anon/publishable key and rotate the service_role key immediately.'
  );
}

export const isSupabaseConfigured =
  isValidSupabaseUrl(rawUrl) && rawAnonKey.length > 0 && !hasForbiddenAnonKey;

export const MAIN_SUPABASE_STORAGE_KEY = (() => {
  if (!isValidSupabaseUrl(rawUrl)) return 'heimdal-main-auth-token';
  try {
    const hostPrefix = new URL(rawUrl).hostname.split('.')[0];
    return `sb-${hostPrefix}-auth-token`;
  } catch {
    return 'heimdal-main-auth-token';
  }
})();

export function isEmailConfirmedRedirectUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);
    const hasError =
      searchParams.has('error') ||
      searchParams.has('error_code') ||
      hashParams.has('error') ||
      hashParams.has('error_code');
    if (hasError) return false;

    return (
      hashRaw === 'email-confirmed' ||
      hashRaw.includes('email-confirmed') ||
      hashParams.get('type') === 'signup' ||
      searchParams.get('confirmed') === '1' ||
      searchParams.get('email_confirmed') === '1'
    );
  } catch {
    return false;
  }
}

export function hasOAuthCallbackParams(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);
    return (
      searchParams.has('code') ||
      searchParams.has('error') ||
      searchParams.has('error_code') ||
      hashParams.has('access_token') ||
      hashParams.has('provider_token') ||
      hashParams.has('error') ||
      hashParams.has('error_code')
    );
  } catch {
    return false;
  }
}

export function markCalendarOAuthPending(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CALENDAR_OAUTH_PENDING_KEY,
      JSON.stringify({ ts: Date.now() })
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clearCalendarOAuthPending(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CALENDAR_OAUTH_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function hasPendingCalendarOAuth(): boolean {
  if (typeof window === 'undefined') return false;
  if (isEmailConfirmedRedirectUrl()) return false;
  try {
    const raw = window.localStorage.getItem(CALENDAR_OAUTH_PENDING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { ts?: number } | null;
      const ts = typeof parsed?.ts === 'number' ? parsed.ts : 0;
      if (ts > 0 && Date.now() - ts < CALENDAR_OAUTH_TTL_MS) {
        return true;
      }
      window.localStorage.removeItem(CALENDAR_OAUTH_PENDING_KEY);
    }
    const verifier = window.localStorage.getItem(`${CALENDAR_SUPABASE_STORAGE_KEY}-code-verifier`);
    if (verifier && hasOAuthCallbackParams()) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function isOAuthPopupContext(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.name === 'heimdal-google-oauth') return true;
  try {
    return Boolean(window.opener) && hasOAuthCallbackParams();
  } catch {
    return false;
  }
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        storageKey: MAIN_SUPABASE_STORAGE_KEY,
        storage: persistentAuthStorage,
        flowType: 'pkce',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl:
          !isEmailConfirmedRedirectUrl() &&
          !isOAuthPopupContext() &&
          !hasPendingCalendarOAuth(),
      },
    })
  : null;

// Dedicated isolated Supabase client for Calendar & Tasks Google OAuth so it never
// collides with or gets signed out by Main App login (Firebase Google / Supabase Email).
export const supabaseCalendar: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        storageKey: CALENDAR_SUPABASE_STORAGE_KEY,
        storage: persistentAuthStorage,
        flowType: 'pkce',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export const ANDROID_OAUTH_REDIRECT_URL = 'heimdal://auth-callback';

export function isHeimdalAndroidWebView(): boolean {
  if (typeof window === 'undefined') return false;
  if (Boolean((window as { HeimdalNative?: unknown }).HeimdalNative)) return true;
  if (typeof navigator !== 'undefined' && /HeimdalAndroid\//i.test(navigator.userAgent)) {
    return true;
  }
  return false;
}

export function getAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  const basePath = import.meta.env.BASE_URL || '/';
  const withLeading = basePath.startsWith('/') ? basePath : `/${basePath}`;
  const normalizedBase = withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
  return `${window.location.origin}${normalizedBase}`;
}

export function getOAuthRedirectUrl(): string {
  if (isHeimdalAndroidWebView()) {
    return ANDROID_OAUTH_REDIRECT_URL;
  }
  return getAuthRedirectUrl();
}

export function getEmailConfirmedRedirectUrl(): string {
  const base = getAuthRedirectUrl();
  if (!base) return '';
  return `${base}#email-confirmed`;
}
