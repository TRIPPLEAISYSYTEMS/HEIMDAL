import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { useWorkspace } from './WorkspaceContext';
import { useHeimdalV2 } from './HeimdalV2Context';
import {
  injectNativeRemoteInput,
  isHeimdalAndroidApp,
  showNativeNotification,
  triggerNativeHaptic,
} from '../lib/androidBridge';
import {
  ackPilotAction,
  buildPilotWsUrl,
  fetchPilotSyncDetailed,
  requestPairingSession,
  requestPilotWsTicketDetailed,
  resolvePilotApproval,
  revokePairedDevice,
  stopRemoteSessionsRest,
  submitPilotAction,
  triggerEmergencyStopPilot,
  updatePairedDevice,
} from '../lib/pilot/pilotApiClient';
import type {
  RemoteControlMode,
  RemoteFramePacket,
  RemoteInputPayload,
  RemoteQualityPreset,
  RemoteSessionInfo,
} from '../lib/pilot/remoteDesktopTypes';
import {
  classifyClientActionFallback,
  type DeviceCapabilities,
  type PairedDevice,
  type PairingSession,
  type PilotActionRecord,
  type PilotDomain,
  type SafetyPolicy,
  type UndoSnapshot,
  type VoiceSettings,
} from '../lib/pilot/platformRiskClient';
import {
  executePlatformAction,
  previewPlatformActionDiff,
} from '../lib/pilot/platformActionExecutor';
import {
  loadRoutingKeyBundle,
  mergeIncomingRoutingBundle,
  sanitizeRoutingKeyBundle,
  type RoutingKeyBundle,
} from '../lib/ai/routingKeyBundle';

export type OrbVoiceState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'pilot_active'
  | 'awaiting_approval';

interface PilotContextValue {
  devices: PairedDevice[];
  pendingApprovals: PilotActionRecord[];
  auditLog: PilotActionRecord[];
  undoStack: UndoSnapshot[];
  wsConnected: boolean;
  reconnecting: boolean;
  loadingSync: boolean;
  syncError: string | null;
  orbOpen: boolean;
  setOrbOpen: (open: boolean) => void;
  orbState: OrbVoiceState;
  setOrbState: React.Dispatch<React.SetStateAction<OrbVoiceState>>;
  orbTranscript: string;
  setOrbTranscript: (text: string) => void;
  orbRuntime: 'router' | 'ollama';
  setOrbRuntime: (mode: 'router' | 'ollama') => void;
  pairModalOpen: boolean;
  setPairModalOpen: (open: boolean) => void;
  activePairing: PairingSession | null;
  pairingLoading: boolean;
  pairingError: string | null;
  incomingPairingCode: string | null;
  setIncomingPairingCode: (code: string | null) => void;
  startPairingFlow: (incomingCode?: string) => Promise<void>;
  refreshSync: () => Promise<void>;
  updateDevice: (
    deviceId: string,
    patch: {
      name?: string;
      safetyPolicy?: SafetyPolicy;
      voiceSettings?: Partial<VoiceSettings>;
      capabilities?: Partial<DeviceCapabilities>;
    }
  ) => Promise<boolean>;
  revokeDevice: (deviceId: string) => Promise<boolean>;
  dispatchAction: (input: {
    domain: PilotDomain;
    toolName: string;
    summary?: string;
    args?: Record<string, unknown>;
    deviceId?: string;
    source?: PilotActionRecord['source'];
  }) => Promise<{ ok: boolean; status: string; message: string }>;
  resolveApproval: (
    actionId: string,
    decision: 'approve_once' | 'approve_session' | 'deny'
  ) => Promise<boolean>;
  undoAction: (actionId: string) => void;
  emergencyStop: () => Promise<void>;
  remoteSessions: RemoteSessionInfo[];
  activeRemoteSessionId: string | null;
  setActiveRemoteSessionId: (id: string | null) => void;
  hostingRemoteSessionId: string | null;
  remoteError: string | null;
  startRemoteSession: (
    hostDeviceId: string,
    opts?: { quality?: RemoteQualityPreset; mode?: RemoteControlMode; viewerLabel?: string }
  ) => void;
  stopRemoteSession: (sessionId?: string, reason?: string) => Promise<void>;
  updateRemoteQuality: (sessionId: string, quality: RemoteQualityPreset) => void;
  updateRemoteMode: (sessionId: string, mode: RemoteControlMode) => void;
  sendRemoteInput: (sessionId: string, input: RemoteInputPayload) => void;
  sendRemoteFrame: (
    sessionId: string,
    dataUrl: string,
    width?: number,
    height?: number,
    fps?: number
  ) => void;
  setHostingRemoteSessionId: (id: string | null) => void;
  subscribeRemoteFrames: (cb: (frame: RemoteFramePacket) => void) => () => void;
  syncRoutingKeysToDevices: (bundle?: RoutingKeyBundle) => boolean;
  requestRoutingKeysFromDevices: () => boolean;
}

