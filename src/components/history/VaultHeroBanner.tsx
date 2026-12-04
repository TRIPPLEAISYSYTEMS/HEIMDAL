import React, { useState } from 'react';
import { CalendarRange, Plus, Trophy } from 'lucide-react';
import { WorkHistoryEntry, WorkspaceState } from '../../types/neuralTrack';
import { TrophyPointsBreakdown } from '../../lib/achievements';

interface VaultHeroBannerProps {
  state: WorkspaceState;
  trophyPoints: TrophyPointsBreakdown;
  unlockedCount: number;
  totalAchievements: number;
  longestVentureDaysActive: number;
  totalVentureTasksDone: number;
  totalVentureTasksCount: number;
  onLogMilestone: (
    title: string,
    domain: WorkHistoryEntry['domain'],
    impact: string,
    detail: string,
    tier: WorkHistoryEntry['tier']
  ) => void;
  onOpenWeeklyReview: () => void;
}

export const VaultHeroBanner: React.FC<VaultHeroBannerProps> = ({
  state,
  trophyPoints,
  unlockedCount,
  totalAchievements,
  longestVentureDaysActive,
  totalVentureTasksDone,
  totalVentureTasksCount,
  onLogMilestone,
  onOpenWeeklyReview,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDomain, setNewDomain] = useState<WorkHistoryEntry['domain']>('Ventures');
  const [newImpact, setNewImpact] = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [newTier, setNewTier] = useState<WorkHistoryEntry['tier']>('epic');

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onLogMilestone(newTitle, newDomain, newImpact || 'Milestone Verified', newDetail, newTier);
    setNewTitle('');
    setNewImpact('');
    setNewDetail('');
    setShowAddForm(false);
  };

  return (
    <section aria-label="Achievement Vault Summary">
      <article
        className="relative overflow-hidden bg-surface-container border border-primary/40 rounded-md p-4 sm:p-gutter-xl focus-card-glow flex flex-col gap-5 sm:gap-6"
        style={{
          backgroundImage:
            'radial-gradient(circle at 12% 15%, rgba(0, 229, 255, 0.14), transparent 42%), radial-gradient(circle at 88% 20%, rgba(245, 158, 11, 0.13), transparent 38%), radial-gradient(circle at 55% 100%, rgba(16, 185, 129, 0.10), transparent 45%)',
        }}
      >
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-md bg-warning-container border border-warning/50 flex items-center justify-center text-warning shadow-[0_0_20px_rgba(245,158,11,0.28)] shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2 text-label-sm font-mono">
                <span className="text-warning uppercase tracking-wider">Hall of Execution</span>
                <span className="text-outline" aria-hidden="true">·</span>
                <span className="text-primary tabular-nums">
                  {unlockedCount} / {totalAchievements} Trophies Unlocked
                </span>
                <span className="text-outline" aria-hidden="true">·</span>
                <span className="text-success tabular-nums">
                  {trophyPoints.totalPoints} Trophy Points
                </span>
              </div>
              <h1 className="font-display text-display-sm text-on-surface text-balance">
                Achievements &amp; Work History
              </h1>
              <p className="text-body-md text-on-surface-variant max-w-2xl">
                Verified milestones, shipped releases, signed-off client sprints, and unbroken discipline streaks across Heimdal.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenWeeklyReview}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-lg hover:border-primary/50 hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
            >
              <CalendarRange className="w-4 h-4 text-primary" />
              <span>Weekly Review</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Log Achievement</span>
            </button>
          </div>
        </header>

        {showAddForm && (
          <form
            onSubmit={handleLogSubmit}
            className="bg-surface-container-low/95 border border-primary/40 rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
          >
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Achievement or completed work title..."
              className="w-full min-w-0 sm:col-span-2 bg-surface-container border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
            <select
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value as WorkHistoryEntry['domain'])}
              className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="Ventures">Ventures</option>
              <option value="Clients">Clients</option>
              <option value="School">School</option>
              <option value="Wellness">Wellness</option>
              <option value="Focus">Focus</option>
            </select>
            <input
              type="text"
              value={newImpact}
              onChange={(e) => setNewImpact(e.target.value)}
              placeholder="Impact (e.g. +5 lb PR or +14 teams)"
              className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
            <select
              value={newTier}
              onChange={(e) => setNewTier(e.target.value as WorkHistoryEntry['tier'])}
              className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="legendary">Legendary</option>
              <option value="epic">Epic</option>
              <option value="rare">Rare</option>
            </select>
            <button
              type="submit"
              className="w-full px-4 py-2 rounded bg-success text-on-success font-label text-label-lg hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              Save Win
            </button>
            <input
              type="text"
              value={newDetail}
              onChange={(e) => setNewDetail(e.target.value)}
              placeholder="Optional context or milestone breakdown..."
              className="w-full min-w-0 sm:col-span-2 lg:col-span-6 bg-surface-container border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="bg-surface-container-low/90 border border-warning/35 rounded p-3.5 flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              Trophy Points (1 / Cross)
            </span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-mono-lg text-warning tabular-nums">
                {trophyPoints.totalPoints} pts
              </span>
              <span className="font-mono text-[11px] text-success truncate">
                {trophyPoints.ventureTaskPoints}v · {trophyPoints.schoolTaskPoints}s · {trophyPoints.clientTaskPoints}c · {trophyPoints.focusTaskPoints}f
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low/90 border border-outline-variant rounded p-3.5 flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              Venture Execution
            </span>
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-mono-lg text-success tabular-nums">
                {totalVentureTasksDone}/{totalVentureTasksCount} tasks
              </span>
              <span className="font-mono text-mono-sm text-success">
                {longestVentureDaysActive}d max · {state.ventures.length} ventures
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low/90 border border-outline-variant rounded p-3.5 flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              Combined Streak Days
            </span>
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-mono-lg text-warning tabular-nums">
                {state.habits.reduce((max, h) => Math.max(max, h.streakDays), 0) +
                  state.gymRunStreakDays +
                  state.academicsStreakDays}
                d
              </span>
              <span className="font-mono text-mono-sm text-on-surface-variant">
                {state.habits.length} habits · 2 core
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low/90 border border-outline-variant rounded p-3.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface-variant uppercase">
                Trophy Completion
              </span>
              <span className="font-mono text-mono-sm text-warning tabular-nums">
                {Math.round((unlockedCount / Math.max(1, totalAchievements)) * 100)}%
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-mono-lg text-on-surface tabular-nums">
                {unlockedCount} / {totalAchievements}
              </span>
              <span className="font-mono text-mono-sm text-primary">
                {new Date().getFullYear()} Edition
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-primary via-success to-warning rounded-full transition-all duration-300"
                style={{ width: `${(unlockedCount / Math.max(1, totalAchievements)) * 100}%` }}
              />
            </div>
          </div>
        </div>
      </article>
    </section>
  );
};
