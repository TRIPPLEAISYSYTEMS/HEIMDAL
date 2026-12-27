import type { DomainRoute, WorkspaceState } from '../types/neuralTrack';
import type { AchievementPointEntry } from '../types/heimdalV2';

export const HEIMDAL_GITHUB_PAGES_URL = 'https://trippleaisysytems.github.io/HEIMDAL/';
export const HEIMDAL_ANDROID_PACKAGE_ID = 'com.trippleaisystems.heimdal';
export const HEIMDAL_APK_VERSION = '1.0.0';
export const HEIMDAL_RELEASES_URL = 'https://github.com/TRIPPLEAISYSYTEMS/HEIMDAL/releases';
export const HEIMDAL_ACTIONS_APK_URL =
  'https://github.com/TRIPPLEAISYSYTEMS/HEIMDAL/actions/workflows/build-android-apk.yml';

export interface HeimdalWidgetTask {
  id: string;
  title: string;
  tag: string;
  duration: string;
  completed: boolean;
}

export interface HeimdalWidgetSnapshot {
  appVersion: string;
  primaryFocusTitle: string;
  primaryFocusCategory: string;
  focusLockActive: boolean;
  pendingTaskCount: number;
  completedTaskCount: number;
  totalTaskCount: number;
  streakDays: number;
  academicsStreakDays: number;
  trophyPoints: number;
  activeRoute: DomainRoute;
  updatedAtIso: string;
  topTasks: HeimdalWidgetTask[];
}

export interface HeimdalNativeInterface {
  syncWidgetData?: (jsonPayload: string) => void;
  vibrate?: (pattern: string) => void;
  showNotification?: (title: string, body: string, route?: string) => void;
  scheduleAlarm?: (id: string, title: string, triggerAtEpochMs: number) => void;
  cancelAlarm?: (id: string) => void;
  openExternalUrl?: (url: string) => void;
  startScreenMirror?: (quality?: string) => boolean;
  stopScreenMirror?: () => void;
  isScreenMirroring?: () => boolean;
  injectRemoteInput?: (jsonPayload: string) => boolean;
  isRemoteAccessibilityEnabled?: () => boolean;
  openAccessibilitySettings?: () => void;
  getAuthItem?: (key: string) => string | null | undefined;
  setAuthItem?: (key: string, value: string) => boolean;
  removeAuthItem?: (key: string) => boolean;
  getAppVersion?: () => string;
  getPlatform?: () => string;
}

export interface HeimdalDeepLinkEvent {
  type:
    | 'navigate'
    | 'capture'
    | 'toggle-focus'
    | 'toggle-task'
    | 'shared-text'
    | 'pair'
    | 'pilot-approve'
    | 'pc-command'
    | 'orb'
    | 'orb-listen';
  route?: DomainRoute;
  taskId?: string;
  pairingCode?: string;
  actionId?: string;
  commandPrompt?: string;
  toolName?: string;
  sharedTitle?: string;
  sharedText?: string;
  sharedUrl?: string;
}

declare global {
  interface Window {
    HeimdalNative?: HeimdalNativeInterface;
    __heimdalDispatchDeepLink?: (payload: HeimdalDeepLinkEvent) => void;
    __heimdalOnScreenFrame?: (dataUrl: string) => void;
    __heimdalOnScreenMirrorState?: (state: 'starting' | 'active' | 'stopped' | 'denied', reason?: string) => void;
  }
}

const VALID_ROUTES = new Set<DomainRoute>([
  'command-center',
  'intelligence',
  'productivity',
  'ventures',
  'clients',
  'finance',
  'learning',
  'wellness',
  'knowledge',
  'automations',
  'pilot',
  'remote',
  'analytics',
  'settings',
  'school',
  'waitlist',
  'history',
  'calendar-tasks',
  'agent',
]);

export function getNativeBridge(): HeimdalNativeInterface | null {
  if (typeof window === 'undefined') return null;
  return window.HeimdalNative ?? null;
}

export function isHeimdalAndroidApp(): boolean {
  return Boolean(getNativeBridge());
}

export function supportsNativeScreenMirror(): boolean {
  const bridge = getNativeBridge();
  return Boolean(bridge?.startScreenMirror && bridge?.stopScreenMirror);
}

export function startNativeScreenMirror(
  quality: 'eco' | 'balanced' | 'sharp' | 'low' | 'medium' | 'high' = 'balanced'
): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.startScreenMirror) return false;
  try {
    return Boolean(bridge.startScreenMirror(quality));
  } catch {
    return false;
  }
}

export function stopNativeScreenMirror(): void {
  const bridge = getNativeBridge();
  if (!bridge?.stopScreenMirror) return;
  try {
    bridge.stopScreenMirror();
  } catch {
    // Ignore stop errors
  }
}

