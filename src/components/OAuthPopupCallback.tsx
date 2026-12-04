import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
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

    const completeSuccess = (session: Session) => {
      if (settled || !active) return;
      settled = true;
      postResultToOpener({
        type: OAUTH_MESSAGE_TYPE,
        providerToken: session.provider_token ?? null,
        sbAccessToken: session.access_token,
        sbRefreshToken: session.refresh_token,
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

    const search = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hash = new URLSearchParams(hashRaw);

    const errCode = search.get('error_code') ?? hash.get('error_code') ?? search.get('error') ?? hash.get('error');
    const errDesc = search.get('error_description') ?? hash.get('error_description');

    if (errCode || errDesc) {
      completeError(formatSupabaseGoogleError({ message: `${errCode ?? ''} ${errDesc ?? ''}` }));
      return () => {
        active = false;
      };
    }

    if (!supabase) {
      completeError('Supabase is not configured in this preview environment.');
      return () => {
        active = false;
      };
    }

    const client = supabase;

    const { data: subData } = client.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        completeSuccess(session);
      }
    });

    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || settled) return;
        if (error) {
          completeError(formatSupabaseGoogleError(error));
          return;
        }
        if (data.session?.user) {
          completeSuccess(data.session);
        }
      })
      .catch((err) => {
        if (active && !settled) {
          completeError(formatSupabaseGoogleError(err));
        }
      });

    const timeoutId = window.setTimeout(() => {
      if (!settled && active) {
        completeError('Google sign-in timed out while waiting for Supabase confirmation.');
      }
    }, 12000);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      subData.subscription.unsubscribe();
    };
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#030716] text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-sm bg-[#09132E] border border-primary/40 rounded-xl p-6 text-center flex flex-col items-center gap-3 shadow-2xl">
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
            className="mt-1 px-4 py-2 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
          >
            Close Window
          </button>
        )}
      </div>
    </div>
  );
};
