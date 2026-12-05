import React, { useMemo, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  computeAchievements,
  computeDomainStats,
  computeTrophyPoints,
} from '../lib/achievements';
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

  const trophyPoints = useMemo(() => computeTrophyPoints(state), [state]);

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
        unlockedCount={unlockedCount}
        totalAchievements={achievements.length}
        longestVentureDaysActive={longestVentureDaysActive}
        totalVentureTasksDone={totalVentureTasksDone}
        totalVentureTasksCount={totalVentureTasksCount}
        onLogMilestone={logMilestone}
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
