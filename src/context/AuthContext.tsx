import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  getAuthRedirectUrl,
  getEmailConfirmedRedirectUrl,
  isEmailConfirmedRedirectUrl,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabase';
import {
  formatFirebaseAuthError,
  signInWithFirebaseGoogle,
  signOutFirebaseGoogle,
  subscribeFirebaseAuth,
} from '../lib/firebaseAuth';
import { safeHttpsUrl } from '../lib/workspaceSync';
import { clearUserLocalData } from '../lib/offlineCache';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
  authProvider: 'firebase' | 'supabase';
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
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<boolean>;
  dismissPasswordRecovery: () => void;
  dismissEmailConfirmedPrompt: () => void;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  clearAuthError: () => void;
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
  };
}

function mapFirebaseUser(u: FirebaseUser | null): AppUser | null {
  if (!u) return null;
  const rawEmail = typeof u.email === 'string' ? u.email.slice(0, 254) : '';
  const rawName =
    (typeof u.displayName === 'string' && u.displayName) ||
    (rawEmail ? rawEmail.split('@')[0] : '') ||
    'Operator';
  const rawAvatar = typeof u.photoURL === 'string' ? u.photoURL : '';
  const isGoogle = u.providerData.some((p) => p.providerId === 'google.com');

  return {
    uid: u.uid,
    email: rawEmail,
    displayName: rawName.slice(0, 120),
    photoURL: safeHttpsUrl(rawAvatar, 512),
    emailVerified: Boolean(u.emailVerified || isGoogle),
    authProvider: 'firebase',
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

async function syncUserProfileRow(u: AppUser): Promise<void> {
  if (u.authProvider !== 'supabase' || !supabase || !u.email || !u.emailVerified) return;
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
    const nextHash = preserveEmailConfirmedHash ? '#email-confirmed' : '';
    window.history.replaceState({}, document.title, cleaned.pathname + cleaned.search + nextHash);
  } catch {
    // Ignore history API errors
  }
}

function readOAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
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
  const [firebaseUser, setFirebaseUser] = useState<AppUser | null>(null);
  const [supabaseReady, setSupabaseReady] = useState(!isSupabaseConfigured);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [emailConfirmedPrompt, setEmailConfirmedPrompt] = useState<boolean>(() =>
    isEmailConfirmedRedirectUrl()
  );

  const user = firebaseUser ?? supabaseUser;
  const authReady = supabaseReady && firebaseReady;

  useEffect(() => {
    let active = true;
    const unsubscribeFirebase = subscribeFirebaseAuth((fbUser) => {
      if (!active) return;
      const mapped = mapFirebaseUser(fbUser);
      setFirebaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
      setFirebaseReady(true);
      if (mapped) {
        setAuthError(null);
        setGuestMode(false);
        setEmailConfirmedPrompt(false);
      }
    });
    return () => {
      active = false;
      unsubscribeFirebase();
    };
  }, []);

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
      setSupabaseReady(true);
      return;
    }

    const client = supabase;
    let active = true;

    const commitSupabaseUser = (mapped: AppUser | null) => {
      setSupabaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
    };

    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          const msg = (error.message ?? '').toLowerCase();
          if (msg.includes('refresh token') || msg.includes('refresh_token')) {
            void client.auth.signOut({ scope: 'local' });
          } else {
            setAuthError(formatSupabaseAuthError(error));
          }
        }
        const mapped = mapSupabaseUser(data.session?.user ?? null);
        commitSupabaseUser(mapped);
        setSupabaseReady(true);
        if (mapped) {
          setGuestMode(false);
        }
      })
      .catch(() => {
        if (active) {
          setSupabaseReady(true);
        }
      });

    // Keep onAuthStateChange synchronous to avoid @supabase/supabase-js v2 auth lock deadlocks
    const { data: subscriptionData } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const mapped = mapSupabaseUser(session?.user ?? null);
      commitSupabaseUser(mapped);
      setSupabaseReady(true);
      if (mapped) {
        setAuthError(null);
        setGuestMode(false);
        setEmailConfirmedPrompt(false);
        scrubUrlAuthParams(false);
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecovery(true);
          setAuthNotice('Enter your new password below to finish recovery.');
        }
      } else if (event === 'SIGNED_OUT') {
        setPasswordRecovery(false);
      }
    });

    return () => {
      active = false;
      subscriptionData.subscription.unsubscribe();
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
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const fbUser = await signInWithFirebaseGoogle();
      if (supabase) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        setSupabaseUser(null);
      }
      const mapped = mapFirebaseUser(fbUser);
      setFirebaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
      setGuestMode(false);
      setEmailConfirmedPrompt(false);
      scrubUrlAuthParams(false);
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }, []);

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
        await signOutFirebaseGoogle().catch(() => {});
        setFirebaseUser(null);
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
    async (rawEmail: string, password: string, rawDisplayName?: string) => {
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
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: getEmailConfirmedRedirectUrl(),
            data: displayName ? { full_name: displayName } : undefined,
          },
        });
        if (error) {
          setAuthError(formatSupabaseAuthError(error));
          return;
        }
        if (data.session?.user) {
          await signOutFirebaseGoogle().catch(() => {});
          setFirebaseUser(null);
          const mapped = mapSupabaseUser(data.session.user);
          setSupabaseUser((prev) => (areSameAppUser(prev, mapped) ? prev : mapped));
          setGuestMode(false);
          if (mapped) {
            await syncUserProfileRow(mapped);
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

  const signOutUser = useCallback(async () => {
    const currentUid = user?.uid ?? null;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('heimdal:primary-signout'));
    }

    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signOutFirebaseGoogle().catch(() => {});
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
      clearUserLocalData(currentUid);
      setFirebaseUser(null);
      setSupabaseUser(null);
      setGuestMode(false);
      setPasswordRecovery(false);
      setEmailConfirmedPrompt(false);
      setAuthLoading(false);
    }
  }, [user?.uid]);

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
      enterGuestMode,
      exitGuestMode,
      clearAuthError,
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
      enterGuestMode,
      exitGuestMode,
      clearAuthError,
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
