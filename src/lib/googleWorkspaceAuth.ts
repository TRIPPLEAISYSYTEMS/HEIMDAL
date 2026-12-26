import type { Session, SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js';
import {
  clearCalendarOAuthPending,
  getAuthRedirectUrl,
  getOAuthRedirectUrl,
  hasOAuthCallbackParams,
  hasPendingCalendarOAuth,
  isSupabaseConfigured,
  markCalendarOAuthPending,
  supabase,
  supabaseCalendar,
} from './supabase';
import { safeHttpsUrl } from './workspaceSync';

export const SCOPES = [
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

export const OAUTH_POPUP_WINDOW_NAME = 'heimdal-google-oauth';
export const OAUTH_MESSAGE_TYPE = 'HEIMDAL_SUPABASE_OAUTH_RESULT';
export const OAUTH_CHANNEL_NAME = 'heimdal-supabase-oauth';

export interface GoogleWorkspaceUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

export interface OAuthPopupPayload {
  type: typeof OAUTH_MESSAGE_TYPE;
  providerToken?: string | null;
  sbAccessToken?: string | null;
  sbRefreshToken?: string | null;
  error?: string | null;
}

export interface OAuthUrlCompletionResult {
  handled: boolean;
  session: Session | null;
  providerToken: string | null;
}

// Strict in-memory-only OAuth access token cache for Google Calendar & Tasks
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let inFlightUrlCompletion: Promise<OAuthUrlCompletionResult> | null = null;
let inFlightSignInPromise: Promise<{
  user: GoogleWorkspaceUser | null;
  accessToken: string | null;
  redirected?: boolean;
}> | null = null;

export function mapSupabaseSessionUser(u: SupabaseUser | null | undefined): GoogleWorkspaceUser | null {
  if (!u) return null;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  const rawEmail = typeof u.email === 'string' ? u.email.slice(0, 254) : '';
  const rawName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (rawEmail ? rawEmail.split('@')[0] : '') ||
    'Google Account';
  const rawAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    '';

  return {
    uid: u.id,
    email: rawEmail,
    displayName: rawName.slice(0, 120),
    photoURL: safeHttpsUrl(rawAvatar, 512),
  };
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isOAuthPopupWindow(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.name === OAUTH_POPUP_WINDOW_NAME) return true;
  try {
    const search = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hash = new URLSearchParams(hashRaw);
    const hasOAuthParam =
      search.has('code') ||
      hash.has('access_token') ||
      search.has('error') ||
      hash.has('error');
    return Boolean(window.opener) && hasOAuthParam;
  } catch {
    return false;
  }
}

export function formatSupabaseGoogleError(error: unknown): string {
  const err = error as { message?: string; status?: number; code?: string } | null;
  const msg = (err?.message ?? '').toLowerCase();

  if (msg.includes('provider is not enabled')) {
    return 'Google sign-in is not enabled yet in Supabase Dashboard → Authentication → Providers → Google.';
  }
  if (msg.includes('redirect') && msg.includes('not allowed')) {
    return 'This app URL is not listed in Supabase Dashboard → Authentication → URL Configuration → Redirect URLs.';
  }
  if (msg.includes('access_denied')) {
    return 'Google Calendar & Tasks permission was cancelled. Please grant access to continue.';
  }
  if (msg.includes('popup') && msg.includes('blocked')) {
    return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed')) {
    return 'Network error while contacting Supabase Auth. Check your connection and try again.';
  }
  return err?.message || 'Unable to authenticate with Google via Supabase right now.';
}

function scrubUrlOAuthParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = new URL(window.location.href);
    cleaned.searchParams.delete('code');
    cleaned.searchParams.delete('state');
    cleaned.searchParams.delete('error');
    cleaned.searchParams.delete('error_code');
    cleaned.searchParams.delete('error_description');
    const hashRaw = cleaned.hash.startsWith('#') ? cleaned.hash.slice(1) : cleaned.hash;
    const hashParams = new URLSearchParams(hashRaw);
    const hasHashOAuth =
      hashParams.has('access_token') ||
      hashParams.has('refresh_token') ||
      hashParams.has('provider_token') ||
      hashParams.has('error') ||
      hashParams.has('error_code');
    const nextHash = hasHashOAuth ? '' : cleaned.hash;
    window.history.replaceState({}, document.title, cleaned.pathname + cleaned.search + nextHash);
  } catch {
    // Ignore history API errors
  }
}

