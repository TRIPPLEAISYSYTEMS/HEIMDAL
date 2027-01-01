import crypto from 'crypto';
import QRCode from 'qrcode';
import {
  classifyPilotAction,
  computeFieldDiff,
  DEFAULT_CAPABILITIES,
  DEFAULT_VOICE_SETTINGS,
  shouldRequireApproval,
  type DeviceCapabilities,
  type DevicePlatform,
  type DiffField,
  type PairedDevicePublic,
  type PairingSessionPublic,
  type PilotActionRecord,
  type PilotDomain,
  type SafetyPolicy,
  type VoiceSettings,
} from './riskEngine.ts';
import {
  inferRemoteDirection,
  REMOTE_IDLE_TIMEOUT_MS,
  type RemoteControlMode,
  type RemoteQualityPreset,
  type RemoteSessionPublic,
  type RemoteSessionState,
} from './remoteDesktop.ts';
import type { AuthenticatedUser } from '../ai/authMiddleware.ts';

const PAIRING_TTL_MS = 5 * 60 * 1000;
const APPROVAL_TTL_MS = 60 * 1000;
const MAX_AUDIT_PER_USER = 250;

interface StoredDevice extends PairedDevicePublic {
  tokenHash: string;
}

interface StoredPairingSession {
  code: string;
  ownerUserId: string;
  expiresAtMs: number;
  qrUri: string;
  qrSvgDataUrl: string;
  claimedByDeviceId?: string;
}

interface PendingApprovalEntry {
  record: PilotActionRecord;
  timer: ReturnType<typeof setTimeout>;
}

export interface PilotBroadcastEvent {
  event: string;
  payload: unknown;
  targetDeviceId?: string;
}

export type PilotEventListener = (ownerUserId: string, evt: PilotBroadcastEvent) => void;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function generatePairingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = 'HEIM-';
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function generateDeviceToken(): string {
  return `hdp_${crypto.randomBytes(32).toString('base64url')}`;
}

export class PilotHub {
  private readonly pairingByCode = new Map<string, StoredPairingSession>();
  private readonly devicesById = new Map<string, StoredDevice>();
  private readonly deviceIdByTokenHash = new Map<string, string>();
  private readonly activeConnectionsByDevice = new Map<string, number>();
  private readonly sessionApprovedTools = new Map<string, Set<string>>(); // key: `${userId}:${sessionId}`
  private readonly pendingApprovals = new Map<string, PendingApprovalEntry>();
  private readonly auditByUser = new Map<string, PilotActionRecord[]>();
  private readonly queuedPlatformActionsByUser = new Map<string, PilotActionRecord[]>();
  private readonly remoteSessionsById = new Map<string, RemoteSessionPublic>();
  private readonly listeners = new Set<PilotEventListener>();

