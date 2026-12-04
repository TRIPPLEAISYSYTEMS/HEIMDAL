import React, { useEffect, useMemo } from 'react';
import {
  Archive,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Focus,
  Sparkles,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  collectCrossModuleCandidates,
  rankPriorityTasks,
} from '../lib/focusPrioritization';

export const TunnelVisionModal: React.FC = () => {
  const {
    state,
    setTunnelVisionOpen,
    selectTask,
    togglePriorityTask,
    toggleSubtask,
    toggleVentureTask,
    toggleAssignment,
    toggleAcademicDeliverable,
    toggleClientDeliverable,
    toggleClientTask,
    deferTaskToWaitlist,
    carryOverToFocus,
    pushToast,
  } = useWorkspace();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && state.tunnelVisionOpen) {
        setTunnelVisionOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.tunnelVisionOpen, setTunnelVisionOpen]);

  const rankedTasks = useMemo(
    () => rankPriorityTasks(state.priorityTasks, state.selectedTaskId),
    [state.priorityTasks, state.selectedTaskId]
  );

  const crossCandidates = useMemo(
    () => collectCrossModuleCandidates(state),
    [state]
  );

  const focusedVenture = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'Venture' || !state.settings.primaryFocusEntityId) {
      return null;
    }
    return state.ventures.find((v) => v.id === state.settings.primaryFocusEntityId) ?? null;
  }, [state.settings.primaryFocusCategory, state.settings.primaryFocusEntityId, state.ventures]);

  const focusedUnit = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'School' || !state.settings.primaryFocusEntityId) {
      return null;
    }
    return state.academicUnits.find((u) => u.id === state.settings.primaryFocusEntityId) ?? null;
  }, [state.settings.primaryFocusCategory, state.settings.primaryFocusEntityId, state.academicUnits]);

  const focusedDeliverable = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'School' || !state.settings.primaryFocusEntityId) {
      return null;
    }
    return (
      state.academicDeliverables.find((d) => d.id === state.settings.primaryFocusEntityId) ?? null
    );
  }, [
    state.settings.primaryFocusCategory,
    state.settings.primaryFocusEntityId,
    state.academicDeliverables,
  ]);

  const focusedClient = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'Client' || !state.settings.primaryFocusEntityId) {
      return null;
    }
    return (
      state.clientProjects.find((c) => c.id === state.settings.primaryFocusEntityId) ?? null
    );
  }, [
    state.settings.primaryFocusCategory,
    state.settings.primaryFocusEntityId,
    state.clientProjects,
  ]);

  if (!state.tunnelVisionOpen) return null;

  const selectedEntry =
    rankedTasks.find((r) => r.task.id === state.selectedTaskId && !r.task.completed) ??
    rankedTasks.find((r) => !r.task.completed) ??
    rankedTasks[0];

  const activeTask = selectedEntry?.task;
  const secondaryQueue = rankedTasks.filter((r) => r.task.id !== activeTask?.id).slice(0, 4);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/88 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tunnel-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-[#0B1533] border border-primary/50 rounded-md p-5 sm:p-gutter-xl focus-card-glow flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container font-label text-label-sm">
              <Focus className="w-3.5 h-3.5" />
              TUNNEL VISION MODE
            </span>
            <span className="px-2 py-0.5 rounded-sm bg-surface-container-high border border-outline-variant font-mono text-mono-sm text-on-surface">
              {state.settings.primaryFocusCategory}: {state.settings.lockedProjectTitle}
            </span>
            {state.settings.primaryFocusTime && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-warning-container/70 text-on-warning-container font-mono text-mono-sm">
                <Calendar className="w-3 h-3" />
                {state.settings.primaryFocusTime}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setTunnelVisionOpen(false)}
            aria-label="Exit Tunnel Vision Mode"
            className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active Single Focus Target */}
        <div className="flex flex-col gap-2">
          <span className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
            {focusedVenture
              ? `Focused Venture · ${focusedVenture.tasks.filter((t) => t.completed).length}/${focusedVenture.tasks.length} tasks`
              : focusedUnit
              ? `Focused Course · ${focusedUnit.code}`
              : focusedDeliverable
              ? `Focused Deliverable · ${focusedDeliverable.unitCode}`
              : focusedClient
              ? `Focused Client Project · ${focusedClient.client}`
              : selectedEntry
              ? `Single Active Task · ${selectedEntry.reason}`
              : `${state.settings.primaryFocusCategory} Focus Block`}
          </span>
          <h2 id="tunnel-modal-title" className="font-headline text-headline-lg text-on-surface">
            {focusedVenture?.name ??
              (focusedUnit ? `${focusedUnit.code} · ${focusedUnit.title}` : null) ??
              focusedDeliverable?.title ??
              focusedClient?.title ??
              activeTask?.title ??
              state.settings.lockedProjectTitle}
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Secondary dashboards are muted. Cross off tasks (+1 Trophy Point each) or park lower-priority work into Idea/Project Waitlist.
          </p>
        </div>

        {/* Focused Venture Checklist inside Tunnel Vision */}
        {focusedVenture && focusedVenture.tasks.length > 0 && (
          <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-2">
            <span className="font-label text-label-sm text-primary uppercase">
              Venture Checklist ({focusedVenture.tasks.filter((t) => t.completed).length}/
              {focusedVenture.tasks.length})
            </span>
            <div className="flex flex-col gap-1.5">
              {focusedVenture.tasks.map((vt) => (
                <label
                  key={vt.id}
                  className="flex items-center gap-2.5 text-body-sm cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={vt.completed}
                    onChange={() => toggleVentureTask(focusedVenture.id, vt.id)}
                    className="w-4 h-4 rounded-sm accent-success cursor-pointer shrink-0"
                  />
                  <span
                    className={
                      vt.completed ? 'line-through text-on-surface-variant' : 'text-on-surface'
                    }
                  >
                    {vt.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Focused School Checklist inside Tunnel Vision */}
        {focusedUnit && focusedUnit.assignments.length > 0 && (
          <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-2">
            <span className="font-label text-label-sm text-primary uppercase">
              Course Checklist ({focusedUnit.assignments.filter((a) => a.completed).length}/
              {focusedUnit.assignments.length})
            </span>
            <div className="flex flex-col gap-1.5">
              {focusedUnit.assignments.map((asgn) => (
                <label
                  key={asgn.id}
                  className="flex items-center gap-2.5 text-body-sm cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={asgn.completed}
                    onChange={() => toggleAssignment(focusedUnit.id, asgn.id)}
                    className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                  />
                  <span
                    className={
                      asgn.completed ? 'line-through text-on-surface-variant' : 'text-on-surface'
                    }
                  >
                    {asgn.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {focusedDeliverable && (
          <div className="bg-surface-container-low border border-outline-variant rounded p-3">
            <label className="flex items-center gap-2.5 text-body-sm cursor-pointer">
              <input
                type="checkbox"
                checked={focusedDeliverable.completed}
                onChange={() => toggleAcademicDeliverable(focusedDeliverable.id)}
                className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
              />
              <span
                className={
                  focusedDeliverable.completed
                    ? 'line-through text-on-surface-variant'
                    : 'text-on-surface'
                }
              >
                [{focusedDeliverable.type.toUpperCase()}] {focusedDeliverable.title}
              </span>
            </label>
          </div>
        )}

        {focusedClient &&
          ((focusedClient.deliverables?.length ?? 0) > 0 ||
            (focusedClient.tasks?.length ?? 0) > 0) && (
            <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-2">
              <span className="font-label text-label-sm text-primary uppercase">
                Client Deliverables &amp; Tasks ({focusedClient.client})
              </span>
              <div className="flex flex-col gap-1.5">
                {(focusedClient.deliverables ?? []).map((deliv) => (
                  <label
                    key={deliv.id}
                    className="flex items-center gap-2.5 text-body-sm cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={deliv.completed}
                      onChange={() => toggleClientDeliverable(focusedClient.id, deliv.id)}
                      className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                    />
                    <span
                      className={
                        deliv.completed ? 'line-through text-on-surface-variant' : 'text-on-surface'
                      }
                    >
                      [Deliverable] {deliv.title}
                    </span>
                  </label>
                ))}
                {(focusedClient.tasks ?? []).map((ct) => (
                  <label
                    key={ct.id}
                    className="flex items-center gap-2.5 text-body-sm cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={ct.completed}
                      onChange={() => toggleClientTask(focusedClient.id, ct.id)}
                      className="w-4 h-4 rounded-sm accent-success cursor-pointer shrink-0"
                    />
                    <span
                      className={
                        ct.completed ? 'line-through text-on-surface-variant' : 'text-on-surface'
                      }
                    >
                      {ct.title}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

        {/* Inline Subtasks inside Tunnel Vision */}
        {!focusedVenture &&
          !focusedUnit &&
          !focusedDeliverable &&
          !focusedClient &&
          activeTask &&
          activeTask.subtasks.length > 0 && (
          <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-2">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              Subtasks ({activeTask.subtasks.filter((s) => s.completed).length}/
              {activeTask.subtasks.length})
            </span>
            <div className="flex flex-col gap-1.5">
              {activeTask.subtasks.map((sub) => (
                <label
                  key={sub.id}
                  className="flex items-center gap-2.5 text-body-sm cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={sub.completed}
                    onChange={() => toggleSubtask(activeTask.id, sub.id)}
                    className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                  />
                  <span
                    className={
                      sub.completed ? 'line-through text-on-surface-variant' : 'text-on-surface'
                    }
                  >
                    {sub.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Primary Focus Actions (No Timer / Watch) */}
        <div className="bg-surface-container-low border border-outline-variant rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {activeTask && (
              <span className="px-2.5 py-1 rounded-sm bg-primary-container text-primary font-mono text-mono-sm">
                {activeTask.tag} · {activeTask.duration}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {activeTask && !activeTask.completed && (
              <>
                <button
                  type="button"
                  onClick={() => deferTaskToWaitlist(activeTask.id)}
                  title="Park this task in Idea/Project Waitlist to clear your plate"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:border-warning/50 hover:text-warning font-label text-label-sm transition-colors cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Park to Waitlist</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    togglePriorityTask(activeTask.id);
                    pushToast(`Completed: ${activeTask.title}`, 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-success text-on-success font-label text-label-lg hover:opacity-90 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setTunnelVisionOpen(false)}
              className="px-4 py-2 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
            >
              Exit Focus
            </button>
          </div>
        </div>

        {/* Ranked Queue & Cross-Module Pull */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-outline-variant">
          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              Next Impact Priorities
            </span>
            {secondaryQueue.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">
                No other priority tasks queued.
              </p>
            ) : (
              secondaryQueue.map((entry) => (
                <div
                  key={entry.task.id}
                  className="bg-surface-container-low border border-outline-variant rounded p-2.5 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => selectTask(entry.task.id)}
                    className="min-w-0 flex-1 text-left hover:text-primary transition-colors cursor-pointer"
                  >
                    <p
                      className={`text-body-sm font-title truncate ${
                        entry.task.completed
                          ? 'line-through text-on-surface-variant'
                          : 'text-on-surface'
                      }`}
                    >
                      {entry.task.title}
                    </p>
                    <span className="font-mono text-[11px] text-on-surface-variant">
                      {entry.reason} · {entry.task.duration}
                    </span>
                  </button>
                  {!entry.task.completed && (
                    <button
                      type="button"
                      onClick={() => deferTaskToWaitlist(entry.task.id)}
                      title="Defer to Waitlist"
                      aria-label={`Defer ${entry.task.title} to Waitlist`}
                      className="p-1.5 rounded text-on-surface-variant hover:text-warning cursor-pointer shrink-0"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              High-Impact Cross-Module Pull
            </span>
            {crossCandidates.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">
                All cross-module milestones are already queued.
              </p>
            ) : (
              crossCandidates.slice(0, 4).map((cand) => (
                <div
                  key={cand.id}
                  className="bg-surface-container-low border border-outline-variant rounded p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-body-sm font-title text-on-surface truncate">
                      {cand.title}
                    </p>
                    <span className="font-mono text-[11px] text-on-surface-variant block truncate">
                      {cand.sourceModule} · {cand.detail}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      carryOverToFocus({
                        title: cand.title,
                        tag: cand.tag,
                        duration: cand.duration,
                        scratchpad: cand.scratchpad,
                      })
                    }
                    title="Pull into active focus"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-primary-container text-primary font-label text-[11px] hover:bg-primary hover:text-on-primary transition-colors cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Pull</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