async function completeOAuthUrlWithClient(
  client: SupabaseClient | null,
  isCalendarFlow: boolean
): Promise<OAuthUrlCompletionResult> {
  if (typeof window === 'undefined' || !client) {
    return { handled: false, session: null, providerToken: null };
  }

  const search = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hash = new URLSearchParams(hashRaw);

  const errCode =
    search.get('error_code') ??
    hash.get('error_code') ??
    search.get('error') ??
    hash.get('error');
  const errDesc =
    search.get('error_description') ?? hash.get('error_description');

  if (errCode || errDesc) {
    scrubUrlOAuthParams();
    if (isCalendarFlow) clearCalendarOAuthPending();
    throw new Error(
      formatSupabaseGoogleError({
        code: errCode ?? undefined,
        message: errDesc || errCode || 'OAuth error',
      })
    );
  }

  const code = search.get('code');
  if (code) {
    try {
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (error) {
        throw new Error(formatSupabaseGoogleError(error));
      }
      const session = data.session ?? null;
      const providerToken = session?.provider_token ?? null;
      if (isCalendarFlow && providerToken) {
        cachedAccessToken = providerToken;
      }
      return { handled: true, session, providerToken };
    } finally {
      scrubUrlOAuthParams();
      if (isCalendarFlow) clearCalendarOAuthPending();
    }
  }

  const sbAccessToken = hash.get('access_token');
  if (sbAccessToken) {
    const sbRefreshToken = hash.get('refresh_token');
    const hashProviderToken = hash.get('provider_token');
    try {
      let activeSession: Session | null = null;
      if (sbRefreshToken) {
        const { data, error } = await client.auth.setSession({
          access_token: sbAccessToken,
          refresh_token: sbRefreshToken,
        });
        if (error) {
          throw new Error(formatSupabaseGoogleError(error));
        }
        activeSession = data.session ?? null;
      } else {
        const { data } = await client.auth.getSession();
        activeSession = data.session ?? null;
      }
      const providerToken = hashProviderToken ?? activeSession?.provider_token ?? null;
      if (isCalendarFlow && providerToken) {
        cachedAccessToken = providerToken;
      }
      return { handled: true, session: activeSession, providerToken };
    } finally {
      scrubUrlOAuthParams();
      if (isCalendarFlow) clearCalendarOAuthPending();
    }
  }

  return { handled: false, session: null, providerToken: null };
}

export async function completeCalendarOAuthFromUrl(): Promise<OAuthUrlCompletionResult> {
  if (inFlightUrlCompletion) {
    return inFlightUrlCompletion;
  }
  inFlightUrlCompletion = completeOAuthUrlWithClient(supabaseCalendar, true).finally(() => {
    inFlightUrlCompletion = null;
  });
  return inFlightUrlCompletion;
}

export async function completeMainOAuthFromUrl(): Promise<OAuthUrlCompletionResult> {
  return completeOAuthUrlWithClient(supabase, false);
}

