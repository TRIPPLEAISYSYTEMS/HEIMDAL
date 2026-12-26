import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Monitor, ShieldAlert, X } from 'lucide-react';
import { usePilot } from '../../context/PilotContext';

export const ApprovalPromptModal: React.FC = () => {
  const { pendingApprovals, resolveApproval } = usePilot();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const active = pendingApprovals[0] ?? null;

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!active) return null;

  const expiresMs = active.expiresAt ? Date.parse(active.expiresAt) : nowMs + 60_000;
  const secondsLeft = Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));
  const isBusy = busyId === active.actionId;

  const decide = async (decision: 'approve_once' | 'approve_session' | 'deny') => {
    setBusyId(active.actionId);
    await resolveApproval(active.actionId, decision);
    setBusyId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="pilot-approval-title"
    >
      <div className="w-full max-w-xl glass-modal rounded-2xl p-6 flex flex-col gap-5 border border-warning/40">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl glass-tint-amber flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-warning" />
            </div>
            <div className="min-w-0">
              <h2 id="pilot-approval-title" className="font-headline text-headline-md text-on-surface">
                Approval Required
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5 flex flex-wrap items-center gap-1.5">
                <span>{active.domain === 'platform' ? 'HEIMDAL Platform' : 'Windows PC Pilot'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-on-surface">{active.toolName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-warning tabular-nums">Auto-deny in {secondsLeft}s</span>
              </p>
            </div>
          </div>
          {pendingApprovals.length > 1 && (
            <span className="text-xs font-mono text-on-surface-variant tabular-nums shrink-0">
              +{pendingApprovals.length - 1} queued
            </span>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-body-md font-medium text-on-surface">{active.summary}</p>
          <p className="text-body-sm text-on-surface-variant flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            <span>{active.riskReason}</span>
          </p>
        </div>

        {/* Before -> After diff table for platform changes */}
        {active.diffPreview && active.diffPreview.length > 0 && (
          <div className="rounded-xl border border-outline-variant overflow-hidden">
            <div className="grid grid-cols-3 gap-2 px-3 py-2 text-xs font-medium text-on-surface-variant border-b border-outline-variant bg-surface-container-high">
              <span>Field</span>
              <span>Before</span>
              <span>After</span>
            </div>
            <div className="divide-y divide-outline-variant max-h-48 overflow-y-auto">
              {active.diffPreview.map((row) => (
                <div key={row.field} className="grid grid-cols-3 gap-2 px-3 py-2 text-xs font-mono tabular-nums">
                  <span className="text-on-surface truncate">{row.field}</span>
                  <span className="text-on-surface-variant truncate">{row.before}</span>
                  <span className="text-primary truncate">{row.after}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Screenshot preview for desktop actions */}
        {active.screenshotThumbRef && (
          <div className="rounded-xl border border-outline-variant overflow-hidden bg-surface-container-low">
            <img
              src={active.screenshotThumbRef}
              alt="Target screen preview"
              referrerPolicy="no-referrer"
              className="w-full max-h-52 object-contain"
            />
            <div className="px-3 py-1.5 text-xs text-on-surface-variant flex items-center gap-1.5 border-t border-outline-variant">
              <Monitor className="w-3.5 h-3.5" />
              <span>Windows PC screen preview before action</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-outline-variant">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void decide('deny')}
            className="min-h-[40px] px-4 rounded-lg glass-btn text-error hover:bg-error-container/30 font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span>Deny</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void decide('approve_session')}
            className="min-h-[40px] px-4 rounded-lg glass-btn text-on-surface hover:border-primary/40 font-label text-label-sm cursor-pointer whitespace-nowrap"
          >
            Approve for Session
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void decide('approve_once')}
            className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            <span>Approve Once</span>
          </button>
        </div>
      </div>
    </div>
  );
};
