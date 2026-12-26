import React, { useEffect, useRef, useState } from 'react';
import { Check, Megaphone, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  APP_RELEASE_VERSION,
  CURRENT_RELEASE,
  RELEASE_NOTES,
  RELEASE_NOTES_STORAGE_KEY,
  type ReleaseHighlightCategory,
} from '../data/releaseNotes';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { SecurityDocsPanel } from './SecurityDocsPanel';

const openListeners = new Set<(tab?: 'updates' | 'security') => void>();
const seenListeners = new Set<(seenVersion: string) => void>();

export function getLastSeenReleaseVersion(): string | null {
  try {
    return window.localStorage.getItem(RELEASE_NOTES_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markCurrentReleaseSeen(): void {
  try {
    window.localStorage.setItem(RELEASE_NOTES_STORAGE_KEY, APP_RELEASE_VERSION);
  } catch {
    // Ignore storage errors
  }
  seenListeners.forEach((fn) => fn(APP_RELEASE_VERSION));
}

export function openReleaseNotesModal(tab: 'updates' | 'security' = 'updates'): void {
  openListeners.forEach((fn) => fn(tab));
}

export function useHasUnseenRelease(): boolean {
  const [lastSeen, setLastSeen] = useState<string | null>(() =>
    typeof window !== 'undefined' ? getLastSeenReleaseVersion() : APP_RELEASE_VERSION
  );

  useEffect(() => {
    const handler = (seen: string) => setLastSeen(seen);
    seenListeners.add(handler);
    return () => {
      seenListeners.delete(handler);
    };
  }, []);

  return lastSeen !== APP_RELEASE_VERSION;
}

const CATEGORY_LABELS: Record<ReleaseHighlightCategory, string> = {
  feature: 'New',
  security: 'Security',
  improvement: 'Improved',
};

export const ReleaseUpdateBanner: React.FC = () => {
  const hasUnseen = useHasUnseenRelease();

  if (!hasUnseen) return null;

  return (
    <div
      role="status"
      className="glass-tint-cyan border-b border-primary/35 px-4 lg:px-gutter-xl py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-body-sm"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Megaphone className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
        <p className="text-on-surface truncate sm:whitespace-normal">
          <span className="font-semibold">What&apos;s New (v{CURRENT_RELEASE.version}):</span>{' '}
          <span className="text-on-surface-variant">{CURRENT_RELEASE.noticeBanner}</span>
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => openReleaseNotesModal('updates')}
          className="min-h-[32px] px-3 rounded-lg glass-btn-primary text-xs font-label text-on-primary cursor-pointer whitespace-nowrap"
        >
          View Update Notes
        </button>
        <button
          type="button"
          onClick={markCurrentReleaseSeen}
          aria-label="Dismiss update note"
          className="min-h-[32px] px-2.5 rounded-lg glass-btn text-xs text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Dismiss</span>
        </button>
      </div>
    </div>
  );
};

export const ReleaseNotesModal: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'updates' | 'security'>('updates');
  const dialogRef = useRef<HTMLDivElement>(null);

  const close = () => {
    markCurrentReleaseSeen();
    setOpen(false);
  };

  useFocusTrap(dialogRef, open, { onEscape: close });

  useEffect(() => {
    const listener = (tab: 'updates' | 'security' = 'updates') => {
      setActiveTab(tab);
      setOpen(true);
      markCurrentReleaseSeen();
    };
    openListeners.add(listener);
    return () => {
      openListeners.delete(listener);
    };
  }, []);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[75] bg-[#020614]/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-notes-title"
      onClick={close}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[85vh] glass-modal rounded-2xl p-5 sm:p-6 flex flex-col gap-4 overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="release-notes-title" className="font-headline text-xl font-semibold text-on-surface">
              Heimdal Updates &amp; Security Docs
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
              Current version v{APP_RELEASE_VERSION} · Updated {CURRENT_RELEASE.date}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close update notes"
            className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Update notes sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'updates'}
            onClick={() => setActiveTab('updates')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === 'updates'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Release Notes ({RELEASE_NOTES.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'security'}
            onClick={() => setActiveTab('security')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === 'security'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Five Security Documents</span>
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-5">
          {activeTab === 'updates' ? (
            RELEASE_NOTES.map((release, idx) => (
              <article
                key={release.version}
                className="border-b border-outline-variant last:border-b-0 pb-5 last:pb-1 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="font-headline text-base font-semibold text-on-surface">
                      v{release.version} — {release.title}
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                      Released {release.date}
                      {idx === 0 ? ' · Latest' : ''}
                    </p>
                  </div>
                </div>
                <p className="text-body-sm text-on-surface-variant">{release.summary}</p>
                <ul className="flex flex-col gap-2">
                  {release.highlights.map((item) => (
                    <li key={item.title} className="text-body-sm text-on-surface flex flex-col gap-0.5">
                      <span className="font-medium flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-mono text-[11px] uppercase ${
                            item.category === 'security'
                              ? 'text-warning'
                              : item.category === 'feature'
                              ? 'text-primary'
                              : 'text-success'
                          }`}
                        >
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.title}</span>
                      </span>
                      <span className="text-xs text-on-surface-variant">{item.detail}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))
          ) : (
            <SecurityDocsPanel compact />
          )}
        </div>

        <div className="pt-2 border-t border-outline-variant flex items-center justify-end">
          <button
            type="button"
            onClick={close}
            className="min-h-[38px] px-4 rounded-lg glass-btn-primary text-xs font-label text-on-primary cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
