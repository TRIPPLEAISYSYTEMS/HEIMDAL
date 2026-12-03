import { createClient, SupabaseClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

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

export const isSupabaseConfigured =
  isValidSupabaseUrl(rawUrl) && rawAnonKey.length > 0;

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

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        flowType: 'pkce',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: !isEmailConfirmedRedirectUrl(),
      },
    })
  : null;

export function getAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  const basePath = import.meta.env.BASE_URL || '/';
  const withLeading = basePath.startsWith('/') ? basePath : `/${basePath}`;
  const normalizedBase = withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
  return `${window.location.origin}${normalizedBase}`;
}

export function getEmailConfirmedRedirectUrl(): string {
  const base = getAuthRedirectUrl();
  if (!base) return '';
  return `${base}#email-confirmed`;
}
