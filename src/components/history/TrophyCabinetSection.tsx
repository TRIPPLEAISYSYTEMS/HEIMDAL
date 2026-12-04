import React from 'react';
import {
  AchievementBadge,
  TrophyPointsBreakdown,
  rarityStyles,
} from '../../lib/achievements';
import { ACHIEVEMENT_ICON_MAP } from './achievementIconMap';

interface TrophyCabinetSectionProps {
  achievements: AchievementBadge[];
  trophyPoints: TrophyPointsBreakdown;
  unlockedCount: number;
  onSelectTrophy: (trophyId: string) => void;
}

export const TrophyCabinetSection: React.FC<TrophyCabinetSectionProps> = ({
  achievements,
  trophyPoints,
  unlockedCount,
  onSelectTrophy,
}) => {
  return (
    <section aria-label="Achievement Trophy Cabinet" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">
            Trophy Cabinet &amp; Milestones
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Every crossed-off task earns +1 point. Complete all tasks in a Venture or reach a Milestone to unlock trophies.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="px-2.5 py-0.5 rounded-sm bg-success-container text-on-success-container font-mono text-mono-sm tabular-nums whitespace-nowrap">
            {trophyPoints.totalPoints} pts Earned
          </span>
          <span className="font-mono text-mono-sm text-warning tabular-nums whitespace-nowrap">
            {unlockedCount} Unlocked · {achievements.length - unlockedCount} In Progress
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-gutter-md items-stretch">
        {achievements.map((trophy) => {
          const Icon = ACHIEVEMENT_ICON_MAP[trophy.iconKey];
          const styles = rarityStyles(trophy.rarity, trophy.unlocked);
          const pct = Math.min(
            100,
            Math.round((trophy.progressCurrent / Math.max(1, trophy.progressTarget)) * 100)
          );
          return (
            <button
              key={trophy.id}
              type="button"
              onClick={() => onSelectTrophy(trophy.id)}
              className={`h-full text-left border rounded-md p-4 flex flex-col justify-between gap-3.5 transition-all duration-150 cursor-pointer hover:-translate-y-0.5 ${styles.card}`}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`w-10 h-10 rounded-md border flex items-center justify-center shrink-0 ${styles.iconBox}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="text-right">
                    <span className={`block font-mono text-mono-sm uppercase ${styles.accentText}`}>
                      {trophy.rarity}
                    </span>
                    <span className="block font-mono text-[11px] text-on-surface-variant">
                      {trophy.unlocked ? `Earned ${trophy.earnedDate}` : 'Locked'}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="font-title text-title-sm text-on-surface">{trophy.title}</h3>
                  <p className="text-body-sm text-on-surface-variant mt-0.5">{trophy.subtitle}</p>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/80">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-on-surface-variant">{trophy.domain}</span>
                  <span className={`tabular-nums ${styles.accentText}`}>{trophy.progressLabel}</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${styles.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