export async function runSupabaseGoogleOAuthInPopup(options: {
  includeWorkspaceScopes: boolean;
}): Promise<{
  session: Session | null;
  providerToken: string | null;
}> {
  const authClient = options.includeWorkspaceScopes ? supabaseCalendar : supabase;
  if (!authClient || !isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (with Google provider enabled in Supabase) first.'
    );
  }

  if (options.includeWorkspaceScopes) {
    markCalendarOAuthPending();
  }

  const queryParams: Record<string, string> = options.includeWorkspaceScopes
    ? { access_type: 'offline', prompt: 'consent select_account' }
    : { prompt: 'select_account' };

  const { data, error } = await authClient.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: getAuthRedirectUrl(),
      skipBrowserRedirect: true,
      ...(options.includeWorkspaceScopes ? { scopes: SCOPES.join(' ') } : {}),
      queryParams,
    },
  });

  if (error) {
    if (options.includeWorkspaceScopes) clearCalendarOAuthPending();
    throw new Error(formatSupabaseGoogleError(error));
  }
  if (!data?.url) {
    if (options.includeWorkspaceScopes) clearCalendarOAuthPending();
    throw new Error('Supabase did not return a Google OAuth authorization URL.');
  }

  const width = 520;
  const height = 680;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  const features = `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes`;

  const popup = window.open(data.url, OAUTH_POPUP_WINDOW_NAME, features);
  if (!popup) {
    if (options.includeWorkspaceScopes) clearCalendarOAuthPending();
    throw new Error(
      'Sign-in popup was blocked by your browser. Please allow popups for this site and click Connect Google again.'
    );
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let closeTimer: number | null = null;
    let pollTimer: number | null = null;
    let channel: BroadcastChannel | null = null;

    const cleanup = () => {
      window.removeEventListener('message', onWindowMessage);
      if (channel) {
        channel.close();
        channel = null;
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
    };

    const finishWithPayload = async (payload: OAuthPopupPayload) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (options.includeWorkspaceScopes) {
        clearCalendarOAuthPending();
      }

      if (payload.error) {
        reject(new Error(payload.error));
        return;
      }

      if (options.includeWorkspaceScopes && payload.providerToken) {
        cachedAccessToken = payload.providerToken;
      }

      let activeSession: Session | null = null;
      if (payload.sbAccessToken && payload.sbRefreshToken) {
        try {
          const { data: sessionData } = await authClient.auth.setSession({
            access_token: payload.sbAccessToken,
            refresh_token: payload.sbRefreshToken,
          });
          activeSession = sessionData.session ?? null;
        } catch {
          // Fallback to reading current session
        }
      }

      if (!activeSession) {
        const { data: currentData } = await authClient.auth.getSession();
        activeSession = currentData.session ?? null;
      }

      const finalToken = payload.providerToken ?? activeSession?.provider_token ?? null;
      if (options.includeWorkspaceScopes && finalToken) {
        cachedAccessToken = finalToken;
      }

      resolve({
        session: activeSession,
        providerToken: finalToken,
      });
    };

    const onWindowMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data as OAuthPopupPayload | null;
      if (!msg || msg.type !== OAUTH_MESSAGE_TYPE) return;
      void finishWithPayload(msg);
    };

    window.addEventListener('message', onWindowMessage);

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(OAUTH_CHANNEL_NAME);
        channel.onmessage = (event: MessageEvent) => {
          const msg = event.data as OAuthPopupPayload | null;
          if (!msg || msg.type !== OAUTH_MESSAGE_TYPE) return;
          void finishWithPayload(msg);
        };
      } catch {
        channel = null;
      }
    }

    pollTimer = window.setInterval(() => {
      if (settled) return;
      let isClosed = false;
      try {
        isClosed = popup.closed;
      } catch {
        isClosed = false;
      }
      if (!isClosed) return;

      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }

      // Give postMessage/BroadcastChannel a brief window, then check Supabase session directly
      closeTimer = window.setTimeout(async () => {
        if (settled) return;
        try {
          const { data: sessionData } = await authClient.auth.getSession();
          if (
            sessionData.session?.user &&
            (!options.includeWorkspaceScopes || sessionData.session.provider_token)
          ) {
            await finishWithPayload({
              type: OAUTH_MESSAGE_TYPE,
              providerToken: sessionData.session.provider_token ?? null,
              sbAccessToken: sessionData.session.access_token,
              sbRefreshToken: sessionData.session.refresh_token,
            });
            return;
          }
        } catch {
          // Ignore and fall through to cancellation error
        }
        settled = true;
        cleanup();
        if (options.includeWorkspaceScopes) {
          clearCalendarOAuthPending();
        }
        reject(new Error('Google sign-in window closed before completing authorization.'));
      }, 650);
    }, 350);
  });
}

