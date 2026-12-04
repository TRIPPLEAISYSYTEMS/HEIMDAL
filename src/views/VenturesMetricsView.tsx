import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Check, X, Rocket } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { ShippedRelease } from '../types/neuralTrack';
import { computeVentureDaysActive } from '../lib/ventures';
import { compareByEffortUrgency } from '../lib/effortUrgency';
import { AddVentureForm } from '../components/ventures/AddVentureForm';
import { VentureCard } from '../components/ventures/VentureCard';

export const VenturesMetricsView: React.FC = () => {
  const {
    state,
    longestVentureDaysActive,
    totalVentureTasksDone,
    totalVentureTasksCount,
    promoteToPrimaryFocus,
    addVenture,
    updateVenture,
    deleteVenture,
    addVentureTask,
    toggleVentureTask,
    deleteVentureTask,
    logRelease,
    updateRelease,
    deleteRelease,
  } = useWorkspace();

  const sortedVentures = useMemo(
    () =>
      [...state.ventures].sort((a, b) => compareByEffortUrgency(a.effort, b.effort)),
    [state.ventures]
  );

  const [showAddVenture, setShowAddVenture] = useState(false);

  // Add Release state
  const [showAddRelease, setShowAddRelease] = useState(false);
  const [releaseTitle, setReleaseTitle] = useState('');
  const [releaseVenture, setReleaseVenture] = useState('');
  const [releaseImpact, setReleaseImpact] = useState('');

  // Edit Release state
  const [editingReleaseId, setEditingReleaseId] = useState<string | null>(null);
  const [editReleaseForm, setEditReleaseForm] = useState<Partial<ShippedRelease>>({});

  const totalDaysActive = state.ventures.reduce(
    (sum, v) => sum + computeVentureDaysActive(v.startedAt),
    0
  );

  const checklistPct =
    totalVentureTasksCount > 0
      ? Math.round((totalVentureTasksDone / totalVentureTasksCount) * 100)
      : 0;

  const handleReleaseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseTitle.trim()) return;
    logRelease(
      releaseTitle,
      releaseVenture || state.ventures[0]?.name || 'General Venture',
      releaseImpact || '+1 milestone'
    );
    setReleaseTitle('');
    setReleaseImpact('');
    setShowAddRelease(false);
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      {/* Top Header with Visible Add Venture Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">Ventures</h1>
          <p className="text-body-md text-on-surface-variant">
            Business-oriented undertakings: vision, estimated timelines, criteria for success, and execution checklists.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="px-3 py-1.5 rounded bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface whitespace-nowrap">
            {state.ventures.length} {state.ventures.length === 1 ? 'Venture' : 'Ventures'}
          </span>
          <button
            type="button"
            onClick={() => setShowAddVenture((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-success text-on-success font-label text-label-lg hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Venture</span>
          </button>
        </div>
      </div>

      {showAddVenture && (
        <AddVentureForm onAdd={addVenture} onCancel={() => setShowAddVenture(false)} />
      )}

      {/* 4-Column Ventures KPI Strip (Days Active replaces Shipping Velocity; Active Product Users removed) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-gutter-md">
        <article className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-2">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            Active Ventures
          </span>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-mono-lg text-success tabular-nums">
              {state.ventures.length}
            </span>
            <span className="font-mono text-mono-sm text-on-surface-variant">Undertakings</span>
          </div>
        </article>

        <article className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-2">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            Days Venture Active
          </span>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-mono-lg text-primary tabular-nums">
              {longestVentureDaysActive}d
            </span>
            <span className="font-mono text-mono-sm text-on-surface-variant">
              {totalDaysActive}d combined
            </span>
          </div>
        </article>

        <article className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-2">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            Checklist Tasks Done
          </span>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-mono-lg text-on-surface tabular-nums">
              {totalVentureTasksDone} / {totalVentureTasksCount}
            </span>
            <span className="font-mono text-mono-sm text-success">{checklistPct}%</span>
          </div>
        </article>

        <article className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-2">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            Milestones Logged
          </span>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-mono-lg text-on-surface tabular-nums">
              {state.shippedReleases.length}
            </span>
            <span className="font-mono text-mono-sm text-primary">Total shipped</span>
          </div>
        </article>
      </section>

      {/* Ventures Grid */}
      <section aria-label="Active Business Ventures">
        {state.ventures.length === 0 ? (
          <div className="bg-surface-container border border-dashed border-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-success-container border border-success/40 flex items-center justify-center text-success">
              <Rocket className="w-5 h-5" />
            </div>
            <span className="font-title text-title-sm text-on-surface">
              No business ventures tracked yet
            </span>
            <p className="text-body-sm text-on-surface-variant max-w-md">
              Add a venture to capture its vision, estimated timeline, criteria for success, active days, and actionable checklist tasks.
            </p>
            <button
              type="button"
              onClick={() => setShowAddVenture(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-success text-on-success font-label text-label-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Venture</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md items-stretch">
            {sortedVentures.map((venture) => (
              <VentureCard
                key={venture.id}
                venture={venture}
                isFocused={
                  state.settings.primaryFocusCategory === 'Venture' &&
                  state.settings.primaryFocusEntityId === venture.id
                }
                onPromoteToFocus={(v) =>
                  promoteToPrimaryFocus({
                    category: 'Venture',
                    entityId: v.id,
                    title: v.name,
                  })
                }
                onUpdate={updateVenture}
                onDelete={deleteVenture}
                onAddTask={addVentureTask}
                onToggleTask={toggleVentureTask}
                onDeleteTask={deleteVentureTask}
              />
            ))}
          </div>
        )}
      </section>

      {/* Milestone / Releases Log */}
      <section className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">
              Recent Shipped Releases &amp; Milestones
            </h2>
            <span className="font-mono text-mono-sm text-on-surface-variant">Venture log</span>
          </div>
          <button
            type="button"
            onClick={() => setShowAddRelease((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:border-primary/50 hover:text-primary transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Milestone
          </button>
        </header>

        {showAddRelease && (
          <form
            onSubmit={handleReleaseSubmit}
            className="bg-surface-container-low border border-primary/30 rounded p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
          >
            <input
              type="text"
              value={releaseTitle}
              onChange={(e) => setReleaseTitle(e.target.value)}
              placeholder="Milestone or shipment title..."
              className="w-full min-w-0 sm:col-span-2 lg:col-span-5 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
            <select
              value={releaseVenture || (state.ventures[0]?.name ?? 'General Venture')}
              onChange={(e) => setReleaseVenture(e.target.value)}
              className="w-full min-w-0 lg:col-span-3 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              {state.ventures.length === 0 ? (
                <option value="General Venture">General Venture</option>
              ) : (
                state.ventures.map((v) => (
                  <option key={v.id} value={v.name}>
                    {v.name}
                  </option>
                ))
              )}
            </select>
            <input
              type="text"
              value={releaseImpact}
              onChange={(e) => setReleaseImpact(e.target.value)}
              placeholder="Outcome / impact..."
              className="w-full min-w-0 lg:col-span-2 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              className="lg:col-span-2 w-full px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              Save Milestone
            </button>
          </form>
        )}

        <div className="overflow-x-auto -mx-1 px-1">
          <table className="w-full min-w-[540px] text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant text-label-sm text-on-surface-variant uppercase">
                <th className="py-2 pr-4">Milestone</th>
                <th className="py-2 pr-4">Venture</th>
                <th className="py-2 pr-4">Outcome</th>
                <th className="py-2 pr-4">Date</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant text-body-sm">
              {state.shippedReleases.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-body-sm text-on-surface-variant">
                    No milestones logged yet. Click &ldquo;Log Milestone&rdquo; above to record progress.
                  </td>
                </tr>
              ) : (
                state.shippedReleases.map((rel) => {
                  const isEditingRel = editingReleaseId === rel.id;
                  if (isEditingRel) {
                    return (
                      <tr key={rel.id} className="bg-surface-container-low/80">
                        <td className="py-2 pr-2">
                          <input
                            type="text"
                            value={editReleaseForm.release ?? ''}
                            onChange={(e) =>
                              setEditReleaseForm((f) => ({ ...f, release: e.target.value }))
                            }
                            className="w-full bg-surface-container border border-outline-variant rounded px-2 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                          />
                        </td>
                        <td className="py-2 pr-2">
                          <input
                            type="text"
                            value={editReleaseForm.venture ?? ''}
                            onChange={(e) =>
                              setEditReleaseForm((f) => ({ ...f, venture: e.target.value }))
                            }
                            className="w-full bg-surface-container border border-outline-variant rounded px-2 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                          />
                        </td>
                        <td className="py-2 pr-2">
                          <input
                            type="text"
                            value={editReleaseForm.impact ?? ''}
                            onChange={(e) =>
                              setEditReleaseForm((f) => ({ ...f, impact: e.target.value }))
                            }
                            className="w-full bg-surface-container border border-outline-variant rounded px-2 py-1 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                          />
                        </td>
                        <td className="py-2 pr-2">
                          <input
                            type="text"
                            value={editReleaseForm.date ?? ''}
                            onChange={(e) =>
                              setEditReleaseForm((f) => ({ ...f, date: e.target.value }))
                            }
                            className="w-24 bg-surface-container border border-outline-variant rounded px-2 py-1 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                          />
                        </td>
                        <td className="py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                updateRelease(rel.id, editReleaseForm);
                                setEditingReleaseId(null);
                              }}
                              aria-label="Save release edit"
                              className="p-1 rounded bg-primary text-on-primary cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingReleaseId(null)}
                              aria-label="Cancel release edit"
                              className="p-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr
                      key={rel.id}
                      className="group hover:bg-surface-container-low/60 transition-colors"
                    >
                      <td className="py-2.5 pr-4 text-on-surface">{rel.release}</td>
                      <td className="py-2.5 pr-4 text-on-surface-variant">{rel.venture}</td>
                      <td
                        className={`py-2.5 pr-4 font-mono ${
                          rel.tone === 'success' ? 'text-success' : 'text-primary'
                        }`}
                      >
                        {rel.impact}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-on-surface-variant tabular-nums">
                        {rel.date}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReleaseId(rel.id);
                              setEditReleaseForm({
                                release: rel.release,
                                venture: rel.venture,
                                impact: rel.impact,
                                date: rel.date,
                              });
                            }}
                            aria-label={`Edit milestone ${rel.release}`}
                            className="p-1 text-on-surface-variant hover:text-primary cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteRelease(rel.id)}
                            aria-label={`Delete milestone ${rel.release}`}
                            className="p-1 text-on-surface-variant hover:text-warning cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
};
