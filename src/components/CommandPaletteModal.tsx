import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Command,
  CornerDownLeft,
  Plus,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import {
  buildPaletteItems,
  filterPaletteItems,
  PaletteCommandItem,
} from '../lib/commandPalette';
import { HabitKind, PriorityTask, WorkHistoryEntry } from '../types/neuralTrack';

type CaptureTarget =
  | 'priority'
  | 'habit'
  | 'school-cat'
  | 'school-report'
  | 'school-assignment'
  | 'study'
  | 'client-scope'
  | 'venture-release'
  | 'wellness-trigger'
  | 'waitlist'
  | 'history'
  | 'alarm';

const CAPTURE_TARGET_META: {
  id: CaptureTarget;
  label: string;
  route:
    | 'command-center'
    | 'school'
    | 'clients'
    | 'ventures'
    | 'wellness'
    | 'waitlist'
    | 'history'
    | 'calendar-tasks';
  placeholder: string;
}[] = [
  {
    id: 'priority',
    label: 'Focus Priority',
    route: 'command-center',
    placeholder: 'Ship API authentication hardening...',
  },
  {
    id: 'waitlist',
    label: 'Waitlist Idea / Project',
    route: 'waitlist',
    placeholder: 'Park raw idea or project without breaking focus...',
  },
  {
    id: 'school-cat',
    label: 'CAT Due',
    route: 'school',
    placeholder: 'e.g. CS-450 CAT 2...',
  },
  {
    id: 'school-report',
    label: 'Report Due',
    route: 'school',
    placeholder: 'e.g. Distributed Systems Lab Report...',
  },
  {
    id: 'school-assignment',
    label: 'Assignment Due',
    route: 'school',
    placeholder: 'e.g. Problem Set 4...',
  },
  {
    id: 'study',
    label: 'Study Block',
    route: 'school',
    placeholder: 'Review Distributed Systems chapter 4...',
  },
  {
    id: 'client-scope',
    label: 'Client Scope',
    route: 'clients',
    placeholder: 'Client requested extra webhook endpoint...',
  },
  {
    id: 'venture-release',
    label: 'Venture Release',
    route: 'ventures',
    placeholder: 'v1.4 Billing telemetry upgrade...',
  },
  {
    id: 'habit',
    label: 'Habit',
    route: 'wellness',
    placeholder: 'e.g. Deep Reading 30m or No Late Sugar...',
  },
  {
    id: 'wellness-trigger',
    label: 'Habit Trigger',
    route: 'wellness',
    placeholder: 'Redirected late-night urge...',
  },
  {
    id: 'history',
    label: 'Achievement',
    route: 'history',
    placeholder: 'Closed Phase 2 client sprint cleanly...',
  },
  {
    id: 'alarm',
    label: '15m Alarm',
    route: 'calendar-tasks',
    placeholder: 'Join client sync / check deployment...',
  },
];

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
    addPriorityTask,
    addHabit,
    addAcademicDeliverable,
    addStudyBlock,
    addScopeCreep,
    logRelease,
    addHabitTrigger,
    addWaitlistIdea,
    logMilestone,
  } = useWorkspace();
  const { tasks, events, alarms, addPlatformAlarm } = useGoogleWorkspace();

  const [mode, setMode] = useState<'search' | 'capture'>('search');
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  // Quick Capture fields
  const [captureTarget, setCaptureTarget] = useState<CaptureTarget>('priority');
  const [captureTitle, setCaptureTitle] = useState('');
  const [captureTag, setCaptureTag] = useState<PriorityTask['tag']>('Deep Focus');
  const [captureHabitKind, setCaptureHabitKind] = useState<HabitKind>('build');
  const [captureMeta, setCaptureMeta] = useState('');
  const [jumpAfterCapture, setJumpAfterCapture] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const captureInputRef = useRef<HTMLInputElement>(null);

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
    const id = window.requestAnimationFrame(() => {
      if (mode === 'search') {
        searchInputRef.current?.focus();
      } else {
        captureInputRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [commandPaletteOpen, mode]);

  const allItems = useMemo(
    () => buildPaletteItems(state, { tasks, events, alarms }),
    [state, tasks, events, alarms]
  );

  const filteredItems = useMemo(
    () => filterPaletteItems(allItems, query),
    [allItems, query]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const executeItem = (item: PaletteCommandItem) => {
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

  const handleCaptureSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = captureTitle.trim();
    if (!title) return;

    const meta = captureMeta.trim();
    const targetMeta = CAPTURE_TARGET_META.find((t) => t.id === captureTarget);

    switch (captureTarget) {
      case 'priority':
        addPriorityTask(title, captureTag, meta || '45m');
        break;
      case 'habit':
        addHabit({
          name: title,
          kind: captureHabitKind,
          targetLabel: meta || undefined,
        });
        break;
      case 'school-cat':
        addAcademicDeliverable({
          type: 'cat',
          title,
          unitCode: state.academicUnits[0]?.code.split(' · ')[0] || 'General',
          dueDate: meta || 'Upcoming',
          notes: '',
          completed: false,
        });
        break;
      case 'school-report':
        addAcademicDeliverable({
          type: 'report',
          title,
          unitCode: state.academicUnits[0]?.code.split(' · ')[0] || 'General',
          dueDate: meta || 'Upcoming',
          notes: '',
          completed: false,
        });
        break;
      case 'school-assignment':
        addAcademicDeliverable({
          type: 'assignment',
          title,
          unitCode: state.academicUnits[0]?.code.split(' · ')[0] || 'General',
          dueDate: meta || 'Upcoming',
          notes: '',
          completed: false,
        });
        break;
      case 'study':
        addStudyBlock(title, Math.max(5, Number(meta) || 25));
        break;
      case 'client-scope':
        addScopeCreep(
          title,
          meta || state.clientProjects[0]?.client || 'General Client',
          3
        );
        break;
      case 'venture-release':
        logRelease(
          title,
          state.ventures[0]?.name || 'General Venture',
          meta || '+1 milestone'
        );
        break;
      case 'wellness-trigger':
        addHabitTrigger(title, meta || 'Redirected cleanly', 'Captured');
        break;
      case 'waitlist':
        addWaitlistIdea(
          title,
          meta || 'Ventures',
          'High Impact',
          'Low Effort',
          'quick-win'
        );
        break;
      case 'history':
        logMilestone(
          title,
          (meta as WorkHistoryEntry['domain']) || 'Focus',
          'Milestone Verified',
          'Logged via Global Quick Capture.',
          'epic'
        );
        break;
      case 'alarm': {
        const mins = Math.max(1, Number(meta) || 15);
        const triggerIso = new Date(Date.now() + mins * 60 * 1000).toISOString();
        addPlatformAlarm(title, triggerIso, false);
        break;
      }
    }

    if (jumpAfterCapture && targetMeta) {
      setActiveRoute(targetMeta.route);
    }

    setCaptureTitle('');
    setCaptureMeta('');
    setCommandPaletteOpen(false);
  };

  if (!commandPaletteOpen) return null;

  const activeTargetMeta =
    CAPTURE_TARGET_META.find((t) => t.id === captureTarget) ?? CAPTURE_TARGET_META[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/82 flex items-start justify-center pt-[10dvh] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette and Quick Capture"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        className="w-full max-w-2xl bg-[#0B1533] border border-primary/50 rounded-md shadow-[0_0_48px_rgba(0,229,255,0.18)] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Mode Tabs + Shortcut Badge */}
        <div className="bg-surface-container-low border-b border-outline-variant px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded bg-surface-container border border-outline-variant overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-sm font-label text-label-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                mode === 'search'
                  ? 'bg-primary-container text-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Command className="w-3.5 h-3.5 shrink-0" />
              <span>Jump &amp; Search</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('capture')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-sm font-label text-label-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                mode === 'capture'
                  ? 'bg-primary-container text-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span>Quick Capture</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline font-mono text-[11px] text-on-surface-variant">
              Ctrl/Cmd + K · Esc to close
            </span>
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(false)}
              aria-label="Close command palette"
              className="w-7 h-7 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {mode === 'search' ? (
          <>
            <div className="relative border-b border-outline-variant">
              <Search className="w-4 h-4 text-primary absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIndex((prev) =>
                      filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIndex((prev) =>
                      filteredItems.length === 0
                        ? 0
                        : (prev - 1 + filteredItems.length) % filteredItems.length
                    );
                  } else if (e.key === 'Enter' && filteredItems[activeIndex]) {
                    e.preventDefault();
                    executeItem(filteredItems[activeIndex]);
                  }
                }}
                placeholder="Search views, tasks, courses, clients, ideas, or Google events..."
                aria-label="Search workspace"
                className="w-full bg-transparent pl-11 pr-28 py-3.5 text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none"
              />
              {query.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setCaptureTitle(query.trim());
                    setMode('capture');
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary-container text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Capture</span>
                </button>
              )}
            </div>

            <div className="max-h-[55dvh] overflow-y-auto p-2 flex flex-col gap-1">
              {filteredItems.length === 0 ? (
                <div className="p-6 text-center flex flex-col items-center gap-3">
                  <span className="text-body-sm text-on-surface-variant">
                    No matching domain items found for &ldquo;{query}&rdquo;.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCaptureTitle(query.trim());
                      setMode('capture');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Capture &ldquo;{query.trim()}&rdquo; to a Module</span>
                  </button>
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
                      className={`w-full text-left px-3 py-2.5 rounded border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-primary-container/60 border-primary/50 text-on-surface'
                          : 'bg-transparent border-transparent hover:bg-surface-container-low text-on-surface'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-sm text-on-surface truncate">
                          {item.title}
                        </p>
                        <p className="text-body-sm text-on-surface-variant truncate">
                          {item.subtitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-sm bg-surface-container-high border border-outline-variant font-mono text-[11px] text-primary">
                          {item.badge}
                        </span>
                        {isActive && <CornerDownLeft className="w-3.5 h-3.5 text-primary" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <form onSubmit={handleCaptureSubmit} className="p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-on-surface-variant uppercase">
                Route To Module
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CAPTURE_TARGET_META.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => setCaptureTarget(target.id)}
                    className={`px-2.5 py-1.5 rounded-sm border font-label text-label-sm cursor-pointer transition-colors ${
                      captureTarget === target.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {target.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <input
                ref={captureInputRef}
                type="text"
                required
                value={captureTitle}
                onChange={(e) => setCaptureTitle(e.target.value)}
                placeholder={activeTargetMeta.placeholder}
                aria-label="Quick capture title"
                className="w-full bg-surface-container-low border border-primary/40 rounded px-3.5 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {captureTarget === 'priority' && (
                  <select
                    value={captureTag}
                    onChange={(e) => setCaptureTag(e.target.value as PriorityTask['tag'])}
                    className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  >
                    <option value="Deep Focus">Deep Focus</option>
                    <option value="Venture">Venture</option>
                    <option value="Academic">Academic</option>
                    <option value="Physical">Physical</option>
                    <option value="Admin">Admin</option>
                  </select>
                )}

                {captureTarget === 'habit' && (
                  <select
                    value={captureHabitKind}
                    onChange={(e) => setCaptureHabitKind(e.target.value as HabitKind)}
                    className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  >
                    <option value="build">Build Habit</option>
                    <option value="quit">Break / Abstain Habit</option>
                  </select>
                )}

                <input
                  type="text"
                  value={captureMeta}
                  onChange={(e) => setCaptureMeta(e.target.value)}
                  placeholder={
                    captureTarget === 'priority'
                      ? 'Duration (e.g. 45m)'
                      : captureTarget === 'habit'
                      ? 'Daily cue / target (optional)'
                      : captureTarget === 'school-cat' ||
                        captureTarget === 'school-report' ||
                        captureTarget === 'school-assignment'
                      ? 'Due date (e.g. Fri Dec 12 or 2026-12-12)'
                      : captureTarget === 'study'
                      ? 'Minutes (e.g. 25)'
                      : captureTarget === 'client-scope'
                      ? 'Client name (optional)'
                      : captureTarget === 'venture-release'
                      ? 'Metric impact (e.g. +12 seats)'
                      : captureTarget === 'waitlist'
                      ? 'Domain (e.g. Ventures, Clients, School)'
                      : captureTarget === 'alarm'
                      ? 'Delay minutes (default 15)'
                      : 'Notes or domain (optional)'
                  }
                  className={`${
                    captureTarget === 'priority' || captureTarget === 'habit'
                      ? ''
                      : 'sm:col-span-2'
                  } w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant">
              <label className="inline-flex items-center gap-2 text-body-sm text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={jumpAfterCapture}
                  onChange={(e) => setJumpAfterCapture(e.target.checked)}
                  className="w-4 h-4 accent-primary cursor-pointer shrink-0"
                />
                <span>Open target view after capture</span>
              </label>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Route &amp; Save</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
