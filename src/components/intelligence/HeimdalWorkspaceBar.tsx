import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Check,
  Laptop,
  Lock,
  Mic,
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
import { isHeimdalAndroidApp } from '../../lib/androidBridge';
import { parsePilotCommand } from '../../lib/pilot/commandDispatch';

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

  const isAndroidApk = isHeimdalAndroidApp();
  const commandSource = isAndroidApk ? 'android' : 'web';
  const [targetDomain, setTargetDomain] = useState<'platform' | 'desktop'>(
    isAndroidApk ? 'desktop' : 'platform'
  );
  const [commandInput, setCommandInput] = useState('');
  const [sending, setSending] = useState(false);

  const onlineWindows = useMemo(
    () => devices.find((d) => d.platform === 'windows' && d.online) ?? null,
    [devices]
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
      const parsed = parsePilotCommand(text, targetDomain, {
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

  const runQuickPcAction = (toolName: string, summary: string, args: Record<string, unknown> = {}) => {
    void dispatchAction({
      domain: 'desktop',
      deviceId: onlineWindows?.deviceId,
      toolName,
      summary,
      args,
      source: commandSource,
    });
  };

  const runQuickReadScreen = () => {
    runQuickPcAction('read_screen', 'Read Windows PC screen', {
      prompt: 'Summarize the active window on my PC',
    });
  };

  const bridgeLabel = wsConnected
    ? 'Live bridge connected'
    : reconnecting
    ? 'Reconnecting...'
    : 'Local mode';

  return (
    <header className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
      {/* Row 1: Neural Orb identity + metadata line + primary controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => setOrbOpen(true)}
            aria-label="Open Heimdal Voice HUD"
            title='Open Heimdal Voice HUD ("Hey Heimdal")'
            className={`w-11 h-11 rounded-full shrink-0 flex items-center justify-center border transition-colors cursor-pointer ${
              hasPending || orbState === 'awaiting_approval'
                ? 'bg-warning/15 border-warning text-warning'
                : 'bg-primary/15 border-primary text-primary hover:bg-primary/20'
            }`}
          >
            <Mic className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <h1 className="font-headline text-xl sm:text-2xl font-semibold text-on-surface tracking-tight leading-tight">
              Heimdal AI Workspace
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
                title="Switch voice command runtime"
              >
                {orbRuntime === 'router' ? 'Router' : 'Ollama Local'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onJumpToTab('devices')}
                className="hover:text-on-surface cursor-pointer"
              >
                {devices.length} device{devices.length === 1 ? '' : 's'}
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
            <Mic className="w-3.5 h-3.5 text-primary" />
            <span>Voice HUD</span>
          </button>
          <button
            type="button"
            onClick={() => void startPairingFlow()}
            className="min-h-[38px] px-3.5 rounded-lg glass-btn-primary text-xs font-label text-on-primary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Pair Windows PC</span>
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

      {/* Row 2: Unified Command Bar targeting Platform or Windows PC */}
      <div className="pt-3 border-t border-outline-variant flex flex-col gap-2.5">
        <form onSubmit={(e) => void submitCommand(e)} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div
            role="group"
            aria-label="Heimdal command target"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant self-start sm:self-auto shrink-0"
          >
            <button
              type="button"
              onClick={() => setTargetDomain('platform')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                targetDomain === 'platform'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Platform
            </button>
            <button
              type="button"
              onClick={() => setTargetDomain('desktop')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                targetDomain === 'desktop'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  onlineWindows ? 'bg-success' : 'bg-outline-variant'
                }`}
                aria-hidden="true"
              />
              <span>Windows PC</span>
            </button>
          </div>

          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            aria-label={
              targetDomain === 'platform'
                ? 'Command Heimdal to modify the platform'
                : 'Command Heimdal Pilot on your Windows PC'
            }
            placeholder={
              targetDomain === 'platform'
                ? 'Instruct Heimdal... e.g. "Switch to light mode", "Pause focus", "Log 3200 KES hosting"'
                : onlineWindows
                ? `Pilot ${onlineWindows.name}... e.g. "Read screen", "Open VS Code"`
                : 'Pilot Windows PC... e.g. "Read screen", "Open VS Code" (pair PC first)'
            }
            className="flex-1 min-w-0 min-h-[40px] glass-input rounded-lg px-3.5 text-sm text-on-surface focus:border-primary focus:outline-none"
          />

          <button
            type="submit"
            disabled={sending || !commandInput.trim()}
            className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-xs font-label text-on-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Run Command</span>
          </button>
        </form>

        {/* Quick Actions Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-on-surface-variant mr-1">
            {targetDomain === 'desktop' ? 'PC Remote:' : 'Quick actions:'}
          </span>
          {targetDomain === 'desktop' ? (
            <>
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
                <span>Open VS Code</span>
              </button>
              <button
                type="button"
                onClick={runQuickReadScreen}
                className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Monitor className="w-3.5 h-3.5 text-primary" />
                <span>Read PC Screen</span>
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
            </>
          ) : (
            <>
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
                <span>
                  {v2.data.preferences.theme === 'light' ? 'Dark Mode' : 'Light Mode'}
                </span>
              </button>
              <button
                type="button"
                onClick={runQuickFinanceJump}
                className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Wallet className="w-3.5 h-3.5 text-primary" />
                <span>Open Finance</span>
              </button>
              <button
                type="button"
                onClick={runQuickReadScreen}
                className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Monitor className="w-3.5 h-3.5 text-primary" />
                <span>Read PC Screen</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onJumpToTab('devices')}
            className="min-h-[30px] px-2.5 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Laptop className="w-3.5 h-3.5 text-primary" />
            <span>Manage Devices</span>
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
                {firstPending.domain === 'platform' ? 'Platform' : 'Windows PC'} ·{' '}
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
