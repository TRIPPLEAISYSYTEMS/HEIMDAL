import React, { useMemo, useState } from 'react';
import { GitBranch, Layers, Pencil, Play, Search, Trash2, X } from 'lucide-react';
import { WorkHistoryEntry } from '../../types/neuralTrack';
import { domainAccent } from '../../lib/achievements';

interface WorkLedgerSectionProps {
  workHistory: WorkHistoryEntry[];
  onUpdateEntry: (entryId: string, partial: Partial<WorkHistoryEntry>) => void;
  onDeleteEntry: (entryId: string) => void;
  onContinueEntry?: (entryId: string) => void;
  onBuildOnTopEntry?: (entryId: string, newTasks: string[]) => void;
  onCreateNewVersionEntry?: (entryId: string) => void;
}

export const WorkLedgerSection: React.FC<WorkLedgerSectionProps> = ({
  workHistory,
  onUpdateEntry,
  onDeleteEntry,
  onContinueEntry,
  onBuildOnTopEntry,
  onCreateNewVersionEntry,
}) => {
  const [domainFilter, setDomainFilter] = useState<'All' | WorkHistoryEntry['domain']>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editEntryForm, setEditEntryForm] = useState<Partial<WorkHistoryEntry>>({});
  const [stackingEntryId, setStackingEntryId] = useState<string | null>(null);
  const [stackTasksText, setStackTasksText] = useState('');

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workHistory.filter((item) => {
      const matchesDomain = domainFilter === 'All' || item.domain === domainFilter;
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.impact.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q);
      return matchesDomain && matchesSearch;
    });
  }, [workHistory, domainFilter, searchQuery]);

  return (
    <article className="xl:col-span-2 glass-panel rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">
            Chronological Work Ledger
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Real-time stream of shipped code, client deliveries, exam prep, and PRs
          </p>
        </div>

        <div className="relative w-full sm:w-56">
          <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter history..."
            aria-label="Filter work history"
            className="w-full glass-input rounded pl-8 pr-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none"
          />
        </div>
      </header>

      <div className="flex items-center gap-1 p-1 glass-input rounded-md w-full sm:w-fit overflow-x-auto no-scrollbar">
        {(['All', 'Clients', 'Ventures', 'School', 'Wellness', 'Focus'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setDomainFilter(tab)}
            className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              domainFilter === tab
                ? 'glass-btn-cyan'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {filteredHistory.length === 0 ? (
        <div className="glass-tint-slate border-dashed rounded p-6 text-center flex flex-col items-center gap-2">
          <span className="font-title text-title-sm text-on-surface">
            No matching wins in this filter
          </span>
          <span className="text-body-sm text-on-surface-variant">
            Try clearing the search filter or log a new achievement above.
          </span>
        </div>
      ) : (
        <div className="relative pl-5 flex flex-col gap-3">
          <div
            className="absolute left-[7px] top-2 bottom-2 w-px bg-gradient-to-b from-primary/60 via-success/40 to-outline-variant"
            aria-hidden="true"
          />
          {filteredHistory.map((entry) => {
            const accent = domainAccent(entry.domain);
            const tierGlass =
              entry.tier === 'legendary'
                ? 'glass-tint-amber'
                : entry.tier === 'epic'
                ? 'glass-tint-cyan'
                : 'glass-tint-slate';
            const isEditing = editingEntryId === entry.id;

            return (
              <div key={entry.id} className="relative">
                <span
                  className={`absolute -left-5 top-4 w-3.5 h-3.5 rounded-full border-2 border-surface ${accent.dot}`}
                  aria-hidden="true"
                />
                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const title = (editEntryForm.title ?? entry.title).trim();
                      if (!title) return;
                      onUpdateEntry(entry.id, {
                        ...editEntryForm,
                        title,
                        impact: (editEntryForm.impact ?? entry.impact).trim() || entry.impact,
                        date: (editEntryForm.date ?? entry.date).trim() || entry.date,
                        detail: (editEntryForm.detail ?? entry.detail).trim(),
                      });
                      setEditingEntryId(null);
                    }}
                    className="glass-panel rounded p-3.5 flex flex-col gap-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={editEntryForm.title ?? ''}
                        onChange={(e) =>
                          setEditEntryForm((f) => ({ ...f, title: e.target.value }))
                        }
                        placeholder="Title"
                        className="w-full min-w-0 sm:col-span-2 glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:outline-none"
                      />
                      <select
                        value={editEntryForm.domain ?? entry.domain}
                        onChange={(e) =>
                          setEditEntryForm((f) => ({
                            ...f,
                            domain: e.target.value as WorkHistoryEntry['domain'],
                          }))
                        }
                        className="w-full min-w-0 glass-input rounded px-2 py-1.5 text-body-sm text-on-surface focus:outline-none"
                      >
                        <option value="Ventures">Ventures</option>
                        <option value="Clients">Clients</option>
                        <option value="School">School</option>
                        <option value="Wellness">Wellness</option>
                        <option value="Focus">Focus</option>
                      </select>
                      <select
                        value={editEntryForm.tier ?? entry.tier}
                        onChange={(e) =>
                          setEditEntryForm((f) => ({
                            ...f,
                            tier: e.target.value as WorkHistoryEntry['tier'],
                          }))
                        }
                        className="w-full min-w-0 glass-input rounded px-2 py-1.5 text-body-sm text-on-surface focus:outline-none"
                      >
                        <option value="legendary">Legendary</option>
                        <option value="epic">Epic</option>
                        <option value="rare">Rare</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={editEntryForm.impact ?? ''}
                        onChange={(e) =>
                          setEditEntryForm((f) => ({ ...f, impact: e.target.value }))
                        }
                        placeholder="Impact"
                        className="w-full min-w-0 glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:outline-none"
                      />
                      <input
                        type="text"
                        value={editEntryForm.date ?? ''}
                        onChange={(e) =>
                          setEditEntryForm((f) => ({ ...f, date: e.target.value }))
                        }
                        placeholder="Date"
                        className="w-full min-w-0 glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="submit"
                          className="flex-1 py-1.5 rounded glass-btn-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingEntryId(null)}
                          className="px-3 py-1.5 rounded glass-btn font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={editEntryForm.detail ?? ''}
                      onChange={(e) =>
                        setEditEntryForm((f) => ({ ...f, detail: e.target.value }))
                      }
                      placeholder="Detail"
                      className="w-full min-w-0 glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:outline-none"
                    />
                  </form>
                ) : (
                  <div
                    className={`group rounded p-3.5 flex flex-col gap-2.5 transition-colors ${tierGlass}`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span className={accent.text}>{entry.domain}</span>
                          <span className="text-outline" aria-hidden="true">·</span>
                          <span className="text-on-surface-variant uppercase">{entry.tier}</span>
                          <span className="text-outline" aria-hidden="true">·</span>
                          <span className="text-on-surface-variant tabular-nums">{entry.date}</span>
                        </div>
                        <h3 className="font-title text-title-sm text-on-surface">{entry.title}</h3>
                        <p className="text-body-sm text-on-surface-variant">{entry.detail}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 sm:text-right">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-sm font-mono text-mono-sm tabular-nums ${
                            entry.tier === 'legendary'
                              ? 'bg-warning-container text-on-warning-container'
                              : entry.tier === 'epic'
                              ? 'bg-primary-container text-on-primary-container'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {entry.impact}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEntryId(entry.id);
                            setEditEntryForm({
                              title: entry.title,
                              domain: entry.domain,
                              tier: entry.tier,
                              impact: entry.impact,
                              detail: entry.detail,
                              date: entry.date,
                            });
                          }}
                          aria-label={`Edit ${entry.title}`}
                          className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 text-on-surface-variant hover:text-primary transition-opacity cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(entry.id)}
                          aria-label={`Delete ${entry.title}`}
                          className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 text-on-surface-variant hover:text-warning transition-opacity cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {(onContinueEntry || onBuildOnTopEntry || onCreateNewVersionEntry) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-outline-variant/50">
                        {onContinueEntry && (
                          <button
                            type="button"
                            onClick={() => onContinueEntry(entry.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded glass-btn-cyan font-label text-[11px] cursor-pointer whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            <span>Continue</span>
                          </button>
                        )}
                        {onBuildOnTopEntry && (
                          <button
                            type="button"
                            onClick={() => {
                              setStackingEntryId((prevId) => (prevId === entry.id ? null : entry.id));
                              setStackTasksText('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded glass-btn-emerald font-label text-[11px] cursor-pointer whitespace-nowrap"
                          >
                            <Layers className="w-3 h-3" />
                            <span>Build On Top</span>
                          </button>
                        )}
                        {onCreateNewVersionEntry && (
                          <button
                            type="button"
                            onClick={() => onCreateNewVersionEntry(entry.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded glass-btn-violet font-label text-[11px] cursor-pointer whitespace-nowrap"
                          >
                            <GitBranch className="w-3 h-3" />
                            <span>New Version</span>
                          </button>
                        )}
                      </div>
                    )}

                    {stackingEntryId === entry.id && onBuildOnTopEntry && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const tasks = stackTasksText
                            .split(/\r?\n|,/)
                            .map((t) => t.trim())
                            .filter(Boolean);
                          onBuildOnTopEntry(entry.id, tasks);
                          setStackingEntryId(null);
                          setStackTasksText('');
                        }}
                        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1"
                      >
                        <input
                          type="text"
                          value={stackTasksText}
                          onChange={(e) => setStackTasksText(e.target.value)}
                          placeholder="New follow-up tasks (comma-separated)..."
                          className="flex-1 min-w-0 glass-input rounded px-2.5 py-1.5 text-body-sm focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="submit"
                            className="px-3 py-1.5 rounded glass-btn-emerald font-label text-label-sm cursor-pointer whitespace-nowrap"
                          >
                            Stack &amp; Focus
                          </button>
                          <button
                            type="button"
                            onClick={() => setStackingEntryId(null)}
                            aria-label="Cancel build on top"
                            className="p-1.5 rounded glass-btn cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
};
