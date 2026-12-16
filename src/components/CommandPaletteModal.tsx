import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Command,
  CornerDownLeft,
  History,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import {
  buildPaletteItems,
  filterPaletteItems,
  PaletteCommandItem,
} from '../lib/commandPalette';
import { extractNaturalLanguageFilter } from '../lib/heimdalV2Helpers';
import { useFocusTrap } from '../hooks/useFocusTrap';

function highlightMatch(text: string, query: string) {
  const tokens = query.trim().split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return text;
  const regex = new RegExp(`(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, i) =>
    regex.test(part) ? (
      <mark key={i} className="bg-primary/25 text-primary rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export const CommandPaletteModal: React.FC = () => {
  const {
    state,
    commandPaletteOpen,
    setCommandPaletteOpen,
    setActiveRoute,
    selectTask,
    setWeeklyReviewOpen,
    setTunnelVisionOpen,
    setSettingsOpen,
    toggleFocusLock,
  } = useWorkspace();
  const { tasks, events, alarms } = useGoogleWorkspace();
  const { data, setQuickCaptureOpen, recordRecentSearch, clearRecentSearches } = useHeimdalV2();

  const [query, setQuery] = useState('');
  const [moduleFilter, setModuleFilter] = useState<'all' | 'route' | 'task' | 'entity' | 'action'>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(dialogRef, commandPaletteOpen, { initialFocus: false });

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      } else if (e.key === 'Escape' && commandPaletteOpen) {
        e.preventDefault();
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    setActiveIndex(0);
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [commandPaletteOpen]);

  const parsedQuery = useMemo(() => extractNaturalLanguageFilter(query), [query]);

  const allItems = useMemo(
    () => buildPaletteItems(state, { tasks, events, alarms }, data),
    [state, tasks, events, alarms, data]
  );

  const filteredItems = useMemo(() => {
    const intentKeywordMap: Record<typeof parsedQuery.intent, string> = {
      all: query,
      overdue_tasks: 'overdue pending',
      neglected_clients: 'crm prospect',
      proposals: `proposal ${parsedQuery.subject}`.trim(),
      notes: parsedQuery.subject || 'note',
    };
    const searchTarget =
      parsedQuery.intent !== 'all' ? intentKeywordMap[parsedQuery.intent] : query;
    let res = filterPaletteItems(allItems, searchTarget);
    if (moduleFilter !== 'all') {
      res = res.filter((i) => i.kind === moduleFilter);
    }
    return res;
  }, [allItems, query, parsedQuery, moduleFilter]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, moduleFilter]);

  const executeItem = (item: PaletteCommandItem) => {
    if (query.trim()) {
      recordRecentSearch(query.trim());
    }
    if (item.actionId === 'open-weekly-review') {
      setCommandPaletteOpen(false);
      setWeeklyReviewOpen(true);
      return;
    }
    if (item.actionId === 'open-tunnel-vision') {
      setCommandPaletteOpen(false);
      setTunnelVisionOpen(true);
      return;
    }
    if (item.actionId === 'open-settings') {
      setCommandPaletteOpen(false);
      setSettingsOpen(true);
      return;
    }
    if (item.actionId === 'open-quick-capture') {
      setCommandPaletteOpen(false);
      setQuickCaptureOpen(true);
      return;
    }
    if (item.actionId === 'toggle-focus-lock') {
      toggleFocusLock();
      setCommandPaletteOpen(false);
      return;
    }
    if (item.taskId) {
      selectTask(item.taskId);
    }
    if (item.route) {
      setActiveRoute(item.route);
    }
    setCommandPaletteOpen(false);
    setQuery('');
  };

  if (!commandPaletteOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/60 backdrop-blur-sm flex items-start justify-center pt-[9dvh] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global Search and Command Palette"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-2xl glass-modal rounded-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="glass-chrome border-b border-outline-variant px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Command className="w-4 h-4 text-primary" />
            <span className="font-label text-label-sm text-on-surface uppercase tracking-wider">
              Global Search &amp; Commands
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCommandPaletteOpen(false);
                setQuickCaptureOpen(true);
              }}
              className="px-2.5 py-1 rounded glass-btn-cyan text-primary text-xs font-label inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Universal Capture</span>
            </button>
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(false)}
              aria-label="Close search"
              className="w-7 h-7 rounded-lg glass-btn text-on-surface-variant inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="relative border-b border-outline-variant">
          <Search className="w-4 h-4 text-primary absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((p) => (filteredItems.length === 0 ? 0 : (p + 1) % filteredItems.length));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((p) =>
                  filteredItems.length === 0 ? 0 : (p - 1 + filteredItems.length) % filteredItems.length
                );
              } else if (e.key === 'Enter' && filteredItems[activeIndex]) {
                e.preventDefault();
                executeItem(filteredItems[activeIndex]);
              }
            }}
            placeholder='Search tasks, CRM contacts, finance KES, notes, or try "overdue tasks" / "crm deals"...'
            className="w-full bg-transparent pl-11 pr-4 py-3.5 text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none"
          />
        </div>

        {/* Type Filters & Natural Language Hint */}
        <div className="px-4 py-2 border-b border-outline-variant flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'route', label: 'Modules' },
                { id: 'task', label: 'Tasks' },
                { id: 'entity', label: 'Records' },
                { id: 'action', label: 'Commands' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setModuleFilter(f.id)}
                className={`px-2 py-0.5 rounded font-label cursor-pointer ${
                  moduleFilter === f.id ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {parsedQuery.intent !== 'all' && (
            <span className="font-mono text-[11px] text-primary inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              Intent → {parsedQuery.intent.replace(/_/g, ' ')}
            </span>
          )}
        </div>

        {/* Recent Searches */}
        {!query.trim() && data.recentSearches.length > 0 && (
          <div className="px-4 py-2 border-b border-outline-variant flex flex-wrap items-center gap-1.5 text-xs">
            <History className="w-3.5 h-3.5 text-on-surface-variant" />
            {data.recentSearches.slice(0, 5).map((rs) => (
              <button
                key={rs}
                type="button"
                onClick={() => setQuery(rs)}
                className="px-2 py-0.5 rounded glass-btn text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                {rs}
              </button>
            ))}
            <button
              type="button"
              onClick={clearRecentSearches}
              className="ml-auto text-[11px] text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}

        <div className="max-h-[52dvh] overflow-y-auto p-2 flex flex-col gap-1">
          {filteredItems.length === 0 ? (
            <div className="p-6 text-center text-body-sm text-on-surface-variant">
              No matching records found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeItem(item)}
                  className={`w-full text-left px-3 py-2 rounded-lg border flex items-center justify-between gap-3 cursor-pointer ${
                    isActive
                      ? 'bg-primary-container/60 border-primary/50 text-on-surface'
                      : 'border-transparent hover:bg-surface-container-low text-on-surface'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-title text-title-sm text-on-surface truncate">
                      {highlightMatch(item.title, query)}
                    </p>
                    <p className="text-xs text-on-surface-variant truncate">
                      {highlightMatch(item.subtitle, query)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant font-mono text-[11px] text-primary">
                      {item.badge}
                    </span>
                    {isActive && <CornerDownLeft className="w-3.5 h-3.5 text-primary" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
