import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import {
  clearCalendarOAuthPending,
  hasPendingCalendarOAuth,
  supabase,
  supabaseCalendar,
} from '../lib/supabase';
import {
  completeCalendarOAuthFromUrl,
  completeMainOAuthFromUrl,
  formatSupabaseGoogleError,
  OAUTH_CHANNEL_NAME,
  OAUTH_MESSAGE_TYPE,
  type OAuthPopupPayload,
} from '../lib/googleWorkspaceAuth';

function postResultToOpener(payload: OAuthPopupPayload): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(payload, window.location.origin);
    }
  } catch {
    // Opener might be inaccessible across browsing context groups
  }

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(OAUTH_CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}

export const OAuthPopupCallback: React.FC = () => {
  const [status, setStatus] = useState<'working' | 'done' | 'error'>('working');
  const [message, setMessage] = useState('Completing Google sign-in via Supabase...');

  useEffect(() => {
    let active = true;
    let settled = false;
    const isCalendarPopup = hasPendingCalendarOAuth();

    const completeSuccess = (payload: {
      providerToken: string | null;
      sbAccessToken?: string | null;
      sbRefreshToken?: string | null;
    }) => {
      if (settled || !active) return;
      settled = true;
      if (isCalendarPopup) {
        clearCalendarOAuthPending();
      }
      postResultToOpener({
        type: OAUTH_MESSAGE_TYPE,
        providerToken: payload.providerToken ?? null,
        sbAccessToken: payload.sbAccessToken ?? null,
        sbRefreshToken: payload.sbRefreshToken ?? null,
      });
      setStatus('done');
      setMessage('Google account connected. Returning to Heimdal...');
      window.setTimeout(() => {
        window.close();
      }, 250);
    };

    const completeError = (errText: string) => {
      if (settled || !active) return;
      settled = true;
      if (isCalendarPopup) {
        clearCalendarOAuthPending();
      }
      postResultToOpener({
        type: OAUTH_MESSAGE_TYPE,
        error: errText,
      });
      setStatus('error');
      setMessage(errText);
      window.setTimeout(() => {
        window.close();
      }, 1500);
    };

    const client = isCalendarPopup ? supabaseCalendar : supabase;
    if (!client) {
      completeError('Supabase is not configured in this preview environment.');
      return () => {
        active = false;
      };
    }

    const runCallback = async () => {
      try {
        const result = isCalendarPopup
          ? await completeCalendarOAuthFromUrl()
          : await completeMainOAuthFromUrl();
        if (!active || settled) return;

        if (result.handled) {
          if (isCalendarPopup && !result.providerToken) {
            completeError(
              'Google sign-in completed, but Supabase did not return a Calendar/Tasks access token. Ensure Google Calendar & Tasks APIs are enabled and try again.'
            );
            return;
          }
          completeSuccess({
            providerToken: result.providerToken,
            sbAccessToken: result.session?.access_token ?? null,
            sbRefreshToken: result.session?.refresh_token ?? null,
          });
          return;
        }
      } catch (err) {
        if (!active || settled) return;
        completeError(formatSupabaseGoogleError(err));
        return;
      }

      // Fallback only if callback landed without URL params yet
      const { data: subData } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' && session?.user) {
          completeSuccess({
            providerToken: session.provider_token ?? null,
            sbAccessToken: session.access_token,
            sbRefreshToken: session.refresh_token,
          });
        }
      });

      const timeoutId = window.setTimeout(() => {
        subData.subscription.unsubscribe();
        if (!settled && active) {
          completeError('Google sign-in timed out while waiting for Supabase confirmation.');
        }
      }, 12000);

      return () => {
        window.clearTimeout(timeoutId);
        subData.subscription.unsubscribe();
      };
    };

    let cleanupInner: (() => void) | undefined;
    void runCallback().then((cleanupFn) => {
      if (cleanupFn) cleanupInner = cleanupFn;
    });

    return () => {
      active = false;
      cleanupInner?.();
    };
  }, []);

  return (
    <div
      className="min-h-screen w-full text-on-surface flex items-center justify-center p-6"
      style={{
        background:
          'radial-gradient(ellipse at 25% 20%, #0D2052 0%, #050D24 55%, #030716 100%)',
      }}
    >
      <div className="w-full max-w-sm glass-panel glass-tint-cyan rounded-2xl p-6 text-center flex flex-col items-center gap-3">
        {status === 'working' && <Loader2 className="w-8 h-8 text-primary animate-spin" />}
        {status === 'done' && <CheckCircle2 className="w-8 h-8 text-success" />}
        {status === 'error' && <AlertTriangle className="w-8 h-8 text-warning" />}
        <h1 className="font-headline text-headline-md text-on-surface">
          {status === 'working'
            ? 'Connecting Google Account'
            : status === 'done'
            ? 'Connected'
            : 'Connection Issue'}
        </h1>
        <p className="text-body-sm text-on-surface-variant">{message}</p>
        {status !== 'working' && (
          <button
            type="button"
            onClick={() => window.close()}
            className="mt-1 px-4 py-2 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer"
          >
            Close Window
          </button>
        )}
      </div>
    </div>
  );
};
