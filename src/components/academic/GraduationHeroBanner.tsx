import React from 'react';
import { Flag, Pencil } from 'lucide-react';
import { WorkspaceSettings } from '../../types/neuralTrack';

interface GraduationHeroBannerProps {
  settings: WorkspaceSettings;
  finishLinePct: number;
  onEditTargets: () => void;
}

export const GraduationHeroBanner: React.FC<GraduationHeroBannerProps> = ({
  settings,
  finishLinePct,
  onEditTargets,
}) => {
  return (
    <section aria-label="Graduation Finish Line">
      <article className="bg-surface-container border border-primary/40 rounded-md p-4 sm:p-gutter-lg focus-card-glow flex flex-col gap-4">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container border border-primary/30 font-label text-label-sm whitespace-nowrap">
                <Flag className="w-3.5 h-3.5" />
                {settings.daysRemaining > 0
                  ? `${settings.daysRemaining} DAYS TO FINISH LINE`
                  : 'FINISH LINE TRACKER'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-success-container text-on-success-container border border-success/30 font-label text-label-sm whitespace-nowrap">
                Low-Burnout Mode · {settings.dailyStudyFloorMins}m/day floor
              </span>
            </div>
            <h1 className="font-display text-display-sm text-on-surface">Final Semester Sprint</h1>
            <p className="text-body-md text-on-surface-variant">
              Protect your GPA with minimum-viable daily blocks—no marathon cramming required.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-4 sm:gap-5 w-full sm:w-auto">
            <div className="sm:text-right">
              <span className="block font-label text-label-sm text-on-surface-variant">
                Degree Credits
              </span>
              <span className="font-mono text-mono-lg text-primary tabular-nums">
                {settings.degreeCreditsDone} / {settings.degreeCreditsTotal}
              </span>
            </div>
            <div className="sm:text-right">
              <span className="block font-label text-label-sm text-on-surface-variant">
                Days Remaining
              </span>
              <span className="font-mono text-mono-lg text-warning tabular-nums">
                {settings.daysRemaining}d
              </span>
            </div>
            <button
              type="button"
              onClick={onEditTargets}
              aria-label="Edit graduation targets"
              title="Edit graduation targets in Workspace Settings"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/40 font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Edit Targets</span>
            </button>
          </div>
        </header>
        <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300"
            style={{ width: `${finishLinePct}%` }}
          />
        </div>
      </article>
    </section>
  );
};
