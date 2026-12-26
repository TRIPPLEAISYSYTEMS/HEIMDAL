import { describe, expect, it } from 'vitest';
import {
  classifyPilotAction,
  computeFieldDiff,
  shouldRequireApproval,
} from '../../server/pilot/riskEngine.ts';
import { PilotHub } from '../../server/pilot/pilotHub.ts';
import { parseDeepLinkUrl } from '../lib/androidBridge';
import { resolveCanonicalRouteInput } from '../lib/pilot/platformRiskClient';
import {
  inferCommandDomain,
  parsePilotCommand,
  parseUnifiedCommand,
} from '../lib/pilot/commandDispatch';

describe('Heimdal Pilot Risk Engine', () => {
  it('classifies safe, confirm, and blocked desktop actions accurately', () => {
    expect(classifyPilotAction('desktop', 'open_app', { app: 'VS Code' }).riskLevel).toBe('safe');
    expect(classifyPilotAction('desktop', 'read_screen', {}).riskLevel).toBe('safe');
    expect(classifyPilotAction('desktop', 'send_email', { to: 'a@b.com' }).riskLevel).toBe('confirm');
    expect(classifyPilotAction('desktop', 'delete_file', { path: 'x.txt' }).riskLevel).toBe('confirm');
    expect(
      classifyPilotAction('desktop', 'run_shell', { command: 'rm -rf /tmp/test' }).riskLevel
    ).toBe('confirm');
    expect(classifyPilotAction('desktop', 'format_disk', {}).riskLevel).toBe('blocked');
    expect(classifyPilotAction('desktop', 'disable_security', {}).riskLevel).toBe('blocked');
  });

  it('classifies in-platform mutations including finance thresholds and deletions', () => {
    expect(classifyPilotAction('platform', 'update_workspace_preferences', { theme: 'light' }).riskLevel).toBe('safe');
    expect(
      classifyPilotAction('platform', 'update_workspace_preferences', { pilotSafetyPolicy: 'read_only' })
        .riskLevel
    ).toBe('confirm');
    expect(
      classifyPilotAction('platform', 'manage_finance_transaction', {
        action: 'log',
        amountKes: 4500,
      }).riskLevel
    ).toBe('safe');
    expect(
      classifyPilotAction('platform', 'manage_finance_transaction', {
        action: 'log',
        amountKes: 75000,
      }).riskLevel
    ).toBe('confirm');
    expect(
      classifyPilotAction('platform', 'manage_finance_transaction', {
        action: 'delete',
        transactionId: 'tx_1',
      }).riskLevel
    ).toBe('confirm');
    expect(
      classifyPilotAction('platform', 'manage_automation_workflow', { action: 'toggle' }).riskLevel
    ).toBe('safe');
    expect(
      classifyPilotAction('platform', 'manage_automation_workflow', { action: 'trigger' }).riskLevel
    ).toBe('confirm');
    expect(classifyPilotAction('platform', 'delete_workspace_record', { recordType: 'client_project' }).riskLevel).toBe('confirm');
  });

  it('honors safety policy modes and session approvals', () => {
    const empty = new Set<string>();
    const withOpen = new Set<string>(['open_app']);
    expect(shouldRequireApproval('safe', 'confirm_risky', empty, 'open_app')).toBe(false);
    expect(shouldRequireApproval('confirm', 'confirm_risky', empty, 'send_email')).toBe(true);
    expect(shouldRequireApproval('safe', 'confirm_all', empty, 'open_app')).toBe(true);
    expect(shouldRequireApproval('safe', 'confirm_all', withOpen, 'open_app')).toBe(false);
    expect(shouldRequireApproval('safe', 'read_only', withOpen, 'open_app')).toBe(true);
    expect(shouldRequireApproval('blocked', 'confirm_risky', new Set(['format_disk']), 'format_disk')).toBe(true);
  });

  it('computes clean Before -> After diffs', () => {
    const diffs = computeFieldDiff(
      { theme: 'dark', focusLockActive: true, amountKes: 1000 },
      { theme: 'light', focusLockActive: false, amountKes: 1000 }
    );
    expect(diffs).toEqual([
      { field: 'theme', before: 'dark', after: 'light' },
      { field: 'focusLockActive', before: 'Enabled', after: 'Disabled' },
    ]);
  });
});

