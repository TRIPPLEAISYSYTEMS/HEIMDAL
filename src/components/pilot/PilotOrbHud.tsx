import React, { useMemo, useState } from 'react';
import { Mic, MicOff, Send, Square, X } from 'lucide-react';
import { usePilot } from '../../context/PilotContext';
import { isHeimdalAndroidApp } from '../../lib/androidBridge';
import { parsePilotCommand } from '../../lib/pilot/commandDispatch';

const STATE_LABELS = {
  idle: 'Ready',
  listening: 'Listening for "Hey Heimdal"',
  thinking: 'Reasoning',
  speaking: 'Speaking',
  pilot_active: 'Pilot Running',
  awaiting_approval: 'Awaiting Approval',
} as const;

export const PilotOrbHud: React.FC = () => {
  const {
    orbOpen,
    setOrbOpen,
    orbState,
    setOrbState,
    orbTranscript,
    setOrbTranscript,
    orbRuntime,
    setOrbRuntime,
    devices,
    pendingApprovals,
    dispatchAction,
    emergencyStop,
  } = usePilot();

  const isAndroidApk = isHeimdalAndroidApp();
  const [commandInput, setCommandInput] = useState('');
  const [targetDomain, setTargetDomain] = useState<'platform' | 'desktop'>(
    isAndroidApk ? 'desktop' : 'platform'
  );
  const [sending, setSending] = useState(false);

  const onlineWindows = useMemo(
    () => devices.find((d) => d.platform === 'windows' && d.online),
    [devices]
  );

  if (!orbOpen) {
    return (
      <button
        type="button"
        onClick={() => setOrbOpen(true)}
        aria-label="Open Heimdal Voice HUD"
        title='Open Heimdal Voice HUD ("Hey Heimdal")'
        className="fixed bottom-24 lg:bottom-5 left-4 z-40 group flex items-center gap-2.5 pl-2.5 pr-4 py-2 rounded-full glass-panel border border-primary/40 hover:border-primary transition-all cursor-pointer"
      >
        <span
          className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform group-hover:scale-105 ${
            orbState === 'awaiting_approval' || pendingApprovals.length > 0
              ? 'bg-warning/25 border border-warning'
              : 'bg-primary/20 border border-primary'
          }`}
          aria-hidden="true"
        >
          <Mic
            className={`w-3.5 h-3.5 ${
              orbState === 'awaiting_approval' || pendingApprovals.length > 0
                ? 'text-warning'
                : 'text-primary'
            }`}
          />
        </span>
        <span className="font-label text-label-sm text-on-surface whitespace-nowrap">
          {pendingApprovals.length > 0
            ? `Approve (${pendingApprovals.length})`
            : 'Heimdal Voice'}
        </span>
      </button>
    );
  }

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commandInput.trim();
    if (!text || sending) return;
    setSending(true);
    setOrbState('thinking');
    setOrbTranscript(text);

    try {
      const parsed = parsePilotCommand(text, targetDomain, {
        source: isAndroidApk ? 'android' : 'voice',
        windowsDeviceId: onlineWindows?.deviceId,
      });
      await dispatchAction(parsed);
      setCommandInput('');
    } finally {
      setSending(false);
      setOrbState((prev) => (prev === 'awaiting_approval' ? 'awaiting_approval' : 'idle'));
    }
  };

  const isWarning = orbState === 'awaiting_approval' || pendingApprovals.length > 0;

  return (
    <div
      role="region"
      aria-label="Heimdal Neural Orb Voice HUD"
      className="fixed bottom-24 lg:bottom-5 left-4 right-4 sm:right-auto sm:w-[360px] z-40 glass-modal rounded-2xl p-4 flex flex-col gap-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform duration-200 ${
              orbState === 'listening' || orbState === 'speaking' ? 'scale-110' : 'scale-100'
            } ${
              isWarning
                ? 'bg-warning/20 border border-warning'
                : 'bg-primary/20 border border-primary'
            }`}
            aria-hidden="true"
          >
            {orbState === 'listening' ? (
              <Mic className={`w-4 h-4 ${isWarning ? 'text-warning' : 'text-primary'}`} />
            ) : (
              <MicOff className={`w-4 h-4 ${isWarning ? 'text-warning' : 'text-primary'}`} />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-headline text-sm font-semibold text-on-surface leading-tight">
              Heimdal Voice HUD
            </h3>
            <p className="text-xs text-on-surface-variant truncate">
              {STATE_LABELS[orbState]} · {orbRuntime === 'router' ? 'Multi-Model Router' : 'Ollama Local'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOrbOpen(false)}
          aria-label="Minimize voice HUD"
          className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Execution target & runtime selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-surface-container-high border border-outline-variant">
          <button
            type="button"
            onClick={() => setTargetDomain('platform')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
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

        <button
          type="button"
          onClick={() => setOrbRuntime(orbRuntime === 'router' ? 'ollama' : 'router')}
          className="text-xs text-on-surface-variant hover:text-on-surface underline-offset-4 hover:underline cursor-pointer whitespace-nowrap"
        >
          {orbRuntime === 'router' ? 'Use Ollama' : 'Use Router'}
        </button>
      </div>

      {orbTranscript && (
        <p className="text-xs text-on-surface-variant bg-surface-container-high rounded-lg px-3 py-2 line-clamp-2">
          “{orbTranscript}”
        </p>
      )}

      <form onSubmit={(e) => void handleQuickSubmit(e)} className="flex items-center gap-2">
        <input
          type="text"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          placeholder={
            targetDomain === 'platform'
              ? 'e.g. Log 3200 KES hosting or switch to light mode'
              : 'e.g. Open VS Code or read screen'
          }
          className="flex-1 min-w-0 min-h-[38px] glass-input rounded-lg px-3 text-xs text-on-surface focus:border-primary focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !commandInput.trim()}
          aria-label="Send Heimdal command"
          className="w-9 h-9 rounded-lg glass-btn-primary text-on-primary inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-outline-variant">
        <button
          type="button"
          onClick={() => setOrbState(orbState === 'listening' ? 'idle' : 'listening')}
          className="min-h-[34px] px-3 rounded-lg glass-btn text-xs text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          {orbState === 'listening' ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-primary" />}
          <span>{orbState === 'listening' ? 'Mute Mic' : 'Listen'}</span>
        </button>
        <button
          type="button"
          onClick={() => void emergencyStop()}
          className="min-h-[34px] px-3 rounded-lg glass-btn text-xs text-error hover:bg-error-container/30 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Square className="w-3 h-3 fill-current" />
          <span>Stop Pilot</span>
        </button>
      </div>
    </div>
  );
};
