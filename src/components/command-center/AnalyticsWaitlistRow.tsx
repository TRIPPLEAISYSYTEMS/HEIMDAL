import React, { useMemo, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  buildHeatmapCells,
  buildMonthLabels,
  computeAdherencePct,
} from '../../lib/dashboardMetrics';
import { compareByEffortUrgency, getEffortUrgencyMeta } from '../../lib/effortUrgency';

function cellClass(level: number): string {
  if (level === 0) return 'bg-surface-container-highest';
  if (level === 1) return 'bg-success/30';
  if (level === 2) return 'bg-success/50';
  if (level === 3) return 'bg-success/75';
  if (level === 4) return 'bg-success';
  return 'bg-primary';
}

export const AnalyticsWaitlistRow: React.FC = () => {
  const { state, setActiveRoute, promoteIdeaToFocusSlot } = useWorkspace();
  const [hoveredCell, setHoveredCell] = useState<string | null>(null);

  const doneCount = state.priorityTasks.filter((t) => t.completed).length;
  const totalTasks = state.priorityTasks.length;
  const adherencePct = computeAdherencePct(state);
  const monthLabels = buildMonthLabels(4);
  const heatmapCells = buildHeatmapCells(state, 48);
  const burnDownRemainingRatio =
    totalTasks > 0 ? Math.max(0, (totalTasks - doneCount) / totalTasks) : 1;
  const burnDownEndY = Math.round(70 - burnDownRemainingRatio * 62);
  const topIdeas = useMemo(
    () =>
      [...state.waitlistIdeas]
        .sort(
          (a, b) =>
            compareByEffortUrgency(a.effort, b.effort) || b.roiScore - a.roiScore
        )
        .slice(0, 3),
    [state.waitlistIdeas]
  );

  return (
    <section
      aria-label="Analytics and Idea/Project Waitlist"
      className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch"
    >
      {/* Left: Analytics & Consistency */}
      <article className="h-full bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-5">
        <header className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-headline text-headline-md text-on-surface truncate">
              Analytics &amp; Consistency
            </h2>
            <p className="text-body-sm text-on-surface-variant truncate">
              {hoveredCell ?? 'Study, deep work & gym habit density · 12 weeks'}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono text-mono-sm text-success tabular-nums">
              {adherencePct}% adherence
            </span>
            <button
              type="button"
              onClick={() => setActiveRoute('history')}
              className="font-mono text-mono-sm text-warning hover:underline cursor-pointer whitespace-nowrap"
            >
              Trophy Vault →
            </button>
          </div>
        </header>

        {/* Activity Heatmap */}
        <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-2">
          <div className="grid grid-cols-12 gap-1.5" aria-label="12-week consistency heatmap">
            {heatmapCells.map((cell, idx) => (
              <button
                key={idx}
                type="button"
                onMouseEnter={() => setHoveredCell(cell.label)}
                onMouseLeave={() => setHoveredCell(null)}
                onFocus={() => setHoveredCell(cell.label)}
                onBlur={() => setHoveredCell(null)}
                aria-label={cell.label}
                className={`h-3 rounded-sm transition-transform hover:scale-110 cursor-pointer ${cellClass(
                  cell.level
                )}`}
              />
            ))}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            {monthLabels.map((m, idx) => (
              <span
                key={`${m}-${idx}`}
                className={idx === monthLabels.length - 1 ? 'text-primary font-mono' : ''}
              >
                {m}
              </span>
            ))}
          </div>
        </div>

        {/* Sprint Burn-down Progress Chart */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-on-surface-variant">
              Sprint Burn-Down ({state.settings.lockedProjectTitle})
            </span>
            <span className="font-mono text-mono-sm text-primary tabular-nums">
              {Math.max(0, totalTasks - doneCount)} tasks left
            </span>
          </div>
          <svg
            viewBox="0 0 320 76"
            className="w-full h-20 overflow-visible"
            aria-label="Sprint burn-down chart"
          >
            <line x1="0" y1="70" x2="320" y2="70" stroke="#232936" strokeWidth="1" />
            <line
              x1="0"
              y1="35"
              x2="320"
              y2="35"
              stroke="#232936"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <line
              x1="0"
              y1="8"
              x2="320"
              y2="70"
              stroke="#5B5E68"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            {totalTasks > 0 ? (
              <>
                <path
                  d={`M0 8 L140 ${Math.round((8 + burnDownEndY) / 2)} L280 ${burnDownEndY}`}
                  fill="none"
                  stroke="#00E5FF"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="280" cy={burnDownEndY} r="3.5" fill="#00E5FF" />
              </>
            ) : (
              <line
                x1="0"
                y1="70"
                x2="280"
                y2="70"
                stroke="#00E5FF"
                strokeWidth="2"
                strokeDasharray="2 4"
              />
            )}
          </svg>
        </div>
      </article>

      {/* Right: Idea/Project Waitlist Incubator */}
      <article className="h-full bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-4">
        <div className="flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-headline text-headline-md text-on-surface truncate">
                Idea/Project Waitlist Incubator
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Parked ideas &amp; projects ranked by Effort &amp; Urgency
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveRoute('waitlist')}
              className="font-mono text-mono-sm text-primary hover:underline tabular-nums shrink-0 cursor-pointer"
            >
              {state.parkedIdeaCount} parked →
            </button>
          </header>

          <div className="flex flex-col gap-2.5">
            {topIdeas.length === 0 ? (
              <div className="bg-surface-container-low border border-dashed border-outline-variant rounded p-5 text-center flex flex-col items-center gap-2">
                <span className="text-body-sm text-on-surface-variant">
                  No ideas or projects parked yet. Use Command Palette (Ctrl+K) or open Idea/Project Waitlist to park items without breaking focus.
                </span>
                <button
                  type="button"
                  onClick={() => setActiveRoute('waitlist')}
                  className="px-3 py-1.5 rounded bg-primary-container text-on-primary-container font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
                >
                  Open Idea/Project Waitlist →
                </button>
              </div>
            ) : (
              topIdeas.map((idea, idx) => {
                const urgencyMeta = getEffortUrgencyMeta(idea.effort);
                return (
                  <div
                    key={idea.id}
                    className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-2"
                  >
                    <span className="font-title text-title-sm text-on-surface">{idea.title}</span>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-sm font-label text-label-sm whitespace-nowrap ${
                            idea.impact === 'High Impact'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-surface-container-highest text-on-surface-variant'
                          }`}
                        >
                          {idea.impact}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-sm font-label text-label-sm whitespace-nowrap ${urgencyMeta.effortBadgeClass}`}
                        >
                          {urgencyMeta.effort}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-sm font-mono text-[11px] whitespace-nowrap ${urgencyMeta.urgencyBadgeClass}`}
                        >
                          {urgencyMeta.urgencyShort}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={idea.promoted}
                        onClick={() => promoteIdeaToFocusSlot(idea.id)}
                        className={`shrink-0 px-2.5 py-1 rounded font-label text-label-sm transition-colors whitespace-nowrap cursor-pointer ${
                          idea.promoted
                            ? 'bg-success-container text-on-success-container cursor-default'
                            : idx === 0
                            ? 'bg-primary text-on-primary hover:bg-on-primary-container'
                            : 'bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary/50 hover:text-primary'
                        }`}
                      >
                        {idea.promoted ? 'Promoted ✓' : 'Promote to Focus Slot'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </article>
    </section>
  );
};