describe('PilotHub Pairing, Approvals & Cross-Device Queue', () => {
  it('issues one-time QR pairing codes, verifies device tokens, and revokes cleanly', async () => {
    const hub = new PilotHub();
    const session = await hub.createPairingSession('user_1');
    expect(session.code).toMatch(/^HEIM-/);
    expect(session.qrUri).toContain('heimdal://pair?code=');
    expect(session.qrSvgDataUrl).toMatch(/^data:image\/png;base64,/);

    const claimed = hub.claimPairingCode({ code: session.code, name: 'Workstation', platform: 'windows' });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;

    const replay = hub.claimPairingCode({ code: session.code, name: 'Attacker' });
    expect(replay.ok).toBe(false);

    const verified = hub.verifyDeviceToken(claimed.deviceToken);
    expect(verified?.userId).toBe('user_1');
    expect(verified?.deviceId).toBe(claimed.device.deviceId);

    expect(hub.revokeDevice('user_1', claimed.device.deviceId)).toBe(true);
    expect(hub.verifyDeviceToken(claimed.deviceToken)).toBeNull();
  });

  it('enforces idempotent approval resolution and queues safe platform actions', () => {
    const hub = new PilotHub();
    const safeRes = hub.submitAction({
      actionId: 'act_safe_1',
      ownerUserId: 'user_2',
      source: 'windows',
      domain: 'platform',
      toolName: 'update_workspace_preferences',
      summary: 'Switch to light mode',
      before: { theme: 'dark' },
      after: { theme: 'light' },
    });
    expect(safeRes.record.status).toBe('auto_executed');
    expect(hub.getSyncSnapshot('user_2').queuedPlatformActions).toHaveLength(1);

    const dup = hub.submitAction({
      actionId: 'act_safe_1',
      ownerUserId: 'user_2',
      source: 'windows',
      domain: 'platform',
      toolName: 'update_workspace_preferences',
      summary: 'Switch to light mode',
    });
    expect(dup.duplicate).toBe(true);

    const risky = hub.submitAction({
      actionId: 'act_risky_1',
      ownerUserId: 'user_2',
      source: 'voice',
      domain: 'platform',
      toolName: 'delete_workspace_record',
      summary: 'Delete Acme project',
      args: { recordType: 'client_project', matchTitle: 'Acme' },
    });
    expect(risky.record.status).toBe('pending_approval');

    const resolved1 = hub.resolveApproval('user_2', 'act_risky_1', 'approve_once', 'user_2');
    expect(resolved1.ok && !resolved1.alreadyResolved && resolved1.record.status === 'approved').toBe(true);

    const resolved2 = hub.resolveApproval('user_2', 'act_risky_1', 'deny', 'user_2');
    expect(resolved2.ok && resolved2.alreadyResolved && resolved2.record.status === 'approved').toBe(true);

    hub.submitAction({
      actionId: 'act_stop_1',
      ownerUserId: 'user_2',
      source: 'web',
      domain: 'desktop',
      toolName: 'shutdown_pc',
      summary: 'Shut down PC',
    });
    const stopRes = hub.stopAllSessions('user_2');
    expect(stopRes.cancelledApprovals).toBe(1);
    expect(hub.getPendingApprovals('user_2')).toHaveLength(0);
  });
});

