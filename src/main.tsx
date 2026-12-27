import './instrument';
import * as Sentry from '@sentry/react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { isHeimdalAndroidWebView } from './lib/supabase';
import './index.css';

const SW_RELOAD_GUARD_KEY = 'heimdal:sw-reloaded-at';

function triggerSafeOneTimeReload(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(SW_RELOAD_GUARD_KEY);
    const last = raw ? Number(raw) : 0;
    if (Number.isFinite(last) && Date.now() - last < 15_000) {
      return;
    }
    window.sessionStorage.setItem(SW_RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Ignore sessionStorage errors in restricted mobile contexts
  }
  window.location.reload();
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // Clean up any stale dev-mode service worker or precache left from earlier sessions
    void navigator.serviceWorker
      .getRegistrations()
      .then(async (regs) => {
        const unregistered = await Promise.all(regs.map((r) => r.unregister()));
        if ('caches' in window) {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((k) => window.caches.delete(k)));
        }
        if (unregistered.some(Boolean) && navigator.serviceWorker.controller) {
          triggerSafeOneTimeReload();
        }
      })
      .catch(() => {});
  } else {
    const hadController = Boolean(navigator.serviceWorker.controller);
    const inAndroidWebView = isHeimdalAndroidWebView();
    let refreshing = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Never force-reload mid-session inside the Android APK WebView: interrupting an in-flight
      // Supabase refresh_token rotation causes "already used" logouts. New SW applies on next launch.
      if (!hadController || refreshing || inAndroidWebView) return;
      refreshing = true;
      triggerSafeOneTimeReload();
    });

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void updateSW(!inAndroidWebView);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        let lastCheckAt = 0;

        const checkForAppUpdate = (force = false) => {
          if (typeof navigator !== 'undefined' && !navigator.onLine) return;
          const now = Date.now();
          if (!force && now - lastCheckAt < 20_000) return;
          lastCheckAt = now;
          void registration.update().catch(() => {});
        };

        checkForAppUpdate(true);

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForAppUpdate(false);
          }
        });
        window.addEventListener('pageshow', () => checkForAppUpdate(false));
        window.addEventListener('online', () => checkForAppUpdate(true));
        window.addEventListener('focus', () => checkForAppUpdate(false));
      },
    });
  }
}

createRoot(document.getElementById('root')!, {
  onUncaughtError: Sentry.reactErrorHandler(),
  onCaughtError: Sentry.reactErrorHandler(),
  onRecoverableError: Sentry.reactErrorHandler(),
}).render(<App />);
