import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  getAuthRedirectUrl,
  getEmailConfirmedRedirectUrl,
  hasPendingCalendarOAuth,
  isEmailConfirmedRedirectUrl,
  isSupabaseConfigured,
  MAIN_SUPABASE_STORAGE_KEY,
  supabase,
  supabaseCalendar,
} from '../lib/supabase';
import {
  readStoredSupabaseSession,
  requestBrowserPersistentStorage,
} from '../lib/authStorage';
import {
  formatSupabaseGoogleError,
  isRunningInIframe,
  runSupabaseGoogleOAuthInPopup,
} from '../lib/googleWorkspaceAuth';
import { safeHttpsUrl } from '../lib/workspaceSync';
import { clearUserLocalData, purgeAllHeimdalBrowserData } from '../lib/offlineCache';
import { clearAllAttachmentBlobs, clearUserCloudAttachments } from '../lib/attachmentStorage';
import { clearStoredConsentPreferences } from '../lib/consentManager';
import { parseLegalSectionFromLocation } from '../config/legalConfig';
import {
  cancelAgentSubscriptionClient,
  deleteAccountClient,
  fetchAgentIdentityMe,
  loginAiAgent,
  registerAiAgent,
  rotateAgentApiKeyClient,
  setInMemoryAgentToken,
  updateCommunicationPrefsClient,
} from '../lib/ai/aiApiClient';
import type {
  AgentLoginPayload,
  AgentPublicProfile,
  AgentRegistrationPayload,
} from '../types/agentOs';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
  authProvider: 'supabase' | 'heimdal_agent';
  principalType?: 'human' | 'ai_agent';
  agentProfile?: AgentPublicProfile;
}

interface AuthContextValue {
  user: AppUser | null;
  emailVerified: boolean;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  authNotice: string | null;
  guestMode: boolean;
  passwordRecovery: boolean;
  emailConfirmedPrompt: boolean;
  supabaseConfigured: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName?: string,
    consents?: { ageConfirmed?: boolean; marketingOptIn?: boolean }
  ) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<boolean>;
  dismissPasswordRecovery: () => void;
  dismissEmailConfirmedPrompt: () => void;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  deleteUserAccount: () => Promise<{ ok: boolean; message: string }>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  clearAuthError: () => void;
  lastIssuedApiKey: string | null;
  clearLastIssuedApiKey: () => void;
  signUpAsAiAgent: (payload: AgentRegistrationPayload) => Promise<boolean>;
  signInAsAiAgent: (payload: AgentLoginPayload) => Promise<boolean>;
  refreshAgentProfile: () => Promise<void>;
  rotateAgentKey: () => Promise<string | null>;
  cancelAgentPass: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapSupabaseUser(u: SupabaseUser | null): AppUser | null {
  if (!u) return null;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  const rawEmail = typeof u.email === 'string' ? u.email.slice(0, 254) : '';
  const rawName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (rawEmail ? rawEmail.split('@')[0] : '') ||
    'Operator';
  const rawAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    '';

  const verified = Boolean(
    u.email_confirmed_at ||
      (u as { confirmed_at?: string | null }).confirmed_at ||
      u.app_metadata?.provider === 'google'
  );

  return {
    uid: u.id,
    email: rawEmail,
    displayName: rawName.slice(0, 120),
    photoURL: safeHttpsUrl(rawAvatar, 512),
    emailVerified: verified,
    authProvider: 'supabase',
    principalType: 'human',
  };
}

function mapAgentProfileToAppUser(agent: AgentPublicProfile): AppUser {
  return {
    uid: agent.id,
    email: agent.operatorEmail,
    displayName: `${agent.agentName} (@${agent.handle})`,
    photoURL: '',
    emailVerified: true,
    authProvider: 'heimdal_agent',
    principalType: 'ai_agent',
    agentProfile: agent,
  };
}