describe('Android Deep Links & Canonical Route Resolver', () => {
  it('parses heimdal://pair and heimdal://pilot-approve deep links', () => {
    expect(parseDeepLinkUrl('heimdal://pair?code=HEIM-AB12CD')).toEqual({
      type: 'pair',
      pairingCode: 'HEIM-AB12CD',
    });
    expect(parseDeepLinkUrl('heimdal://pilot-approve?actionId=act_99')).toEqual({
      type: 'pilot-approve',
      actionId: 'act_99',
    });
  });

  it('resolves natural aliases and all V2 canonical routes including pilot', () => {
    expect(resolveCanonicalRouteInput('pilot')).toBe('pilot');
    expect(resolveCanonicalRouteInput('devices')).toBe('pilot');
    expect(resolveCanonicalRouteInput('finance')).toBe('finance');
    expect(resolveCanonicalRouteInput('budget')).toBe('finance');
    expect(resolveCanonicalRouteInput('settings')).toBe('settings');
    expect(resolveCanonicalRouteInput('unknown-xyz')).toBeNull();
  });

  it('routes Android APK PC commands accurately and propagates PC resultMessage', () => {
    expect(
      parsePilotCommand('Open https://github.com', 'desktop', {
        source: 'android',
        windowsDeviceId: 'dev_pc_1',
      })
    ).toMatchObject({
      domain: 'desktop',
      source: 'android',
      deviceId: 'dev_pc_1',
      toolName: 'open_url_safe',
      args: { url: 'https://github.com/', prompt: 'Open https://github.com' },
    });

    expect(
      parsePilotCommand('Open javascript:alert(1)', 'desktop', { source: 'android' }).toolName
    ).toBe('open_app');

    expect(
      parsePilotCommand('Check battery level', 'desktop', { source: 'android' }).toolName
    ).toBe('get_battery_status');
    expect(parsePilotCommand('PC status', 'desktop', { source: 'android' }).toolName).toBe(
      'get_system_info'
    );
    expect(parsePilotCommand('Lock PC', 'desktop', { source: 'android' }).toolName).toBe('lock_pc');
    expect(
      parsePilotCommand('Run powershell dir', 'desktop', { source: 'android' }).toolName
    ).toBe('run_powershell');

    const hub = new PilotHub();
    const emitted: { event: string; payload: unknown }[] = [];
    hub.subscribe((owner, evt) => {
      if (owner === 'user_phone') emitted.push(evt);
    });

    const sent = hub.submitAction({
      actionId: 'act_phone_pc_1',
      ownerUserId: 'user_phone',
      deviceId: 'dev_pc_1',
      source: 'android',
      domain: 'desktop',
      toolName: 'get_battery_status',
      summary: 'Check Windows PC battery',
    });
    expect(sent.record.status).toBe('auto_executed');
    expect(emitted.some((e) => e.event === 'pilot:command')).toBe(true);

    const updated = hub.markActionStatus(
      'user_phone',
      'act_phone_pc_1',
      'executed',
      undefined,
      'Battery 82% (AC plugged in).'
    );
    expect(updated?.resultMessage).toBe('Battery 82% (AC plugged in).');
    expect(updated?.status).toBe('executed');
    expect(emitted.some((e) => e.event === 'pilot:step')).toBe(true);

    const riskyFromPhone = hub.submitAction({
      actionId: 'act_phone_lock_1',
      ownerUserId: 'user_phone',
      deviceId: 'dev_pc_1',
      source: 'android',
      domain: 'desktop',
      toolName: 'lock_pc',
      summary: 'Lock Windows PC',
    });
    expect(riskyFromPhone.record.status).toBe('pending_approval');
  });

  it('auto-routes unified commands seamlessly between Heimdal Workspace and Windows PC', () => {
    expect(inferCommandDomain('Switch to light mode')).toBe('platform');
    expect(inferCommandDomain('Pause focus')).toBe('platform');
    expect(inferCommandDomain('Open finance')).toBe('platform');
    expect(inferCommandDomain('Log 3200 KES hosting')).toBe('platform');

    expect(inferCommandDomain('Open VS Code')).toBe('desktop');
    expect(inferCommandDomain('Check battery level')).toBe('desktop');
    expect(inferCommandDomain('PC status')).toBe('desktop');
    expect(inferCommandDomain('Read screen')).toBe('desktop');
    expect(inferCommandDomain('Lock PC')).toBe('desktop');
    expect(inferCommandDomain('Open https://github.com')).toBe('desktop');

    expect(parseUnifiedCommand('Open VS Code', { source: 'windows', windowsDeviceId: 'pc_1' })).toMatchObject({
      domain: 'desktop',
      toolName: 'open_app',
      deviceId: 'pc_1',
      source: 'windows',
    });
    expect(parseUnifiedCommand('Pause focus', { source: 'android' })).toMatchObject({
      domain: 'platform',
      toolName: 'update_workspace_preferences',
      source: 'android',
    });
  });
});
