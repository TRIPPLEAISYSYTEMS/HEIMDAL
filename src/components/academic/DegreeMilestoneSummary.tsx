import React from 'react';
import { AcademicUnit, WorkspaceSettings } from '../../types/neuralTrack';

interface DegreeMilestoneSummaryProps {
  academicUnits: AcademicUnit[];
  settings: WorkspaceSettings;
  finishLinePct: number;
}

export const DegreeMilestoneSummary: React.FC<DegreeMilestoneSummaryProps> = ({
  academicUnits,
  settings,
  finishLinePct,
}) => {
  const enrolledCredits = academicUnits.reduce((s, u) => s + u.credits, 0);
  const creditsLeft = Math.max(0, settings.degreeCreditsTotal - settings.degreeCreditsDone);
  const leadUnit = academicUnits[0];

  return (
    <article className="bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">
            Degree &amp; Milestone Summary
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Live progress across enrolled credits &amp; unit deadlines
          </p>
        </div>
        <span className="font-mono text-mono-sm text-success tabular-nums">
          {finishLinePct}% complete
        </span>
      </header>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between p-3 rounded bg-primary-container/30 border border-primary/30">
          <span className="font-title text-title-sm text-on-surface">Active Course Load</span>
          <span className="font-mono text-mono-sm text-primary tabular-nums">
            {enrolledCredits} Credits Enrolled
          </span>
        </div>
        <div className="flex items-center justify-between p-3 rounded bg-surface-container-low border border-outline-variant">
          <span className="font-title text-title-sm text-on-surface-variant">
            Remaining to Finish Line
          </span>
          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
            {creditsLeft} Credits Left
          </span>
        </div>
        <div className="flex items-center justify-between p-3 rounded bg-surface-container-low border border-outline-variant">
          <span className="font-title text-title-sm text-on-surface-variant truncate pr-2">
            {leadUnit
              ? `Next: ${leadUnit.code.split(' · ')[0]} · ${leadUnit.nextMilestone}`
              : 'Next Milestone'}
          </span>
          <span className="font-mono text-mono-sm text-success shrink-0">
            {leadUnit ? leadUnit.dueLabel : 'None set'}
          </span>
        </div>
      </div>
    </article>
  );
};
