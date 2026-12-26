import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Check,
  Laptop,
  Lock,
  Monitor,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  Square,
  SunMoon,
  Terminal,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import { usePilot } from '../../context/PilotContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useHeimdalV2 } from '../../context/HeimdalV2Context';
import { resolveCommandSource } from '../../lib/desktopBridge';
import { inferCommandDomain, parseUnifiedCommand } from '../../lib/pilot/commandDispatch';
import { HeimdalParticleOrb } from '../pilot/HeimdalParticleOrb';

interface HeimdalWorkspaceBarProps {
  activeProviderName: string;
  activeModelId: string;
  providerConfigured: boolean;
  onJumpToTab: (tab: 'devices' | 'approvals' | 'voice' | 'audit' | 'library') => void;
}

const ORB_STATE_TEXT = {
  idle: 'Ready',
  listening: 'Listening for "Hey Heimdal"',
  thinking: 'Processing',
  speaking: 'Speaking',
  pilot_active: 'Pilot Running',
  awaiting_approval: 'Awaiting Approval',
} as const;

export const HeimdalWorkspaceBar: React.FC<HeimdalWorkspaceBarProps> = ({
  activeProviderName,
  activeModelId,
  providerConfigured,
  onJumpToTab,
}) => {
  const workspace = useWorkspace();
  const v2 = useHeimdalV2();
  const {
    devices,
    pendingApprovals,
    wsConnected,
    reconnecting,
    syncError,
    orbState,
    setOrbState,
    setOrbOpen,
    orbRuntime,
    setOrbRuntime,
    setOrbTranscript,
    startPairingFlow,
    refreshSync,
    dispatchAction,
    resolveApproval,
    emergencyStop,
  } = usePilot();

  const commandSource = resolveCommandSource();
  const [commandInput, setCommandInput] = useState('');
  const [sending, setSending] = useState(false);

  const onlineWindows = useMemo(
    () => devices.find((d) => d.platform === 'windows' && d.online) ?? null,
    [devices]
  );

  const detectedDomain = useMemo(
    () => inferCommandDomain(commandInput, 'platform'),
    [commandInput]
  );

  const hasPending = pendingApprovals.length > 0;
  const firstPending = pendingApprovals[0] ?? null;

  const submitCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commandInput.trim();
    if (!text || sending) return;
    setSending(true);
    setOrbState('thinking');
    setOrbTranscript(text);
    try {
      const parsed = parseUnifiedCommand(text, {
        source: commandSource,
        windowsDeviceId: onlineWindows?.deviceId,
      });
      await dispatchAction(parsed);
      setCommandInput('');
    } finally {
      setSending(false);
      setOrbState((prev) => (prev === 'awaiting_approval' ? 'awaiting_approval' : 'idle'));
    }
  };

  const runQuickFocusToggle = () => {
    const nextLocked = !workspace.state.focusLockActive;
    void dispatchAction({
      domain: 'platform',
      toolName: 'update_workspace_preferences',
      summary: nextLocked ? 'Enable Focus Lock' : 'Pause Focus Lock',
      args: { focusLockActive: nextLocked },
      source: commandSource,
    });
  };

  const runQuickThemeToggle = () => {
    const nextTheme = v2.data.preferences.theme === 'light' ? 'dark' : 'light';
    void dispatchAction({
      domain: 'platform',
      toolName: 'update_workspace_preferences',
      summary: `Switch theme to ${nextTheme} mode`,
      args: { theme: nextTheme },
      source: commandSource,
    });
  };

  const runQuickFinanceJump = () => {
    void dispatchAction({
      domain: 'platform',
      toolName: 'navigate_to_domain',
      summary: 'Open Finance module',
      args: { route: 'finance' },
      source: commandSource,
    });
  };

  const runQuickPcAction = (
    toolName: string,
    summary: string,
    args: Record<string, unknown> = {}
  ) => {
    void dispatchAction({
      domain: 'desktop',
      deviceId: onlineWindows?.deviceId,
      toolName,
      summary,
      args,
      source: commandSource,
    });
  };

  const bridgeLabel = wsConnected
    ? 'Live bridge connected'
    : reconnecting
    ? 'Reconnecting...'
    : 'Local mode';

  return (
    <header className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
      {/* Row 1: Unified Heimdal Orb identity + metadata + primary controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => setOrbOpen(true)}
            aria-label="Enter Heimdal Orb Mode"
            title='Enter Heimdal Orb Mode ("Hey Heimdal")'
            className={`w-11 h-11 rounded-full shrink-0 flex items-center justify-center border bg-[#050C1F]/70 transition-transform duration-200 hover:scale-105 cursor-pointer ${
              hasPending || orbState === 'awaiting_approval'
                ? 'border-warning/80'
                : 'border-primary/60'
            }`}
          >
            <HeimdalParticleOrb
              state={hasPending ? 'awaiting_approval' : orbState}
              size={40}
              variant="button"
            />
          </button>

          <div className="min-w-0">
            <h1 className="font-headline text-xl sm:text-2xl font-semibold text-on-surface tracking-tight leading-tight">
              Heimdal AI
            </h1>
            <p className="text-xs text-on-surface-variant mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
              <span className={hasPending ? 'text-warning font-medium' : 'text-primary font-medium'}>
                {ORB_STATE_TEXT[orbState]}
              </span>
              <span aria-hidden="true">·</span>
              <span>{bridgeLabel}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onJumpToTab('library')}
                className="font-mono hover:text-on-surface cursor-pointer truncate max-w-[260px]"
                title={`${activeProviderName} · ${activeModelId}`}
              >
                {activeProviderName} / {activeModelId}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setOrbRuntime(orbRuntime === 'router' ? 'ollama' : 'router')}
                className="hover:text-on-surface underline-offset-2 hover:underline cursor-pointer"
                title="Switch command runtime"
              >
                {orbRuntime === 'router' ? 'Router' : 'Ollama Local'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onJumpToTab('devices')}
                className="hover:text-on-surface cursor-pointer"
              >
                {onlineWindows
                  ? `${onlineWindows.name} online`
                  : `${devices.length} device${devices.length === 1 ? '' : 's'}`}
              </button>
              {!providerConfigured && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => onJumpToTab('library')}
                    className="text-warning hover:underline cursor-pointer"
                  >
                    Connect API key
                  </button>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setOrbOpen(true)}
            className="min-h-[38px] px-3.5 rounded-lg glass-btn text-xs font-label text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span>Orb Mode</span>
          </button>
          <button
            type="button"
            onClick={() => workspace.setActiveRoute('remote')}
            className="min-h-[38px] px-3.5 rounded-lg glass-btn text-xs font-label text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Monitor className="w-3.5 h-3.5 text-primary" />
            <span>Remote Desktop</span>
          </button>
          <button
            type="button"
            onClick={() => void startPairingFlow()}
            className="min-h-[38px] px-3.5 rounded-lg glass-btn-primary text-xs font-label text-on-primary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Pair Device (QR)</span>
          </button>
          <button
            type="button"
            onClick={() => void emergencyStop()}
            className="min-h-[38px] px-3.5 rounded-lg glass-btn text-xs font-label text-error hover:bg-error-container/30 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Stop Pilot</span>
          </button>
        </div>
      </div>

      {/* Row 2: Single Unified Command Bar (auto-routes Heimdal Workspace & Windows PC) */}
      <div className="pt-3 border-t border-outline-variant flex flex-col gap-2.5">
        <form
          onSubmit={(e) => void submitCommand(e)}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <div className="flex-1 min-w-0 flex items-center glass-input rounded-lg px-3.5 gap-2 focus-within:border-primary">
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              aria-label="Unified command for Heimdal workspace and paired Windows PC"
              placeholder={
                onlineWindows
                  ? `Command Heimdal or ${onlineWindows.name}… e.g. "Open VS Code", "Pause focus", "Battery"`
                  : 'Command Heimdal or your PC… e.g. "Open VS Code", "Light mode", "Log 3200 KES hosting"'
              }
              className="flex-1 min-w-0 min-h-[40px] bg-transparent text-sm text-on-surface focus:outline-none"
            />
            {commandInput.trim() && (
              <span className="text-[11px] text-on-surface-variant whitespace-nowrap shrink-0">
                {detectedDomain === 'desktop' ? '→ Windows PC' : '→ Workspace'}
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={sending || !commandInput.trim()}
            className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-xs font-label text-on-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Run</span>
          </button>
        </form>

        {/* One unified Quick Actions strip combining Workspace + PC seamlessly */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-on-surface-variant mr-1">Quick actions:</span>
          <button
            type="button"
            onClick={runQuickFocusToggle}
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {workspace.state.focusLockActive ? (
              <Unlock className="w-3.5 h-3.5 text-primary" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-primary" />
            )}
            <span>{workspace.state.focusLockActive ? 'Pause Focus' : 'Lock Focus'}</span>
          </button>
          <button
            type="button"
            onClick={runQuickThemeToggle}
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <SunMoon className="w-3.5 h-3.5 text-primary" />
            <span>{v2.data.preferences.theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
          </button>
          <button
            type="button"
            onClick={runQuickFinanceJump}
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Wallet className="w-3.5 h-3.5 text-primary" />
            <span>Finance</span>
          </button>
          <button
            type="button"
            onClick={() =>
              runQuickPcAction('get_system_info', 'Get Windows PC system info', {
                prompt: 'pc status',
              })
            }
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Laptop className="w-3.5 h-3.5 text-primary" />
            <span>PC Status</span>
          </button>
          <button
            type="button"
            onClick={() =>
              runQuickPcAction('get_battery_status', 'Check Windows PC battery', {
                prompt: 'battery status',
              })
            }
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <BatteryCharging className="w-3.5 h-3.5 text-primary" />
            <span>Battery</span>
          </button>
          <button
            type="button"
            onClick={() =>
              runQuickPcAction('open_app', 'Open VS Code on PC', {
                app: 'vscode',
                prompt: 'open vscode',
              })
            }
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Terminal className="w-3.5 h-3.5 text-primary" />
            <span>VS Code</span>
          </button>
          <button
            type="button"
            onClick={() =>
              runQuickPcAction('read_screen', 'Read Windows PC screen', {
                prompt: 'Summarize the active window on my PC',
              })
            }
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Monitor className="w-3.5 h-3.5 text-primary" />
            <span>Read Screen</span>
          </button>
          <button
            type="button"
            onClick={() =>
              runQuickPcAction('lock_pc', 'Lock Windows PC', { prompt: 'lock pc' })
            }
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-warning inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock PC</span>
          </button>
        </div>
      </div>

      {/* Conditional sync notice */}
      {syncError && (
        <div className="glass-tint-amber rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-on-warning-container">
          <span>{syncError}</span>
          <button
            type="button"
            onClick={() => void refreshSync()}
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry Sync</span>
          </button>
        </div>
      )}

      {/* Conditional inline approval prompt */}
      {firstPending && (
        <div className="glass-tint-amber rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border border-warning/35">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldAlert className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-on-surface truncate">
                Approval needed: {firstPending.summary}
              </p>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {firstPending.domain === 'platform' ? 'Heimdal Workspace' : 'Windows PC'} ·{' '}
                {pendingApprovals.length} pending
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onJumpToTab('approvals')}
              className="min-h-[32px] px-3 rounded-lg glass-btn text-xs text-on-surface cursor-pointer whitespace-nowrap"
            >
              Review Queue
            </button>
            <button
              type="button"
              onClick={() => void resolveApproval(firstPending.actionId, 'deny')}
              className="min-h-[32px] px-3 rounded-lg glass-btn text-xs text-error inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Deny</span>
            </button>
            <button
              type="button"
              onClick={() => void resolveApproval(firstPending.actionId, 'approve_once')}
              className="min-h-[32px] px-3 rounded-lg glass-btn-primary text-xs text-on-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Approve Once</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
