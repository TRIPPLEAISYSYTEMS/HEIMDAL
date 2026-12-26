import { authorizedAgentFetch } from '../ai/aiApiClient';
import type {
  DeviceCapabilities,
  PairedDevice,
  PairingSession,
  PilotActionRecord,
  PilotDomain,
  SafetyPolicy,
  VoiceSettings,
} from './platformRiskClient';
import type { RemoteSessionInfo } from './remoteDesktopTypes';

export interface PilotSyncSnapshot {
  devices: PairedDevice[];
  pendingApprovals: PilotActionRecord[];
  queuedPlatformActions: PilotActionRecord[];
  remoteSessions: RemoteSessionInfo[];
  auditLog: PilotActionRecord[];
  serverTimeIso: string;
}

export async function fetchPilotSync(): Promise<PilotSyncSnapshot | null> {
  try {
    const resp = await authorizedAgentFetch('/api/pilot/sync', { method: 'GET' });
    if (!resp.ok) return null;
    const json = await resp.json();
    if (!json.ok) return null;
    return {
      devices: Array.isArray(json.devices) ? json.devices : [],
      pendingApprovals: Array.isArray(json.pendingApprovals) ? json.pendingApprovals : [],
      queuedPlatformActions: Array.isArray(json.queuedPlatformActions)
        ? json.queuedPlatformActions
        : [],
      remoteSessions: Array.isArray(json.remoteSessions) ? json.remoteSessions : [],
      auditLog: Array.isArray(json.auditLog) ? json.auditLog : [],
      serverTimeIso: String(json.serverTimeIso || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

export async function requestPairingSession(): Promise<
  { ok: true; pairing: PairingSession } | { ok: false; error: string }
> {
  try {
    const resp = await authorizedAgentFetch('/api/pilot/pair/create', { method: 'POST' });
    const json = await resp.json();
    if (!resp.ok || !json.ok || !json.pairing) {
      return { ok: false, error: json.error || 'Could not generate pairing code.' };
    }
    return { ok: true, pairing: json.pairing as PairingSession };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Heimdal server.',
    };
  }
}

export async function updatePairedDevice(
  deviceId: string,
  patch: {
    name?: string;
    safetyPolicy?: SafetyPolicy;
    voiceSettings?: Partial<VoiceSettings>;
    capabilities?: Partial<DeviceCapabilities>;
  }
): Promise<{ ok: true; device: PairedDevice } | { ok: false; error: string }> {
  try {
    const resp = await authorizedAgentFetch(`/api/pilot/devices/${encodeURIComponent(deviceId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const json = await resp.json();
    if (!resp.ok || !json.ok || !json.device) {
      return { ok: false, error: json.error || 'Unable to update device.' };
    }
    return { ok: true, device: json.device as PairedDevice };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error.' };
  }
}

export async function revokePairedDevice(deviceId: string): Promise<boolean> {
  try {
    const resp = await authorizedAgentFetch(`/api/pilot/devices/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function submitPilotAction(payload: {
  actionId?: string;
  sessionId?: string;
  deviceId?: string;
  source: PilotActionRecord['source'];
  domain: PilotDomain;
  toolName: string;
  summary: string;
  args?: Record<string, unknown>;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  reversible?: boolean;
}): Promise<{ ok: boolean; status: number; action?: PilotActionRecord; error?: string }> {
  try {
    const path =
      payload.domain === 'platform' ? '/api/pilot/platform-actions' : '/api/pilot/commands';
    const resp = await authorizedAgentFetch(path, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const json = await resp.json();
    return {
      ok: Boolean(json.ok),
      status: resp.status,
      action: json.action as PilotActionRecord | undefined,
      error: json.error,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function ackPilotAction(
  actionId: string,
  status: 'executed' | 'failed' | 'undone',
  errorMessage?: string
): Promise<boolean> {
  try {
    const resp = await authorizedAgentFetch(
      `/api/pilot/platform-actions/${encodeURIComponent(actionId)}/ack`,
      {
        method: 'POST',
        body: JSON.stringify({ status, errorMessage }),
      }
    );
    return resp.ok;
  } catch {
    return false;
  }
}

export async function resolvePilotApproval(
  actionId: string,
  decision: 'approve_once' | 'approve_session' | 'deny'
): Promise<{ ok: boolean; action?: PilotActionRecord; error?: string }> {
  try {
    const resp = await authorizedAgentFetch(
      `/api/pilot/approvals/${encodeURIComponent(actionId)}/resolve`,
      {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }
    );
    const json = await resp.json();
    return {
      ok: Boolean(resp.ok && json.ok),
      action: json.action as PilotActionRecord | undefined,
      error: json.error,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function triggerEmergencyStopPilot(sessionId?: string): Promise<boolean> {
  try {
    const resp = await authorizedAgentFetch('/api/pilot/sessions/stop', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function stopRemoteSessionsRest(sessionId?: string): Promise<boolean> {
  try {
    const resp = await authorizedAgentFetch('/api/pilot/remote/sessions/stop', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function requestPilotWsTicket(): Promise<string | null> {
  try {
    const resp = await authorizedAgentFetch('/api/agent/live/ticket', { method: 'POST' });
    if (!resp.ok) return null;
    const json = await resp.json();
    return typeof json.ticket === 'string' ? json.ticket : null;
  } catch {
    return null;
  }
}

export function buildPilotWsUrl(ticket: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/pilot/ws?ticket=${encodeURIComponent(ticket)}`;
}
