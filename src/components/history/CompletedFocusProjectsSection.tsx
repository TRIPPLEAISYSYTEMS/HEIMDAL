import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  GitBranch,
  Layers,
  Play,
  Trophy,
  X,
} from 'lucide-react';
import { WorkHistoryEntry, WorkspaceState } from '../../types/neuralTrack';
import {
  buildNextVersionTitle,
  extractProjectVersion,
  inferCategoryFromEntry,
  inferProjectTitleFromEntry,
  isTrophyProjectEntry,
} from '../../lib/focusTrophyLifecycle';

interface CompletedFocusProjectsSectionProps {
  state: WorkspaceState;
  onContinue: (entryId: string) => void;
  onBuildOnTop: (entryId: string, newTasks: string[], nextTitle?: string) => void;
  onCreateNewVersion: (
    entryId: string,
    customVersionTitle?: string,
    customTasks?: string[]
  ) => void;
}

const CATEGORY_GLASS_MAP = {
  Venture: {
    card: 'glass-tint-emerald',
    label: 'glass-text-emerald',
    badge: 'bg-success-container text-on-success-container border-success/40',
  },
  Client: {
    card: 'glass-tint-violet',
    label: 'glass-text-violet',
    badge: 'bg-primary-container text-on-primary-container border-primary/40',
  },
  School: {
    card: 'glass-tint-cyan',
    label: 'glass-text-cyan',
    badge: 'bg-primary-container text-on-primary-container border-primary/40',
  },
  Task: {
    card: 'glass-tint-amber',
    label: 'glass-text-amber',
    badge: 'bg-warning-container text-on-warning-container border-warning/40',
  },
} as const;

