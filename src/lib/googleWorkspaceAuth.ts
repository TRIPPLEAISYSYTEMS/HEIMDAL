import type { Session, User as SupabaseUser } from '@supabase/supabase-js';
import { getAuthRedirectUrl, isSupabaseConfigured, supabase } from './supabase';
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

// Strict in-memory-only OAuth access token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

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

export async function runSupabaseGoogleOAuthInPopup(options: {
  includeWorkspaceScopes: boolean;
}): Promise<{
  session: Session | null;
  providerToken: string | null;
}> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (with Google provider enabled in Supabase) first.'
    );
  }

  const queryParams: Record<string, string> = options.includeWorkspaceScopes
    ? { access_type: 'offline', prompt: 'consent select_account' }
    : { prompt: 'select_account' };

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: getAuthRedirectUrl(),
      skipBrowserRedirect: true,
      ...(options.includeWorkspaceScopes ? { scopes: SCOPES.join(' ') } : {}),
      queryParams,
    },
  });

  if (error) {
    throw new Error(formatSupabaseGoogleError(error));
  }
  if (!data?.url) {
    throw new Error('Supabase did not return a Google OAuth authorization URL.');
  }

  const width = 520;
  const height = 680;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  const features = `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes`;

  const popup = window.open(data.url, OAUTH_POPUP_WINDOW_NAME, features);
  if (!popup) {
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

      if (payload.error) {
        reject(new Error(payload.error));
        return;
      }

      if (payload.providerToken) {
        cachedAccessToken = payload.providerToken;
      }

      let activeSession: Session | null = null;
      if (supabase && payload.sbAccessToken && payload.sbRefreshToken) {
        try {
          const { data: sessionData } = await supabase.auth.setSession({
            access_token: payload.sbAccessToken,
            refresh_token: payload.sbRefreshToken,
          });
          activeSession = sessionData.session ?? null;
        } catch {
          // Fallback to reading current session
        }
      }

      if (supabase && !activeSession) {
        const { data: currentData } = await supabase.auth.getSession();
        activeSession = currentData.session ?? null;
      }

      const finalToken = payload.providerToken ?? activeSession?.provider_token ?? null;
      if (finalToken) {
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
        if (supabase) {
          try {
            const { data: sessionData } = await supabase.auth.getSession();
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
        }
        settled = true;
        cleanup();
        reject(new Error('Google sign-in window closed before completing authorization.'));
      }, 650);
    }, 350);
  });
}

export function initGoogleWorkspaceAuth(
  onAuthSuccess?: (user: GoogleWorkspaceUser, token: string) => void,
  onAuthFailure?: (user: GoogleWorkspaceUser | null) => void
): () => void {
  if (!supabase) {
    cachedAccessToken = null;
    onAuthFailure?.(null);
    return () => {};
  }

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

  void supabase.auth
    .getSession()
    .then(({ data }) => {
      handleSession(data.session ?? null);
    })
    .catch(() => {
      if (active) {
        cachedAccessToken = null;
        onAuthFailure?.(null);
      }
    });

  const { data: subData } = supabase.auth.onAuthStateChange((event, session) => {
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
  if (!supabase || !isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (with Google enabled in Supabase Auth Providers) to sign in with Google.'
    );
  }

  isSigningIn = true;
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

    // Standard top-level browser redirect (e.g. GitHub Pages, installed PWA, standalone tab)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: SCOPES.join(' '),
        redirectTo: getAuthRedirectUrl(),
        queryParams: {
          access_type: 'offline',
          prompt: 'consent select_account',
        },
      },
    });

    if (error) {
      throw new Error(formatSupabaseGoogleError(error));
    }

    return {
      user: null,
      accessToken: null,
      redirected: true,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  cachedAccessToken = null;
}

export async function signOutGoogleWorkspace(): Promise<void> {
  // Disconnect Google Workspace API token in memory while preserving the user's primary Supabase login session
  cachedAccessToken = null;
}
