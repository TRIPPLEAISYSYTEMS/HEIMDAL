import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronDown,
  Focus,
  GraduationCap,
  Lock,
  Plus,
  Rocket,
  Trash2,
  Pencil,
  Trophy,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { PrimaryFocusCategory, PriorityTask } from '../../types/neuralTrack';
import { getTodayDateInput } from '../../lib/id';
import { computeVentureTaskStats } from '../../lib/ventures';
import { getEffortUrgencyMeta } from '../../lib/effortUrgency';
import { computeClientProjectStats } from '../../lib/clients';
import { isFocusClearedState } from '../../lib/focusTrophyLifecycle';

const TAG_CLASS_MAP: Record<string, string> = {
  'Deep Focus': 'bg-primary-container text-on-primary-container',
  Admin: 'bg-warning-container text-on-warning-container',
  Physical: 'bg-success-container text-on-success-container',
  Academic: 'bg-primary-container text-on-primary-container',
  Venture: 'bg-success-container text-on-success-container',
};

const CATEGORIES: {
  id: PrimaryFocusCategory;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'Venture', label: 'Venture', icon: Rocket },
  { id: 'School', label: 'School', icon: GraduationCap },
  { id: 'Client', label: 'Client', icon: Briefcase },
  { id: 'Task', label: 'Task', icon: CheckSquare },
];

