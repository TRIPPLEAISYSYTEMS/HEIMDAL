import React, { useEffect, useMemo, useState } from 'react';
import { Check, Mic, MicOff, Send, ShieldAlert, Square, X } from 'lucide-react';
import { usePilot } from '../../context/PilotContext';
import { resolveCommandSource } from '../../lib/desktopBridge';
import { inferCommandDomain, parseUnifiedCommand } from '../../lib/pilot/commandDispatch';
import { HeimdalParticleOrb } from './HeimdalParticleOrb';

const STATE_LABELS = {
  idle: 'Ready',
  listening: 'Listening for "Hey Heimdal"',
  thinking: 'Processing',
  speaking: 'Speaking',
  pilot_active: 'Pilot Active',
  awaiting_approval: 'Awaiting Approval',
} as const;

function useOrbStageSize(): number {
  const [size, setSize] = useState(460);

  useEffect(() => {
    const compute = () => {
      if (typeof window === 'undefined') return;
      const shortest = Math.min(window.innerWidth * 0.92, window.innerHeight * 0.68);
      setSize(Math.round(Math.max(260, Math.min(600, shortest))));
    };
    compute();
    window.addEventListener('resize', compute);
    return () => window.removeEventListener('resize', compute);
  }, []);

  return size;
}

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
    resolveApproval,
    emergencyStop,
  } = usePilot();

  const [commandInput, setCommandInput] = useState('');
  const [sending, setSending] = useState(false);
  const stageSize = useOrbStageSize();

  const onlineWindows = useMemo(
    () => devices.find((d) => d.platform === 'windows' && d.online) ?? null,
    [devices]
  );

  const firstPending = pendingApprovals[0] ?? null;
  const detectedDomain = useMemo(
    () => inferCommandDomain(commandInput, 'platform'),
    [commandInput]
  );

  useEffect(() => {
    if (!orbOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOrbOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [orbOpen, setOrbOpen]);

  const handleUnifiedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commandInput.trim();
    if (!text || sending) return;
    setSending(true);
    setOrbState('thinking');
    setOrbTranscript(text);

    try {
      const commandSource = resolveCommandSource();
      const parsed = parseUnifiedCommand(text, {
        source: commandSource === 'web' ? 'voice' : commandSource,
        windowsDeviceId: onlineWindows?.deviceId,
      });
      await dispatchAction(parsed);
      setCommandInput('');
    } finally {
      setSending(false);
      setOrbState((prev) => (prev === 'awaiting_approval' ? 'awaiting_approval' : 'idle'));
    }
  };

  if (!orbOpen) {
    const hasPending = pendingApprovals.length > 0;
    return (
      <button
        type="button"
        onClick={() => setOrbOpen(true)}
        aria-label={
          hasPending
            ? `Enter Heimdal Orb Mode (${pendingApprovals.length} pending approvals)`
            : 'Enter Heimdal Orb Mode'
        }
        title='Heimdal Orb Mode ("Hey Heimdal")'
        className={`fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-6 left-1/2 -translate-x-1/2 z-40 w-[58px] h-[58px] rounded-full flex items-center justify-center cursor-pointer transition-transform duration-200 hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary bg-[#050C1F]/65 backdrop-blur-md border ${
          hasPending || orbState === 'awaiting_approval'
            ? 'border-warning/80 shadow-[0_0_28px_rgba(251,191,36,0.45)]'
            : 'border-primary/60 shadow-[0_0_28px_rgba(34,211,238,0.38)] hover:shadow-[0_0_38px_rgba(34,211,238,0.58)]'
        }`}
      >
        <HeimdalParticleOrb
          state={hasPending ? 'awaiting_approval' : orbState}
          size={54}
          variant="button"
        />
        {hasPending && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-warning text-on-warning text-[11px] font-semibold flex items-center justify-center tabular-nums"
          >
            {pendingApprovals.length}
          </span>
        )}
      </button>
    );
  }

  const isWarning = orbState === 'awaiting_approval' || pendingApprovals.length > 0;
  const effectiveOrbState = isWarning ? 'awaiting_approval' : orbState;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Heimdal Orb Mode"
      className="fixed inset-0 z-40 flex flex-col items-center justify-between px-4 sm:px-6 pt-6 pb-8 pointer-events-auto backdrop-blur-[6px] bg-[#030716]/25 transition-all duration-500"
    >
      {/* Minimal top edge exit control */}
      <div className="w-full max-w-5xl flex items-center justify-between gap-4">
        <div className="text-xs text-on-surface-variant flex items-center gap-2 select-none">
          <span className="font-headline text-sm font-semibold text-on-surface tracking-tight">
            Heimdal
          </span>
          <span aria-hidden="true">·</span>
          <span className={isWarning ? 'text-warning font-medium' : 'text-primary font-medium'}>
            {STATE_LABELS[effectiveOrbState]}
          </span>
          {onlineWindows && (
            <>
              <span aria-hidden="true">·</span>
              <span className="hidden sm:inline text-on-surface-variant">
                {onlineWindows.name} connected
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOrbOpen(false)}
          aria-label="Exit Heimdal Orb Mode"
          className="min-h-[38px] px-3.5 rounded-full glass-btn text-xs font-label text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" />
          <span>Exit</span>
        </button>
      </div>

      {/* Centerpiece Neural Particle Orb */}
      <div className="flex-1 flex flex-col items-center justify-center gap-4 min-h-0">
        <button
          type="button"
          onClick={() => setOrbState(orbState === 'listening' ? 'idle' : 'listening')}
          aria-label={
            orbState === 'listening'
              ? 'Mute Heimdal microphone'
              : 'Activate Heimdal voice listening'
          }
          className="relative rounded-full flex items-center justify-center cursor-pointer transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        >
          <HeimdalParticleOrb state={effectiveOrbState} size={stageSize} variant="stage" />
        </button>

        <p className="text-sm sm:text-base text-on-surface/90 text-center max-w-xl min-h-[1.5rem] px-2">
          {orbTranscript ? `“${orbTranscript}”` : 'Tap the orb to speak, or command Heimdal and your PC below.'}
        </p>

        {firstPending && (
          <div className="glass-tint-amber border border-warning/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 max-w-xl w-full">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldAlert className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-on-surface truncate">
                  Approval needed: {firstPending.summary}
                </p>
                <p className="text-xs text-on-surface-variant">
                  {firstPending.domain === 'platform' ? 'Heimdal Workspace' : 'Windows PC'} ·{' '}
                  {pendingApprovals.length} pending
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void resolveApproval(firstPending.actionId, 'deny')}
                className="min-h-[34px] px-3 rounded-lg glass-btn text-xs text-error inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Deny</span>
              </button>
              <button
                type="button"
                onClick={() => void resolveApproval(firstPending.actionId, 'approve_once')}
                className="min-h-[34px] px-3 rounded-lg glass-btn-primary text-xs text-on-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Approve</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Minimal unified floating command dock */}
      <div className="w-full max-w-xl flex flex-col gap-3">
        <form
          onSubmit={(e) => void handleUnifiedSubmit(e)}
          className="glass-panel rounded-2xl p-2 flex items-center gap-2 border border-outline-variant/60"
        >
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder='Ask Heimdal anything… e.g. "Open VS Code", "Pause focus", "Battery"'
            aria-label="Unified Heimdal and PC command"
            className="flex-1 min-w-0 min-h-[42px] bg-transparent px-3 text-sm text-on-surface placeholder:text-on-surface-variant/75 focus:outline-none"
          />
          {commandInput.trim() && (
            <span className="hidden sm:inline text-[11px] text-on-surface-variant whitespace-nowrap shrink-0 pr-1">
              → {detectedDomain === 'desktop' ? 'PC' : 'Workspace'}
            </span>
          )}
          <button
            type="submit"
            disabled={sending || !commandInput.trim()}
            aria-label="Send command"
            className="w-10 h-10 rounded-xl glass-btn-primary text-on-primary inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        <div className="flex items-center justify-center gap-3 text-xs text-on-surface-variant">
          <button
            type="button"
            onClick={() => setOrbState(orbState === 'listening' ? 'idle' : 'listening')}
            className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {orbState === 'listening' ? (
              <MicOff className="w-3.5 h-3.5" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-primary" />
            )}
            <span>{orbState === 'listening' ? 'Mute' : 'Listen'}</span>
          </button>
          <button
            type="button"
            onClick={() => setOrbRuntime(orbRuntime === 'router' ? 'ollama' : 'router')}
            className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface cursor-pointer whitespace-nowrap"
          >
            {orbRuntime === 'router' ? 'Router' : 'Ollama Local'}
          </button>
          <button
            type="button"
            onClick={() => void emergencyStop()}
            className="min-h-[34px] px-3 rounded-lg glass-btn text-error hover:bg-error-container/30 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Stop</span>
          </button>
        </div>
      </div>
    </div>
  );
};