export const CompletedFocusProjectsSection: React.FC<CompletedFocusProjectsSectionProps> = ({
  state,
  onContinue,
  onBuildOnTop,
  onCreateNewVersion,
}) => {
  const [buildEntryId, setBuildEntryId] = useState<string | null>(null);
  const [buildTasksInput, setBuildTasksInput] = useState('');
  const [buildTitleInput, setBuildTitleInput] = useState('');

  const [versionEntryId, setVersionEntryId] = useState<string | null>(null);
  const [versionTitleInput, setVersionTitleInput] = useState('');
  const [versionTasksInput, setVersionTasksInput] = useState('');

  const completedProjects = useMemo(
    () => state.workHistory.filter((entry) => isTrophyProjectEntry(entry)),
    [state.workHistory]
  );

  const existingAllTitles = useMemo(
    () => [
      ...state.ventures.map((v) => v.name),
      ...state.clientProjects.map((c) => c.title),
      ...state.academicUnits.map((u) => `${u.code} · ${u.title}`),
      ...state.priorityTasks.map((t) => t.title),
    ],
    [state.ventures, state.clientProjects, state.academicUnits, state.priorityTasks]
  );

  const openBuildComposer = (entry: WorkHistoryEntry) => {
    const projectTitle = inferProjectTitleFromEntry(entry);
    setVersionEntryId(null);
    if (buildEntryId === entry.id) {
      setBuildEntryId(null);
      return;
    }
    setBuildEntryId(entry.id);
    setBuildTitleInput(projectTitle);
    setBuildTasksInput('');
  };

  const openVersionComposer = (entry: WorkHistoryEntry) => {
    const projectTitle = inferProjectTitleFromEntry(entry);
    const next = buildNextVersionTitle(projectTitle, existingAllTitles, entry.version);
    setBuildEntryId(null);
    if (versionEntryId === entry.id) {
      setVersionEntryId(null);
      return;
    }
    setVersionEntryId(entry.id);
    setVersionTitleInput(next.title);
    setVersionTasksInput((entry.seedTasks ?? []).join('\n'));
  };

  const parseTaskLines = (raw: string): string[] =>
    raw
      .split(/\r?\n|,/)
      .map((line) => line.trim())
      .filter(Boolean);

  return (
    <section aria-label="Completed Focus Projects" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface flex items-center gap-2">
            <Trophy className="w-4 h-4 text-warning" />
            <span>Completed Focus Projects</span>
          </h2>
          <p className="text-body-sm glass-text-cyan">
            Projects finished on the Focus screen automatically move here. Resume work, stack new milestones on top, or launch a fresh version.
          </p>
        </div>
        <span className="px-2.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container border border-warning/40 font-mono text-mono-sm tabular-nums whitespace-nowrap">
          {completedProjects.length} Completed {completedProjects.length === 1 ? 'Project' : 'Projects'}
        </span>
      </div>

      {completedProjects.length === 0 ? (
        <div className="glass-tint-slate border-dashed rounded-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="font-title text-title-sm text-on-surface">
              No completed Focus projects trophied yet
            </span>
            <span className="text-body-sm glass-text-ice">
              Finish every task inside a focused Venture, Client project, School unit, or Priority Task on Command Center and it will automatically clear Focus and land here.
            </span>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-start">
          {completedProjects.map((entry) => {
            const category = inferCategoryFromEntry(entry);
            const projectTitle = inferProjectTitleFromEntry(entry);
            const parsedVer = extractProjectVersion(projectTitle);
            const displayVersion = entry.version ?? parsedVer.version;
            const nextVer = buildNextVersionTitle(projectTitle, existingAllTitles, displayVersion);
            const theme = CATEGORY_GLASS_MAP[category];
            const isBuilding = buildEntryId === entry.id;
            const isVersioning = versionEntryId === entry.id;

            return (
              <article
                key={entry.id}
                className={`${theme.card} rounded-md p-4 flex flex-col gap-3 transition-all`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border ${theme.badge}`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{category}</span>
                      </span>
                      <span className="px-1.5 py-0.5 rounded-sm bg-surface-container-highest text-on-surface font-mono tabular-nums">
                        v{displayVersion}
                      </span>
                      <span className={theme.label}>{entry.date}</span>
                    </div>
                    <h3 className="font-headline text-headline-md text-on-surface truncate">
                      {projectTitle}
                    </h3>
                    <p className={`text-body-sm ${theme.label}`}>{entry.detail}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-sm bg-warning-container text-on-warning-container border border-warning/40 font-mono text-mono-sm tabular-nums shrink-0">
                    {entry.impact}
                  </span>
                </div>

                {entry.seedTasks && entry.seedTasks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {entry.seedTasks.slice(0, 5).map((taskTitle, idx) => (
                      <span
                        key={`${entry.id}-st-${idx}`}
                        className="px-2 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-[11px] font-mono text-on-surface-variant truncate max-w-[240px]"
                      >
                        ✓ {taskTitle}
                      </span>
                    ))}
                    {entry.seedTasks.length > 5 && (
                      <span className="px-2 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-[11px] font-mono text-on-surface-variant">
                        +{entry.seedTasks.length - 5} more
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant/60">
                  <button
                    type="button"
                    onClick={() => onContinue(entry.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded glass-btn-cyan font-label text-label-sm cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Continue</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openBuildComposer(entry)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded glass-btn-emerald font-label text-label-sm cursor-pointer whitespace-nowrap"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Build On Top</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openVersionComposer(entry)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded glass-btn-violet font-label text-label-sm cursor-pointer whitespace-nowrap"
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    <span>Create New Version (v{nextVer.version})</span>
                  </button>
                </div>

                {isBuilding && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const tasks = parseTaskLines(buildTasksInput);
                      onBuildOnTop(
                        entry.id,
                        tasks,
                        buildTitleInput.trim() !== projectTitle ? buildTitleInput.trim() : undefined
                      );
                      setBuildEntryId(null);
                      setBuildTasksInput('');
                    }}
                    className="glass-panel rounded p-3 flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm glass-text-emerald uppercase tracking-wider">
                        Stack Next Tasks Onto &ldquo;{projectTitle}&rdquo;
                      </span>
                      <button
                        type="button"
                        onClick={() => setBuildEntryId(null)}
                        aria-label="Close build on top form"
                        className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={buildTitleInput}
                      onChange={(e) => setBuildTitleInput(e.target.value)}
                      placeholder="Optional updated milestone title..."
                      className="w-full glass-input rounded px-2.5 py-1.5 text-body-sm focus:outline-none"
                    />
                    <textarea
                      rows={2}
                      value={buildTasksInput}
                      onChange={(e) => setBuildTasksInput(e.target.value)}
                      placeholder="Add new follow-up tasks (one per line or comma-separated)..."
                      className="w-full glass-input rounded px-2.5 py-1.5 text-body-sm focus:outline-none resize-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setBuildEntryId(null)}
                        className="px-3 py-1 rounded glass-btn font-label text-label-sm cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 py-1 rounded glass-btn-emerald font-label text-label-sm cursor-pointer"
                      >
                        Add Tasks &amp; Focus
                      </button>
                    </div>
                  </form>
                )}

                {isVersioning && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const tasks = parseTaskLines(versionTasksInput);
                      onCreateNewVersion(entry.id, versionTitleInput, tasks);
                      setVersionEntryId(null);
                    }}
                    className="glass-panel rounded p-3 flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm glass-text-violet uppercase tracking-wider">
                        Launch Fresh Version ({nextVer.title})
                      </span>
                      <button
                        type="button"
                        onClick={() => setVersionEntryId(null)}
                        aria-label="Close new version form"
                        className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={versionTitleInput}
                      onChange={(e) => setVersionTitleInput(e.target.value)}
                      placeholder={`Version title (e.g. ${nextVer.title})`}
                      className="w-full glass-input rounded px-2.5 py-1.5 text-body-sm focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={versionTasksInput}
                      onChange={(e) => setVersionTasksInput(e.target.value)}
                      placeholder="Starter checklist tasks for the new version (one per line or comma-separated)..."
                      className="w-full glass-input rounded px-2.5 py-1.5 text-body-sm focus:outline-none resize-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setVersionEntryId(null)}
                        className="px-3 py-1 rounded glass-btn font-label text-label-sm cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 py-1 rounded glass-btn-violet font-label text-label-sm cursor-pointer"
                      >
                        Create &amp; Focus
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
