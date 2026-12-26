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
import { isHeimdalAndroidApp, showNativeNotification, triggerNativeHaptic } from '../lib/androidBridge';
import {
  ackPilotAction,
  buildPilotWsUrl,
  fetchPilotSync,
  requestPairingSession,
  requestPilotWsTicket,
  resolvePilotApproval,
  revokePairedDevice,
  submitPilotAction,
  triggerEmergencyStopPilot,
  updatePairedDevice,
} from '../lib/pilot/pilotApiClient';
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
  startPairingFlow: () => Promise<void>;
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

  const processedPlatformIdsRef = useRef<Set<string>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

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

  const refreshSync = useCallback(async () => {
    if (!isAuthenticated) {
      setLoadingSync(false);
      setSyncError(null);
      return;
    }
    setLoadingSync(true);
    const snapshot = await fetchPilotSync();
    if (snapshot) {
      setDevices(snapshot.devices);
      setPendingApprovals(snapshot.pendingApprovals);
      setAuditLog(snapshot.auditLog);
      setSyncError(null);
      for (const queued of snapshot.queuedPlatformActions) {
        applyIncomingPlatformAction(queued);
      }
    } else {
      setSyncError('Pilot server sync unavailable. Local platform actions still work.');
    }
    setLoadingSync(false);
  }, [applyIncomingPlatformAction, isAuthenticated]);

  // Connect WebSocket with exponential backoff + full state sync on reconnect
  useEffect(() => {
    if (!isAuthenticated) {
      setWsConnected(false);
      setReconnecting(false);
      return;
    }

    let cancelled = false;

    const connect = async () => {
      if (cancelled) return;
      const ticket = await requestPilotWsTicket();
      if (!ticket || cancelled) {
        if (!cancelled) {
          setReconnecting(true);
          const delay = Math.min(20_000, 1500 * Math.pow(2, reconnectAttemptRef.current));
          reconnectAttemptRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(() => void connect(), delay);
        }
        return;
      }

      const ws = new WebSocket(buildPilotWsUrl(ticket));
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
          if (Array.isArray(data.devices)) setDevices(data.devices as PairedDevice[]);
          if (Array.isArray(data.pendingApprovals)) {
            setPendingApprovals(data.pendingApprovals as PilotActionRecord[]);
          }
          if (Array.isArray(data.auditLog)) setAuditLog(data.auditLog as PilotActionRecord[]);
          if (Array.isArray(data.queuedPlatformActions)) {
            for (const q of data.queuedPlatformActions as PilotActionRecord[]) {
              applyIncomingPlatformAction(q);
            }
          }
          return;
        }

        if (event === 'device:paired' && data.device) {
          const paired = data.device as PairedDevice;
          setDevices((prev) => [paired, ...prev.filter((d) => d.deviceId !== paired.deviceId)]);
          setActivePairing(null);
          setPairModalOpen(false);
          workspace.pushToast(`Paired "${paired.name}" with HEIMDAL.`, 'success');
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
          workspace.pushToast(`Approval needed: ${rec.summary}`, 'warning');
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
          applyIncomingPlatformAction(data.record as PilotActionRecord);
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
              workspace.pushToast(`PC reply: ${detail}`, 'success');
              triggerNativeHaptic('success');
              if (isHeimdalAndroidApp()) {
                showNativeNotification('Heimdal PC Remote', detail, 'intelligence');
              }
            } else if (rec.status === 'failed') {
              workspace.pushToast(`PC error: ${detail}`, 'warning');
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

        if (event === 'pilot:stop') {
          setOrbState('idle');
          setPendingApprovals([]);
          workspace.pushToast('Emergency Stop Pilot triggered.', 'warning');
        }
      };

      ws.onclose = () => {
        wsRef.current = null;
        setWsConnected(false);
        if (!cancelled) {
          setReconnecting(true);
          const delay = Math.min(20_000, 1500 * Math.pow(2, reconnectAttemptRef.current));
          reconnectAttemptRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(() => void connect(), delay);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    void refreshSync();
    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [applyIncomingPlatformAction, isAuthenticated, refreshSync, workspace]);

  const startPairingFlow = useCallback(async () => {
    setPairModalOpen(true);
    setPairingError(null);
    if (!isAuthenticated) {
      setPairingError('Sign in to generate a live pairing QR code for your Windows PC.');
      return;
    }
    setPairingLoading(true);
    const result = await requestPairingSession();
    setPairingLoading(false);
    if (!result.ok) {
      setPairingError(result.error);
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

  const emergencyStop = useCallback(async () => {
    setOrbState('idle');
    setPendingApprovals([]);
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
      startPairingFlow,
      refreshSync,
      updateDevice,
      revokeDevice,
      dispatchAction,
      resolveApproval,
      undoAction,
      emergencyStop,
    }),
    [
      activePairing,
      auditLog,
      devices,
      dispatchAction,
      emergencyStop,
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
      resolveApproval,
      revokeDevice,
      startPairingFlow,
      syncError,
      undoAction,
      undoStack,
      updateDevice,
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