export function initGoogleWorkspaceAuth(
  onAuthSuccess?: (user: GoogleWorkspaceUser, token: string) => void,
  onAuthFailure?: (user: GoogleWorkspaceUser | null) => void,
  onOAuthRedirectError?: (message: string) => void
): () => void {
  if (!supabaseCalendar) {
    cachedAccessToken = null;
    onAuthFailure?.(null);
    return () => {};
  }

  const calendarClient = supabaseCalendar;
  let active = true;

  const handleSession = (session: Session | null, eventName?: string) => {
    if (!active) return;
    const mappedUser = mapSupabaseSessionUser(session?.user);
    const sessionProviderToken = session?.provider_token ?? null;

    if (sessionProviderToken && mappedUser) {
      cachedAccessToken = sessionProviderToken;
      onAuthSuccess?.(mappedUser, sessionProviderToken);
      return;
    }

    if (session?.user && mappedUser) {
      if (cachedAccessToken) {
        onAuthSuccess?.(mappedUser, cachedAccessToken);
      } else if (!isSigningIn) {
        onAuthFailure?.(mappedUser);
      }
      return;
    }

    if (eventName === 'SIGNED_OUT' || !session) {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  };

  const bootstrap = async () => {
    try {
      if (hasPendingCalendarOAuth() && hasOAuthCallbackParams()) {
        const result = await completeCalendarOAuthFromUrl();
        if (!active) return;
        if (result.handled) {
          handleSession(result.session);
          return;
        }
      }

      const { data } = await calendarClient.auth.getSession();
      if (!active) return;
      handleSession(data.session ?? null);
    } catch (err) {
      if (!active) return;
      cachedAccessToken = null;
      onAuthFailure?.(null);
      onOAuthRedirectError?.(formatSupabaseGoogleError(err));
    }
  };

  void bootstrap();

  const { data: subData } = calendarClient.auth.onAuthStateChange((event, session) => {
    handleSession(session, event);
  });

  return () => {
    active = false;
    subData.subscription.unsubscribe();
  };
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: GoogleWorkspaceUser | null;
  accessToken: string | null;
  redirected?: boolean;
}> {
  if (!supabaseCalendar || !isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (with Google enabled in Supabase Auth Providers) to sign in with Google.'
    );
  }

  if (inFlightSignInPromise) {
    return inFlightSignInPromise;
  }

  isSigningIn = true;
  inFlightSignInPromise = (async () => {
    try {
      if (isRunningInIframe()) {
        const { session, providerToken } = await runSupabaseGoogleOAuthInPopup({
          includeWorkspaceScopes: true,
        });
        if (!providerToken) {
          throw new Error(
            'Google sign-in completed, but Supabase did not return a Calendar/Tasks access token. Ensure Google Calendar & Tasks APIs are enabled in your Google Cloud project and try again.'
          );
        }
        cachedAccessToken = providerToken;
        return {
          user: mapSupabaseSessionUser(session?.user),
          accessToken: providerToken,
        };
      }

      // Standard top-level browser redirect (e.g. GitHub Pages, installed PWA, Android APK)
      markCalendarOAuthPending();
      const { error } = await supabaseCalendar.auth.signInWithOAuth({
        provider: 'google',
        options: {
          scopes: SCOPES.join(' '),
          redirectTo: getOAuthRedirectUrl(),
          queryParams: {
            access_type: 'offline',
            prompt: 'consent select_account',
          },
        },
      });

      if (error) {
        clearCalendarOAuthPending();
        throw new Error(formatSupabaseGoogleError(error));
      }

      return {
        user: null,
        accessToken: null,
        redirected: true,
      };
    } finally {
      isSigningIn = false;
      inFlightSignInPromise = null;
    }
  })();

  return inFlightSignInPromise;
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  cachedAccessToken = null;
}

export async function signOutGoogleWorkspace(): Promise<void> {
  // Disconnect isolated Calendar/Tasks Supabase session & token while preserving Main App Login
  cachedAccessToken = null;
  clearCalendarOAuthPending();
  if (supabaseCalendar) {
    await supabaseCalendar.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}
