import React, { useMemo, useState } from 'react';
import { Award } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import {
  computeAchievements,
  computeDomainStats,
  computeTrophyPoints,
} from '../lib/achievements';
import { computeAchievementPointsTotals } from '../lib/heimdalV2Helpers';
import { VaultHeroBanner } from '../components/history/VaultHeroBanner';
import { CompletedFocusProjectsSection } from '../components/history/CompletedFocusProjectsSection';
import { TrophyCabinetSection } from '../components/history/TrophyCabinetSection';
import { DomainOutputMixCard } from '../components/history/DomainOutputMixCard';
import { WorkLedgerSection } from '../components/history/WorkLedgerSection';
import { TrophySpotlightModal } from '../components/history/TrophySpotlightModal';

export const HistoryAchievementsView: React.FC = () => {
  const {
    state,
    logMilestone,
    updateWorkHistoryEntry,
    deleteWorkHistoryEntry,
    continueTrophyProject,
    buildOnTrophyProject,
    createNewVersionFromTrophy,
    longestVentureDaysActive,
    totalVentureTasksDone,
    totalVentureTasksCount,
    pushToast,
    setWeeklyReviewOpen,
  } = useWorkspace();

  const [selectedTrophyId, setSelectedTrophyId] = useState<string | null>(null);
  const { data } = useHeimdalV2();

  const trophyPoints = useMemo(() => computeTrophyPoints(state), [state]);
  const activityPoints = useMemo(
    () => computeAchievementPointsTotals(data.achievementPointsLog),
    [data.achievementPointsLog]
  );
  const combinedTotalPoints = trophyPoints.totalPoints + activityPoints.totalPoints;

  const achievements = useMemo(
    () => computeAchievements(state, longestVentureDaysActive),
    [state, longestVentureDaysActive]
  );

  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.unlocked).length,
    [achievements]
  );

  const domainStats = useMemo(
    () => computeDomainStats(state.workHistory),
    [state.workHistory]
  );

  const selectedTrophy = useMemo(
    () => achievements.find((a) => a.id === selectedTrophyId) ?? null,
    [achievements, selectedTrophyId]
  );

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      <VaultHeroBanner
        state={state}
        trophyPoints={trophyPoints}
        activityPointsTotal={activityPoints.totalPoints}
        unlockedCount={unlockedCount}
        totalAchievements={achievements.length}
        longestVentureDaysActive={longestVentureDaysActive}
        totalVentureTasksDone={totalVentureTasksDone}
        totalVentureTasksCount={totalVentureTasksCount}
        onLogMilestone={(title, domain, impact, detail, tier) => {
          logMilestone(title, domain, impact, detail, tier);
        }}
        onOpenWeeklyReview={() => setWeeklyReviewOpen(true)}
      />

      <CompletedFocusProjectsSection
        state={state}
        onContinue={continueTrophyProject}
        onBuildOnTop={buildOnTrophyProject}
        onCreateNewVersion={createNewVersionFromTrophy}
      />

      <TrophyCabinetSection
        achievements={achievements}
        trophyPoints={trophyPoints}
        unlockedCount={unlockedCount}
        onSelectTrophy={setSelectedTrophyId}
      />

      {/* Logged Wellness, Strength, Laps, Weight & Hydration Achievement Points */}
      <section className="glass-tint-amber rounded-md p-4 sm:p-gutter-lg flex flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">
              Tracked Activity &amp; Wellness Achievement Points
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              Points earned from lift progressions, PRs, lap timer sessions, body weight weigh-ins, hydration goals, habits &amp; workouts.
            </p>
          </div>
          <span className="font-mono text-mono-lg text-warning tabular-nums">
            {combinedTotalPoints.toLocaleString()} Total Points ({activityPoints.totalPoints.toLocaleString()} activity + {trophyPoints.totalPoints.toLocaleString()} tasks)
          </span>
        </header>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {[
            { label: 'Lifts & PRs', val: activityPoints.byCategory.lift },
            { label: 'Lap Timers', val: activityPoints.byCategory.lap_timer },
            { label: 'Body Weight', val: activityPoints.byCategory.body_weight },
            { label: 'Hydration', val: activityPoints.byCategory.hydration },
            { label: 'Workouts', val: activityPoints.byCategory.workout },
            { label: 'Habits & Sleep', val: activityPoints.byCategory.habit + activityPoints.byCategory.sleep },
          ].map((b) => (
            <div key={b.label} className="glass-panel rounded p-2.5">
              <span className="text-[10px] font-label uppercase text-on-surface-variant block">
                {b.label}
              </span>
              <span className="font-mono text-mono-sm text-success tabular-nums">
                +{b.val} pts
              </span>
            </div>
          ))}
        </div>

        {data.achievementPointsLog.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
            {data.achievementPointsLog.slice(0, 14).map((item) => (
              <div
                key={item.id}
                className="glass-panel rounded px-3 py-2 flex items-center justify-between gap-2 text-body-sm"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Award className="w-3.5 h-3.5 text-warning shrink-0" />
                  <div className="min-w-0">
                    <span className="text-on-surface block truncate">{item.title}</span>
                    <span className="text-[11px] font-mono text-on-surface-variant block truncate">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>
                <span className="font-mono text-mono-sm text-success shrink-0">+{item.points}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-gutter-md items-start">
        <DomainOutputMixCard domainStats={domainStats} />

        <WorkLedgerSection
          workHistory={state.workHistory}
          onUpdateEntry={updateWorkHistoryEntry}
          onDeleteEntry={deleteWorkHistoryEntry}
          onContinueEntry={continueTrophyProject}
          onBuildOnTopEntry={(entryId, newTasks) => buildOnTrophyProject(entryId, newTasks)}
          onCreateNewVersionEntry={(entryId) => createNewVersionFromTrophy(entryId)}
        />
      </section>

      <TrophySpotlightModal
        trophy={selectedTrophy}
        onClose={() => setSelectedTrophyId(null)}
        onCopied={(msg) => pushToast(msg, 'success')}
      />
    </main>
  );
};