export const FocusLockHeroCard: React.FC = () => {
  const {
    state,
    setActiveRoute,
    setTunnelVisionOpen,
    setWeeklyReviewOpen,
    selectTask,
    togglePriorityTask,
    addPriorityTask,
    updatePriorityTask,
    deletePriorityTask,
    toggleSubtask,
    addSubtask,
    toggleVentureTask,
    addVentureTask,
    toggleAssignment,
    addAssignment,
    toggleAcademicDeliverable,
    toggleClientDeliverable,
    toggleClientTask,
    addClientTask,
    updateSettings,
    lockedProjectProgress,
  } = useWorkspace();

  const [selectingFocus, setSelectingFocus] = useState(false);
  const [focusCategory, setFocusCategory] = useState<PrimaryFocusCategory>(
    state.settings.primaryFocusCategory || 'Task'
  );
  const [focusEntityId, setFocusEntityId] = useState(state.settings.primaryFocusEntityId || '');
  const [customFocusTitle, setCustomFocusTitle] = useState(state.settings.lockedProjectTitle);
  const [scheduleDate, setScheduleDate] = useState(() => getTodayDateInput());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [useTimeWindow, setUseTimeWindow] = useState(true);
  const [inlineChecklistInput, setInlineChecklistInput] = useState('');

  const [showAddTask, setShowAddTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskTag, setNewTaskTag] = useState<PriorityTask['tag']>('Deep Focus');
  const [newTaskDuration, setNewTaskDuration] = useState('45m');

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskTag, setEditTaskTag] = useState<PriorityTask['tag']>('Deep Focus');
  const [editTaskDuration, setEditTaskDuration] = useState('');

  const selectableItems = useMemo(() => {
    if (focusCategory === 'Venture') {
      return state.ventures.map((v) => {
        const urgency = getEffortUrgencyMeta(v.effort);
        return {
          id: v.id,
          title: v.name,
          meta: `${urgency.effort} · ${v.tasks.filter((t) => t.completed).length}/${v.tasks.length} tasks`,
        };
      });
    }
    if (focusCategory === 'School') {
      const units = state.academicUnits.map((u) => ({
        id: u.id,
        title: `${u.code} · ${u.title}`,
        meta: `${u.nextMilestone} (${u.dueLabel})`,
      }));
      const deliverables = state.academicDeliverables
        .filter((d) => !d.completed)
        .map((d) => ({
          id: d.id,
          title: `${d.unitCode} · ${d.title}`,
          meta: `${d.type.toUpperCase()}${d.dueDate ? ` · Due ${d.dueDate}` : ''}`,
        }));
      return [...deliverables, ...units];
    }
    if (focusCategory === 'Client') {
      return state.clientProjects
        .filter((c) => c.stage !== 'Delivered')
        .map((c) => {
          const urgency = getEffortUrgencyMeta(c.effort);
          return {
            id: c.id,
            title: `${c.title} (${c.client})`,
            meta: `${urgency.effort} · ${c.stage}`,
          };
        });
    }
    return state.priorityTasks
      .filter((t) => !t.completed)
      .map((t) => ({
        id: t.id,
        title: t.title,
        meta: `${t.tag} · ${t.duration}`,
      }));
  }, [
    focusCategory,
    state.ventures,
    state.academicUnits,
    state.academicDeliverables,
    state.clientProjects,
    state.priorityTasks,
  ]);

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

  const focusedPriorityTask = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'Task') return null;
    if (state.settings.primaryFocusEntityId) {
      const byEntity = state.priorityTasks.find(
        (t) => t.id === state.settings.primaryFocusEntityId
      );
      if (byEntity) return byEntity;
    }
    return null;
  }, [state.settings.primaryFocusCategory, state.settings.primaryFocusEntityId, state.priorityTasks]);

  const focusedClient = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'Client' || !state.settings.primaryFocusEntityId) {
      return null;
    }
    return state.clientProjects.find((c) => c.id === state.settings.primaryFocusEntityId) ?? null;
  }, [
    state.settings.primaryFocusCategory,
    state.settings.primaryFocusEntityId,
    state.clientProjects,
  ]);

  const relatedUnitDeliverables = useMemo(() => {
    if (!focusedUnit) return [];
    const codePrefix = focusedUnit.code.split(' · ')[0].trim().toLowerCase();
    return state.academicDeliverables.filter((d) => {
      const dCode = d.unitCode.split(' · ')[0].trim().toLowerCase();
      return dCode === codePrefix || d.unitCode.toLowerCase() === focusedUnit.code.toLowerCase();
    });
  }, [focusedUnit, state.academicDeliverables]);

  const focusCleared = isFocusClearedState(state);

  const activePrimaryProgress = useMemo(() => {
    if (focusCleared) return 0;
    if (focusedVenture) {
      return computeVentureTaskStats(focusedVenture).pct;
    }
    if (focusedClient) {
      return computeClientProjectStats(focusedClient).pct;
    }
    if (focusedDeliverable) {
      return focusedDeliverable.completed ? 100 : 0;
    }
    if (focusedUnit) {
      const totalItems = focusedUnit.assignments.length + relatedUnitDeliverables.length;
      if (totalItems > 0) {
        const doneItems =
          focusedUnit.assignments.filter((a) => a.completed).length +
          relatedUnitDeliverables.filter((d) => d.completed).length;
        return Math.round((doneItems / totalItems) * 100);
      }
      return Math.round(focusedUnit.gradePct);
    }
    if (focusedPriorityTask) {
      if (focusedPriorityTask.completed) return 100;
      if (focusedPriorityTask.subtasks.length > 0) {
        const done = focusedPriorityTask.subtasks.filter((s) => s.completed).length;
        return Math.round((done / focusedPriorityTask.subtasks.length) * 100);
      }
    }
    return lockedProjectProgress;
  }, [
    focusCleared,
    focusedVenture,
    focusedClient,
    focusedDeliverable,
    focusedUnit,
    relatedUnitDeliverables,
    focusedPriorityTask,
    lockedProjectProgress,
  ]);

  const openPicker = () => {
    setFocusCategory(state.settings.primaryFocusCategory || 'Task');
    setFocusEntityId(state.settings.primaryFocusEntityId || '');
    setCustomFocusTitle(state.settings.lockedProjectTitle);
    setSelectingFocus((prev) => !prev);
  };

  const handleSavePrimaryFocus = (e: React.FormEvent) => {
    e.preventDefault();
    const matched = selectableItems.find((item) => item.id === focusEntityId);
    const resolvedTitle =
      matched?.title || customFocusTitle.trim() || `Primary ${focusCategory}`;
    const formattedSchedule = useTimeWindow
      ? `${scheduleDate === getTodayDateInput() ? 'Today' : scheduleDate} · ${startTime}–${endTime}`
      : '';

    updateSettings({
      lockedProjectTitle: resolvedTitle,
      lockedProjectDomain: focusCategory,
      primaryFocusCategory: focusCategory,
      primaryFocusEntityId: matched ? matched.id : '',
      primaryFocusTime: formattedSchedule,
    });

    if (focusCategory === 'Task' && matched) {
      selectTask(matched.id);
    }
    setSelectingFocus(false);
  };

  const doneCount = state.priorityTasks.filter((t) => t.completed).length;
  const totalTasks = state.priorityTasks.length;

  const focusedEffortMeta = focusedVenture
    ? getEffortUrgencyMeta(focusedVenture.effort)
    : focusedClient
    ? getEffortUrgencyMeta(focusedClient.effort)
    : null;

  return (
    <section data-tour="focus-hero" aria-label="Primary Focus">
      <article
        className={`glass-tint-cyan rounded-md p-4 sm:p-gutter-lg flex flex-col gap-gutter-md transition-all ${
          state.focusLockActive
            ? 'focus-card-glow'
            : ''
        }`}
      >
        <header className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="flex flex-col gap-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm glass-btn-cyan font-label text-label-sm whitespace-nowrap">
                <Lock className="w-3 h-3" />
                {state.focusLockActive ? 'PRIMARY FOCUS LOCKED' : 'PRIMARY FOCUS'}
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-sm bg-surface-container-highest text-on-surface font-label text-label-sm whitespace-nowrap">
                {state.settings.primaryFocusCategory || state.settings.lockedProjectDomain}
              </span>
              {focusedEffortMeta && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-sm font-mono text-mono-sm whitespace-nowrap ${focusedEffortMeta.urgencyBadgeClass}`}
                >
                  {focusedEffortMeta.effort} · {focusedEffortMeta.urgencyShort}
                </span>
              )}
              {state.settings.primaryFocusTime && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-warning-container/70 text-on-warning-container border border-warning/30 font-mono text-mono-sm whitespace-nowrap">
                  <Calendar className="w-3 h-3" />
                  <span>{state.settings.primaryFocusTime}</span>
                </span>
              )}
              <button
                type="button"
                onClick={openPicker}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-sm glass-btn text-on-surface font-label text-label-sm cursor-pointer whitespace-nowrap"
              >
                <span>Select Focus</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
            <h1 className="font-display text-display-sm text-on-surface text-balance">
              {state.settings.lockedProjectTitle}
            </h1>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 w-full lg:w-auto shrink-0">
            <div className="lg:text-right">
              <span className="block font-label text-label-sm text-on-surface-variant">
                Focus Progress
              </span>
              <span className="font-mono text-mono-lg text-primary tabular-nums">
                {activePrimaryProgress}%
              </span>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWeeklyReviewOpen(true)}
                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded glass-btn-violet font-label text-label-lg cursor-pointer whitespace-nowrap"
              >
                <CalendarRange className="w-4 h-4 shrink-0" />
                <span>Weekly Review</span>
              </button>
              <button
                type="button"
                onClick={() => setTunnelVisionOpen(true)}
                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded glass-btn-primary font-label text-label-lg cursor-pointer whitespace-nowrap"
              >
                <Focus className="w-4 h-4 shrink-0" />
                <span>Tunnel Vision Mode</span>
              </button>
            </div>
          </div>
        </header>

        {/* Interactive Primary Focus Selector (Venture / School / Client / Task + Specific Time) */}
        {selectingFocus && (
          <form
            onSubmit={handleSavePrimaryFocus}
            className="glass-panel rounded-md p-4 flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-primary uppercase tracking-wider">
                Choose Primary Focus &amp; Work Window
              </span>
              <button
                type="button"
                onClick={() => setSelectingFocus(false)}
                aria-label="Close primary focus selector"
                className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Category Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = focusCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setFocusCategory(cat.id);
                      setFocusEntityId('');
                    }}
                    className={`flex items-center justify-center gap-2 px-3 py-2 rounded font-label text-label-sm cursor-pointer whitespace-nowrap ${
                      active
                        ? 'glass-btn-primary'
                        : 'glass-btn text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Pick Specific Item or Enter Custom Focus Title */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">
                  Select {focusCategory} Item
                </span>
                <select
                  value={focusEntityId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setFocusEntityId(id);
                    const picked = selectableItems.find((item) => item.id === id);
                    if (picked) {
                      setCustomFocusTitle(picked.title);
                    }
                  }}
                  className="w-full min-w-0 glass-input rounded px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="">
                    {selectableItems.length > 0
                      ? `-- Choose an active ${focusCategory} or type below --`
                      : `No ${focusCategory.toLowerCase()} items yet — enter title`}
                  </option>
                  {selectableItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title} ({item.meta})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Focus Title</span>
                <input
                  type="text"
                  value={customFocusTitle}
                  onChange={(e) => {
                    setCustomFocusTitle(e.target.value);
                    setFocusEntityId('');
                  }}
                  placeholder={`What ${focusCategory.toLowerCase()} focus are you locking in?`}
                  className="w-full min-w-0 glass-input rounded px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>

            {/* Specific Work Time Slot */}
            <div className="glass-tint-slate rounded p-3 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-body-sm text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useTimeWindow}
                    onChange={(e) => setUseTimeWindow(e.target.checked)}
                    className="w-4 h-4 accent-primary cursor-pointer shrink-0"
                  />
                  <span>Schedule specific time to work on this</span>
                </label>

                {useTimeWindow && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: '09:00–11:00', start: '09:00', end: '11:00' },
                      { label: '14:00–16:00', start: '14:00', end: '16:00' },
                      { label: '19:00–21:00', start: '19:00', end: '21:00' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setStartTime(preset.start);
                          setEndTime(preset.end);
                        }}
                        className="px-2 py-0.5 rounded-sm glass-btn font-mono text-[11px] text-on-surface-variant hover:text-primary cursor-pointer whitespace-nowrap"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {useTimeWindow && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-mono text-on-surface-variant">Date</span>
                    <input
                      type="date"
                      value={scheduleDate}
                      onChange={(e) => setScheduleDate(e.target.value)}
                      className="w-full min-w-0 glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-mono text-on-surface-variant">Start Time</span>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full min-w-0 glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-mono text-on-surface-variant">End Time</span>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full min-w-0 glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectingFocus(false)}
                className="px-3.5 py-1.5 rounded glass-btn text-on-surface-variant font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded glass-btn-primary font-label text-label-lg cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Set Primary Focus</span>
              </button>
            </div>
          </form>
        )}

        {/* Cascading Completion Progress Bar */}
        <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300"
            style={{ width: `${activePrimaryProgress}%` }}
          />
        </div>

        {/* Cleared-to-Trophies Banner when Primary Focus finishes */}
        {focusCleared && (
          <div className="glass-tint-emerald rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-md bg-success-container border border-success/50 flex items-center justify-center text-success shrink-0">
                <Trophy className="w-4 h-4" />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-sm text-on-surface">
                  Project Completed &amp; Moved to Trophies!
                </span>
                <span className="text-body-sm glass-text-emerald">
                  All tasks for your previous focus project were completed. Select a new focus or continue/version completed projects in Trophies.
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openPicker}
                className="px-3 py-1.5 rounded glass-btn-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
              >
                Select Next Focus
              </button>
              <button
                type="button"
                onClick={() => setActiveRoute('history')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded glass-btn-amber font-label text-label-sm cursor-pointer whitespace-nowrap"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>Open Trophies</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Checklist for Promoted Venture / School Work / Client / Promoted Idea */}
        {(focusedVenture ||
          focusedUnit ||
          focusedDeliverable ||
          focusedClient ||
          focusedPriorityTask) && (
          <div className="glass-panel rounded-md p-3.5 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="w-4 h-4 text-warning shrink-0" />
                <span className="font-label text-label-sm text-primary uppercase tracking-wider">
                  {focusedVenture
                    ? `Focused Venture Tasks · ${focusedVenture.name}`
                    : focusedUnit
                    ? `Focused Course Checklist · ${focusedUnit.code}`
                    : focusedDeliverable
                    ? `Focused School Deliverable · ${focusedDeliverable.unitCode}`
                    : focusedClient
                    ? `Focused Client Project · ${focusedClient.title}`
                    : `Focused Action Checklist · ${focusedPriorityTask?.title}`}
                </span>
              </div>
              <span className="font-mono text-[11px] text-warning tabular-nums">
                +1 Trophy Point per crossed task
              </span>
            </div>

            {/* Venture Tasks inside Focus */}
            {focusedVenture && (
              <>
                <div className="flex flex-col gap-1.5">
                  {focusedVenture.tasks.length === 0 ? (
                    <span className="text-body-sm text-on-surface-variant">
                      No tasks added to {focusedVenture.name} yet. Add one below to start earning Trophy Points.
                    </span>
                  ) : (
                    focusedVenture.tasks.map((vt) => (
                      <label
                        key={vt.id}
                        className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded bg-surface-container border border-outline-variant hover:border-primary/40 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={vt.completed}
                            onChange={() => toggleVentureTask(focusedVenture.id, vt.id)}
                            className="w-4 h-4 rounded-sm accent-success cursor-pointer shrink-0"
                          />
                          <span
                            className={`text-body-sm truncate ${
                              vt.completed
                                ? 'line-through text-on-surface-variant'
                                : 'text-on-surface'
                            }`}
                          >
                            {vt.title}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[11px] shrink-0 ${
                            vt.completed ? 'text-success' : 'text-on-surface-variant'
                          }`}
                        >
                          {vt.completed ? '+1 pt ✓' : '+1 pt'}
                        </span>
                      </label>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inlineChecklistInput.trim()) return;
                    addVentureTask(focusedVenture.id, inlineChecklistInput);
                    setInlineChecklistInput('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={inlineChecklistInput}
                    onChange={(e) => setInlineChecklistInput(e.target.value)}
                    placeholder={`+ Add task to ${focusedVenture.name}...`}
                    className="flex-1 min-w-0 glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded glass-btn-emerald font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Add Task
                  </button>
                </form>
              </>
            )}

            {/* School Unit Assignments + Matching Deliverables inside Focus */}
            {focusedUnit && (
              <>
                <div className="flex flex-col gap-1.5">
                  {focusedUnit.assignments.map((asgn) => (
                    <label
                      key={asgn.id}
                      className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded bg-surface-container border border-outline-variant hover:border-primary/40 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={asgn.completed}
                          onChange={() => toggleAssignment(focusedUnit.id, asgn.id)}
                          className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                        />
                        <span
                          className={`text-body-sm truncate ${
                            asgn.completed
                              ? 'line-through text-on-surface-variant'
                              : 'text-on-surface'
                          }`}
                        >
                          {asgn.title}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          asgn.completed ? 'text-success' : 'text-on-surface-variant'
                        }`}
                      >
                        {asgn.completed ? '+1 pt ✓' : '+1 pt'}
                      </span>
                    </label>
                  ))}
                  {relatedUnitDeliverables.map((deliv) => (
                    <label
                      key={deliv.id}
                      className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded bg-surface-container border border-outline-variant hover:border-primary/40 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={deliv.completed}
                          onChange={() => toggleAcademicDeliverable(deliv.id)}
                          className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                        />
                        <span
                          className={`text-body-sm truncate ${
                            deliv.completed
                              ? 'line-through text-on-surface-variant'
                              : 'text-on-surface'
                          }`}
                        >
                          [{deliv.type.toUpperCase()}] {deliv.title}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          deliv.completed ? 'text-success' : 'text-on-surface-variant'
                        }`}
                      >
                        {deliv.completed ? '+1 pt ✓' : '+1 pt'}
                      </span>
                    </label>
                  ))}
                  {focusedUnit.assignments.length === 0 && relatedUnitDeliverables.length === 0 && (
                    <span className="text-body-sm text-on-surface-variant">
                      No coursework items yet for {focusedUnit.code}. Add one below.
                    </span>
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inlineChecklistInput.trim()) return;
                    addAssignment(focusedUnit.id, inlineChecklistInput);
                    setInlineChecklistInput('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={inlineChecklistInput}
                    onChange={(e) => setInlineChecklistInput(e.target.value)}
                    placeholder={`+ Add deliverable to ${focusedUnit.code}...`}
                    className="flex-1 min-w-0 glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded glass-btn-cyan font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Add Task
                  </button>
                </form>
              </>
            )}

            {/* Single Focused Academic Deliverable */}
            {focusedDeliverable && (
              <div className="flex flex-col gap-1.5">
                <label className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded bg-surface-container border border-outline-variant hover:border-primary/40 cursor-pointer">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={focusedDeliverable.completed}
                      onChange={() => toggleAcademicDeliverable(focusedDeliverable.id)}
                      className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                    />
                    <span
                      className={`text-body-sm truncate ${
                        focusedDeliverable.completed
                          ? 'line-through text-on-surface-variant'
                          : 'text-on-surface'
                      }`}
                    >
                      [{focusedDeliverable.type.toUpperCase()}] {focusedDeliverable.title}
                      {focusedDeliverable.dueDate ? ` · Due ${focusedDeliverable.dueDate}` : ''}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      focusedDeliverable.completed ? 'text-success' : 'text-on-surface-variant'
                    }`}
                  >
                    {focusedDeliverable.completed ? '+1 pt ✓' : '+1 pt'}
                  </span>
                </label>
              </div>
            )}

            {/* Focused Client Project Deliverables & Tasks inside Focus */}
            {focusedClient && (
              <>
                {focusedClient.description && (
                  <p className="text-body-sm text-on-surface-variant">
                    {focusedClient.description}
                  </p>
                )}
                <div className="flex flex-col gap-1.5">
                  {(focusedClient.deliverables ?? []).map((deliv) => (
                    <label
                      key={deliv.id}
                      className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded bg-surface-container border border-primary/25 hover:border-primary/50 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={deliv.completed}
                          onChange={() => toggleClientDeliverable(focusedClient.id, deliv.id)}
                          className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                        />
                        <span
                          className={`text-body-sm truncate ${
                            deliv.completed
                              ? 'line-through text-on-surface-variant'
                              : 'text-on-surface'
                          }`}
                        >
                          [Deliverable] {deliv.title}
                          {deliv.dueDate ? ` · Due ${deliv.dueDate}` : ''}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          deliv.completed ? 'text-success' : 'text-on-surface-variant'
                        }`}
                      >
                        {deliv.completed ? '+1 pt ✓' : '+1 pt'}
                      </span>
                    </label>
                  ))}
                  {(focusedClient.tasks ?? []).map((ct) => (
                    <label
                      key={ct.id}
                      className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded bg-surface-container border border-outline-variant hover:border-primary/40 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={ct.completed}
                          onChange={() => toggleClientTask(focusedClient.id, ct.id)}
                          className="w-4 h-4 rounded-sm accent-success cursor-pointer shrink-0"
                        />
                        <span
                          className={`text-body-sm truncate ${
                            ct.completed
                              ? 'line-through text-on-surface-variant'
                              : 'text-on-surface'
                          }`}
                        >
                          {ct.title}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          ct.completed ? 'text-success' : 'text-on-surface-variant'
                        }`}
                      >
                        {ct.completed ? '+1 pt ✓' : '+1 pt'}
                      </span>
                    </label>
                  ))}
                  {(focusedClient.deliverables ?? []).length === 0 &&
                    (focusedClient.tasks ?? []).length === 0 && (
                      <span className="text-body-sm text-on-surface-variant">
                        No deliverables or tasks yet for {focusedClient.title}. Add a task below.
                      </span>
                    )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inlineChecklistInput.trim()) return;
                    addClientTask(focusedClient.id, inlineChecklistInput);
                    setInlineChecklistInput('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={inlineChecklistInput}
                    onChange={(e) => setInlineChecklistInput(e.target.value)}
                    placeholder={`+ Add task to ${focusedClient.title}...`}
                    className="flex-1 min-w-0 glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded glass-btn-violet font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Add Task
                  </button>
                </form>
              </>
            )}

            {/* Focused Priority Task / Promoted Idea Checklist */}
            {focusedPriorityTask && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded bg-surface-container border border-primary/30 hover:border-primary/60 cursor-pointer">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={focusedPriorityTask.completed}
                        onChange={() => togglePriorityTask(focusedPriorityTask.id)}
                        className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                      />
                      <span
                        className={`text-body-sm font-title truncate ${
                          focusedPriorityTask.completed
                            ? 'line-through text-on-surface-variant'
                            : 'text-on-surface'
                        }`}
                      >
                        Complete: {focusedPriorityTask.title}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[11px] shrink-0 ${
                        focusedPriorityTask.completed ? 'text-success' : 'text-on-surface-variant'
                      }`}
                    >
                      {focusedPriorityTask.completed ? '+1 pt ✓' : '+1 pt'}
                    </span>
                  </label>
                  {focusedPriorityTask.subtasks.map((sub) => (
                    <label
                      key={sub.id}
                      className="flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded bg-surface-container border border-outline-variant hover:border-primary/40 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={sub.completed}
                          onChange={() => toggleSubtask(focusedPriorityTask.id, sub.id)}
                          className="w-4 h-4 rounded-sm accent-success cursor-pointer shrink-0"
                        />
                        <span
                          className={`text-body-sm truncate ${
                            sub.completed
                              ? 'line-through text-on-surface-variant'
                              : 'text-on-surface'
                          }`}
                        >
                          {sub.title}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          sub.completed ? 'text-success' : 'text-on-surface-variant'
                        }`}
                      >
                        {sub.completed ? '+1 pt ✓' : '+1 pt'}
                      </span>
                    </label>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inlineChecklistInput.trim()) return;
                    addSubtask(focusedPriorityTask.id, inlineChecklistInput);
                    setInlineChecklistInput('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={inlineChecklistInput}
                    onChange={(e) => setInlineChecklistInput(e.target.value)}
                    placeholder="+ Add checklist step..."
                    className="flex-1 min-w-0 glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded glass-btn-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Add Step
                  </button>
                </form>
              </>
            )}
          </div>
        )}

        {/* Top Non-Negotiable Priority Tasks */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
              Top {totalTasks} Non-Negotiable Priorities
            </span>
            <div className="flex items-center gap-3">
              <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                {doneCount} / {totalTasks} Done
              </span>
              <button
                type="button"
                onClick={() => setShowAddTask((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded glass-btn font-label text-label-sm text-on-surface-variant hover:text-primary cursor-pointer"
              >
                <span>{showAddTask ? 'Simple' : 'Options'}</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTaskTitle.trim()) return;
              addPriorityTask(newTaskTitle.trim(), newTaskTag, newTaskDuration);
              setNewTaskTitle('');
              setNewTaskDuration('45m');
              setShowAddTask(false);
            }}
            className="glass-panel rounded-lg p-2 flex flex-col gap-2"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                aria-label="Quick add priority task"
                placeholder="Quick add today's priority task — press Enter..."
                className="flex-1 min-w-0 min-h-[42px] glass-input rounded-lg px-3 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newTaskTitle.trim()}
                className="min-h-[42px] px-3.5 rounded-lg glass-btn-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 touch-manipulation"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </div>
            {showAddTask && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Task category"
                  value={newTaskTag}
                  onChange={(e) => setNewTaskTag(e.target.value as PriorityTask['tag'])}
                  className="w-full min-w-0 min-h-[38px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="Deep Focus">Deep Focus</option>
                  <option value="Venture">Venture</option>
                  <option value="Academic">Academic</option>
                  <option value="Physical">Physical</option>
                  <option value="Admin">Admin</option>
                </select>
                <input
                  type="text"
                  aria-label="Estimated duration"
                  value={newTaskDuration}
                  onChange={(e) => setNewTaskDuration(e.target.value)}
                  placeholder="Est. (45m)"
                  className="w-full min-w-0 min-h-[38px] glass-input rounded-lg px-2.5 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
            )}
          </form>

          <div className="grid grid-cols-1 gap-2">
            {state.priorityTasks.length === 0 ? (
              <div className="glass-tint-slate rounded p-4 text-center flex flex-col items-center gap-2">
                <span className="text-body-sm text-on-surface-variant">
                  No priority tasks added yet. Add your top focus items for today.
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddTask(true)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded glass-btn-cyan font-label text-label-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add First Priority</span>
                </button>
              </div>
            ) : (
              state.priorityTasks.map((task) => {
                const isSelected = state.selectedTaskId === task.id;
                const isEditing = editingTaskId === task.id;

                if (isEditing) {
                  return (
                    <form
                      key={task.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!editTaskTitle.trim()) return;
                        updatePriorityTask(task.id, {
                          title: editTaskTitle.trim(),
                          tag: editTaskTag,
                          duration: editTaskDuration.trim() || task.duration,
                        });
                        setEditingTaskId(null);
                      }}
                      className="glass-panel rounded p-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-center"
                    >
                      <input
                        type="text"
                        value={editTaskTitle}
                        onChange={(e) => setEditTaskTitle(e.target.value)}
                        className="w-full min-w-0 sm:col-span-2 glass-input rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                      <select
                        value={editTaskTag}
                        onChange={(e) => setEditTaskTag(e.target.value as PriorityTask['tag'])}
                        className="w-full min-w-0 glass-input rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                      >
                        <option value="Deep Focus">Deep Focus</option>
                        <option value="Venture">Venture</option>
                        <option value="Academic">Academic</option>
                        <option value="Physical">Physical</option>
                        <option value="Admin">Admin</option>
                      </select>
                      <input
                        type="text"
                        value={editTaskDuration}
                        onChange={(e) => setEditTaskDuration(e.target.value)}
                        className="w-full min-w-0 glass-input rounded px-2.5 py-1 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                      <div className="sm:col-span-2 flex items-center gap-1.5">
                        <button
                          type="submit"
                          className="flex-1 px-2.5 py-1 rounded glass-btn-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTaskId(null)}
                          className="px-2.5 py-1 rounded glass-btn text-on-surface-variant font-label text-label-sm cursor-pointer whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  );
                }

                const tagStyle =
                  TAG_CLASS_MAP[task.tag] ?? 'bg-surface-container-highest text-on-surface-variant';

                return (
                  <div
                    key={task.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => selectTask(task.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectTask(task.id);
                      }
                    }}
                    className={`group min-h-[48px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 p-3 rounded-lg cursor-pointer transition-all touch-manipulation ${
                      isSelected
                        ? 'glass-tint-cyan'
                        : 'glass-tint-slate hover:border-primary/40'
                    }`}
                  >
                    <label
                      className="flex items-center gap-3 cursor-pointer flex-1 min-w-[180px]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={task.completed}
                        onChange={() => togglePriorityTask(task.id)}
                        className="w-5 h-5 sm:w-4 sm:h-4 rounded-sm bg-surface-container-low border-outline text-primary accent-primary focus:ring-primary cursor-pointer shrink-0"
                      />
                      <span
                        className={`font-body text-body-md truncate ${
                          task.completed
                            ? 'text-on-surface-variant line-through'
                            : 'text-on-surface'
                        }`}
                      >
                        {task.title}
                      </span>
                    </label>
                    <div
                      className="flex items-center gap-2 shrink-0 ml-auto"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span
                        className={`px-2 py-0.5 rounded-sm font-label text-label-sm whitespace-nowrap ${tagStyle}`}
                      >
                        {task.tag}
                      </span>
                      <span
                        className={`font-mono text-mono-sm tabular-nums ${
                          task.completed ? 'text-success' : 'text-on-surface-variant'
                        }`}
                      >
                        {task.completed ? 'Done' : task.duration}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTaskId(task.id);
                          setEditTaskTitle(task.title);
                          setEditTaskTag(task.tag);
                          setEditTaskDuration(task.duration);
                        }}
                        aria-label={`Edit ${task.title}`}
                        className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-primary p-1.5 lg:p-1 rounded transition-opacity cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePriorityTask(task.id)}
                        aria-label={`Delete ${task.title}`}
                        className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-warning p-1.5 lg:p-1 rounded transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
