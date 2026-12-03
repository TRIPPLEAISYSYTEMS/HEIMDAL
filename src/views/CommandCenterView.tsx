import React from 'react';
import { FocusLockHeroCard } from '../components/command-center/FocusLockHeroCard';
import { DomainSnapshotGrid } from '../components/command-center/DomainSnapshotGrid';
import { AnalyticsWaitlistRow } from '../components/command-center/AnalyticsWaitlistRow';

export const CommandCenterView: React.FC = () => {
  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-4 sm:gap-gutter-lg">
      <FocusLockHeroCard />
      <DomainSnapshotGrid />
      <AnalyticsWaitlistRow />
    </main>
  );
};
