import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Laptop,
  Link2,
  QrCode,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import { usePilot } from '../../context/PilotContext';
import {
  buildLocalPairingSession,
  buildPairingWebUrl,
  getPhoneQrTargets,
  renderQrDataUrl,
  type LocalPairingSession,
} from '../../lib/pilot/pairingQr';
import { resolveAgentApiUrl } from '../../lib/agentProviders';

type ModalTab = 'bridge' | 'phone';

export const PairPcModal: React.FC = () => {
  const {
    pairModalOpen,
    setPairModalOpen,
    activePairing,
    pairingLoading,
    pairingError,
    incomingPairingCode,
    setIncomingPairingCode,
    startPairingFlow,
    refreshSync,
  } = usePilot();

  const [tab, setTab] = useState<ModalTab>('bridge');
  const [phoneTargetId, setPhoneTargetId] = useState<'web' | 'apk'>('web');
  const [localSession, setLocalSession] = useState<LocalPairingSession | null>(null);
  const [phoneQrDataUrl, setPhoneQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | 'phone' | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [manualCode, setManualCode] = useState('');
  const [claimStatus, setClaimStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [claiming, setClaiming] = useState(false);

  const phoneTargets = useMemo(() => getPhoneQrTargets(), []);
  const selectedPhoneTarget =
    phoneTargets.find((t) => t.id === phoneTargetId) ?? phoneTargets[0];

  const displayedPairing = activePairing ?? localSession;
  const displayedWebUrl = displayedPairing
    ? 'webUrl' in displayedPairing && typeof displayedPairing.webUrl === 'string'
      ? displayedPairing.webUrl
      : buildPairingWebUrl(displayedPairing.code)
    : '';

  // Ensure a scannable client-side QR code is always ready when the server isn't reachable
  useEffect(() => {
    if (!pairModalOpen || activePairing || pairingLoading) return;
    let cancelled = false;
    void buildLocalPairingSession(incomingPairingCode ?? undefined).then((session) => {
      if (!cancelled) {
        setLocalSession(session);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePairing, incomingPairingCode, pairModalOpen, pairingLoading]);

  // Pre-fill manual code input when opened from a heimdal://pair?code=... deep link
  useEffect(() => {
    if (pairModalOpen && incomingPairingCode) {
      setManualCode(incomingPairingCode);
    }
  }, [incomingPairingCode, pairModalOpen]);

  // Generate QR code for opening Heimdal / downloading APK on phone
  useEffect(() => {
    if (!pairModalOpen) return;
    let cancelled = false;
    void renderQrDataUrl(selectedPhoneTarget.url, 240).then((url) => {
      if (!cancelled) setPhoneQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [pairModalOpen, selectedPhoneTarget.url]);

  // Countdown timer for active pairing session
  useEffect(() => {
    if (!pairModalOpen || !displayedPairing) return;
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((Date.parse(displayedPairing.expiresAt) - Date.now()) / 1000)
      );
      setRemainingSec(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [displayedPairing, pairModalOpen]);

  if (!pairModalOpen) return null;

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const expired = Boolean(displayedPairing) && remainingSec <= 0;

  const copyValue = async (value: string, key: 'code' | 'link' | 'phone') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleRegenerate = async () => {
    setClaimStatus(null);
    setIncomingPairingCode(null);
    if (activePairing) {
      await startPairingFlow();
      return;
    }
    const fresh = await buildLocalPairingSession();
    setLocalSession(fresh);
    void startPairingFlow();
  };

  const handleClaimManualCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim().toUpperCase();
    if (!/^HEIM-[A-Z0-9]{4,12}$/.test(clean)) {
      setClaimStatus({
        kind: 'error',
        text: 'Enter a valid code in the format HEIM-XXXXXX.',
      });
      return;
    }
    setClaiming(true);
    setClaimStatus(null);
    try {
      const endpoint = resolveAgentApiUrl('/api/pilot/pair/claim');
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: clean,
          name:
            typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
              ? 'Heimdal Android'
              : 'Heimdal Browser Device',
          platform:
            typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
              ? 'android'
              : 'windows',
        }),
      });
      const data = (await resp.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (resp.ok && data?.ok) {
        setClaimStatus({
          kind: 'ok',
          text: `Device paired with code ${clean}. Syncing device list...`,
        });
        await refreshSync();
      } else {
        setClaimStatus({
          kind: 'error',
          text:
            data?.error ||
            'Live pairing server is not reachable yet. Make sure your Heimdal backend is running and try again.',
        });
      }
    } catch {
      setClaimStatus({
        kind: 'error',
        text: 'Could not reach the pairing server. Connect your backend URL or use the QR code above once online.',
      });
    } finally {
      setClaiming(false);
    }
  };

  const handleClose = () => {
    setPairModalOpen(false);
    setClaimStatus(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-pc-title"
    >
      <div className="w-full max-w-lg glass-modal rounded-2xl p-6 flex flex-col gap-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="pair-pc-title" className="font-headline text-headline-md text-on-surface flex items-center gap-2">
              <QrCode className="w-5 h-5 text-primary shrink-0" />
              <span>Pair Device</span>
            </h2>
            <p className="text-body-sm text-on-surface-variant mt-1">
              Scan a QR code to link your Windows PC, Android phone, or open Heimdal on another screen.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close pairing dialog"
            className="w-9 h-9 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Device pairing mode"
          className="inline-flex items-center p-1 rounded-lg bg-surface-container border border-outline-variant self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bridge'}
            onClick={() => setTab('bridge')}
            className={`min-h-[34px] px-3.5 rounded-md text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'bridge'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Laptop className="w-3.5 h-3.5" />
            <span>Pair PC / Bridge</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'phone'}
            onClick={() => setTab('phone')}
            className={`min-h-[34px] px-3.5 rounded-md text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'phone'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Open on Phone (QR)</span>
          </button>
        </div>

        {tab === 'bridge' ? (
          <div className="flex flex-col gap-4">
            {pairingLoading && !displayedPairing ? (
              <div className="py-10 flex flex-col items-center gap-3 text-body-sm text-on-surface-variant">
                <RefreshCw className="w-6 h-6 text-primary animate-spin" />
                <span>Generating QR pairing code...</span>
              </div>
            ) : displayedPairing ? (
              <div className="flex flex-col sm:flex-row items-center gap-5">
                <div className="shrink-0 p-3 rounded-xl bg-[#E6F8FC] border border-primary/30 shadow-sm">
                  <img
                    src={displayedPairing.qrSvgDataUrl}
                    alt={`Pairing QR code for ${displayedPairing.code}`}
                    referrerPolicy="no-referrer"
                    className="w-40 h-40 object-contain"
                  />
                </div>

                <div className="flex-1 min-w-0 flex flex-col gap-3 w-full">
                  <div>
                    <span className="text-label-sm text-on-surface-variant block">
                      {activePairing ? 'Live bridge pairing code' : 'Local pairing QR code'}
                    </span>
                    <div className="mt-1 flex items-center gap-2 flex-wrap">
                      <code className="font-mono text-xl font-semibold text-primary tabular-nums tracking-wider">
                        {displayedPairing.code}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyValue(displayedPairing.code, 'code')}
                        aria-label="Copy pairing code"
                        className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {copiedKey === 'code' ? (
                          <Check className="w-3.5 h-3.5 text-success" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === 'code' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="mt-1 font-mono text-xs text-on-surface-variant tabular-nums">
                      {expired
                        ? 'Expired — generate a fresh code.'
                        : `Valid for ${mins}:${String(secs).padStart(2, '0')}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyValue(displayedWebUrl, 'link')}
                      className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === 'link' ? (
                        <Check className="w-3.5 h-3.5 text-success" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'link' ? 'Link copied' : 'Copy QR Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRegenerate()}
                      className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${pairingLoading ? 'animate-spin' : ''}`} />
                      <span>New Code</span>
                    </button>
                  </div>

                  <p className="text-xs text-on-surface-variant leading-relaxed pt-2 border-t border-outline-variant">
                    Scan from Heimdal Android or run <code className="font-mono text-on-surface">Start Heimdal.cmd</code> on Windows 10/11 and paste the code above.
                  </p>
                </div>
              </div>
            ) : null}

            {pairingError && !activePairing && (
              <div className="glass-tint-amber rounded-xl px-3.5 py-2.5 text-xs text-on-warning-container leading-relaxed">
                {pairingError}
              </div>
            )}

            {/* Quick code claim form for linking from another device */}
            <form
              onSubmit={(e) => void handleClaimManualCode(e)}
              className="pt-3 border-t border-outline-variant flex flex-col gap-2"
            >
              <label htmlFor="manual-pair-code" className="text-label-sm text-on-surface-variant">
                Already have a code from another device?
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="manual-pair-code"
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  placeholder="HEIM-XXXXXX"
                  maxLength={16}
                  className="flex-1 min-w-0 min-h-[38px] px-3 rounded-lg bg-surface-container border border-outline-variant text-on-surface font-mono text-sm tracking-wider placeholder:text-on-surface-variant/60 focus:outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={claiming || !manualCode.trim()}
                  className="min-h-[38px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {claiming ? 'Linking...' : 'Link Device'}
                </button>
              </div>
              {claimStatus && (
                <p
                  className={`text-xs ${
                    claimStatus.kind === 'ok' ? 'text-success' : 'text-on-warning-container'
                  }`}
                >
                  {claimStatus.text}
                </p>
              )}
            </form>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="shrink-0 p-3 rounded-xl bg-[#E6F8FC] border border-primary/30 shadow-sm">
              {phoneQrDataUrl ? (
                <img
                  src={phoneQrDataUrl}
                  alt={`QR code for ${selectedPhoneTarget.label}`}
                  className="w-40 h-40 object-contain"
                />
              ) : (
                <div className="w-40 h-40 flex items-center justify-center">
                  <RefreshCw className="w-6 h-6 text-[#041621] animate-spin" />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 flex flex-col gap-3 w-full">
              <div
                role="group"
                aria-label="Phone QR target"
                className="inline-flex items-center p-1 rounded-lg bg-surface-container border border-outline-variant self-start"
              >
                {phoneTargets.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => setPhoneTargetId(target.id)}
                    className={`min-h-[30px] px-3 rounded-md text-xs font-label whitespace-nowrap cursor-pointer transition-colors ${
                      phoneTargetId === target.id
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {target.label}
                  </button>
                ))}
              </div>

              <p className="text-body-sm text-on-surface-variant leading-relaxed">
                {selectedPhoneTarget.hint}
              </p>

              <code className="block text-[11px] font-mono text-on-surface/85 bg-surface-container border border-outline-variant rounded-lg px-2.5 py-2 break-all">
                {selectedPhoneTarget.url}
              </code>

              <button
                type="button"
                onClick={() => void copyValue(selectedPhoneTarget.url, 'phone')}
                className="self-start min-h-[36px] px-3.5 rounded-lg glass-btn text-on-surface text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'phone' ? (
                  <Check className="w-3.5 h-3.5 text-success" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'phone' ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[40px] px-4 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface font-label text-label-sm cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
