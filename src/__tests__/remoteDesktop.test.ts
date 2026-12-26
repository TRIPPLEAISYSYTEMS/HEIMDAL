import { describe, expect, it } from 'vitest';
import {
  isValidRemoteFrameDataUrl,
  RemoteInputEventSchema,
} from '../../server/pilot/remoteDesktop.ts';
import { PilotHub } from '../../server/pilot/pilotHub.ts';
import { parseDeepLinkUrl } from '../lib/androidBridge';

describe('Remote Desktop relay validation & hub lifecycle', () => {
  it('validates normalized remote input events and blocks invalid keys/coords', () => {
    expect(RemoteInputEventSchema.safeParse({ kind: 'click', x: 0.42, y: 0.71 }).success).toBe(true);
    expect(RemoteInputEventSchema.safeParse({ kind: 'swipe', x: 0.2, y: 0.8, x2: 0.2, y2: 0.2 }).success).toBe(true);
    expect(RemoteInputEventSchema.safeParse({ kind: 'nav', action: 'back' }).success).toBe(true);
    expect(RemoteInputEventSchema.safeParse({ kind: 'key', key: 'ctrl+c' }).success).toBe(true);
    expect(RemoteInputEventSchema.safeParse({ kind: 'text', text: 'hello world' }).success).toBe(true);

    // Reject out-of-range coordinates
    expect(RemoteInputEventSchema.safeParse({ kind: 'click', x: 1.4, y: 0.2 }).success).toBe(false);
    // Reject non-allowlisted key
    expect(RemoteInputEventSchema.safeParse({ kind: 'key', key: 'rm -rf /' }).success).toBe(false);
    // Reject oversized text payload
    expect(RemoteInputEventSchema.safeParse({ kind: 'text', text: 'a'.repeat(400) }).success).toBe(false);
  });

  it('accepts safe image data URLs and rejects invalid or oversized frames', () => {
    expect(isValidRemoteFrameDataUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isValidRemoteFrameDataUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(
      isValidRemoteFrameDataUrl(`data:image/jpeg;base64,${'A'.repeat(600_000)}`)
    ).toBe(false);
  });

  it('manages paired Remote Desktop sessions and stops immediately on revoke/stop', async () => {
    const hub = new PilotHub();
    const pairing = await hub.createPairingSession('user_1');
    const claimed = hub.claimPairingCode({
      code: pairing.code,
      name: 'Workstation PC',
      platform: 'windows',
      capabilities: { remoteScreen: true, remoteControl: true },
    });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;

    // Cross-user start must fail
    const crossUser = hub.startRemoteSession({
      ownerUserId: 'user_2',
      hostDeviceId: claimed.device.deviceId,
    });
    expect(crossUser.ok).toBe(false);

    // Owner start succeeds
    const started = hub.startRemoteSession({
      ownerUserId: 'user_1',
      hostDeviceId: claimed.device.deviceId,
      viewerPlatform: 'android',
      quality: 'balanced',
      mode: 'control',
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.session.direction).toBe('pc_to_phone');
    expect(started.session.canControl).toBe(true);

    // Frame update transitions state to active
    const updated = hub.updateRemoteSession('user_1', started.session.sessionId, {
      touchLastFrame: true,
      width: 1280,
      height: 720,
      fps: 7,
    });
    expect(updated?.state).toBe('active');
    expect(hub.getRemoteSessions('user_1')).toHaveLength(1);

    // Emergency stop clears all active remote sessions
    hub.stopAllSessions('user_1');
    expect(hub.getRemoteSessions('user_1')).toHaveLength(0);

    // Audit records include start and stop
    const tools = hub.getAuditLog('user_1').map((a) => a.toolName);
    expect(tools).toContain('remote_session_start');
    expect(tools).toContain('remote_session_stop');
  });

  it('parses heimdal://remote deep links', () => {
    expect(parseDeepLinkUrl('heimdal://remote')).toEqual({ type: 'navigate', route: 'remote' });
    expect(parseDeepLinkUrl('heimdal://mirror')).toEqual({ type: 'navigate', route: 'remote' });
    expect(parseDeepLinkUrl('heimdal://remote-desktop')).toEqual({ type: 'navigate', route: 'remote' });
  });
});
