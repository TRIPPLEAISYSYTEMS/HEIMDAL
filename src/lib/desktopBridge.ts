/**
 * Bridge helpers for the Heimdal Native Windows Desktop Companion App (pywebview / WebView2).
 * Mirrors androidBridge.ts so the web UI stays a single unified codebase across Web, Android APK, and Windows PC.
 */

export interface HeimdalDesktopNativeInterface {
  getPlatform?: () => string;
  getAppVersion?: () => string;
  getDaemonStatus?: () => Promise<{ connected: boolean; paired: boolean; deviceName?: string }>;
  pairWithCode?: (code: string) => Promise<{ ok: boolean; error?: string }>;
  setOrbMode?: (enabled: boolean) => void;
  emergencyStop?: () => void;
  openExternalUrl?: (url: string) => void;
}

declare global {
  interface Window {
    HeimdalDesktop?: HeimdalDesktopNativeInterface;
  }
}

export function getDesktopBridge(): HeimdalDesktopNativeInterface | null {
  if (typeof window === 'undefined') return null;
  return window.HeimdalDesktop ?? null;
}

export function isHeimdalDesktopApp(): boolean {
  return Boolean(getDesktopBridge());
}

export function notifyDesktopOrbMode(enabled: boolean): void {
  try {
    getDesktopBridge()?.setOrbMode?.(enabled);
  } catch {
    // Non-fatal outside native shell
  }
}

export function resolveCommandSource(): 'android' | 'windows' | 'web' {
  if (typeof window !== 'undefined') {
    if (window.HeimdalNative) return 'android';
    if (window.HeimdalDesktop) return 'windows';
  }
  return 'web';
}
