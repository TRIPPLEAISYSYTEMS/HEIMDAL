import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  HEIMDAL_APK_VERSION,
  buildWidgetSnapshot,
  isHeimdalAndroidApp,
  parseDeepLinkUrl,
  syncWidgetSnapshotToAndroid,
} from '../lib/androidBridge';
import type { WorkspaceState } from '../types/neuralTrack';

function makeMockState(overrides: Partial<WorkspaceState> = {}): WorkspaceState {
  return {
    activeRoute: 'command-center',
    focusLockActive: true,
    gymRunStreakDays: 7,
    academicsStreakDays: 4,
    priorityTasks: [
      { id: 't-1', title: 'Completed task', tag: 'DEEP WORK', duration: '30m', completed: true },
      { id: 't-2', title: 'Ship Android APK v1', tag: 'DEEP WORK', duration: '1h', completed: false },
      { id: 't-3', title: 'Test home widget sync', tag: 'SCHOOL', duration: '20m', completed: false },
    ],
    settings: {
      lockedProjectTitle: 'HEIMDAL Launch',
      primaryFocusCategory: 'Business',
    },
    ...overrides,
  } as WorkspaceState;
}

describe('androidBridge', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds widget snapshot with pending tasks prioritized first and trophy sum', () => {
    const snapshot = buildWidgetSnapshot(makeMockState(), [
      { id: 'p1', points: 120, source: 'task', label: 'A', timestamp: '2026-01-01T00:00:00Z' },
      { id: 'p2', points: 80, source: 'streak', label: 'B', timestamp: '2026-01-02T00:00:00Z' },
    ] as never);

    expect(snapshot.appVersion).toBe(HEIMDAL_APK_VERSION);
    expect(snapshot.primaryFocusTitle).toBe('HEIMDAL Launch');
    expect(snapshot.primaryFocusCategory).toBe('Business');
    expect(snapshot.focusLockActive).toBe(true);
    expect(snapshot.pendingTaskCount).toBe(2);
    expect(snapshot.completedTaskCount).toBe(1);
    expect(snapshot.totalTaskCount).toBe(3);
    expect(snapshot.streakDays).toBe(7);
    expect(snapshot.trophyPoints).toBe(200);
    expect(snapshot.topTasks[0].id).toBe('t-2');
    expect(snapshot.topTasks[1].id).toBe('t-3');
    expect(snapshot.topTasks[2].id).toBe('t-1');
  });

  it('returns false safely when running outside Android WebView', () => {
    expect(isHeimdalAndroidApp()).toBe(false);
    expect(syncWidgetSnapshotToAndroid(makeMockState())).toBe(false);
  });

  it('syncs serialized snapshot when HeimdalNative bridge is injected', () => {
    const syncWidgetData = vi.fn();
    vi.stubGlobal('window', { HeimdalNative: { syncWidgetData } });

    expect(isHeimdalAndroidApp()).toBe(true);
    const ok = syncWidgetSnapshotToAndroid(makeMockState());
    expect(ok).toBe(true);
    expect(syncWidgetData).toHaveBeenCalledTimes(1);

    const parsed = JSON.parse(syncWidgetData.mock.calls[0][0]);
    expect(parsed.primaryFocusTitle).toBe('HEIMDAL Launch');
    expect(parsed.pendingTaskCount).toBe(2);
  });

  it('parses custom heimdal:// deep links and https query actions', () => {
    expect(parseDeepLinkUrl('heimdal://capture?title=Idea&url=https://example.com')).toEqual({
      type: 'capture',
      sharedTitle: 'Idea',
      sharedText: undefined,
      sharedUrl: 'https://example.com',
    });
    expect(parseDeepLinkUrl('heimdal://focus')).toEqual({ type: 'toggle-focus' });
    expect(parseDeepLinkUrl('heimdal://toggle-task?id=t-2')).toEqual({
      type: 'toggle-task',
      taskId: 't-2',
    });
    expect(parseDeepLinkUrl('heimdal://ai')).toEqual({ type: 'navigate', route: 'intelligence' });
    expect(parseDeepLinkUrl('heimdal://tasks')).toEqual({ type: 'navigate', route: 'productivity' });
    expect(
      parseDeepLinkUrl('https://trippleaisysytems.github.io/HEIMDAL/?route=finance')
    ).toEqual({ type: 'navigate', route: 'finance' });
    expect(
      parseDeepLinkUrl('https://trippleaisysytems.github.io/HEIMDAL/?action=toggle-task&taskId=t-3')
    ).toEqual({ type: 'toggle-task', taskId: 't-3' });
    expect(
      parseDeepLinkUrl('heimdal://pc-command?prompt=Check%20PC%20battery&tool=get_battery_status')
    ).toEqual({
      type: 'pc-command',
      commandPrompt: 'Check PC battery',
      toolName: 'get_battery_status',
    });
    expect(parseDeepLinkUrl('heimdal://pc?prompt=Open%20VS%20Code')).toEqual({
      type: 'pc-command',
      commandPrompt: 'Open VS Code',
      toolName: undefined,
    });
    expect(
      parseDeepLinkUrl('https://trippleaisysytems.github.io/HEIMDAL/?action=pc-command&prompt=Lock%20PC')
    ).toEqual({
      type: 'pc-command',
      commandPrompt: 'Lock PC',
      toolName: undefined,
    });
    expect(parseDeepLinkUrl('heimdal://orb')).toEqual({ type: 'orb' });
    expect(parseDeepLinkUrl('heimdal://orb-listen')).toEqual({ type: 'orb-listen' });
    expect(parseDeepLinkUrl('heimdal://listen')).toEqual({ type: 'orb-listen' });
    expect(
      parseDeepLinkUrl('https://trippleaisysytems.github.io/HEIMDAL/?action=orb-listen')
    ).toEqual({ type: 'orb-listen' });
    expect(parseDeepLinkUrl('heimdal://pair?code=HEIM-ABC234')).toEqual({
      type: 'pair',
      pairingCode: 'HEIM-ABC234',
    });
  });

  it('generates client-side pairing QR data URLs and deep links', async () => {
    const {
      buildLocalPairingSession,
      buildPairingDeepLink,
      buildPairingWebUrl,
      generateClientPairingCode,
    } = await import('../lib/pilot/pairingQr');

    const code = generateClientPairingCode();
    expect(code).toMatch(/^HEIM-[A-HJ-NP-Z2-9]{6}$/);
    expect(buildPairingDeepLink('heim-abc234')).toBe('heimdal://pair?code=HEIM-ABC234');
    expect(buildPairingWebUrl('heim-abc234')).toBe(
      'https://trippleaisysytems.github.io/HEIMDAL/?action=pair&code=HEIM-ABC234'
    );

    const session = await buildLocalPairingSession('HEIM-TEST99');
    expect(session.code).toBe('HEIM-TEST99');
    expect(session.isLocalFallback).toBe(true);
    expect(session.qrUri).toBe('heimdal://pair?code=HEIM-TEST99');
    expect(session.qrSvgDataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('routes interactive OAuth redirects to heimdal://auth-callback inside Android WebView only', async () => {
    const { ANDROID_OAUTH_REDIRECT_URL, getOAuthRedirectUrl, isHeimdalAndroidWebView } =
      await import('../lib/supabase');

    vi.stubGlobal('window', {
      location: { origin: 'https://trippleaisysytems.github.io' },
    });
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 Chrome/130' });
    expect(isHeimdalAndroidWebView()).toBe(false);
    expect(getOAuthRedirectUrl()).toBe('https://trippleaisysytems.github.io/');

    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 AppleWebKit/537.36 HeimdalAndroid/1.0.0',
    });
    expect(isHeimdalAndroidWebView()).toBe(true);
    expect(getOAuthRedirectUrl()).toBe(ANDROID_OAUTH_REDIRECT_URL);
  });
});