  subscribe(listener: PilotEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(ownerUserId: string, event: string, payload: unknown, targetDeviceId?: string) {
    const evt: PilotBroadcastEvent = { event, payload, targetDeviceId };
    for (const listener of this.listeners) {
      try {
        listener(ownerUserId, evt);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private toPublicDevice(dev: StoredDevice): PairedDevicePublic {
    const { tokenHash: _ignored, ...pub } = dev;
    return pub;
  }

  private appendAudit(record: PilotActionRecord): void {
    const existing = this.auditByUser.get(record.ownerUserId) ?? [];
    const idx = existing.findIndex((item) => item.actionId === record.actionId);
    if (idx >= 0) {
      existing[idx] = { ...record };
    } else {
      existing.unshift({ ...record });
      if (existing.length > MAX_AUDIT_PER_USER) {
        existing.length = MAX_AUDIT_PER_USER;
      }
    }
    this.auditByUser.set(record.ownerUserId, existing);
  }

  private enqueuePlatformAction(record: PilotActionRecord): void {
    const q = this.queuedPlatformActionsByUser.get(record.ownerUserId) ?? [];
    if (q.some((item) => item.actionId === record.actionId)) return;
    q.push({ ...record });
    if (q.length > 50) q.shift();
    this.queuedPlatformActionsByUser.set(record.ownerUserId, q);
  }

  private removeQueuedPlatformAction(ownerUserId: string, actionId: string): void {
    const q = this.queuedPlatformActionsByUser.get(ownerUserId);
    if (!q) return;
    const filtered = q.filter((item) => item.actionId !== actionId);
    this.queuedPlatformActionsByUser.set(ownerUserId, filtered);
  }

  private cleanupExpiredPairings(): void {
    const now = Date.now();
    for (const [code, session] of this.pairingByCode) {
      if (session.expiresAtMs <= now) {
        this.pairingByCode.delete(code);
      }
    }
  }

  async createPairingSession(ownerUserId: string): Promise<PairingSessionPublic> {
    this.cleanupExpiredPairings();
    let code = generatePairingCode();
    while (this.pairingByCode.has(code)) {
      code = generatePairingCode();
    }
    const expiresAtMs = Date.now() + PAIRING_TTL_MS;
    const qrUri = `heimdal://pair?code=${encodeURIComponent(code)}`;
    const qrSvgDataUrl = await QRCode.toDataURL(qrUri, {
      width: 240,
      margin: 2,
      color: {
        dark: '#041621',
        light: '#E6F8FC',
      },
    });
    const stored: StoredPairingSession = {
      code,
      ownerUserId,
      expiresAtMs,
      qrUri,
      qrSvgDataUrl,
    };
    this.pairingByCode.set(code, stored);
    return {
      code,
      qrUri,
      qrSvgDataUrl,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  claimPairingCode(input: {
    code: string;
    name?: string;
    platform?: DevicePlatform;
    capabilities?: Partial<DeviceCapabilities>;
    appVersion?: string;
  }):
    | { ok: true; device: PairedDevicePublic; deviceToken: string }
    | { ok: false; status: number; error: string } {
    this.cleanupExpiredPairings();
    const cleanCode = input.code.trim().toUpperCase();
    const session = this.pairingByCode.get(cleanCode);
    if (!session) {
      return { ok: false, status: 404, error: 'Pairing code not found or expired.' };
    }
    if (session.claimedByDeviceId) {
      return { ok: false, status: 409, error: 'Pairing code has already been used.' };
    }
    if (session.expiresAtMs <= Date.now()) {
      this.pairingByCode.delete(cleanCode);
      return { ok: false, status: 410, error: 'Pairing code has expired. Generate a new code.' };
    }

    const deviceId = `dev_${crypto.randomBytes(8).toString('hex')}`;
    const deviceToken = generateDeviceToken();
    const tokenHash = sha256Hex(deviceToken);
    const nowIso = new Date().toISOString();

    const platform: DevicePlatform =
      input.platform && ['windows', 'android', 'macos', 'linux'].includes(input.platform)
        ? input.platform
        : 'windows';

    const device: StoredDevice = {
      deviceId,
      ownerUserId: session.ownerUserId,
      name: (input.name?.trim() || `${platform === 'windows' ? 'Windows PC' : 'Heimdal Device'}`).slice(
        0,
        64
      ),
      platform,
      tokenHash,
      capabilities: {
        ...DEFAULT_CAPABILITIES,
        ...(input.capabilities ?? {}),
      },
      online: false,
      lastSeenAt: nowIso,
      pairedAt: nowIso,
      safetyPolicy: 'confirm_risky',
      voiceSettings: { ...DEFAULT_VOICE_SETTINGS },
      appVersion: (input.appVersion?.trim() || '1.0.0').slice(0, 32),
    };

    session.claimedByDeviceId = deviceId;
    this.pairingByCode.delete(cleanCode);
    this.devicesById.set(deviceId, device);
    this.deviceIdByTokenHash.set(tokenHash, deviceId);

    const pub = this.toPublicDevice(device);
    this.emit(session.ownerUserId, 'device:paired', { device: pub });
    return { ok: true, device: pub, deviceToken };
  }

  verifyDeviceToken(rawToken: string): (AuthenticatedUser & { deviceId: string }) | null {
    const clean = rawToken.trim();
    if (!clean.startsWith('hdp_')) return null;
    const tokenHash = sha256Hex(clean);
    const deviceId = this.deviceIdByTokenHash.get(tokenHash);
    if (!deviceId) return null;
    const device = this.devicesById.get(deviceId);
    if (!device) return null;
    return {
      userId: device.ownerUserId,
      email: `device+${device.deviceId}@heimdal.local`,
      isAnonymous: false,
      authMethod: 'device_token',
      deviceId: device.deviceId,
    };
  }

  setDevicePresence(deviceId: string, connected: boolean): PairedDevicePublic | null {
    const device = this.devicesById.get(deviceId);
    if (!device) return null;
    const currentCount = this.activeConnectionsByDevice.get(deviceId) ?? 0;
    const nextCount = Math.max(0, currentCount + (connected ? 1 : -1));
    this.activeConnectionsByDevice.set(deviceId, nextCount);
    device.online = nextCount > 0;
    device.lastSeenAt = new Date().toISOString();
    const pub = this.toPublicDevice(device);
    this.emit(device.ownerUserId, 'device:presence', {
      deviceId,
      online: pub.online,
      lastSeenAt: pub.lastSeenAt,
      device: pub,
    });
    return pub;
  }

  listDevices(ownerUserId: string): PairedDevicePublic[] {
    const out: PairedDevicePublic[] = [];
    for (const dev of this.devicesById.values()) {
      if (dev.ownerUserId === ownerUserId) {
        out.push(this.toPublicDevice(dev));
      }
    }
    return out.sort((a, b) => Number(b.online) - Number(a.online) || b.lastSeenAt.localeCompare(a.lastSeenAt));
  }

  getDevice(ownerUserId: string, deviceId: string): PairedDevicePublic | null {
    const dev = this.devicesById.get(deviceId);
    if (!dev || dev.ownerUserId !== ownerUserId) return null;
    return this.toPublicDevice(dev);
  }

  updateDevice(
    ownerUserId: string,
    deviceId: string,
    patch: {
      name?: string;
      safetyPolicy?: SafetyPolicy;
      voiceSettings?: Partial<VoiceSettings>;
      capabilities?: Partial<DeviceCapabilities>;
    }
  ): PairedDevicePublic | null {
    const dev = this.devicesById.get(deviceId);
    if (!dev || dev.ownerUserId !== ownerUserId) return null;
    if (typeof patch.name === 'string' && patch.name.trim()) {
      dev.name = patch.name.trim().slice(0, 64);
    }
    if (
      patch.safetyPolicy &&
      ['confirm_risky', 'confirm_all', 'read_only'].includes(patch.safetyPolicy)
    ) {
      dev.safetyPolicy = patch.safetyPolicy;
    }
    if (patch.voiceSettings) {
      dev.voiceSettings = {
        ...dev.voiceSettings,
        ...patch.voiceSettings,
        wakePhrase: 'Hey Heimdal',
      };
    }
    if (patch.capabilities) {
      dev.capabilities = {
        ...dev.capabilities,
        ...patch.capabilities,
      };
    }
    dev.lastSeenAt = new Date().toISOString();
    const pub = this.toPublicDevice(dev);
    this.emit(ownerUserId, 'device:updated', { device: pub });
    return pub;
  }

  revokeDevice(ownerUserId: string, deviceId: string): boolean {
    const dev = this.devicesById.get(deviceId);
    if (!dev || dev.ownerUserId !== ownerUserId) return false;
    this.deviceIdByTokenHash.delete(dev.tokenHash);
    this.devicesById.delete(deviceId);
    this.activeConnectionsByDevice.delete(deviceId);
    this.stopRemoteSessionsForDevice(ownerUserId, deviceId, 'device_revoked');
    this.emit(ownerUserId, 'device:revoked', { deviceId }, deviceId);
    return true;
  }

  private getEffectivePolicy(ownerUserId: string, deviceId?: string): SafetyPolicy {
    if (deviceId) {
      const dev = this.devicesById.get(deviceId);
      if (dev && dev.ownerUserId === ownerUserId) {
        return dev.safetyPolicy;
      }
    }
    const firstWindows = this.listDevices(ownerUserId).find((d) => d.platform === 'windows');
    return firstWindows?.safetyPolicy ?? 'confirm_risky';
  }

  submitAction(input: {
    actionId?: string;
    sessionId?: string;
    ownerUserId: string;
    deviceId?: string;
    source: PilotActionRecord['source'];
    domain: PilotDomain;
    toolName: string;
    summary: string;
    args?: Record<string, unknown>;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    diffPreview?: DiffField[];
    screenshotThumbRef?: string;
    reversible?: boolean;
  }): { record: PilotActionRecord; duplicate: boolean } {
    const actionId =
      input.actionId?.trim() || `act_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const existingPending = this.pendingApprovals.get(actionId);
    if (existingPending && existingPending.record.ownerUserId === input.ownerUserId) {
      return { record: { ...existingPending.record }, duplicate: true };
    }
    const existingAudit = (this.auditByUser.get(input.ownerUserId) ?? []).find(
      (a) => a.actionId === actionId
    );
    if (existingAudit) {
      return { record: { ...existingAudit }, duplicate: true };
    }

    const sessionId = input.sessionId?.trim() || 'default';
    const args = input.args ?? {};
    const classification = classifyPilotAction(input.domain, input.toolName, args);
    const diffPreview =
      input.diffPreview ??
      (input.before && input.after ? computeFieldDiff(input.before, input.after) : undefined);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (classification.riskLevel === 'blocked') {
      const blockedRecord: PilotActionRecord = {
        actionId,
        sessionId,
        ownerUserId: input.ownerUserId,
        deviceId: input.deviceId,
        source: input.source,
        domain: input.domain,
        toolName: input.toolName,
        summary: input.summary,
        riskLevel: 'blocked',
        riskReason: classification.riskReason,
        args,
        diffPreview,
        screenshotThumbRef: input.screenshotThumbRef,
        status: 'denied',
        reversible: false,
        decidedBy: 'heimdal-guardrail',
        createdAt: nowIso,
        resolvedAt: nowIso,
        errorMessage: classification.riskReason,
      };
      this.appendAudit(blockedRecord);
      this.emit(input.ownerUserId, 'approval:resolved', { record: blockedRecord });
      return { record: blockedRecord, duplicate: false };
    }

    const policy = this.getEffectivePolicy(input.ownerUserId, input.deviceId);
    const sessionKey = `${input.ownerUserId}:${sessionId}`;
    const approvedSet = this.sessionApprovedTools.get(sessionKey) ?? new Set<string>();
    const needsApproval = shouldRequireApproval(
      classification.riskLevel,
      policy,
      approvedSet,
      input.toolName
    );

    if (needsApproval) {
      const expiresAtIso = new Date(nowMs + APPROVAL_TTL_MS).toISOString();
      const pendingRecord: PilotActionRecord = {
        actionId,
        sessionId,
        ownerUserId: input.ownerUserId,
        deviceId: input.deviceId,
        source: input.source,
        domain: input.domain,
        toolName: input.toolName,
        summary: input.summary,
        riskLevel: classification.riskLevel,
        riskReason:
          policy === 'read_only'
            ? 'Read-only safety policy requires approval for every action.'
            : classification.riskReason,
        args,
        diffPreview,
        screenshotThumbRef: input.screenshotThumbRef,
        status: 'pending_approval',
        reversible: input.reversible ?? input.domain === 'platform',
        createdAt: nowIso,
        expiresAt: expiresAtIso,
      };

      const timer = setTimeout(() => {
        this.expireApproval(actionId);
      }, APPROVAL_TTL_MS);
      if (typeof timer.unref === 'function') timer.unref();

      this.pendingApprovals.set(actionId, { record: pendingRecord, timer });
      this.appendAudit(pendingRecord);
      this.emit(input.ownerUserId, 'approval:requested', { record: pendingRecord });
      return { record: { ...pendingRecord }, duplicate: false };
    }

    const autoRecord: PilotActionRecord = {
      actionId,
      sessionId,
      ownerUserId: input.ownerUserId,
      deviceId: input.deviceId,
      source: input.source,
      domain: input.domain,
      toolName: input.toolName,
      summary: input.summary,
      riskLevel: classification.riskLevel,
      riskReason: classification.riskReason,
      args,
      diffPreview,
      screenshotThumbRef: input.screenshotThumbRef,
      status: 'auto_executed',
      reversible: input.reversible ?? input.domain === 'platform',
      decidedBy: 'policy-auto',
      createdAt: nowIso,
      resolvedAt: nowIso,
    };
    this.appendAudit(autoRecord);

    if (input.domain === 'desktop') {
      this.emit(
        input.ownerUserId,
        'pilot:command',
        { record: autoRecord },
        input.deviceId
      );
    } else {
      this.enqueuePlatformAction(autoRecord);
      this.emit(input.ownerUserId, 'platform:action_requested', { record: autoRecord });
    }
    return { record: { ...autoRecord }, duplicate: false };
  }

  private expireApproval(actionId: string): void {
    const entry = this.pendingApprovals.get(actionId);
    if (!entry) return;
    this.pendingApprovals.delete(actionId);
    const expired: PilotActionRecord = {
      ...entry.record,
      status: 'expired',
      decidedBy: 'timeout-auto-deny',
      resolvedAt: new Date().toISOString(),
      errorMessage: 'Approval timed out after 60s and was safely denied.',
    };
    this.appendAudit(expired);
    this.emit(expired.ownerUserId, 'approval:resolved', { record: expired });
  }

  resolveApproval(
    ownerUserId: string,
    actionId: string,
    decision: 'approve_once' | 'approve_session' | 'deny',
    decidedBy: string
  ):
    | { ok: true; record: PilotActionRecord; alreadyResolved: boolean }
    | { ok: false; status: number; error: string } {
    const pending = this.pendingApprovals.get(actionId);
    if (!pending) {
      const existing = (this.auditByUser.get(ownerUserId) ?? []).find(
        (item) => item.actionId === actionId
      );
      if (existing) {
        return { ok: true, record: { ...existing }, alreadyResolved: true };
      }
      return { ok: false, status: 404, error: 'Approval request not found.' };
    }
    if (pending.record.ownerUserId !== ownerUserId) {
      return { ok: false, status: 403, error: 'Not authorized to resolve this approval.' };
    }

    clearTimeout(pending.timer);
    this.pendingApprovals.delete(actionId);

    const nowIso = new Date().toISOString();
    if (decision === 'deny') {
      const denied: PilotActionRecord = {
        ...pending.record,
        status: 'denied',
        decidedBy,
        resolvedAt: nowIso,
      };
      this.appendAudit(denied);
      this.emit(ownerUserId, 'approval:resolved', { record: denied });
      return { ok: true, record: denied, alreadyResolved: false };
    }

    if (decision === 'approve_session') {
      const key = `${ownerUserId}:${pending.record.sessionId}`;
      const set = this.sessionApprovedTools.get(key) ?? new Set<string>();
      set.add(pending.record.toolName.trim().toLowerCase());
      this.sessionApprovedTools.set(key, set);
    }

    const approved: PilotActionRecord = {
      ...pending.record,
      status: 'approved',
      decidedBy,
      resolvedAt: nowIso,
    };
    this.appendAudit(approved);
    this.emit(ownerUserId, 'approval:resolved', { record: approved });

    if (approved.domain === 'desktop') {
      this.emit(ownerUserId, 'pilot:command', { record: approved }, approved.deviceId);
    } else {
      this.enqueuePlatformAction(approved);
      this.emit(ownerUserId, 'platform:action_requested', { record: approved });
    }

    return { ok: true, record: approved, alreadyResolved: false };
  }

  markActionStatus(
    ownerUserId: string,
    actionId: string,
    status: 'executed' | 'failed' | 'undone',
    errorMessage?: string,
    resultMessage?: string,
    screenshotThumbRef?: string
  ): PilotActionRecord | null {
    const list = this.auditByUser.get(ownerUserId) ?? [];
    const target = list.find((a) => a.actionId === actionId);
    if (!target) return null;
    target.status = status;
    target.resolvedAt = new Date().toISOString();
    if (errorMessage) target.errorMessage = errorMessage.slice(0, 800);
    if (resultMessage) target.resultMessage = resultMessage.slice(0, 2400);
    if (screenshotThumbRef) target.screenshotThumbRef = screenshotThumbRef;
    this.removeQueuedPlatformAction(ownerUserId, actionId);
    const eventName =
      status === 'undone'
        ? 'platform:action_undone'
        : target.domain === 'platform'
        ? 'platform:action_applied'
        : 'pilot:step';
    this.emit(ownerUserId, eventName, { record: { ...target } });
    return { ...target };
  }

  stopAllSessions(ownerUserId: string, sessionId?: string): { cancelledApprovals: number } {
    let cancelledApprovals = 0;
    for (const [actionId, entry] of this.pendingApprovals) {
      if (
        entry.record.ownerUserId === ownerUserId &&
        (!sessionId || entry.record.sessionId === sessionId)
      ) {
        clearTimeout(entry.timer);
        this.pendingApprovals.delete(actionId);
        const denied: PilotActionRecord = {
          ...entry.record,
          status: 'denied',
          decidedBy: 'emergency-stop',
          resolvedAt: new Date().toISOString(),
          errorMessage: 'Cancelled by Emergency Stop Pilot.',
        };
        this.appendAudit(denied);
        this.emit(ownerUserId, 'approval:resolved', { record: denied });
        cancelledApprovals += 1;
      }
    }
    this.stopAllRemoteSessions(ownerUserId, 'emergency_stop');
    this.emit(ownerUserId, 'pilot:stop', {
      sessionId: sessionId ?? null,
      stoppedAt: new Date().toISOString(),
    });
    return { cancelledApprovals };
  }

  startRemoteSession(input: {
    ownerUserId: string;
    hostDeviceId: string;
    viewerDeviceId?: string;
    viewerLabel?: string;
    viewerPlatform?: DevicePlatform | 'web';
    quality?: RemoteQualityPreset;
    mode?: RemoteControlMode;
  }):
    | { ok: true; session: RemoteSessionPublic }
    | { ok: false; status: number; error: string } {
    this.cleanupIdleRemoteSessions(input.ownerUserId);

    const isWebHost = input.hostDeviceId.startsWith('web:');
    const hostDev = isWebHost ? null : this.devicesById.get(input.hostDeviceId);
    if (!isWebHost && (!hostDev || hostDev.ownerUserId !== input.ownerUserId)) {
      return { ok: false, status: 404, error: 'Target paired host device not found.' };
    }

    // Stop any previous active session targeting this exact host
    this.stopRemoteSessionsForDevice(input.ownerUserId, input.hostDeviceId, 'replaced');

    const nowIso = new Date().toISOString();
    const sessionId = `rmt_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const hostPlatform: DevicePlatform | 'web' = hostDev ? hostDev.platform : 'web';
    const hostName = hostDev ? hostDev.name : 'Browser Screen';
    const viewerPlatform: DevicePlatform | 'web' =
      input.viewerPlatform ??
      (input.viewerDeviceId
        ? this.devicesById.get(input.viewerDeviceId)?.platform ?? 'web'
        : 'web');
    const canControl = Boolean(hostDev && hostDev.capabilities.remoteControl !== false);
    const mode: RemoteControlMode = canControl && input.mode !== 'view_only' ? 'control' : 'view_only';
    const quality: RemoteQualityPreset =
      input.quality && ['eco', 'balanced', 'sharp'].includes(input.quality)
        ? input.quality
        : 'balanced';

    const session: RemoteSessionPublic = {
      sessionId,
      ownerUserId: input.ownerUserId,
      hostDeviceId: input.hostDeviceId,
      hostName,
      hostPlatform,
      viewerDeviceId: input.viewerDeviceId,
      viewerLabel: (input.viewerLabel?.trim() || 'Heimdal Viewer').slice(0, 64),
      direction: inferRemoteDirection(hostPlatform, viewerPlatform),
      mode,
      quality,
      state: 'requesting',
      canControl,
      startedAt: nowIso,
    };

    this.remoteSessionsById.set(sessionId, session);
    this.appendAudit({
      actionId: sessionId,
      sessionId,
      ownerUserId: input.ownerUserId,
      deviceId: hostDev?.deviceId,
      source: viewerPlatform === 'android' ? 'android' : viewerPlatform === 'windows' ? 'windows' : 'web',
      domain: 'desktop',
      toolName: 'remote_session_start',
      summary: `Started Remote Desktop (${hostName}) in ${mode === 'control' ? 'Control' : 'View Only'} mode.`,
      riskLevel: 'safe',
      riskReason: 'Trusted paired device session with instant Stop control.',
      args: { hostDeviceId: input.hostDeviceId, mode, quality, direction: session.direction },
      status: 'executed',
      reversible: true,
      createdAt: nowIso,
      resolvedAt: nowIso,
    });
    this.emit(input.ownerUserId, 'remote:session_state', { session });
    return { ok: true, session };
  }

  getRemoteSession(ownerUserId: string, sessionId: string): RemoteSessionPublic | null {
    const session = this.remoteSessionsById.get(sessionId);
    if (!session || session.ownerUserId !== ownerUserId) return null;
    return { ...session };
  }

  getRemoteSessions(ownerUserId: string): RemoteSessionPublic[] {
    this.cleanupIdleRemoteSessions(ownerUserId);
    const out: RemoteSessionPublic[] = [];
    for (const s of this.remoteSessionsById.values()) {
      if (s.ownerUserId === ownerUserId) out.push({ ...s });
    }
    return out.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  updateRemoteSession(
    ownerUserId: string,
    sessionId: string,
    patch: Partial<{
      state: RemoteSessionState;
      mode: RemoteControlMode;
      quality: RemoteQualityPreset;
      width: number;
      height: number;
      fps: number;
      canControl: boolean;
      errorMessage: string;
      touchLastFrame: boolean;
    }>,
    broadcast = true
  ): RemoteSessionPublic | null {
    const session = this.remoteSessionsById.get(sessionId);
    if (!session || session.ownerUserId !== ownerUserId) return null;
    if (patch.state) session.state = patch.state;
    if (patch.mode && (patch.mode === 'view_only' || session.canControl)) {
      session.mode = patch.mode;
    }
    if (patch.quality && ['eco', 'balanced', 'sharp'].includes(patch.quality)) {
      session.quality = patch.quality;
    }
    if (typeof patch.width === 'number' && Number.isFinite(patch.width) && patch.width > 0) {
      session.width = Math.round(patch.width);
    }
    if (typeof patch.height === 'number' && Number.isFinite(patch.height) && patch.height > 0) {
      session.height = Math.round(patch.height);
    }
    if (typeof patch.fps === 'number' && Number.isFinite(patch.fps) && patch.fps >= 0) {
      session.fps = Math.round(patch.fps * 10) / 10;
    }
    if (typeof patch.canControl === 'boolean') {
      session.canControl = patch.canControl;
      if (!patch.canControl) session.mode = 'view_only';
    }
    if (typeof patch.errorMessage === 'string') {
      session.errorMessage = patch.errorMessage.slice(0, 300);
    }
    if (patch.touchLastFrame) {
      session.lastFrameAt = new Date().toISOString();
      if (session.state === 'requesting' || session.state === 'awaiting_permission') {
        session.state = 'active';
      }
    }
    if (broadcast) {
      this.emit(ownerUserId, 'remote:session_state', { session: { ...session } });
    }
    return { ...session };
  }

  stopRemoteSession(
    ownerUserId: string,
    sessionId: string,
    reason = 'user_stopped'
  ): RemoteSessionPublic | null {
    const session = this.remoteSessionsById.get(sessionId);
    if (!session || session.ownerUserId !== ownerUserId) return null;
    this.remoteSessionsById.delete(sessionId);
    const stopped: RemoteSessionPublic = {
      ...session,
      state: 'stopped',
      stoppedAt: new Date().toISOString(),
      stopReason: reason.slice(0, 80),
    };
    this.appendAudit({
      actionId: `${sessionId}_stop`,
      sessionId,
      ownerUserId,
      deviceId: session.hostDeviceId.startsWith('web:') ? undefined : session.hostDeviceId,
      source: 'web',
      domain: 'desktop',
      toolName: 'remote_session_stop',
      summary: `Stopped Remote Desktop (${session.hostName}) — ${reason.replace(/_/g, ' ')}.`,
      riskLevel: 'safe',
      riskReason: 'Instant stop terminated streaming and input forwarding.',
      args: { sessionId, reason },
      status: 'executed',
      reversible: false,
      createdAt: stopped.stoppedAt!,
      resolvedAt: stopped.stoppedAt!,
    });
    this.emit(ownerUserId, 'remote:session_stopped', { session: stopped });
    return stopped;
  }

  stopRemoteSessionsForDevice(ownerUserId: string, deviceId: string, reason: string): number {
    const ids: string[] = [];
    for (const [sid, s] of this.remoteSessionsById.entries()) {
      if (s.ownerUserId === ownerUserId && (s.hostDeviceId === deviceId || s.viewerDeviceId === deviceId)) {
        ids.push(sid);
      }
    }
    for (const sid of ids) {
      this.stopRemoteSession(ownerUserId, sid, reason);
    }
    return ids.length;
  }

  stopAllRemoteSessions(ownerUserId: string, reason = 'user_stopped_all'): number {
    const ids: string[] = [];
    for (const [sid, s] of this.remoteSessionsById.entries()) {
      if (s.ownerUserId === ownerUserId) ids.push(sid);
    }
    for (const sid of ids) {
      this.stopRemoteSession(ownerUserId, sid, reason);
    }
    return ids.length;
  }

  private cleanupIdleRemoteSessions(ownerUserId: string): void {
    const now = Date.now();
    const stale: string[] = [];
    for (const [sid, s] of this.remoteSessionsById.entries()) {
      if (s.ownerUserId !== ownerUserId) continue;
      const lastMs = Date.parse(s.lastFrameAt ?? s.startedAt);
      if (Number.isFinite(lastMs) && now - lastMs > REMOTE_IDLE_TIMEOUT_MS) {
        stale.push(sid);
      }
    }
    for (const sid of stale) {
      this.stopRemoteSession(ownerUserId, sid, 'idle_timeout');
    }
  }

  getPendingApprovals(ownerUserId: string): PilotActionRecord[] {
    const out: PilotActionRecord[] = [];
    for (const entry of this.pendingApprovals.values()) {
      if (entry.record.ownerUserId === ownerUserId) {
        out.push({ ...entry.record });
      }
    }
    return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  getAuditLog(ownerUserId: string): PilotActionRecord[] {
    return (this.auditByUser.get(ownerUserId) ?? []).map((item) => ({ ...item }));
  }

  getSyncSnapshot(ownerUserId: string) {
    return {
      devices: this.listDevices(ownerUserId),
      pendingApprovals: this.getPendingApprovals(ownerUserId),
      queuedPlatformActions: (this.queuedPlatformActionsByUser.get(ownerUserId) ?? []).map(
        (item) => ({ ...item })
      ),
      remoteSessions: this.getRemoteSessions(ownerUserId),
      auditLog: this.getAuditLog(ownerUserId).slice(0, 80),
      serverTimeIso: new Date().toISOString(),
    };
  }

  deleteUserData(ownerUserId: string): {
    deletedDevices: number;
    deletedApprovals: number;
    deletedAuditEntries: number;
  } {
    let deletedDevices = 0;
    for (const [deviceId, dev] of this.devicesById.entries()) {
      if (dev.ownerUserId === ownerUserId) {
        this.deviceIdByTokenHash.delete(dev.tokenHash);
        this.activeConnectionsByDevice.delete(deviceId);
        this.devicesById.delete(deviceId);
        deletedDevices += 1;
      }
    }

    for (const [code, session] of this.pairingByCode.entries()) {
      if (session.ownerUserId === ownerUserId) {
        this.pairingByCode.delete(code);
      }
    }

    let deletedApprovals = 0;
    for (const [actionId, entry] of this.pendingApprovals.entries()) {
      if (entry.record.ownerUserId === ownerUserId) {
        clearTimeout(entry.timer);
        this.pendingApprovals.delete(actionId);
        deletedApprovals += 1;
      }
    }

    const sessionPrefix = `${ownerUserId}:`;
    for (const key of this.sessionApprovedTools.keys()) {
      if (key.startsWith(sessionPrefix)) {
        this.sessionApprovedTools.delete(key);
      }
    }

    const deletedAuditEntries = this.auditByUser.get(ownerUserId)?.length ?? 0;
    this.auditByUser.delete(ownerUserId);
    this.queuedPlatformActionsByUser.delete(ownerUserId);
    this.stopAllRemoteSessions(ownerUserId, 'account_deleted');

    this.emit(ownerUserId, 'pilot:stop', {
      sessionId: null,
      stoppedAt: new Date().toISOString(),
      reason: 'account_deleted',
    });

    return { deletedDevices, deletedApprovals, deletedAuditEntries };
  }
}

export const sharedPilotHub = new PilotHub();
