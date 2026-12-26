import React, { useEffect, useState } from 'react';
import { Check, Copy, Laptop, RefreshCw, X } from 'lucide-react';
import { usePilot } from '../../context/PilotContext';

export const PairPcModal: React.FC = () => {
  const {
    pairModalOpen,
    setPairModalOpen,
    activePairing,
    pairingLoading,
    pairingError,
    startPairingFlow,
  } = usePilot();

  const [copied, setCopied] = useState(false);
  const [remainingSec, setRemainingSec] = useState(0);

  useEffect(() => {
    if (!pairModalOpen || !activePairing) return;
    const update = () => {
      const diff = Math.max(0, Math.floor((Date.parse(activePairing.expiresAt) - Date.now()) / 1000));
      setRemainingSec(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [activePairing, pairModalOpen]);

  if (!pairModalOpen) return null;

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const expired = Boolean(activePairing) && remainingSec <= 0;

  const handleCopy = async () => {
    if (!activePairing) return;
    try {
      await navigator.clipboard.writeText(activePairing.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-pc-title"
    >
      <div className="w-full max-w-lg glass-modal rounded-2xl p-6 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="pair-pc-title" className="font-headline text-headline-md text-on-surface">
              Pair Windows PC
            </h2>
            <p className="text-body-sm text-on-surface-variant mt-1">
              Connect your local Heimdal Pilot daemon over an authenticated outbound bridge.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPairModalOpen(false)}
            aria-label="Close pairing dialog"
            className="w-9 h-9 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {pairingLoading && (
          <div className="py-10 flex flex-col items-center gap-3 text-body-sm text-on-surface-variant">
            <RefreshCw className="w-6 h-6 text-primary animate-spin" />
            <span>Generating one-time QR pairing code...</span>
          </div>
        )}

        {!pairingLoading && pairingError && (
          <div className="glass-tint-amber rounded-xl p-4 flex flex-col gap-3">
            <p className="text-body-sm text-on-warning-container">{pairingError}</p>
            <button
              type="button"
              onClick={() => void startPairingFlow()}
              className="self-start min-h-[38px] px-4 rounded-lg glass-btn text-on-surface font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}

        {!pairingLoading && !pairingError && activePairing && (
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="shrink-0 p-3 rounded-xl bg-[#E6F8FC] border border-primary/30">
              <img
                src={activePairing.qrSvgDataUrl}
                alt={`Pairing QR code for ${activePairing.code}`}
                referrerPolicy="no-referrer"
                className="w-40 h-40 object-contain"
              />
            </div>

            <div className="flex-1 min-w-0 flex flex-col gap-3 w-full">
              <div>
                <span className="text-label-sm text-on-surface-variant block">
                  One-time pairing code
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <code className="font-mono text-xl font-semibold text-primary tabular-nums tracking-wider">
                    {activePairing.code}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    aria-label="Copy pairing code"
                    className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <p className="mt-1 font-mono text-xs text-on-surface-variant tabular-nums">
                  {expired
                    ? 'Expired — generate a fresh code.'
                    : `Expires in ${mins}:${String(secs).padStart(2, '0')}`}
                </p>
              </div>

              <div className="text-body-sm text-on-surface-variant space-y-1.5 pt-2 border-t border-outline-variant">
                <p className="flex items-center gap-1.5 text-on-surface font-medium">
                  <Laptop className="w-4 h-4 text-primary shrink-0" />
                  <span>On your Windows 10/11 PC</span>
                </p>
                <p className="text-xs leading-relaxed">
                  Open the <code className="font-mono text-on-surface">heimdal-pilot</code> folder and run{' '}
                  <code className="font-mono text-on-surface">Start Heimdal.cmd</code>, then paste this code or scan the QR from Heimdal Android.
                </p>
              </div>

              {expired && (
                <button
                  type="button"
                  onClick={() => void startPairingFlow()}
                  className="self-start min-h-[38px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Generate New Code
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant">
          <button
            type="button"
            onClick={() => setPairModalOpen(false)}
            className="min-h-[40px] px-4 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface font-label text-label-sm cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