const MAX_UNDO_SNAPSHOTS = 20;
const PilotContext = createContext<PilotContextValue | null>(null);

function mergeByActionId(
  prev: PilotActionRecord[],
  incoming: PilotActionRecord
): PilotActionRecord[] {
  const idx = prev.findIndex((item) => item.actionId === incoming.actionId);
  if (idx >= 0) {
    const next = [...prev];
    next[idx] = incoming;
    return next;
  }
  return [incoming, ...prev].slice(0, 250);
}

export const PilotProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, guestMode } = useAuth();
  const workspace = useWorkspace();
  const v2 = useHeimdalV2();
  const isAuthenticated = Boolean(user) && !guestMode;
  const apiBaseUrl = workspace.state.settings.agent?.apiBaseUrl || '';

  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<PilotActionRecord[]>([]);
  const [auditLog, setAuditLog] = useState<PilotActionRecord[]>([]);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);

  const [wsConnected, setWsConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [loadingSync, setLoadingSync] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [orbOpen, setOrbOpen] = useState(false);
  const [orbState, setOrbState] = useState<OrbVoiceState>('idle');
  const [orbTranscript, setOrbTranscript] = useState('');
  const [orbRuntime, setOrbRuntime] = useState<'router' | 'ollama'>('router');

  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [activePairing, setActivePairing] = useState<PairingSession | null>(null);
  const [pairingLoading, setPairingLoading] = useState(false);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [incomingPairingCode, setIncomingPairingCode] = useState<string | null>(null);

  const [remoteSessions, setRemoteSessions] = useState<RemoteSessionInfo[]>([]);
  const [activeRemoteSessionId, setActiveRemoteSessionId] = useState<string | null>(null);
  const [hostingRemoteSessionId, setHostingRemoteSessionId] = useState<string | null>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  const processedPlatformIdsRef = useRef<Set<string>>(new Set());
  const remoteFrameListenersRef = useRef<Set<(frame: RemoteFramePacket) => void>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const syncInFlightRef = useRef(false);
  const workspaceToastRef = useRef(workspace.pushToast);
  workspaceToastRef.current = workspace.pushToast;

  const pushUndo = useCallback((snap?: UndoSnapshot) => {
    if (!snap) return;
    setUndoStack((prev) => [snap, ...prev.filter((u) => u.actionId !== snap.actionId)].slice(0, MAX_UNDO_SNAPSHOTS));
  }, []);

  const applyIncomingPlatformAction = useCallback(
    (record: PilotActionRecord) => {
      if (processedPlatformIdsRef.current.has(record.actionId)) return;
      processedPlatformIdsRef.current.add(record.actionId);

      const outcome = executePlatformAction(
        {
          actionId: record.actionId,
          toolName: record.toolName,
          args: record.args ?? {},
        },
        workspace,
        v2
      );

      if (outcome.ok) {
        pushUndo(outcome.undoSnapshot);
        workspace.pushToast(outcome.summary, 'success');
        triggerNativeHaptic('success');
        if (isAuthenticated) {
          void ackPilotAction(record.actionId, 'executed');
        }
        setAuditLog((prev) =>
          mergeByActionId(prev, {
            ...record,
            status: 'executed',
            diffPreview: outcome.diffPreview ?? record.diffPreview,
            resolvedAt: new Date().toISOString(),
          })
        );
      } else {
        workspace.pushToast(outcome.summary, 'warning');
        if (isAuthenticated) {
          void ackPilotAction(record.actionId, 'failed', outcome.error);
        }
        setAuditLog((prev) =>
          mergeByActionId(prev, {
            ...record,
            status: 'failed',
            errorMessage: outcome.error,
            resolvedAt: new Date().toISOString(),
          })
        );
      }
    },
    [isAuthenticated, pushUndo, v2, workspace]
  );

  const applyIncomingPlatformActionRef = useRef(applyIncomingPlatformAction);
  applyIncomingPlatformActionRef.current = applyIncomingPlatformAction;

  const refreshSync = useCallback(async () => {
    if (!isAuthenticated) {
      setLoadingSync(false);
      setSyncError(null);
      return;
    }
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setLoadingSync(true);
    try {
      const result = await fetchPilotSyncDetailed(apiBaseUrl);
      if (result.ok) {
        const { snapshot } = result;
        setDevices(snapshot.devices);
        setPendingApprovals(snapshot.pendingApprovals);
        setRemoteSessions(snapshot.remoteSessions ?? []);
        setAuditLog(snapshot.auditLog);
        setSyncError(null);
        for (const queued of snapshot.queuedPlatformActions) {
          applyIncomingPlatformActionRef.current(queued);
        }
      } else {
        setSyncError(result.error);
      }
    } finally {
      syncInFlightRef.current = false;
      setLoadingSync(false);
    }
  }, [apiBaseUrl, isAuthenticated]);

  const refreshSyncRef = useRef(refreshSync);
  refreshSyncRef.current = refreshSync;

  // Connect WebSocket with exponential backoff + full state sync on reconnect
  useEffect(() => {
    if (!isAuthenticated) {
      setWsConnected(false);
      setReconnecting(false);
      return;
    }

    let cancelled = false;
    reconnectAttemptRef.current = 0;

    const scheduleReconnect = (delayMs?: number) => {
      if (cancelled) return;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      setReconnecting(true);
      const backoff =
        typeof delayMs === 'number'
          ? delayMs
          : Math.min(30_000, 2000 * Math.pow(2, reconnectAttemptRef.current));
      reconnectAttemptRef.current = Math.min(reconnectAttemptRef.current + 1, 6);
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        void connect();
      }, backoff);
    };

    const connect = async () => {
      if (cancelled) return;
      const ticketRes = await requestPilotWsTicketDetailed(apiBaseUrl);
      if (cancelled) return;
      if (!ticketRes.ok) {
        // Stop aggressive retry loops on permanent auth/origin rejections
        if (ticketRes.status === 401 || ticketRes.status === 403 || ticketRes.status === 404) {
          setReconnecting(false);
          setWsConnected(false);
          setSyncError(ticketRes.error);
          return;
        }
        if (ticketRes.status === 429) {
          scheduleReconnect(15_000);
          return;
        }
        if (ticketRes.status === 503) {
          setSyncError(ticketRes.error);
          scheduleReconnect(20_000);
          return;
        }
        scheduleReconnect();
        return;
      }

      const ws = new WebSocket(buildPilotWsUrl(ticketRes.ticket, apiBaseUrl));
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setWsConnected(true);
        setReconnecting(false);
        setSyncError(null);
      };

      ws.onmessage = (evt) => {
        let msg: { event?: string; data?: Record<string, unknown> };
        try {
          msg = JSON.parse(evt.data) as { event?: string; data?: Record<string, unknown> };
        } catch {
          return;
        }
        const { event, data } = msg;
        if (!event || !data) return;

        if (event === 'sync:snapshot') {
          setSyncError(null);
          setReconnecting(false);
          if (Array.isArray(data.devices)) setDevices(data.devices as PairedDevice[]);
          if (Array.isArray(data.pendingApprovals)) {
            setPendingApprovals(data.pendingApprovals as PilotActionRecord[]);
          }
          if (Array.isArray(data.remoteSessions)) {
            setRemoteSessions(data.remoteSessions as RemoteSessionInfo[]);
          }
          if (Array.isArray(data.auditLog)) setAuditLog(data.auditLog as PilotActionRecord[]);
          if (Array.isArray(data.queuedPlatformActions)) {
            for (const q of data.queuedPlatformActions as PilotActionRecord[]) {
              applyIncomingPlatformActionRef.current(q);
            }
          }
          return;
        }

        if (event === 'device:paired' && data.device) {
          const paired = data.device as PairedDevice;
          setDevices((prev) => [paired, ...prev.filter((d) => d.deviceId !== paired.deviceId)]);
          setActivePairing(null);
          setPairModalOpen(false);
          workspaceToastRef.current(`Paired "${paired.name}" with HEIMDAL.`, 'success');
          triggerNativeHaptic('success');
          return;
        }

        if ((event === 'device:presence' || event === 'device:updated') && data.device) {
          const updated = data.device as PairedDevice;
          setDevices((prev) => {
            const exists = prev.some((d) => d.deviceId === updated.deviceId);
            return exists
              ? prev.map((d) => (d.deviceId === updated.deviceId ? updated : d))
              : [updated, ...prev];
          });
          return;
        }

        if (event === 'device:revoked' && typeof data.deviceId === 'string') {
          setDevices((prev) => prev.filter((d) => d.deviceId !== data.deviceId));
          return;
        }

        if (event === 'approval:requested' && data.record) {
          const rec = data.record as PilotActionRecord;
          setPendingApprovals((prev) =>
            prev.some((a) => a.actionId === rec.actionId) ? prev : [...prev, rec]
          );
          setAuditLog((prev) => mergeByActionId(prev, rec));
          setOrbState('awaiting_approval');
          triggerNativeHaptic('warning');
          workspaceToastRef.current(`Approval needed: ${rec.summary}`, 'warning');
          return;
        }

        if (event === 'approval:resolved' && data.record) {
          const rec = data.record as PilotActionRecord;
          setPendingApprovals((prev) => prev.filter((a) => a.actionId !== rec.actionId));
          setAuditLog((prev) => mergeByActionId(prev, rec));
          setOrbState((prev) => (prev === 'awaiting_approval' ? 'idle' : prev));
          return;
        }

        if (event === 'platform:action_requested' && data.record) {
          applyIncomingPlatformActionRef.current(data.record as PilotActionRecord);
          return;
        }

        if (
          (event === 'platform:action_applied' ||
            event === 'platform:action_undone' ||
            event === 'pilot:step') &&
          data.record
        ) {
          const rec = data.record as PilotActionRecord;
          setAuditLog((prev) => mergeByActionId(prev, rec));
          if (event === 'pilot:step' && rec.domain === 'desktop') {
            const detail = rec.resultMessage || rec.errorMessage || rec.summary;
            if (rec.status === 'executed') {
              workspaceToastRef.current(`PC reply: ${detail}`, 'success');
              triggerNativeHaptic('success');
              if (isHeimdalAndroidApp()) {
                showNativeNotification('Heimdal PC Remote', detail, 'intelligence');
              }
            } else if (rec.status === 'failed') {
              workspaceToastRef.current(`PC error: ${detail}`, 'warning');
              triggerNativeHaptic('warning');
              if (isHeimdalAndroidApp()) {
                showNativeNotification('Heimdal PC Error', detail, 'intelligence');
              }
            }
          }
          return;
        }

        if (event === 'voice:transcript' && typeof data.text === 'string') {
          setOrbTranscript(data.text);
          return;
        }

        if (event === 'voice:state' && typeof data.state === 'string') {
          setOrbState(data.state as OrbVoiceState);
          return;
        }

        if (event === 'remote:session_state' && data.session) {
          const s = data.session as RemoteSessionInfo;
          setRemoteError(null);
          setRemoteSessions((prev) => {
            const exists = prev.some((item) => item.sessionId === s.sessionId);
            return exists
              ? prev.map((item) => (item.sessionId === s.sessionId ? s : item))
              : [s, ...prev];
          });
          return;
        }

        if (event === 'remote:session_stopped' && data.session) {
          const s = data.session as RemoteSessionInfo;
          setRemoteSessions((prev) => prev.filter((item) => item.sessionId !== s.sessionId));
          setActiveRemoteSessionId((cur) => (cur === s.sessionId ? null : cur));
          setHostingRemoteSessionId((cur) => (cur === s.sessionId ? null : cur));
          return;
        }

        if (event === 'remote:error' && typeof data.error === 'string') {
          setRemoteError(data.error);
          workspaceToastRef.current(data.error, 'warning');
          return;
        }

        if (event === 'remote:input' && data.input && typeof data.input === 'object') {
          if (isHeimdalAndroidApp()) {
            injectNativeRemoteInput(data.input as Record<string, unknown>);
          }
          return;
        }

        if (event === 'remote:frame' && typeof data.sessionId === 'string' && typeof data.dataUrl === 'string') {
          const packet: RemoteFramePacket = {
            sessionId: data.sessionId,
            dataUrl: data.dataUrl,
            width: typeof data.width === 'number' ? data.width : undefined,
            height: typeof data.height === 'number' ? data.height : undefined,
            ts: typeof data.ts === 'number' ? data.ts : Date.now(),
          };
          for (const listener of remoteFrameListenersRef.current) {
            listener(packet);
          }
          return;
        }

        if (event === 'pilot:keys_sync' && data && typeof data === 'object') {
          const outcome = mergeIncomingRoutingBundle(data);
          if (outcome.updated) {
            workspaceToastRef.current(
              `Synced routing keys from paired device (${outcome.bundle.nvidiaApiKeys.length} NVIDIA key${outcome.bundle.nvidiaApiKeys.length === 1 ? '' : 's'}).`,
              'success'
            );
          }
          return;
        }

        if (event === 'pilot:keys_request') {
          const bundle = loadRoutingKeyBundle();
          if (bundle.nvidiaApiKeys.length > 0 || bundle.omniRouteUrl) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ event: 'pilot:keys_sync', data: bundle }));
            }
          }
          return;
        }

        if (event === 'pilot:keys_sync_ack' && typeof data === 'object') {
          if (data.ok) {
            const count = typeof data.deliveredCount === 'number' ? data.deliveredCount : 0;
            workspaceToastRef.current(
              count > 0
                ? `Routing keys synced to ${count} online paired device${count === 1 ? '' : 's'}.`
                : 'No other paired devices are currently online to receive keys.',
              count > 0 ? 'success' : 'primary'
            );
          } else if (typeof data.error === 'string') {
            workspaceToastRef.current(data.error, 'warning');
          }
          return;
        }

        if (event === 'pilot:stop') {
          setOrbState('idle');
          setPendingApprovals([]);
          setRemoteSessions([]);
          setActiveRemoteSessionId(null);
          setHostingRemoteSessionId(null);
          workspaceToastRef.current('Emergency Stop Pilot triggered.', 'warning');
        }
      };

      ws.onclose = () => {
        wsRef.current = null;
        setWsConnected(false);
        scheduleReconnect();
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    void refreshSyncRef.current();
    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [apiBaseUrl, isAuthenticated]);

  const startPairingFlow = useCallback(async (incomingCode?: string) => {
    setPairModalOpen(true);
    setPairingError(null);
    if (incomingCode?.trim()) {
      setIncomingPairingCode(incomingCode.trim().toUpperCase().slice(0, 32));
    }
    if (!isAuthenticated) {
      setActivePairing(null);
      setPairingError('Showing a local QR code. Sign in with the Heimdal server running to activate live bridge sync.');
      return;
    }
    setPairingLoading(true);
    const result = await requestPairingSession();
    setPairingLoading(false);
    if (!result.ok) {
      setActivePairing(null);
      setPairingError(`${result.error} Showing a local pairing QR code instead.`);
      return;
    }
    setActivePairing(result.pairing);
  }, [isAuthenticated]);

  const updateDevice = useCallback(
    async (
      deviceId: string,
      patch: {
        name?: string;
        safetyPolicy?: SafetyPolicy;
        voiceSettings?: Partial<VoiceSettings>;
        capabilities?: Partial<DeviceCapabilities>;
      }
    ) => {
      const prev = devices;
      setDevices((list) =>
        list.map((d) =>
          d.deviceId === deviceId
            ? {
                ...d,
                ...(patch.name ? { name: patch.name } : {}),
                ...(patch.safetyPolicy ? { safetyPolicy: patch.safetyPolicy } : {}),
                voiceSettings: patch.voiceSettings
                  ? { ...d.voiceSettings, ...patch.voiceSettings }
                  : d.voiceSettings,
                capabilities: patch.capabilities
                  ? { ...d.capabilities, ...patch.capabilities }
                  : d.capabilities,
              }
            : d
        )
      );
      const res = await updatePairedDevice(deviceId, patch);
      if (!res.ok) {
        setDevices(prev);
        workspace.pushToast(res.error, 'warning');
        return false;
      }
      setDevices((list) => list.map((d) => (d.deviceId === deviceId ? res.device : d)));
      workspace.pushToast('Device settings updated.', 'success');
      return true;
    },
    [devices, workspace]
  );

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      const ok = await revokePairedDevice(deviceId);
      if (ok) {
        setDevices((prev) => prev.filter((d) => d.deviceId !== deviceId));
        workspace.pushToast('Device revoked immediately.', 'warning');
      }
      return ok;
    },
    [workspace]
  );

  const dispatchAction = useCallback(
    async (input: {
      domain: PilotDomain;
      toolName: string;
      summary?: string;
      args?: Record<string, unknown>;
      deviceId?: string;
      source?: PilotActionRecord['source'];
    }) => {
      const args = input.args ?? {};
      const preview =
        input.domain === 'platform'
          ? previewPlatformActionDiff(input.toolName, args, workspace, v2)
          : {
              summary: input.summary || `Desktop action: ${input.toolName}`,
              diffPreview: undefined,
            };
      const summary = input.summary || preview.summary;

      if (!isAuthenticated) {
        const cls = classifyClientActionFallback(input.domain, input.toolName, args);
        const localId = `local_${Date.now().toString(36)}`;
        if (cls.riskLevel === 'blocked') {
          workspace.pushToast(cls.riskReason, 'warning');
          return { ok: false, status: 'blocked', message: cls.riskReason };
        }
        if (input.domain === 'desktop') {
          workspace.pushToast('Sign in and pair a Windows PC to run desktop actions.', 'warning');
          return { ok: false, status: 'unpaired', message: 'Pair a Windows PC first.' };
        }
        if (cls.riskLevel === 'confirm') {
          const pendingRec: PilotActionRecord = {
            actionId: localId,
            sessionId: 'local',
            source: input.source ?? 'web',
            domain: input.domain,
            toolName: input.toolName,
            summary,
            riskLevel: 'confirm',
            riskReason: cls.riskReason,
            args,
            diffPreview: preview.diffPreview,
            status: 'pending_approval',
            reversible: true,
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          };
          setPendingApprovals((prev) => [...prev, pendingRec]);
          setAuditLog((prev) => mergeByActionId(prev, pendingRec));
          setOrbState('awaiting_approval');
          return { ok: true, status: 'pending_approval', message: 'Awaiting your approval.' };
        }
        const outcome = executePlatformAction({ actionId: localId, toolName: input.toolName, args }, workspace, v2);
        if (outcome.ok) {
          pushUndo(outcome.undoSnapshot);
          workspace.pushToast(outcome.summary, 'success');
        }
        setAuditLog((prev) =>
          mergeByActionId(prev, {
            actionId: localId,
            sessionId: 'local',
            source: input.source ?? 'web',
            domain: 'platform',
            toolName: input.toolName,
            summary: outcome.summary,
            riskLevel: 'safe',
            riskReason: cls.riskReason,
            args,
            diffPreview: outcome.diffPreview,
            status: outcome.ok ? 'executed' : 'failed',
            reversible: Boolean(outcome.undoSnapshot),
            createdAt: new Date().toISOString(),
            resolvedAt: new Date().toISOString(),
          })
        );
        return { ok: outcome.ok, status: outcome.ok ? 'executed' : 'failed', message: outcome.summary };
      }

      const res = await submitPilotAction({
        domain: input.domain,
        toolName: input.toolName,
        summary,
        args,
        deviceId: input.deviceId,
        source: input.source ?? 'web',
        reversible: input.domain === 'platform',
      });

      if (!res.action) {
        return { ok: false, status: 'error', message: res.error || 'Action submission failed.' };
      }
      if (res.action.status === 'pending_approval') {
        setPendingApprovals((prev) =>
          prev.some((a) => a.actionId === res.action!.actionId) ? prev : [...prev, res.action!]
        );
        setAuditLog((prev) => mergeByActionId(prev, res.action!));
        return { ok: true, status: 'pending_approval', message: 'Paused for explicit approval.' };
      }
      if (res.action.riskLevel === 'blocked') {
        return { ok: false, status: 'blocked', message: res.action.riskReason };
      }
      if (input.domain === 'platform') {
        applyIncomingPlatformAction(res.action);
      } else {
        setAuditLog((prev) => mergeByActionId(prev, res.action!));
        const hasOnlinePc = devices.some((d) => d.platform === 'windows' && d.online);
        if (hasOnlinePc) {
          workspace.pushToast(`Sent "${res.action.toolName}" to Windows PC.`, 'primary');
        } else {
          workspace.pushToast(
            `Recorded "${res.action.toolName}", but no Windows PC is online right now. Start Heimdal Pilot on your PC.`,
            'warning'
          );
        }
      }
      return { ok: true, status: res.action.status, message: res.action.summary };
    },
    [applyIncomingPlatformAction, devices, isAuthenticated, pushUndo, v2, workspace]
  );

  const resolveApproval = useCallback(
    async (actionId: string, decision: 'approve_once' | 'approve_session' | 'deny') => {
      const target = pendingApprovals.find((a) => a.actionId === actionId);
      if (!isAuthenticated || actionId.startsWith('local_')) {
        setPendingApprovals((prev) => prev.filter((a) => a.actionId !== actionId));
        setOrbState('idle');
        if (!target) return false;
        if (decision === 'deny') {
          setAuditLog((prev) =>
            mergeByActionId(prev, { ...target, status: 'denied', resolvedAt: new Date().toISOString() })
          );
          workspace.pushToast(`Denied: ${target.summary}`, 'warning');
          return true;
        }
        applyIncomingPlatformAction({ ...target, status: 'approved' });
        return true;
      }

      const res = await resolvePilotApproval(actionId, decision);
      if (res.ok && res.action) {
        setPendingApprovals((prev) => prev.filter((a) => a.actionId !== actionId));
        setAuditLog((prev) => mergeByActionId(prev, res.action!));
        setOrbState('idle');
        if (decision === 'deny') {
          workspace.pushToast(`Denied: ${res.action.summary}`, 'warning');
        }
        return true;
      }
      workspace.pushToast(res.error || 'Unable to resolve approval.', 'warning');
      return false;
    },
    [applyIncomingPlatformAction, isAuthenticated, pendingApprovals, workspace]
  );

  const undoAction = useCallback(
    (actionId: string) => {
      const snap = undoStack.find((u) => u.actionId === actionId);
      if (!snap) return;
      snap.revert();
      setUndoStack((prev) => prev.filter((u) => u.actionId !== actionId));
      setAuditLog((prev) =>
        prev.map((a) =>
          a.actionId === actionId
            ? { ...a, status: 'undone', resolvedAt: new Date().toISOString() }
            : a
        )
      );
      if (isAuthenticated && !actionId.startsWith('local_')) {
        void ackPilotAction(actionId, 'undone');
      }
      workspace.pushToast(`Undid: ${snap.label}`, 'primary');
    },
    [isAuthenticated, undoStack, workspace]
  );

  const sendWsEvent = useCallback((event: string, data: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ event, data }));
    return true;
  }, []);

  const startRemoteSession = useCallback(
    (
      hostDeviceId: string,
      opts?: { quality?: RemoteQualityPreset; mode?: RemoteControlMode; viewerLabel?: string }
    ) => {
      setRemoteError(null);
      const sent = sendWsEvent('remote:session_start', {
        hostDeviceId,
        quality: opts?.quality ?? 'balanced',
        mode: opts?.mode ?? 'control',
        viewerPlatform: isHeimdalAndroidApp() ? 'android' : 'web',
        viewerLabel: opts?.viewerLabel ?? (isHeimdalAndroidApp() ? 'Android Phone' : 'Web Browser'),
      });
      if (!sent) {
        const msg = 'Not connected to Heimdal relay yet. Please sign in and wait for connection.';
        setRemoteError(msg);
        workspace.pushToast(msg, 'warning');
      }
    },
    [sendWsEvent, workspace]
  );

  const stopRemoteSession = useCallback(
    async (sessionId?: string, reason = 'user_stopped') => {
      sendWsEvent('remote:session_stop', { sessionId: sessionId ?? '', reason });
      if (isAuthenticated) {
        void stopRemoteSessionsRest(sessionId);
      }
      if (sessionId) {
        setRemoteSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
        setActiveRemoteSessionId((cur) => (cur === sessionId ? null : cur));
        setHostingRemoteSessionId((cur) => (cur === sessionId ? null : cur));
      } else {
        setRemoteSessions([]);
        setActiveRemoteSessionId(null);
        setHostingRemoteSessionId(null);
      }
      triggerNativeHaptic('medium');
    },
    [isAuthenticated, sendWsEvent]
  );

  const updateRemoteQuality = useCallback(
    (sessionId: string, quality: RemoteQualityPreset) => {
      sendWsEvent('remote:quality_update', { sessionId, quality });
      setRemoteSessions((prev) =>
        prev.map((s) => (s.sessionId === sessionId ? { ...s, quality } : s))
      );
    },
    [sendWsEvent]
  );

  const updateRemoteMode = useCallback(
    (sessionId: string, mode: RemoteControlMode) => {
      sendWsEvent('remote:mode_update', { sessionId, mode });
      setRemoteSessions((prev) =>
        prev.map((s) => (s.sessionId === sessionId ? { ...s, mode } : s))
      );
    },
    [sendWsEvent]
  );

  const sendRemoteInput = useCallback(
    (sessionId: string, input: RemoteInputPayload) => {
      sendWsEvent('remote:input', { sessionId, input });
    },
    [sendWsEvent]
  );

  const sendRemoteFrame = useCallback(
    (sessionId: string, dataUrl: string, width?: number, height?: number, fps?: number) => {
      sendWsEvent('remote:frame', { sessionId, dataUrl, width, height, fps });
    },
    [sendWsEvent]
  );

  const subscribeRemoteFrames = useCallback((cb: (frame: RemoteFramePacket) => void) => {
    remoteFrameListenersRef.current.add(cb);
    return () => {
      remoteFrameListenersRef.current.delete(cb);
    };
  }, []);

  const syncRoutingKeysToDevices = useCallback(
    (bundle?: RoutingKeyBundle): boolean => {
      const payload = sanitizeRoutingKeyBundle(bundle ?? loadRoutingKeyBundle());
      if (payload.nvidiaApiKeys.length === 0 && !payload.omniRouteUrl) {
        workspaceToastRef.current('Add an NVIDIA API key or OmniRoute URL before syncing.', 'warning');
        return false;
      }
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        workspaceToastRef.current('Pilot relay is offline. Connect online to sync keys to paired devices.', 'warning');
        return false;
      }
      sendWsEvent('pilot:keys_sync', { ...payload });
      return true;
    },
    [sendWsEvent]
  );

  const requestRoutingKeysFromDevices = useCallback((): boolean => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      workspaceToastRef.current('Pilot relay is offline. Reconnect to pull keys from a paired device.', 'warning');
      return false;
    }
    sendWsEvent('pilot:keys_request', {});
    workspaceToastRef.current('Requested routing keys from online paired devices...', 'primary');
    return true;
  }, [sendWsEvent]);

  const emergencyStop = useCallback(async () => {
    setOrbState('idle');
    setPendingApprovals([]);
    setRemoteSessions([]);
    setActiveRemoteSessionId(null);
    setHostingRemoteSessionId(null);
    if (isAuthenticated) {
      await triggerEmergencyStopPilot();
    }
    workspace.pushToast('Emergency Stop Pilot sent to all active sessions.', 'warning');
    triggerNativeHaptic('warning');
  }, [isAuthenticated, workspace]);

  const value = useMemo<PilotContextValue>(
    () => ({
      devices,
      pendingApprovals,
      auditLog,
      undoStack,
      wsConnected,
      reconnecting,
      loadingSync,
      syncError,
      orbOpen,
      setOrbOpen,
      orbState,
      setOrbState,
      orbTranscript,
      setOrbTranscript,
      orbRuntime,
      setOrbRuntime,
      pairModalOpen,
      setPairModalOpen,
      activePairing,
      pairingLoading,
      pairingError,
      incomingPairingCode,
      setIncomingPairingCode,
      startPairingFlow,
      refreshSync,
      updateDevice,
      revokeDevice,
      dispatchAction,
      resolveApproval,
      undoAction,
      emergencyStop,
      remoteSessions,
      activeRemoteSessionId,
      setActiveRemoteSessionId,
      hostingRemoteSessionId,
      remoteError,
      startRemoteSession,
      stopRemoteSession,
      updateRemoteQuality,
      updateRemoteMode,
      sendRemoteInput,
      sendRemoteFrame,
      setHostingRemoteSessionId,
      subscribeRemoteFrames,
      syncRoutingKeysToDevices,
      requestRoutingKeysFromDevices,
    }),
    [
      activePairing,
      activeRemoteSessionId,
      auditLog,
      devices,
      dispatchAction,
      emergencyStop,
      hostingRemoteSessionId,
      incomingPairingCode,
      loadingSync,
      orbOpen,
      orbRuntime,
      orbState,
      orbTranscript,
      pairModalOpen,
      pairingError,
      pairingLoading,
      pendingApprovals,
      reconnecting,
      refreshSync,
      remoteError,
      remoteSessions,
      requestRoutingKeysFromDevices,
      resolveApproval,
      revokeDevice,
      sendRemoteFrame,
      sendRemoteInput,
      startPairingFlow,
      startRemoteSession,
      stopRemoteSession,
      subscribeRemoteFrames,
      syncError,
      syncRoutingKeysToDevices,
      undoAction,
      undoStack,
      updateDevice,
      updateRemoteMode,
      updateRemoteQuality,
      wsConnected,
    ]
  );

  return <PilotContext.Provider value={value}>{children}</PilotContext.Provider>;
};

export function usePilot(): PilotContextValue {
  const ctx = useContext(PilotContext);
  if (!ctx) throw new Error('usePilot must be used within PilotProvider');
  return ctx;
}
