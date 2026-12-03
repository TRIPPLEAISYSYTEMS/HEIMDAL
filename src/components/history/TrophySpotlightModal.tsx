import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { AchievementBadge, rarityStyles } from '../../lib/achievements';
import { ACHIEVEMENT_ICON_MAP } from './achievementIconMap';

interface TrophySpotlightModalProps {
  trophy: AchievementBadge | null;
  onClose: () => void;
  onCopied: (message: string) => void;
}

export const TrophySpotlightModal: React.FC<TrophySpotlightModalProps> = ({
  trophy,
  onClose,
  onCopied,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!trophy) return null;

  const Icon = ACHIEVEMENT_ICON_MAP[trophy.iconKey];
  const styles = rarityStyles(trophy.rarity, trophy.unlocked);

  const handleCopy = () => {
    const summary = `[Heimdal Achievement] ${trophy.title} (${trophy.rarity}) — ${trophy.subtitle} | ${trophy.metricHighlight}`;
    navigator.clipboard?.writeText(summary).catch(() => {});
    setCopiedId(trophy.id);
    onCopied('Victory summary copied to clipboard');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedId(null);
    }, 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/88 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trophy-spotlight-title"
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#0B1533] border border-warning/40 rounded-md p-5 sm:p-gutter-xl shadow-[0_0_40px_rgba(245,158,11,0.16)] flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-12 h-12 rounded-md border flex items-center justify-center ${styles.iconBox}`}
            >
              <Icon className="w-6 h-6" />
            </div>
            <div>
              <span className={`font-mono text-mono-sm uppercase ${styles.accentText}`}>
                {trophy.rarity} · {trophy.domain}
              </span>
              <h2 id="trophy-spotlight-title" className="font-headline text-headline-md text-on-surface">
                {trophy.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trophy details"
            className="w-8 h-8 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-surface-container-low border border-outline-variant rounded p-3.5 flex flex-col gap-2">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            Unlock Criteria
          </span>
          <p className="text-body-md text-on-surface">{trophy.criteria}</p>
          <span className="font-mono text-mono-sm text-success pt-1">{trophy.metricHighlight}</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-mono-sm text-on-surface-variant">
            {trophy.unlocked
              ? `Unlocked · ${trophy.earnedDate}`
              : `Progress · ${trophy.progressLabel}`}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container cursor-pointer"
          >
            {copiedId === trophy.id ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Victory Card
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
