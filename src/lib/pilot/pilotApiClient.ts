import { resolveAgentWsUrl } from '../agentProviders';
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

export type PilotSyncResult =
  | { ok: true; snapshot: PilotSyncSnapshot }
  | { ok: false; status: number; code?: string; error: string };

export async function fetchPilotSyncDetailed(apiBaseUrl?: string): Promise<PilotSyncResult> {
  try {
    const resp = await authorizedAgentFetch('/api/pilot/sync', { method: 'GET' }, apiBaseUrl);
    const json = (await resp.json().catch(() => null)) as
      | (Record<string, unknown> & { error?: string; code?: string })
      | null;
    if (!resp.ok || !json?.ok) {
      const code = typeof json?.code === 'string' ? json.code : undefined;
      const serverMsg = typeof json?.error === 'string' ? json.error : '';
      let fallback = `Pilot server sync unavailable (HTTP ${resp.status}). Local platform actions still work.`;
      if (resp.status === 401) {
        fallback = 'Session expired. Sign out and sign back in to restore Pilot sync.';
      } else if (resp.status === 403) {
        fallback = serverMsg || 'Pilot sync denied for this session or origin.';
      } else if (resp.status === 404) {
        fallback =
          'Pilot backend endpoint not found. Set your Agent Backend Server URL in Settings if running on static hosting.';
      } else if (resp.status === 429) {
        fallback = 'Too many sync requests. Waiting briefly before retrying.';
      } else if (resp.status === 503) {
        fallback = serverMsg || 'Pilot server verification is temporarily unavailable.';
      }
      return {
        ok: false,
        status: resp.status,
        code,
        error: serverMsg || fallback,
      };
    }
    return {
      ok: true,
      snapshot: {
        devices: Array.isArray(json.devices) ? json.devices : [],
        pendingApprovals: Array.isArray(json.pendingApprovals) ? json.pendingApprovals : [],
        queuedPlatformActions: Array.isArray(json.queuedPlatformActions)
          ? json.queuedPlatformActions
          : [],
        remoteSessions: Array.isArray(json.remoteSessions) ? json.remoteSessions : [],
        auditLog: Array.isArray(json.auditLog) ? json.auditLog : [],
        serverTimeIso: String(json.serverTimeIso || new Date().toISOString()),
      },
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error:
        err instanceof Error && err.message
          ? `Unable to reach Pilot server (${err.message}). Local platform actions still work.`
          : 'Pilot server sync unavailable. Local platform actions still work.',
    };
  }
}

export async function fetchPilotSync(apiBaseUrl?: string): Promise<PilotSyncSnapshot | null> {
  const result = await fetchPilotSyncDetailed(apiBaseUrl);
  return result.ok ? result.snapshot : null;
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

export type PilotWsTicketResult =
  | { ok: true; ticket: string }
  | { ok: false; status: number; code?: string; error: string };

export async function requestPilotWsTicketDetailed(
  apiBaseUrl?: string
): Promise<PilotWsTicketResult> {
  try {
    const resp = await authorizedAgentFetch(
      '/api/agent/live/ticket',
      { method: 'POST', body: '{}' },
      apiBaseUrl
    );
    const json = (await resp.json().catch(() => null)) as
      | { ticket?: string; error?: string; code?: string }
      | null;
    if (!resp.ok || typeof json?.ticket !== 'string') {
      return {
        ok: false,
        status: resp.status,
        code: typeof json?.code === 'string' ? json.code : undefined,
        error:
          (typeof json?.error === 'string' && json.error) ||
          `Unable to connect Pilot live bridge (HTTP ${resp.status}).`,
      };
    }
    return { ok: true, ticket: json.ticket };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error:
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reach Pilot live bridge.',
    };
  }
}

export async function requestPilotWsTicket(apiBaseUrl?: string): Promise<string | null> {
  const result = await requestPilotWsTicketDetailed(apiBaseUrl);
  return result.ok ? result.ticket : null;
}

export function buildPilotWsUrl(ticket: string, apiBaseUrl?: string): string {
  return resolveAgentWsUrl(`/api/pilot/ws?ticket=${encodeURIComponent(ticket)}`, apiBaseUrl);
}
