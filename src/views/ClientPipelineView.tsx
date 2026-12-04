import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Check,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  EffortTier,
  PipelineStage,
  ScopeCreepItem,
} from '../types/neuralTrack';
import {
  compareByEffortUrgency,
  EFFORT_TIERS,
  getEffortUrgencyMeta,
  normalizeEffortTier,
} from '../lib/effortUrgency';
import { createId } from '../lib/id';
import { ClientProjectCard } from '../components/clients/ClientProjectCard';

export const ClientPipelineView: React.FC = () => {
  const {
    state,
    promoteToPrimaryFocus,
    addClientProject,
    updateClientProject,
    deleteClientProject,
    advanceClientProject,
    addClientDeliverable,
    toggleClientDeliverable,
    deleteClientDeliverable,
    addClientTask,
    toggleClientTask,
    deleteClientTask,
    resolveScopeCreep,
    addScopeCreep,
    updateScopeCreep,
    deleteScopeCreep,
    pendingScopeHours,
  } = useWorkspace();

  const [stageFilter, setStageFilter] = useState<'All' | PipelineStage>('All');

  const [showAddProject, setShowAddProject] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projClient, setProjClient] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projDeadline, setProjDeadline] = useState('');
  const [projHours, setProjHours] = useState('20');
  const [projEffort, setProjEffort] = useState<EffortTier>('Medium Effort');
  const [projStage, setProjStage] = useState<PipelineStage>('Discovery');
  const [projStatus, setProjStatus] = useState('Spec shared');
  const [projStarterDeliverable, setProjStarterDeliverable] = useState('');
  const [projStarterTask, setProjStarterTask] = useState('');

  const [showAddScope, setShowAddScope] = useState(false);
  const [scopeTitle, setScopeTitle] = useState('');
  const [scopeClient, setScopeClient] = useState('');
  const [scopeHours, setScopeHours] = useState('4');

  const [editingScopeId, setEditingScopeId] = useState<string | null>(null);
  const [editScopeForm, setEditScopeForm] = useState<Partial<ScopeCreepItem>>({});

  const stages: {
    key: PipelineStage;
    labelClass: string;
    borderClass: string;
    countClass: string;
  }[] = [
    {
      key: 'Discovery',
      labelClass: 'text-on-surface-variant',
      borderClass: 'border-outline-variant',
      countClass: 'text-on-surface',
    },
    {
      key: 'In Progress',
      labelClass: 'text-primary',
      borderClass: 'border-primary/40',
      countClass: 'text-primary',
    },
    {
      key: 'Review',
      labelClass: 'text-warning',
      borderClass: 'border-outline-variant',
      countClass: 'text-warning',
    },
    {
      key: 'Delivered',
      labelClass: 'text-success',
      borderClass: 'border-outline-variant',
      countClass: 'text-success',
    },
  ];

  const sortedProjects = useMemo(() => {
    const stageOrder: Record<PipelineStage, number> = {
      'In Progress': 0,
      Review: 1,
      Discovery: 2,
      Delivered: 3,
    };
    return state.clientProjects
      .filter((p) => (stageFilter === 'All' ? true : p.stage === stageFilter))
      .sort(
        (a, b) =>
          (a.stage === 'Delivered' ? 1 : 0) - (b.stage === 'Delivered' ? 1 : 0) ||
          compareByEffortUrgency(
            normalizeEffortTier(a.effort, a.effortHours),
            normalizeEffortTier(b.effort, b.effortHours)
          ) ||
          stageOrder[a.stage] - stageOrder[b.stage]
      );
  }, [state.clientProjects, stageFilter]);

  const handleAddProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim()) return;
    addClientProject({
      title: projTitle.trim(),
      client: projClient.trim() || 'New Client',
      description: projDesc.trim() || undefined,
      deadline: projDeadline.trim() || undefined,
      effortHours: Math.max(1, Number(projHours) || 16),
      effort: projEffort,
      stage: projStage,
      statusLabel: projStatus.trim() || 'Active',
      signedOff: projStage === 'Delivered',
      progress: projStage === 'In Progress' ? 25 : undefined,
      deliverables: projStarterDeliverable.trim()
        ? [
            {
              id: createId('cdel'),
              title: projStarterDeliverable.trim(),
              dueDate: projDeadline.trim() || undefined,
              completed: false,
            },
          ]
        : [],
      tasks: projStarterTask.trim()
        ? [
            {
              id: createId('ct'),
              title: projStarterTask.trim(),
              completed: false,
            },
          ]
        : [],
    });
    setProjTitle('');
    setProjClient('');
    setProjDesc('');
    setProjDeadline('');
    setProjHours('20');
    setProjEffort('Medium Effort');
    setProjStarterDeliverable('');
    setProjStarterTask('');
    setShowAddProject(false);
  };

  const handleAddScopeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopeTitle.trim()) return;
    addScopeCreep(scopeTitle, scopeClient, Number(scopeHours) || 3);
    setScopeTitle('');
    setShowAddScope(false);
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Client Pipeline &amp; Project Workspaces
          </h1>
          <p className="text-body-md text-on-surface-variant">
            Manage client deliverables, tasks, deadlines, effort tiers, progress trackers, and supporting documents.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddProject((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New Client Project</span>
        </button>
      </div>

      {showAddProject && (
        <form
          onSubmit={handleAddProjectSubmit}
          className="bg-surface-container border border-primary/40 rounded-md p-4 flex flex-col gap-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={projTitle}
              onChange={(e) => setProjTitle(e.target.value)}
              placeholder="Client project title..."
              className="w-full min-w-0 sm:col-span-2 lg:col-span-4 bg-surface-container-low border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <input
              type="text"
              value={projClient}
              onChange={(e) => setProjClient(e.target.value)}
              placeholder="Client / organization..."
              className="w-full min-w-0 lg:col-span-3 bg-surface-container-low border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <select
              value={projEffort}
              onChange={(e) => setProjEffort(e.target.value as EffortTier)}
              aria-label="Client project effort tier"
              className="w-full min-w-0 lg:col-span-3 bg-surface-container-low border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              {EFFORT_TIERS.map((tier) => (
                <option key={tier} value={tier}>
                  {tier} ({getEffortUrgencyMeta(tier).urgencyShort})
                </option>
              ))}
            </select>
            <select
              value={projStage}
              onChange={(e) => setProjStage(e.target.value as PipelineStage)}
              aria-label="Client project stage"
              className="w-full min-w-0 lg:col-span-2 bg-surface-container-low border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="Discovery">Discovery</option>
              <option value="In Progress">In Progress</option>
              <option value="Review">Review</option>
              <option value="Delivered">Delivered</option>
            </select>
          </div>

          <textarea
            rows={2}
            value={projDesc}
            onChange={(e) => setProjDesc(e.target.value)}
            placeholder="Project description, deliverables overview, and client expectations..."
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none resize-none"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
            <label className="flex flex-col gap-1 lg:col-span-3 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">Deadline</span>
              <input
                type="date"
                value={projDeadline}
                onChange={(e) => setProjDeadline(e.target.value)}
                className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 lg:col-span-2 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">Scope Hours</span>
              <input
                type="number"
                min={1}
                value={projHours}
                onChange={(e) => setProjHours(e.target.value)}
                className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 lg:col-span-3 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">
                First Deliverable (Optional)
              </span>
              <input
                type="text"
                value={projStarterDeliverable}
                onChange={(e) => setProjStarterDeliverable(e.target.value)}
                placeholder="e.g. Architecture spec & UI kit"
                className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 lg:col-span-2 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">
                First Task (Optional)
              </span>
              <input
                type="text"
                value={projStarterTask}
                onChange={(e) => setProjStarterTask(e.target.value)}
                placeholder="e.g. Kickoff call"
                className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 lg:col-span-2 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">Status Note</span>
              <input
                type="text"
                value={projStatus}
                onChange={(e) => setProjStatus(e.target.value)}
                placeholder="Status note"
                className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setShowAddProject(false)}
              className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              Create Client Project
            </button>
          </div>
        </form>
      )}

      {/* Stage Filter Strip */}
      <section aria-label="Client Stage Overview" className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
        <button
          type="button"
          onClick={() => setStageFilter('All')}
          className={`rounded-md p-3 border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
            stageFilter === 'All'
              ? 'bg-primary-container/60 border-primary/50 text-on-surface'
              : 'bg-surface-container border-outline-variant text-on-surface-variant hover:border-primary/40'
          }`}
        >
          <span className="font-label text-label-sm uppercase whitespace-nowrap">All Projects</span>
          <span className="font-mono text-mono-md text-primary tabular-nums">
            {state.clientProjects.length}
          </span>
        </button>

        {stages.map((stage) => {
          const count = state.clientProjects.filter((p) => p.stage === stage.key).length;
          const active = stageFilter === stage.key;
          return (
            <button
              key={stage.key}
              type="button"
              onClick={() => setStageFilter(active ? 'All' : stage.key)}
              className={`rounded-md p-3 border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                active
                  ? 'bg-primary-container/60 border-primary/50'
                  : `bg-surface-container ${stage.borderClass} hover:border-primary/40`
              }`}
            >
              <span className={`font-label text-label-sm uppercase whitespace-nowrap ${stage.labelClass}`}>
                {stage.key}
              </span>
              <span className={`font-mono text-mono-md tabular-nums ${stage.countClass}`}>
                {count}
              </span>
            </button>
          );
        })}
      </section>

      {/* Rich Client Project Sections (sorted by Effort Urgency) */}
      <section
        aria-label="Client Project Details"
        className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md items-start"
      >
        {sortedProjects.length === 0 ? (
          <div className="xl:col-span-2 bg-surface-container border border-dashed border-outline-variant rounded-md p-6 text-center flex flex-col items-center gap-2.5">
            <span className="text-body-md text-on-surface-variant">
              {stageFilter === 'All'
                ? 'No client projects yet. Create one to track deliverables, tasks, deadlines, effort tiers, and attachments.'
                : `No client projects in ${stageFilter} stage.`}
            </span>
            <button
              type="button"
              onClick={() => {
                if (stageFilter !== 'All') setStageFilter('All');
                else setShowAddProject(true);
              }}
              className="px-3.5 py-1.5 rounded bg-primary-container text-on-primary-container font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
            >
              {stageFilter !== 'All' ? 'Show All Stages' : 'Add First Client Project'}
            </button>
          </div>
        ) : (
          sortedProjects.map((proj) => (
            <ClientProjectCard
              key={proj.id}
              project={proj}
              isFocused={
                state.settings.primaryFocusCategory === 'Client' &&
                state.settings.primaryFocusEntityId === proj.id
              }
              onPromoteToFocus={(p) =>
                promoteToPrimaryFocus({
                  category: 'Client',
                  entityId: p.id,
                  title: `${p.title} (${p.client})`,
                })
              }
              onUpdate={updateClientProject}
              onDelete={deleteClientProject}
              onAdvanceStage={advanceClientProject}
              onAddDeliverable={addClientDeliverable}
              onToggleDeliverable={toggleClientDeliverable}
              onDeleteDeliverable={deleteClientDeliverable}
              onAddTask={addClientTask}
              onToggleTask={toggleClientTask}
              onDeleteTask={deleteClientTask}
            />
          ))
        )}
      </section>

      {/* Scope Creep Radar */}
      <section className="bg-surface-container border border-warning/40 rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-warning shrink-0" />
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">Scope Creep Radar</h2>
              <p className="text-body-sm text-on-surface-variant">
                Out-of-scope requests flagged for formal add-on scoping before implementation
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-2.5 py-1 rounded-sm bg-warning-container text-on-warning-container font-mono text-mono-sm tabular-nums whitespace-nowrap">
              +{pendingScopeHours}h Out-of-Scope
            </span>
            <button
              type="button"
              onClick={() => setShowAddScope((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:border-warning/60 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Flag Scope
            </button>
          </div>
        </header>

        {showAddScope && (
          <form
            onSubmit={handleAddScopeSubmit}
            className="bg-surface-container-low border border-warning/30 rounded p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
          >
            <input
              type="text"
              value={scopeTitle}
              onChange={(e) => setScopeTitle(e.target.value)}
              placeholder="Out-of-scope request..."
              className="w-full min-w-0 sm:col-span-2 lg:col-span-5 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-warning focus:outline-none"
            />
            <input
              type="text"
              value={scopeClient}
              onChange={(e) => setScopeClient(e.target.value)}
              placeholder="Client name"
              className="w-full min-w-0 lg:col-span-3 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-warning focus:outline-none"
            />
            <input
              type="number"
              min={1}
              value={scopeHours}
              onChange={(e) => setScopeHours(e.target.value)}
              placeholder="Hrs"
              className="w-full min-w-0 lg:col-span-2 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-warning focus:outline-none"
            />
            <button
              type="submit"
              className="sm:col-span-2 lg:col-span-2 w-full px-3 py-1.5 rounded bg-warning text-on-warning font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              Add Scope
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {state.scopeCreepItems.length === 0 ? (
            <div className="lg:col-span-2 bg-surface-container-low border border-dashed border-outline-variant rounded p-4 text-center">
              <span className="text-body-sm text-on-surface-variant">
                No out-of-scope requests flagged. Use &ldquo;Flag Scope&rdquo; above if new unbudgeted work appears.
              </span>
            </div>
          ) : null}
          {state.scopeCreepItems.map((item, idx) => {
            const isEditingScope = editingScopeId === item.id;
            if (isEditingScope) {
              return (
                <form
                  key={item.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateScopeCreep(item.id, editScopeForm);
                    setEditingScopeId(null);
                  }}
                  className="bg-surface-container-low border border-warning/50 rounded p-3 flex flex-col gap-2"
                >
                  <input
                    type="text"
                    value={editScopeForm.title ?? ''}
                    onChange={(e) =>
                      setEditScopeForm((f) => ({ ...f, title: e.target.value }))
                    }
                    placeholder="Request title"
                    className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-warning focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editScopeForm.client ?? ''}
                      onChange={(e) =>
                        setEditScopeForm((f) => ({ ...f, client: e.target.value }))
                      }
                      placeholder="Client"
                      className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-warning focus:outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      value={editScopeForm.hours ?? 1}
                      onChange={(e) => {
                        const hrs = Math.max(1, Number(e.target.value) || 1);
                        setEditScopeForm((f) => ({ ...f, hours: hrs }));
                      }}
                      placeholder="Hours"
                      className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1 font-mono text-body-sm text-on-surface focus:border-warning focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-warning text-on-warning font-label text-label-sm cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingScopeId(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <div
                key={item.id}
                className="group bg-surface-container-low border border-outline-variant rounded p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <span className="font-title text-title-sm text-on-surface truncate">
                    {item.title}
                  </span>
                  <span className="text-body-sm text-on-surface-variant">
                    {item.client} · Est. +{item.hours}h
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {item.status === 'pending' ? (
                    idx % 2 === 0 ? (
                      <button
                        type="button"
                        onClick={() => resolveScopeCreep(item.id, 'add-on-scoped')}
                        className="px-3 py-1.5 rounded bg-warning text-on-warning font-label text-label-sm hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        Log Formal Add-On
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => resolveScopeCreep(item.id, 'deferred')}
                        className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:border-warning/60 cursor-pointer whitespace-nowrap"
                      >
                        Defer to Phase 3
                      </button>
                    )
                  ) : (
                    <>
                      <span
                        className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm whitespace-nowrap ${
                          item.status === 'add-on-scoped'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-surface-container-highest text-on-surface-variant'
                        }`}
                      >
                        {item.status === 'add-on-scoped'
                          ? 'Add-On Scoped'
                          : 'Deferred · Phase 3'}
                      </span>
                      <button
                        type="button"
                        onClick={() => resolveScopeCreep(item.id, 'pending')}
                        title="Reopen scope item"
                        aria-label={`Reopen ${item.title}`}
                        className="p-1 text-on-surface-variant hover:text-warning cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingScopeId(item.id);
                      setEditScopeForm({
                        title: item.title,
                        client: item.client,
                        hours: item.hours,
                      });
                    }}
                    aria-label={`Edit ${item.title}`}
                    className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 text-on-surface-variant hover:text-primary transition-opacity cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteScopeCreep(item.id)}
                    aria-label={`Delete ${item.title}`}
                    className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 text-on-surface-variant hover:text-warning transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
};