export function isNativeAccessibilityEnabled(): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.isRemoteAccessibilityEnabled) return false;
  try {
    return Boolean(bridge.isRemoteAccessibilityEnabled());
  } catch {
    return false;
  }
}

export function openNativeAccessibilitySettings(): void {
  const bridge = getNativeBridge();
  if (!bridge?.openAccessibilitySettings) return;
  try {
    bridge.openAccessibilitySettings();
  } catch {
    // Ignore intent launch failure
  }
}

export function injectNativeRemoteInput(payload: Record<string, unknown>): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.injectRemoteInput) return false;
  try {
    return Boolean(bridge.injectRemoteInput(JSON.stringify(payload)));
  } catch {
    return false;
  }
}

export function buildWidgetSnapshot(
  state: WorkspaceState,
  achievementPointsLog: AchievementPointEntry[] = []
): HeimdalWidgetSnapshot {
  const pendingTasks = state.priorityTasks.filter((t) => !t.completed);
  const completedCount = state.priorityTasks.length - pendingTasks.length;
  const trophyPoints = achievementPointsLog.reduce(
    (sum, entry) => sum + (Number.isFinite(entry.points) ? entry.points : 0),
    0
  );
  const orderedTasks = [...pendingTasks, ...state.priorityTasks.filter((t) => t.completed)].slice(0, 5);

  return {
    appVersion: HEIMDAL_APK_VERSION,
    primaryFocusTitle: state.settings.lockedProjectTitle?.trim() || 'Set Primary Focus',
    primaryFocusCategory: state.settings.primaryFocusCategory || 'Task',
    focusLockActive: Boolean(state.focusLockActive),
    pendingTaskCount: pendingTasks.length,
    completedTaskCount: completedCount,
    totalTaskCount: state.priorityTasks.length,
    streakDays: Math.max(0, state.gymRunStreakDays || 0),
    academicsStreakDays: Math.max(0, state.academicsStreakDays || 0),
    trophyPoints,
    activeRoute: state.activeRoute,
    updatedAtIso: new Date().toISOString(),
    topTasks: orderedTasks.map((t) => ({
      id: t.id,
      title: t.title.slice(0, 90),
      tag: t.tag,
      duration: t.duration,
      completed: t.completed,
    })),
  };
}

export function syncWidgetSnapshotToAndroid(
  state: WorkspaceState,
  achievementPointsLog: AchievementPointEntry[] = []
): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.syncWidgetData) return false;
  try {
    const snapshot = buildWidgetSnapshot(state, achievementPointsLog);
    bridge.syncWidgetData(JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function triggerNativeHaptic(pattern: 'light' | 'medium' | 'success' | 'warning' = 'light'): void {
  const bridge = getNativeBridge();
  if (bridge?.vibrate) {
    try {
      bridge.vibrate(pattern);
      return;
    } catch {
      // Fallback below
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const ms = pattern === 'success' ? [15, 30, 20] : pattern === 'warning' ? [40, 25, 40] : 12;
    navigator.vibrate(ms);
  }
}

export function showNativeNotification(title: string, body: string, route?: DomainRoute): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.showNotification) return false;
  try {
    bridge.showNotification(title.slice(0, 120), body.slice(0, 320), route);
    return true;
  } catch {
    return false;
  }
}

export function scheduleNativeAlarm(id: string, title: string, triggerAtIso: string): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.scheduleAlarm) return false;
  const epochMs = Date.parse(triggerAtIso);
  if (!Number.isFinite(epochMs) || epochMs <= Date.now()) return false;
  try {
    bridge.scheduleAlarm(id, title.slice(0, 120), epochMs);
    return true;
  } catch {
    return false;
  }
}

