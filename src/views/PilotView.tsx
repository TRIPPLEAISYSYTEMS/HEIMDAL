import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Laptop,
  Mic,
  Monitor,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { usePilot } from '../context/PilotContext';
import {
  OLLAMA_FALLBACK_MODELS,
  SAFETY_POLICY_LABELS,
  type SafetyPolicy,
} from '../lib/pilot/platformRiskClient';

import { PilotPcTasksPanel } from '../components/pilot/PilotPcTasksPanel';
import { PilotVoicePresetsCard } from '../components/pilot/PilotVoicePresetsCard';

export type PilotSectionTab = 'devices' | 'tasks' | 'voice' | 'approvals' | 'audit';
type AuditFilter = 'all' | 'platform' | 'desktop' | 'pending' | 'undone';

export const PilotDevicesPanel: React.FC = () => {
  const { devices, loadingSync, startPairingFlow, updateDevice, revokeDevice } = usePilot();

  if (loadingSync && devices.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-6 space-y-3">
        <div className="h-5 w-48 rounded bg-surface-container-highest animate-pulse" />
        <div className="h-4 w-full max-w-md rounded bg-surface-container-highest animate-pulse" />
      </div>
    );
  }

  if (devices.length === 0) {
    return (
      <section className="glass-panel rounded-2xl p-6 sm:p-8 flex flex-col items-start gap-4">
        <Laptop className="w-8 h-8 text-primary" />
        <div>
          <h2 className="font-headline text-lg font-semibold text-on-surface">
            No paired PC or companion device yet
          </h2>
          <p className="text-body-sm text-on-surface-variant mt-1 max-w-2xl">
            Launch <code className="font-mono text-on-surface">Start Heimdal.cmd</code> from the{' '}
            <code className="font-mono text-on-surface">heimdal-pilot</code> folder on Windows 10/11 to connect your local wake word, Voice ID, Ollama fallback, and Pilot executor. In-platform commands already work immediately from the command bar above.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void startPairingFlow()}
          className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <QrCode className="w-4 h-4" />
          <span>Pair Device (QR)</span>
        </button>
      </section>
    );
  }

  return (
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
      {devices.map((dev) => (
        <article
          key={dev.deviceId}
          className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              {dev.platform === 'android' ? (
                <Smartphone className="w-5 h-5 text-primary shrink-0 mt-0.5" />
              ) : (
                <Laptop className="w-5 h-5 text-primary shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <h3 className="font-headline text-base font-semibold text-on-surface truncate">
                  {dev.name}
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {dev.platform} · {dev.online ? 'Connected' : 'Offline'} · Last seen{' '}
                  <span className="font-mono tabular-nums">
                    {new Date(dev.lastSeenAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void revokeDevice(dev.deviceId)}
              aria-label={`Revoke ${dev.name}`}
              className="min-h-[34px] px-3 rounded-lg glass-btn text-xs text-error hover:bg-error-container/30 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Revoke Device</span>
            </button>
          </div>

          <div className="pt-3 border-t border-outline-variant flex flex-col gap-2">
            <label
              htmlFor={`policy-${dev.deviceId}`}
              className="text-xs font-medium text-on-surface-variant"
            >
              Pilot Safety Policy
            </label>
            <select
              id={`policy-${dev.deviceId}`}
              value={dev.safetyPolicy}
              onChange={(e) =>
                void updateDevice(dev.deviceId, {
                  safetyPolicy: e.target.value as SafetyPolicy,
                })
              }
              className="w-full min-h-[40px] glass-input rounded-lg px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
            >
              {(Object.keys(SAFETY_POLICY_LABELS) as SafetyPolicy[]).map((key) => (
                <option key={key} value={key}>
                  {SAFETY_POLICY_LABELS[key].label}
                </option>
              ))}
            </select>
            <p className="text-xs text-on-surface-variant">
              {SAFETY_POLICY_LABELS[dev.safetyPolicy].description}
            </p>
          </div>

          <p className="text-xs text-on-surface-variant pt-2 border-t border-outline-variant">
            Capabilities:{' '}
            {[
              dev.capabilities.apps && 'Apps',
              dev.capabilities.browser && 'Browser',
              dev.capabilities.vision && 'Vision',
              dev.capabilities.wakeWord && 'Wake Word',
              dev.capabilities.voiceId && 'Voice ID',
              dev.capabilities.ollama && 'Ollama',
            ]
              .filter(Boolean)
              .join(' · ') || 'Standard'}
          </p>
        </article>
      ))}
    </section>
  );
};

export const PilotVoicePanel: React.FC = () => {
  const { devices, updateDevice, orbRuntime, setOrbRuntime, setOrbOpen } = usePilot();

  const primaryWindows = useMemo(
    () => devices.find((d) => d.platform === 'windows') ?? devices[0] ?? null,
    [devices]
  );

  return (
    <div className="flex flex-col gap-5">
      <PilotVoicePresetsCard />
      <section className="glass-panel rounded-2xl p-6 flex flex-col gap-5 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-headline text-lg font-semibold text-on-surface">
            &ldquo;Hey Heimdal&rdquo; Wake Word &amp; Voice ID
          </h2>
          <p className="text-body-sm text-on-surface-variant mt-1">
            Voice embeddings are stored strictly on your Windows PC and never uploaded to the cloud.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOrbOpen(true)}
          className="min-h-[38px] px-3.5 rounded-lg glass-btn text-xs text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Mic className="w-3.5 h-3.5 text-primary" />
          <span>Open Voice HUD</span>
        </button>
      </div>

      <div className="divide-y divide-outline-variant">
        <div className="py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-on-surface">Active command runtime</h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Choose between the HEIMDAL multi-model router or local Ollama fallback for voice commands.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant">
            <button
              type="button"
              onClick={() => setOrbRuntime('router')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                orbRuntime === 'router'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Multi-Model Router
            </button>
            <button
              type="button"
              onClick={() => setOrbRuntime('ollama')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                orbRuntime === 'ollama'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Ollama Local
            </button>
          </div>
        </div>

        <div className="py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-on-surface">Wake word activation</h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Listen locally for &ldquo;Hey Heimdal&rdquo; to trigger the cyan neural orb.
            </p>
          </div>
          <button
            type="button"
            disabled={!primaryWindows}
            onClick={() =>
              primaryWindows &&
              void updateDevice(primaryWindows.deviceId, {
                voiceSettings: {
                  wakeWordEnabled: !primaryWindows.voiceSettings.wakeWordEnabled,
                },
              })
            }
            className="min-h-[38px] px-4 rounded-lg glass-btn text-xs text-on-surface cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {primaryWindows?.voiceSettings.wakeWordEnabled ?? true ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        <div className="py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-on-surface">Local Voice ID verification</h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              {primaryWindows?.voiceSettings.voiceIdEnrolled
                ? 'Voice print enrolled locally · Ignores TV and background voices.'
                : 'Not enrolled yet · Capture 3 short baseline phrases on your Windows PC.'}
            </p>
          </div>
          <button
            type="button"
            disabled={!primaryWindows}
            onClick={() =>
              primaryWindows &&
              void updateDevice(primaryWindows.deviceId, {
                voiceSettings: {
                  voiceIdEnabled: !primaryWindows.voiceSettings.voiceIdEnabled,
                },
              })
            }
            className="min-h-[38px] px-4 rounded-lg glass-btn text-xs text-on-surface cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {primaryWindows?.voiceSettings.voiceIdEnabled ? 'Disable Filter' : 'Enable Filter'}
          </button>
        </div>

        <div className="py-4 flex flex-col gap-2">
          <label htmlFor="ollama-fallback-select" className="text-sm font-medium text-on-surface">
            Local Ollama fallback model
          </label>
          <p className="text-xs text-on-surface-variant">
            Used automatically when offline, rate-limited, or inspecting private screen frames.
          </p>
          <select
            id="ollama-fallback-select"
            value={primaryWindows?.voiceSettings.ollamaModel ?? 'qwen3.5:2b'}
            disabled={!primaryWindows}
            onChange={(e) =>
              primaryWindows &&
              void updateDevice(primaryWindows.deviceId, {
                voiceSettings: { ollamaModel: e.target.value },
              })
            }
            className="max-w-md min-h-[40px] glass-input rounded-lg px-3 text-sm text-on-surface focus:border-primary focus:outline-none disabled:opacity-50"
          >
            {OLLAMA_FALLBACK_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          {!primaryWindows && (
            <p className="text-xs text-on-surface-variant">
              Pair a Windows PC to persist wake word, Voice ID, and Ollama preferences remotely.
            </p>
          )}
        </div>
      </div>
      </section>
    </div>
  );
};

export const PilotApprovalsPanel: React.FC = () => {
  const { pendingApprovals, resolveApproval } = usePilot();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (pendingApprovals.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [pendingApprovals.length]);

  const decide = async (
    actionId: string,
    decision: 'approve_once' | 'approve_session' | 'deny'
  ) => {
    setBusyId(actionId);
    await resolveApproval(actionId, decision);
    setBusyId(null);
  };

  if (pendingApprovals.length === 0) {
    return (
      <section className="glass-panel rounded-2xl p-6 sm:p-8 flex flex-col items-start gap-3">
        <ShieldCheck className="w-8 h-8 text-success" />
        <h2 className="font-headline text-lg font-semibold text-on-surface">
          No actions waiting for approval
        </h2>
        <p className="text-body-sm text-on-surface-variant max-w-xl">
          Risky desktop actions (sending messages, deleting files, shell commands) and destructive HEIMDAL edits (deleting records, triggering webhooks, high-value KES entries) pause here with a 60-second safe auto-deny timer.
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      {pendingApprovals.map((item) => {
        const expiresMs = item.expiresAt ? Date.parse(item.expiresAt) : nowMs + 60_000;
        const secondsLeft = Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));
        const isBusy = busyId === item.actionId;

        return (
          <article
            key={item.actionId}
            className="glass-panel rounded-2xl p-5 flex flex-col gap-4 border border-warning/35"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <ShieldAlert className="w-5 h-5 text-warning shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-on-surface">{item.summary}</h3>
                  <p className="text-xs text-on-surface-variant mt-1 flex flex-wrap items-center gap-1.5">
                    <span>{item.domain === 'platform' ? 'HEIMDAL Platform' : 'Windows PC Pilot'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-on-surface">{item.toolName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-warning tabular-nums">
                      Auto-deny in {secondsLeft}s
                    </span>
                  </p>
                  <p className="text-xs text-on-surface-variant mt-1.5 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                    <span>{item.riskReason}</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void decide(item.actionId, 'deny')}
                  className="min-h-[38px] px-3.5 rounded-lg glass-btn text-xs text-error hover:bg-error-container/30 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Deny</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void decide(item.actionId, 'approve_session')}
                  className="min-h-[38px] px-3.5 rounded-lg glass-btn text-xs text-on-surface cursor-pointer whitespace-nowrap"
                >
                  Approve Session
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void decide(item.actionId, 'approve_once')}
                  className="min-h-[38px] px-3.5 rounded-lg glass-btn-primary text-xs text-on-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Approve Once</span>
                </button>
              </div>
            </div>

            {item.diffPreview && item.diffPreview.length > 0 && (
              <div className="rounded-xl border border-outline-variant overflow-hidden">
                <div className="grid grid-cols-3 gap-2 px-3 py-2 text-xs font-medium text-on-surface-variant border-b border-outline-variant bg-surface-container-high">
                  <span>Field</span>
                  <span>Before</span>
                  <span>After</span>
                </div>
                <div className="divide-y divide-outline-variant max-h-44 overflow-y-auto">
                  {item.diffPreview.map((row) => (
                    <div
                      key={row.field}
                      className="grid grid-cols-3 gap-2 px-3 py-2 text-xs font-mono tabular-nums"
                    >
                      <span className="text-on-surface truncate">{row.field}</span>
                      <span className="text-on-surface-variant truncate">{row.before}</span>
                      <span className="text-primary truncate">{row.after}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {item.screenshotThumbRef && (
              <div className="rounded-xl border border-outline-variant overflow-hidden bg-surface-container-low max-w-md">
                <img
                  src={item.screenshotThumbRef}
                  alt="Target screen preview"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-48 object-contain"
                />
                <div className="px-3 py-1.5 text-xs text-on-surface-variant flex items-center gap-1.5 border-t border-outline-variant">
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Windows PC screen preview before action</span>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
};

export const PilotAuditPanel: React.FC = () => {
  const { auditLog, undoStack, undoAction } = usePilot();
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredAudit = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLog.filter((item) => {
      if (auditFilter === 'platform' && item.domain !== 'platform') return false;
      if (auditFilter === 'desktop' && item.domain !== 'desktop') return false;
      if (
        auditFilter === 'pending' &&
        item.status !== 'pending_approval' &&
        item.status !== 'denied' &&
        item.status !== 'expired'
      ) {
        return false;
      }
      if (auditFilter === 'undone' && item.status !== 'undone') return false;
      if (!q) return true;
      return (
        item.summary.toLowerCase().includes(q) ||
        item.toolName.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q)
      );
    });
  }, [auditFilter, auditLog, searchQuery]);

  const undoByActionId = useMemo(
    () => new Map(undoStack.map((u) => [u.actionId, u])),
    [undoStack]
  );

  return (
    <section className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-surface-container-high border border-outline-variant overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'platform', label: 'Platform Edits' },
              { id: 'desktop', label: 'PC Actions' },
              { id: 'pending', label: 'Pending / Denied' },
              { id: 'undone', label: 'Undone' },
            ] as { id: AuditFilter; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setAuditFilter(f.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                auditFilter === f.id
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search actions..."
            className="w-full min-h-[38px] glass-input rounded-lg pl-8 pr-3 text-xs text-on-surface focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {filteredAudit.length === 0 ? (
        <div className="py-10 text-center text-body-sm text-on-surface-variant">
          <CheckCircle2 className="w-6 h-6 text-on-surface-variant mx-auto mb-2" />
          <p>No recorded actions match this filter yet.</p>
        </div>
      ) : (
        <div className="divide-y divide-outline-variant">
          {filteredAudit.map((row) => {
            const undoEntry = undoByActionId.get(row.actionId);
            return (
              <div
                key={row.actionId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm text-on-surface font-medium truncate">{row.summary}</p>
                  <p className="text-xs text-on-surface-variant mt-0.5 flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                    <span>{row.domain === 'platform' ? 'Platform' : 'PC'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{row.source}</span>
                    <span aria-hidden="true">·</span>
                    <span>{row.toolName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{row.status.replace(/_/g, ' ')}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {new Date(row.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </p>
                  {row.resultMessage && (
                    <p className="text-xs text-primary mt-1 break-words">{row.resultMessage}</p>
                  )}
                  {row.errorMessage && (
                    <p className="text-xs text-error mt-1 break-words">{row.errorMessage}</p>
                  )}
                </div>
                {undoEntry && row.status !== 'undone' && (
                  <button
                    type="button"
                    onClick={() => undoAction(row.actionId)}
                    className="self-start sm:self-center min-h-[32px] px-3 rounded-lg glass-btn text-xs text-primary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Undo</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

interface PilotViewProps {
  embedded?: boolean;
  initialSection?: PilotSectionTab;
}

export const PilotView: React.FC<PilotViewProps> = ({
  embedded = false,
  initialSection = 'devices',
}) => {
  const {
    devices,
    pendingApprovals,
    wsConnected,
    reconnecting,
    syncError,
    setOrbOpen,
    startPairingFlow,
    refreshSync,
    emergencyStop,
  } = usePilot();

  const [activeTab, setActiveTab] = useState<PilotSectionTab>(initialSection);

  useEffect(() => {
    setActiveTab(initialSection);
  }, [initialSection]);

  const body = (
    <div className="flex flex-col gap-5">
      {syncError && (
        <div className="glass-tint-amber rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-body-sm text-on-warning-container">
          <span>{syncError}</span>
          <button
            type="button"
            onClick={() => void refreshSync()}
            className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Sync</span>
          </button>
        </div>
      )}

      {!embedded && (
        <div
          role="tablist"
          aria-label="Pilot workspace sections"
          className="flex items-center gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant self-start overflow-x-auto max-w-full"
        >
          {(
            [
              { id: 'devices', label: 'Devices & Pairing' },
              { id: 'tasks', label: 'PC Tasks' },
              { id: 'voice', label: 'Voice & Presets' },
              { id: 'approvals', label: `Approvals (${pendingApprovals.length})` },
              { id: 'audit', label: 'Audit & Undo Log' },
            ] as { id: PilotSectionTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'devices' && <PilotDevicesPanel />}
      {activeTab === 'tasks' && <PilotPcTasksPanel />}
      {activeTab === 'voice' && <PilotVoicePanel />}
      {activeTab === 'approvals' && <PilotApprovalsPanel />}
      {activeTab === 'audit' && <PilotAuditPanel />}
    </div>
  );

  if (embedded) {
    return body;
  }

  return (
    <main className="flex-1 min-w-0 p-4 lg:p-gutter-xl flex flex-col gap-6 max-w-[1440px] w-full mx-auto">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-headline text-2xl lg:text-3xl font-semibold text-on-surface tracking-tight">
            Heimdal Pilot &amp; Devices
          </h1>
          <p className="text-body-sm text-on-surface-variant mt-1 max-w-2xl">
            Manage paired Windows PC and Android companions, configure the &ldquo;Hey Heimdal&rdquo; wake word and Voice ID, and approve or undo actions across your computer and HEIMDAL platform.
          </p>
          <p className="text-xs text-on-surface-variant mt-2 flex flex-wrap items-center gap-1.5">
            <span>{wsConnected ? 'Live bridge connected' : reconnecting ? 'Reconnecting...' : 'Local mode'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{devices.length} paired device{devices.length === 1 ? '' : 's'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{pendingApprovals.length} pending approval{pendingApprovals.length === 1 ? '' : 's'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setOrbOpen(true)}
            className="min-h-[40px] px-4 rounded-lg glass-btn text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Mic className="w-4 h-4 text-primary" />
            <span>Open Voice HUD</span>
          </button>
          <button
            type="button"
            onClick={() => void emergencyStop()}
            className="min-h-[40px] px-4 rounded-lg glass-btn text-error hover:bg-error-container/30 font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop Pilot</span>
          </button>
          <button
            type="button"
            onClick={() => void startPairingFlow()}
            className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            <span>Pair Device (QR)</span>
          </button>
        </div>
      </header>

      {body}
    </main>
  );
};
