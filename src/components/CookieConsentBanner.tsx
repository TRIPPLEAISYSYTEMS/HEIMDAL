import React, { useEffect, useRef, useState } from 'react';
import { Cookie, SlidersHorizontal, X } from 'lucide-react';
import {
  ConsentPreferences,
  acceptAllConsent,
  acceptEssentialOnlyConsent,
  getConsentPreferences,
  hasSavedConsentDecision,
  saveConsentPreferences,
  subscribeConsentChanges,
  subscribeConsentModalTrigger,
} from '../lib/consentManager';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { openLegalDocument } from '../views/LegalDocsView';

export const CookieConsentBanner: React.FC = () => {
  const [hasDecision, setHasDecision] = useState<boolean>(() => hasSavedConsentDecision());
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [prefs, setPrefs] = useState<ConsentPreferences>(() => getConsentPreferences());
  const [draftPreferences, setDraftPreferences] = useState(prefs.preferences);
  const [draftDiagnostics, setDraftDiagnostics] = useState(prefs.diagnostics);
  const [draftMarketing, setDraftMarketing] = useState(prefs.marketing);

  const modalRef = useRef<HTMLDivElement>(null);

  useFocusTrap(modalRef, showPreferencesModal, () => setShowPreferencesModal(false));

  useEffect(() => {
    const unsubChanges = subscribeConsentChanges((next) => {
      setPrefs(next);
      setHasDecision(Boolean(next.updatedAt));
      setDraftPreferences(next.preferences);
      setDraftDiagnostics(next.diagnostics);
      setDraftMarketing(next.marketing);
    });
    const unsubModal = subscribeConsentModalTrigger(() => {
      const latest = getConsentPreferences();
      setDraftPreferences(latest.preferences);
      setDraftDiagnostics(latest.diagnostics);
      setDraftMarketing(latest.marketing);
      setShowPreferencesModal(true);
    });
    return () => {
      unsubChanges();
      unsubModal();
    };
  }, []);

  if (hasDecision && !showPreferencesModal) {
    return null;
  }

  return (
    <>
      {!hasDecision && !showPreferencesModal && (
        <aside
          role="region"
          aria-label="Cookie and browser storage consent"
          className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-lg z-[65] glass-modal rounded-2xl border border-outline-variant p-4 sm:p-5 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary-container border border-primary/30 flex items-center justify-center shrink-0">
              <Cookie className="w-4 h-4 text-primary" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <h2 className="font-headline text-title-sm text-on-surface">
                Cookie &amp; Browser Storage Choices
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Heimdal uses essential local storage and IndexedDB to keep you signed in and cache your workspace offline. Non-essential UI preference memory, optional diagnostics, and marketing flags remain <strong>off</strong> unless you accept them.{' '}
                <a
                  href="#cookies"
                  onClick={(e) => {
                    e.preventDefault();
                    openLegalDocument('cookies');
                  }}
                  className="text-primary underline underline-offset-2"
                >
                  Read Cookie Policy
                </a>
                .
              </p>

              {/* Equal visual weight buttons (anti-dark-pattern) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => acceptEssentialOnlyConsent()}
                  className="min-h-[38px] px-3 rounded-lg glass-btn font-label text-label-sm text-on-surface cursor-pointer"
                >
                  Essential Only
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const latest = getConsentPreferences();
                    setDraftPreferences(latest.preferences);
                    setDraftDiagnostics(latest.diagnostics);
                    setDraftMarketing(latest.marketing);
                    setShowPreferencesModal(true);
                  }}
                  className="min-h-[38px] px-3 rounded-lg glass-btn font-label text-label-sm text-on-surface flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Customize</span>
                </button>
                <button
                  type="button"
                  onClick={() => acceptAllConsent()}
                  className="min-h-[38px] px-3 rounded-lg glass-btn-primary font-label text-label-sm text-on-primary cursor-pointer"
                >
                  Accept All
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {showPreferencesModal && (
        <div
          className="fixed inset-0 z-[75] bg-[#020614]/65 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-prefs-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPreferencesModal(false);
          }}
        >
          <div
            ref={modalRef}
            className="w-full max-w-lg glass-modal rounded-2xl border border-outline-variant p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="cookie-prefs-title" className="font-headline text-headline-md text-on-surface">
                  Manage Cookie &amp; Storage Preferences
                </h2>
                <p className="text-body-sm text-on-surface-variant mt-0.5">
                  Optional categories stay disabled until you explicitly turn them on.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreferencesModal(false)}
                aria-label="Close cookie preferences dialog"
                className="min-h-[36px] min-w-[36px] rounded-lg glass-btn flex items-center justify-center text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="glass-tint-slate rounded-xl p-3.5 flex items-start justify-between gap-3">
                <div>
                  <div className="font-title text-title-sm text-on-surface">Essential Auth &amp; Offline Workspace</div>
                  <p className="text-body-sm text-on-surface-variant mt-0.5">
                    Always active. Required for sign-in sessions, consent state, and local workspace durability.
                  </p>
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-primary shrink-0 pt-1">
                  Always On
                </span>
              </div>

              <label className="glass-tint-slate rounded-xl p-3.5 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-title text-title-sm text-on-surface">Non-Essential UI Preferences</div>
                  <p className="text-body-sm text-on-surface-variant mt-0.5">
                    Remembers non-critical visual layout hints locally across reloads.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draftPreferences}
                  onChange={(e) => setDraftPreferences(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-primary shrink-0 cursor-pointer"
                />
              </label>

              <label className="glass-tint-slate rounded-xl p-3.5 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-title text-title-sm text-on-surface">Optional Client Diagnostics</div>
                  <p className="text-body-sm text-on-surface-variant mt-0.5">
                    Allows local performance diagnostics. No external ad/analytics trackers are loaded.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draftDiagnostics}
                  onChange={(e) => setDraftDiagnostics(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-primary shrink-0 cursor-pointer"
                />
              </label>

              <label className="glass-tint-slate rounded-xl p-3.5 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-title text-title-sm text-on-surface">Product Updates &amp; Marketing Opt-In</div>
                  <p className="text-body-sm text-on-surface-variant mt-0.5">
                    Records explicit opt-in consent if you wish to receive optional product announcements.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draftMarketing}
                  onChange={(e) => setDraftMarketing(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-primary shrink-0 cursor-pointer"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  acceptEssentialOnlyConsent();
                  setShowPreferencesModal(false);
                }}
                className="min-h-[38px] px-3 rounded-lg glass-btn font-label text-label-sm text-on-surface cursor-pointer"
              >
                Essential Only
              </button>
              <button
                type="button"
                onClick={() => {
                  saveConsentPreferences({
                    preferences: draftPreferences,
                    diagnostics: draftDiagnostics,
                    marketing: draftMarketing,
                  });
                  setShowPreferencesModal(false);
                }}
                className="min-h-[38px] px-3 rounded-lg glass-btn-cyan font-label text-label-sm cursor-pointer"
              >
                Save Choices
              </button>
              <button
                type="button"
                onClick={() => {
                  acceptAllConsent();
                  setShowPreferencesModal(false);
                }}
                className="min-h-[38px] px-3 rounded-lg glass-btn-primary font-label text-label-sm text-on-primary cursor-pointer"
              >
                Accept All
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