function formatSupabaseAuthError(error: unknown): string {
  const err = error as { message?: string; status?: number; code?: string } | null;
  const msg = (err?.message ?? '').toLowerCase();
  const code = (err?.code ?? '').toLowerCase();

  if (msg.includes('invalid login credentials') || code === 'invalid_credentials') {
    return 'Incorrect email or password.';
  }
  if (msg.includes('email not confirmed') || code === 'email_not_confirmed') {
    return 'Please confirm your email address via the link in your inbox before signing in.';
  }
  if (msg.includes('user already registered') || code === 'user_already_exists') {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (msg.includes('password should be at least') || code === 'weak_password') {
    return 'Password is too weak. Use at least 6 characters.';
  }
  if (msg.includes('unable to validate email') || msg.includes('invalid email')) {
    return 'Please enter a valid email address.';
  }
  if (msg.includes('rate limit') || err?.status === 429 || code === 'over_request_rate_limit') {
    return 'Too many attempts. Wait a moment and try again.';
  }
  if (msg.includes('provider is not enabled')) {
    return 'Google sign-in is not enabled yet in Supabase Dashboard → Authentication → Providers.';
  }
  if (msg.includes('signup is disabled')) {
    return 'Sign-ups are currently disabled in your Supabase Authentication settings.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed')) {
    return 'Network error while contacting Supabase. Check your connection and try again.';
  }
  return 'Unable to complete sign-in right now. Please try again.';
}

function isTransientAuthError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  const err = error as { name?: string; message?: string; status?: number } | null;
  const name = (err?.name ?? '').toLowerCase();
  const msg = (err?.message ?? '').toLowerCase();
  const status = typeof err?.status === 'number' ? err.status : undefined;
  if (
    name.includes('retryable') ||
    status === 0 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true;
  }
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('load failed') ||
    msg.includes('timeout') ||
    msg.includes('aborted')
  );
}

function isPermanentInvalidRefreshError(error: unknown): boolean {
  if (!error || isTransientAuthError(error)) return false;
  const err = error as { message?: string; code?: string; status?: number } | null;
  const msg = (err?.message ?? '').toLowerCase();
  const code = (err?.code ?? '').toLowerCase();
  const status = typeof err?.status === 'number' ? err.status : 0;
  if (code === 'refresh_token_not_found' || code === 'invalid_grant') {
    return true;
  }
  if (
    msg.includes('invalid refresh token') ||
    msg.includes('refresh token not found') ||
    msg.includes('refresh_token_not_found') ||
    msg.includes('already used')
  ) {
    return status === 0 || status === 400 || status === 401 || status === 403;
  }
  return false;
}

async function syncUserProfileRow(u: AppUser): Promise<void> {
  if (!supabase || !u.email || !u.emailVerified) return;
  const { error } = await supabase.from('profiles').upsert(
    {
      id: u.uid,
      email: u.email,
      display_name: u.displayName,
      avatar_url: safeHttpsUrl(u.photoURL, 512),
    },
    { onConflict: 'id' }
  );
  if (error) {
    console.error('Failed to sync Supabase profile:', error.message);
  }
}

function areSameAppUser(a: AppUser | null, b: AppUser | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.uid === b.uid &&
    a.email === b.email &&
    a.displayName === b.displayName &&
    a.photoURL === b.photoURL &&
    a.emailVerified === b.emailVerified &&
    a.authProvider === b.authProvider
  );
}

function scrubUrlAuthParams(preserveEmailConfirmedHash = false): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = new URL(window.location.href);
    cleaned.searchParams.delete('code');
    cleaned.searchParams.delete('confirmed');
    cleaned.searchParams.delete('email_confirmed');
    cleaned.searchParams.delete('error');
    cleaned.searchParams.delete('error_code');
    cleaned.searchParams.delete('error_description');
    const existingLegalHash = parseLegalSectionFromLocation(cleaned.pathname, window.location.hash)
      ? window.location.hash
      : '';
    const nextHash = preserveEmailConfirmedHash ? '#email-confirmed' : existingLegalHash;
    window.history.replaceState({}, document.title, cleaned.pathname + cleaned.search + nextHash);
  } catch {
    // Ignore history API errors
  }
}

function readOAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  if (hasPendingCalendarOAuth()) return null;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);
    const errCode =
      searchParams.get('error_code') ??
      hashParams.get('error_code') ??
      searchParams.get('error') ??
      hashParams.get('error');
    const errDesc =
      searchParams.get('error_description') ?? hashParams.get('error_description');
    if (!errCode && !errDesc) return null;

    scrubUrlAuthParams(false);

    const normalized = `${errCode ?? ''} ${errDesc ?? ''}`.toLowerCase();
    if (
      normalized.includes('otp_expired') ||
      normalized.includes('expired') ||
      normalized.includes('invalid')
    ) {
      return 'This email confirmation link is invalid or has expired. Sign in or request a new link.';
    }
    if (normalized.includes('access_denied')) {
      return 'Google sign-in was cancelled. Try again or continue offline.';
    }
    return 'Unable to complete sign-in redirect. Check Supabase Auth URL Configuration and try again.';
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [supabaseUser, setSupabaseUser] = useState<AppUser | null>(null);
  const [agentUser, setAgentUser] = useState<AppUser | null>(null);
  const [lastIssuedApiKey, setLastIssuedApiKey] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [emailConfirmedPrompt, setEmailConfirmedPrompt] = useState<boolean>(() =>
    isEmailConfirmedRedirectUrl()
  );

  const user = agentUser ?? supabaseUser;

  useEffect(() => {
    const urlError = readOAuthErrorFromUrl();
    if (urlError) {
      setEmailConfirmedPrompt(false);
      setAuthError(urlError);
    } else if (isEmailConfirmedRedirectUrl()) {
      setEmailConfirmedPrompt(true);
      setGuestMode(false);
      scrubUrlAuthParams(true);
    }

    if (!supabase) {
      setAuthReady(true);
      return;
    }

    requestBrowserPersistentStorage();

    const client = supabase;
    let active = true;
    let lastResumeSyncAt = 0;

    const commitSupabaseUser = (mapped: AppUser | null) => {
      setSupabaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
    };

    const recoverFromStoredSession = async (): Promise<boolean> => {
      const snapshot = await readStoredSupabaseSession(MAIN_SUPABASE_STORAGE_KEY);
      if (!active || !snapshot?.user) return false;
      const mapped = mapSupabaseUser(snapshot.user as SupabaseUser);
      if (!mapped) return false;
      commitSupabaseUser(mapped);
      setGuestMode(false);
      setAuthError(null);
      return true;
    };

    const verifyAndHydrateSession = async (isInitialBoot: boolean) => {
      try {
        const { data, error } = await client.auth.getSession();
        if (!active) return;

        if (data.session?.user) {
          const mapped = mapSupabaseUser(data.session.user);
          commitSupabaseUser(mapped);
          if (mapped) {
            setGuestMode(false);
            setAuthError(null);
          }
          if (isInitialBoot) setAuthReady(true);
          return;
        }

        if (error) {
          if (isTransientAuthError(error)) {
            const recovered = await recoverFromStoredSession();
            if (isInitialBoot) setAuthReady(true);
            if (!recovered && isInitialBoot) {
              setAuthError(formatSupabaseAuthError(error));
            }
            return;
          }
          if (isPermanentInvalidRefreshError(error)) {
            await client.auth.signOut({ scope: 'local' }).catch(() => {});
            commitSupabaseUser(null);
            setAuthNotice('Your previous session expired. Sign in again to resume cloud sync.');
            if (isInitialBoot) setAuthReady(true);
            return;
          }
          if (isInitialBoot) {
            setAuthError(formatSupabaseAuthError(error));
          }
        }

        if (isInitialBoot) {
          commitSupabaseUser(null);
          setAuthReady(true);
        }
      } catch (err) {
        if (!active) return;
        if (isTransientAuthError(err)) {
          await recoverFromStoredSession();
        }
        if (isInitialBoot) setAuthReady(true);
      }
    };

    void verifyAndHydrateSession(true);

    // Keep onAuthStateChange synchronous to avoid @supabase/supabase-js v2 auth lock deadlocks
    const { data: subscriptionData } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const mapped = mapSupabaseUser(session?.user ?? null);
      if (mapped) {
        commitSupabaseUser(mapped);
        setAuthReady(true);
        setAuthError(null);
        setGuestMode(false);
        setEmailConfirmedPrompt(false);
        if (!hasPendingCalendarOAuth()) {
          scrubUrlAuthParams(false);
        }
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecovery(true);
          setAuthNotice('Enter your new password below to finish recovery.');
        }
      } else if (event === 'SIGNED_OUT') {
        commitSupabaseUser(null);
        setAuthReady(true);
        setPasswordRecovery(false);
      }
    });

    const syncOnAppResume = (force = false) => {
      if (!active) return;
      void client.auth.startAutoRefresh();
      void supabaseCalendar?.auth.startAutoRefresh();
      const now = Date.now();
      if (!force && now - lastResumeSyncAt < 12_000) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      lastResumeSyncAt = now;
      void verifyAndHydrateSession(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncOnAppResume(false);
      } else {
        void client.auth.stopAutoRefresh();
        void supabaseCalendar?.auth.stopAutoRefresh();
      }
    };

    const handlePageShow = () => {
      syncOnAppResume(true);
    };

    const handleOnline = () => {
      syncOnAppResume(true);
    };

    const handleFocus = () => {
      syncOnAppResume(false);
    };

    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void client.auth.startAutoRefresh();
      void supabaseCalendar?.auth.startAutoRefresh();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);

    return () => {
      active = false;
      subscriptionData.subscription.unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  // Sync user profile row outside onAuthStateChange once Supabase auth state is committed
  useEffect(() => {
    if (!user || user.authProvider !== 'supabase' || !user.emailVerified) return;
    void syncUserProfileRow(user);
  }, [user]);

  const requireClient = useCallback(() => {
    if (!supabase) {
      setAuthError(
        'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY or continue offline.'
      );
      return null;
    }
    return supabase;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const client = requireClient();
    if (!client) return;
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      if (isRunningInIframe()) {
        const { session } = await runSupabaseGoogleOAuthInPopup({
          includeWorkspaceScopes: false,
        });
        const mapped = mapSupabaseUser(session?.user ?? null);
        if (mapped) {
          setSupabaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
          setGuestMode(false);
          setEmailConfirmedPrompt(false);
          scrubUrlAuthParams(false);
          if (mapped.emailVerified) {
            await syncUserProfileRow(mapped);
          }
        }
        return;
      }

      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getAuthRedirectUrl(),
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        setAuthError(formatSupabaseGoogleError(error));
      }
    } catch (error) {
      setAuthError(formatSupabaseGoogleError(error));
    } finally {
      setAuthLoading(false);
    }
  }, [requireClient]);

  const signInWithEmail = useCallback(
    async (rawEmail: string, password: string) => {
      const client = requireClient();
      if (!client) return;
      const email = rawEmail.trim().slice(0, 254);
      if (!email || !password) {
        setAuthError('Enter both your email address and password.');
        return;
      }
      setAuthLoading(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) {
          setAuthError(formatSupabaseAuthError(error));
          return;
        }
        const mapped = mapSupabaseUser(data.user);
        setSupabaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
        setGuestMode(false);
        setEmailConfirmedPrompt(false);
        scrubUrlAuthParams(false);
      } catch (error) {
        setAuthError(formatSupabaseAuthError(error));
      } finally {
        setAuthLoading(false);
      }
    },
    [requireClient]
  );

  const signUpWithEmail = useCallback(
    async (
      rawEmail: string,
      password: string,
      rawDisplayName?: string,
      consents?: { ageConfirmed?: boolean; marketingOptIn?: boolean }
    ) => {
      const client = requireClient();
      if (!client) return;
      const email = rawEmail.trim().slice(0, 254);
      const displayName = (rawDisplayName ?? '').trim().slice(0, 120);
      if (!email) {
        setAuthError('Enter a valid email address.');
        return;
      }
      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      setAuthLoading(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const userMeta: Record<string, unknown> = {
          ...(displayName ? { full_name: displayName } : {}),
          ...(consents?.ageConfirmed ? { age_confirmed_at: new Date().toISOString() } : {}),
          marketing_opt_in: Boolean(consents?.marketingOptIn),
        };
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: getEmailConfirmedRedirectUrl(),
            data: userMeta,
          },
        });
        if (error) {
          setAuthError(formatSupabaseAuthError(error));
          return;
        }
        if (data.session?.user) {
          const mapped = mapSupabaseUser(data.session.user);
          setSupabaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
          setGuestMode(false);
          if (mapped) {
            await syncUserProfileRow(mapped);
            if (consents?.marketingOptIn) {
              void updateCommunicationPrefsClient({
                marketingEmails: true,
                productUpdates: true,
              }).catch(() => {});
            }
          }
        } else {
          setAuthNotice(
            `Confirmation link sent to ${email}. Click the link in your inbox, then sign in.`
          );
        }
      } catch (error) {
        setAuthError(formatSupabaseAuthError(error));
      } finally {
        setAuthLoading(false);
      }
    },
    [requireClient]
  );

  const sendPasswordReset = useCallback(
    async (rawEmail: string) => {
      const client = requireClient();
      if (!client) return;
      const email = rawEmail.trim().slice(0, 254);
      if (!email) {
        setAuthError('Enter your email address above first so we can send a reset link.');
        return;
      }
      setAuthLoading(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: getAuthRedirectUrl(),
        });
        if (error) {
          setAuthError(formatSupabaseAuthError(error));
          return;
        }
        setAuthNotice(`Password reset link sent to ${email} (check spam if not visible).`);
      } catch (error) {
        setAuthError(formatSupabaseAuthError(error));
      } finally {
        setAuthLoading(false);
      }
    },
    [requireClient]
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<boolean> => {
      const client = requireClient();
      if (!client) return false;
      if (newPassword.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return false;
      }
      setAuthLoading(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const { error } = await client.auth.updateUser({ password: newPassword });
        if (error) {
          setAuthError(formatSupabaseAuthError(error));
          return false;
        }
        setPasswordRecovery(false);
        setAuthNotice('Password updated successfully.');
        return true;
      } catch (error) {
        setAuthError(formatSupabaseAuthError(error));
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    [requireClient]
  );

  const dismissPasswordRecovery = useCallback(() => {
    setPasswordRecovery(false);
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const dismissEmailConfirmedPrompt = useCallback(() => {
    setEmailConfirmedPrompt(false);
    scrubUrlAuthParams(false);
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const client = requireClient();
    if (!client || !user?.email) return;
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const { error } = await client.auth.resend({
        type: 'signup',
        email: user.email,
        options: { emailRedirectTo: getEmailConfirmedRedirectUrl() },
      });
      if (error) {
        setAuthError(formatSupabaseAuthError(error));
        return;
      }
      setAuthNotice(`Confirmation email resent to ${user.email}.`);
    } catch (error) {
      setAuthError(formatSupabaseAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }, [requireClient, user?.email]);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    const client = requireClient();
    if (!client) return false;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { data, error } = await client.auth.getUser();
      if (error) {
        setAuthError(formatSupabaseAuthError(error));
        return false;
      }
      const mapped = mapSupabaseUser(data.user);
      setSupabaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
      if (mapped?.emailVerified) {
        await syncUserProfileRow(mapped);
        setAuthNotice('Email verified — cloud sync is now active.');
        return true;
      }
      setAuthNotice('Still waiting for email confirmation. Click the link in your inbox first.');
      return false;
    } catch (error) {
      setAuthError(formatSupabaseAuthError(error));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, [requireClient]);

  const signUpAsAiAgent = useCallback(
    async (payload: AgentRegistrationPayload): Promise<boolean> => {
      setAuthLoading(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const res = await registerAiAgent(payload);
        setInMemoryAgentToken(res.token);
        setLastIssuedApiKey(res.apiKey);
        setAgentUser(mapAgentProfileToAppUser(res.agent));
        setGuestMode(false);
        setEmailConfirmedPrompt(false);
        setAuthNotice(
          `Autonomous Agent Pass ($29/mo · ${res.agent.subscription.invoiceId}) activated for @${res.agent.handle}.`
        );
        return true;
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to register AI agent account right now.'
        );
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const signInAsAiAgent = useCallback(async (payload: AgentLoginPayload): Promise<boolean> => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await loginAiAgent(payload);
      setInMemoryAgentToken(res.token);
      setAgentUser(mapAgentProfileToAppUser(res.agent));
      setGuestMode(false);
      setEmailConfirmedPrompt(false);
      setAuthNotice(`Authenticated as AI Agent @${res.agent.handle}.`);
      return true;
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Invalid AI agent credentials or API key.'
      );
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const refreshAgentProfile = useCallback(async () => {
    if (!agentUser) return;
    try {
      const res = await fetchAgentIdentityMe();
      if (res.principalType === 'ai_agent' && res.agent) {
        setAgentUser(mapAgentProfileToAppUser(res.agent));
      }
    } catch {
      // Non-fatal refresh error
    }
  }, [agentUser]);

  const rotateAgentKey = useCallback(async (): Promise<string | null> => {
    if (!agentUser) return null;
    try {
      const res = await rotateAgentApiKeyClient();
      setLastIssuedApiKey(res.apiKey);
      const me = await fetchAgentIdentityMe();
      if (me.principalType === 'ai_agent' && me.agent) {
        setAgentUser(mapAgentProfileToAppUser(me.agent));
      }
      return res.apiKey;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to rotate agent API key.');
      return null;
    }
  }, [agentUser]);

  const cancelAgentPass = useCallback(async (): Promise<boolean> => {
    if (!agentUser) return false;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await cancelAgentSubscriptionClient();
      setAgentUser(mapAgentProfileToAppUser(res.agent));
      setAuthNotice(
        `Autonomous Agent Pass cancelled for @${res.agent.handle}. No future renewal charges will apply.`
      );
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to cancel Agent Pass subscription.');
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, [agentUser]);

  const clearLastIssuedApiKey = useCallback(() => {
    setLastIssuedApiKey(null);
  }, []);

  const signOutUser = useCallback(async () => {
    const currentUid = user?.uid ?? null;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('heimdal:primary-signout'));
    }

    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    setInMemoryAgentToken(null);
    setLastIssuedApiKey(null);
    setAgentUser(null);
    try {
      if (supabase) {
        const { error } = await supabase.auth.signOut();
        if (error) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        }
      }
    } catch {
      if (supabase) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      }
    } finally {
      clearUserLocalData(currentUid, true);
      setSupabaseUser(null);
      setGuestMode(false);
      setPasswordRecovery(false);
      setEmailConfirmedPrompt(false);
      setAuthLoading(false);
    }
  }, [user?.uid]);

  const deleteUserAccount = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const currentUid = user?.uid ?? null;
    const isSupabaseAccount = user?.authProvider === 'supabase';
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);

    try {
      let serverAuthDeleted = false;
      if (user) {
        try {
          const res = await deleteAccountClient();
          serverAuthDeleted = Boolean(res.summary?.supabaseAuthUserDeleted);
        } catch {
          // Proceed with direct Supabase & local cleanup even if backend proxy isn't reachable
        }
      }

      if (isSupabaseAccount && supabase && currentUid) {
        await clearUserCloudAttachments(currentUid);
        const { error: rpcErr } = await supabase.rpc('delete_my_account_data');
        if (rpcErr) {
          await supabase.from('heimdal_v2_snapshots').delete().eq('user_id', currentUid);
          await supabase.from('workspaces').delete().eq('user_id', currentUid);
          await supabase.from('agent_conversations').delete().eq('user_id', currentUid);
          await supabase.from('user_preferences').delete().eq('user_id', currentUid);
          await supabase.from('profiles').delete().eq('id', currentUid);
        }
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      }

      await clearAllAttachmentBlobs();
      purgeAllHeimdalBrowserData(currentUid);
      clearStoredConsentPreferences();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('heimdal:primary-signout'));
      }

      setInMemoryAgentToken(null);
      setLastIssuedApiKey(null);
      setAgentUser(null);
      setSupabaseUser(null);
      setGuestMode(false);
      setPasswordRecovery(false);
      setEmailConfirmedPrompt(false);

      const confirmationMessage =
        isSupabaseAccount && !serverAuthDeleted
          ? 'All workspace records, cloud files, and local data have been deleted. Contact support if you also need auth-identity removal in a project without a server service key.'
          : 'Your account and all associated cloud and local workspace data have been permanently deleted.';
      setAuthNotice(confirmationMessage);
      return { ok: true, message: confirmationMessage };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete account deletion.';
      setAuthError(msg);
      return { ok: false, message: msg };
    } finally {
      setAuthLoading(false);
    }
  }, [user]);

  const enterGuestMode = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
    setEmailConfirmedPrompt(false);
    scrubUrlAuthParams(false);
    setGuestMode(true);
  }, []);

  const exitGuestMode = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
    setGuestMode(false);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      emailVerified: Boolean(user?.emailVerified),
      authReady,
      authLoading,
      authError,
      authNotice,
      guestMode,
      passwordRecovery,
      emailConfirmedPrompt,
      supabaseConfigured: isSupabaseConfigured,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePassword,
      dismissPasswordRecovery,
      dismissEmailConfirmedPrompt,
      resendVerificationEmail,
      refreshVerificationStatus,
      signOutUser,
      deleteUserAccount,
      enterGuestMode,
      exitGuestMode,
      clearAuthError,
      lastIssuedApiKey,
      clearLastIssuedApiKey,
      signUpAsAiAgent,
      signInAsAiAgent,
      refreshAgentProfile,
      rotateAgentKey,
      cancelAgentPass,
    }),
    [
      user,
      authReady,
      authLoading,
      authError,
      authNotice,
      guestMode,
      passwordRecovery,
      emailConfirmedPrompt,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePassword,
      dismissPasswordRecovery,
      dismissEmailConfirmedPrompt,
      resendVerificationEmail,
      refreshVerificationStatus,
      signOutUser,
      deleteUserAccount,
      enterGuestMode,
      exitGuestMode,
      clearAuthError,
      lastIssuedApiKey,
      clearLastIssuedApiKey,
      signUpAsAiAgent,
      signInAsAiAgent,
      refreshAgentProfile,
      rotateAgentKey,
      cancelAgentPass,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