export function parseDeepLinkUrl(rawUrl: string): HeimdalDeepLinkEvent | null {
  try {
    const parsed = new URL(rawUrl, HEIMDAL_GITHUB_PAGES_URL);
    if (parsed.protocol === 'heimdal:') {
      const host = parsed.hostname.toLowerCase();
      const pathRoute = parsed.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
      const action = host || pathRoute;

      if (action === 'capture') {
        return {
          type: 'capture',
          sharedTitle: parsed.searchParams.get('title') ?? undefined,
          sharedText: parsed.searchParams.get('text') ?? undefined,
          sharedUrl: parsed.searchParams.get('url') ?? undefined,
        };
      }
      if (action === 'focus' || action === 'toggle-focus') {
        return { type: 'toggle-focus' };
      }
      if (action === 'toggle-task') {
        const taskId = parsed.searchParams.get('id')?.trim();
        if (taskId) {
          return { type: 'toggle-task', taskId };
        }
      }
      if (action === 'tasks') {
        return { type: 'navigate', route: 'productivity' };
      }
      if (action === 'pair') {
        return {
          type: 'pair',
          pairingCode: parsed.searchParams.get('code')?.trim() || undefined,
        };
      }
      if (action === 'pilot-approve') {
        return {
          type: 'pilot-approve',
          actionId: parsed.searchParams.get('actionId')?.trim() || undefined,
        };
      }
      if (action === 'pc-command' || action === 'pc') {
        return {
          type: 'pc-command',
          commandPrompt: parsed.searchParams.get('prompt')?.trim().slice(0, 320) || undefined,
          toolName: parsed.searchParams.get('tool')?.trim().slice(0, 80) || undefined,
        };
      }
      if (action === 'orb-listen' || action === 'listen') {
        return { type: 'orb-listen' };
      }
      if (action === 'orb') {
        return { type: 'orb' };
      }
      if (action === 'ai' || action === 'voice' || action === 'agent-studio') {
        return { type: 'navigate', route: 'intelligence' };
      }
      if (action === 'remote' || action === 'mirror' || action === 'remote-desktop') {
        return { type: 'navigate', route: 'remote' };
      }
      if (VALID_ROUTES.has(action as DomainRoute)) {
        return { type: 'navigate', route: action as DomainRoute };
      }
      return { type: 'navigate', route: 'command-center' };
    }

    const routeParam = parsed.searchParams.get('route')?.trim().toLowerCase();
    const actionParam = parsed.searchParams.get('action')?.trim().toLowerCase();
    if (actionParam === 'capture') {
      return {
        type: 'capture',
        sharedTitle: parsed.searchParams.get('title') ?? undefined,
        sharedText: parsed.searchParams.get('text') ?? undefined,
        sharedUrl: parsed.searchParams.get('url') ?? undefined,
      };
    }
    if (actionParam === 'focus') {
      return { type: 'toggle-focus' };
    }
    if (actionParam === 'pair') {
      return {
        type: 'pair',
        pairingCode: parsed.searchParams.get('code')?.trim() || undefined,
      };
    }
    if (actionParam === 'pilot-approve') {
      return {
        type: 'pilot-approve',
        actionId: parsed.searchParams.get('actionId')?.trim() || undefined,
      };
    }
    if (actionParam === 'pc-command') {
      return {
        type: 'pc-command',
        commandPrompt: parsed.searchParams.get('prompt')?.trim().slice(0, 320) || undefined,
        toolName: parsed.searchParams.get('tool')?.trim().slice(0, 80) || undefined,
      };
    }
    if (actionParam === 'orb-listen') {
      return { type: 'orb-listen' };
    }
    if (actionParam === 'orb') {
      return { type: 'orb' };
    }
    if (actionParam === 'toggle-task') {
      const taskId = parsed.searchParams.get('taskId')?.trim();
      if (taskId) return { type: 'toggle-task', taskId };
    }
    if (routeParam && VALID_ROUTES.has(routeParam as DomainRoute)) {
      return { type: 'navigate', route: routeParam as DomainRoute };
    }
    return null;
  } catch {
    return null;
  }
}

export function subscribeAndroidDeepLinks(
  handler: (event: HeimdalDeepLinkEvent) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const dispatchSafe = (payload: HeimdalDeepLinkEvent) => {
    handler(payload);
  };

  window.__heimdalDispatchDeepLink = dispatchSafe;

  const customListener = (e: Event) => {
    const detail = (e as CustomEvent<HeimdalDeepLinkEvent>).detail;
    if (detail && typeof detail === 'object' && 'type' in detail) {
      dispatchSafe(detail);
    }
  };
  window.addEventListener('heimdal:deeplink', customListener);

  // Process initial URL query params (e.g. launched from home-screen widget or shortcut)
  const initial = parseDeepLinkUrl(window.location.href);
  if (initial) {
    window.setTimeout(() => {
      dispatchSafe(initial);
    }, 0);
    // Clean transient action params while preserving pathname/hash
    const cleanedUrl = new URL(window.location.href);
    cleanedUrl.searchParams.delete('action');
    cleanedUrl.searchParams.delete('route');
    cleanedUrl.searchParams.delete('taskId');
    if (initial.type === 'pair') {
      cleanedUrl.searchParams.delete('code');
    }
    cleanedUrl.searchParams.delete('actionId');
    cleanedUrl.searchParams.delete('prompt');
    cleanedUrl.searchParams.delete('tool');
    cleanedUrl.searchParams.delete('title');
    cleanedUrl.searchParams.delete('text');
    cleanedUrl.searchParams.delete('url');
    const nextHref = `${cleanedUrl.pathname}${cleanedUrl.search}${cleanedUrl.hash}`;
    if (nextHref !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(null, '', nextHref);
    }
  }

  return () => {
    window.removeEventListener('heimdal:deeplink', customListener);
    if (window.__heimdalDispatchDeepLink === dispatchSafe) {
      delete window.__heimdalDispatchDeepLink;
    }
  };
}
