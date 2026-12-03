import React, { useEffect, useMemo } from 'react';
import {
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  Clock,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { buildWeeklyReviewSummary } from '../lib/weeklyReview';

export const WeeklyReviewModal: React.FC = () => {
  const {
    state,
    weeklyReviewOpen,
    setWeeklyReviewOpen,
    setActiveRoute,
    carryOverToFocus,
    promoteIdeaToFocusSlot,
    clearCompletedPriorityTasks,
    logMilestone,
  } = useWorkspace();
  const { tasks, events } = useGoogleWorkspace();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && weeklyReviewOpen) {
        setWeeklyReviewOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [weeklyReviewOpen, setWeeklyReviewOpen]);

  const summary = useMemo(
    () => buildWeeklyReviewSummary(state, tasks, events),
    [state, tasks, events]
  );

  if (!weeklyReviewOpen) return null;

  const ventureTaskPct =
    summary.ventureTasksTotal > 0
      ? Math.round((summary.ventureTasksDone / summary.ventureTasksTotal) * 100)
      : 0;
  const totalHabitWins = state.habits.reduce((sum, h) => sum + h.winsCount, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/88 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-review-title"
      onClick={() => setWeeklyReviewOpen(false)}
    >
      <div
        className="w-full max-w-4xl max-h-[90dvh] overflow-y-auto bg-[#0B1533] border border-primary/50 rounded-md p-5 sm:p-gutter-xl focus-card-glow flex flex-col gap-5"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-md bg-primary-container border border-primary/40 flex items-center justify-center text-primary shrink-0">
              <CalendarRange className="w-5 h-5" />
            </div>
            <div>
              <span className="font-mono text-mono-sm text-primary uppercase">
                Cadence Audit &amp; Carry-Over
              </span>
              <h2 id="weekly-review-title" className="font-headline text-headline-lg text-on-surface">
                Weekly Review Summary
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Review recent verified wins, inspect domain momentum, and carry over critical items into next sprint.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setWeeklyReviewOpen(false)}
            aria-label="Close weekly review"
            className="w-8 h-8 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Top KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-surface-container-low border border-outline-variant rounded p-3">
            <span className="block font-label text-label-sm text-on-surface-variant uppercase">
              Focus Priorities
            </span>
            <span className="font-mono text-mono-lg text-primary tabular-nums">
              {summary.completedPriorityCount} / {summary.totalPriorityCount}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded p-3">
            <span className="block font-label text-label-sm text-on-surface-variant uppercase">
              Study Blocks
            </span>
            <span className="font-mono text-mono-lg text-success tabular-nums">
              {summary.completedStudyBlocksCount} / {summary.totalStudyBlocksCount} (
              {summary.completedStudyMinutes}m)
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded p-3">
            <span className="block font-label text-label-sm text-on-surface-variant uppercase">
              Training Split
            </span>
            <span className="font-mono text-mono-lg text-warning tabular-nums">
              {summary.completedTrainingDaysCount} / {summary.totalTrainingDaysCount} days
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded p-3">
            <span className="block font-label text-label-sm text-on-surface-variant uppercase">
              Verified Wins
            </span>
            <span className="font-mono text-mono-lg text-on-surface tabular-nums">
              {state.workHistory.length} total
            </span>
          </div>
        </section>

        {/* Module Progress Bars */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-surface-container-low border border-outline-variant rounded p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface">Academic Degree</span>
              <span className="font-mono text-mono-sm text-primary tabular-nums">
                {summary.degreePct}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div className="h-full bg-primary rounded-full" style={{ width: `${summary.degreePct}%` }} />
            </div>
            <span className="text-body-sm text-on-surface-variant">
              {state.settings.degreeCreditsDone} / {state.settings.degreeCreditsTotal} credits ·{' '}
              {state.settings.daysRemaining}d left
            </span>
          </div>

          <div className="bg-surface-container-low border border-outline-variant rounded p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface">Client Pipeline</span>
              <span className="font-mono text-mono-sm text-warning tabular-nums">
                {summary.activePipelineHours}h open
              </span>
            </div>
            <span className="text-body-sm text-on-surface-variant">
              {summary.pendingScopeCount > 0
                ? `${summary.pendingScopeCount} pending scope request${
                    summary.pendingScopeCount === 1 ? '' : 's'
                  } (+${summary.pendingScopeHours}h)`
                : 'No uncontained scope creep'}
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveRoute('clients');
                setWeeklyReviewOpen(false);
              }}
              className="mt-auto text-left font-mono text-mono-sm text-primary hover:underline cursor-pointer"
            >
              Inspect Clients →
            </button>
          </div>

          <div className="bg-surface-container-low border border-outline-variant rounded p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface">Ventures &amp; Streaks</span>
              <span className="font-mono text-mono-sm text-success tabular-nums">
                {summary.ventureTasksDone}/{summary.ventureTasksTotal} tasks · {summary.longestVentureDaysActive}d active
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-success rounded-full"
                style={{ width: `${ventureTaskPct}%` }}
              />
            </div>
            <span className="text-body-sm text-on-surface-variant">
              {state.habits.length} {state.habits.length === 1 ? 'habit' : 'habits'} ({totalHabitWins} wins) · {state.gymRunStreakDays}d gym+run
            </span>
          </div>
        </section>

        {/* Two-Column Split: Recent Achievements vs Upcoming Deadlines + Carry-Over */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left: Recent Achievements */}
          <div className="bg-surface-container-low border border-outline-variant rounded p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-warning" />
                <h3 className="font-headline text-title-sm text-on-surface">
                  Recent Achievements &amp; Wins
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveRoute('history');
                  setWeeklyReviewOpen(false);
                }}
                className="font-mono text-mono-sm text-primary hover:underline cursor-pointer"
              >
                Full Ledger →
              </button>
            </div>

            {summary.recentWins.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant py-4 text-center">
                No wins logged yet. Complete tasks or log a milestone to build your review.
              </p>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto pr-1">
                {summary.recentWins.map((win) => (
                  <div
                    key={win.id}
                    className="bg-surface-container border border-outline-variant rounded p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-title text-body-sm text-on-surface truncate">
                        {win.title}
                      </p>
                      <span className="font-mono text-[11px] text-on-surface-variant">
                        {win.domain} · {win.date}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-sm bg-primary-container text-on-primary-container font-mono text-[11px] shrink-0">
                      {win.impact}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Upcoming Deadlines & One-Click Carry-Over */}
          <div className="bg-surface-container-low border border-outline-variant rounded p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-warning" />
                <h3 className="font-headline text-title-sm text-on-surface">
                  Upcoming Deadlines &amp; Carry-Over
                </h3>
              </div>
              <span className="font-mono text-mono-sm text-on-surface-variant">
                {summary.deadlines.length} items
              </span>
            </div>

            <div className="flex flex-col gap-2 max-h-64 overflow-y-auto pr-1">
              {summary.deadlines.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant py-4 text-center">
                  Zero open deadlines across modules.
                </p>
              ) : (
                summary.deadlines.map((dl) => (
                  <div
                    key={dl.id}
                    className="bg-surface-container border border-outline-variant rounded p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-title text-body-sm text-on-surface truncate">
                        {dl.title}
                      </p>
                      <span
                        className={`font-mono text-[11px] ${
                          dl.tone === 'warning'
                            ? 'text-warning'
                            : dl.tone === 'success'
                            ? 'text-success'
                            : 'text-primary'
                        }`}
                      >
                        {dl.source} · {dl.dueLabel}
                      </span>
                    </div>
                    {dl.carryOver && (
                      <button
                        type="button"
                        onClick={() => carryOverToFocus(dl.carryOver!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary-container text-primary font-label text-[11px] hover:bg-primary hover:text-on-primary transition-colors cursor-pointer shrink-0"
                      >
                        <span>Carry Over</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))
              )}

              {summary.quickWinCarryOvers.map((idea) => (
                <div
                  key={idea.id}
                  className="bg-surface-container border border-primary/30 rounded p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-title text-body-sm text-on-surface truncate">
                      {idea.title}
                    </p>
                    <span className="font-mono text-[11px] text-success">
                      Waitlist Quick Win · {idea.domain} (ROI {idea.roiScore})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => promoteIdeaToFocusSlot(idea.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-on-primary font-label text-[11px] hover:bg-on-primary-container transition-colors cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Promote</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom Carry-Over Footer Actions */}
        <footer className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={clearCompletedPriorityTasks}
              disabled={summary.completedPriorityCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:border-warning/50 hover:text-warning disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Completed Focus Tasks ({summary.completedPriorityCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                logMilestone(
                  'Weekly Review & Sprint Reset',
                  'Focus',
                  `${summary.completedPriorityCount} tasks · ${summary.completedStudyMinutes}m study`,
                  `Reviewed ${summary.recentWins.length} recent wins and aligned upcoming deadlines.`,
                  'epic'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-success text-on-success font-label text-label-sm hover:opacity-90 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Log Weekly Review Milestone</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveRoute('command-center');
              setWeeklyReviewOpen(false);
            }}
            className="px-4 py-2 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
          >
            Back to Command Center
          </button>
        </footer>
      </div>
    </div>
  );
};
