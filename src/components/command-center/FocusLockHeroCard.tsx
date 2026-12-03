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
  X,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { PrimaryFocusCategory, PriorityTask } from '../../types/neuralTrack';
import { getTodayDateInput } from '../../lib/id';
import { computeVentureTaskStats } from '../../lib/ventures';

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
    setTunnelVisionOpen,
    setWeeklyReviewOpen,
    selectTask,
    togglePriorityTask,
    addPriorityTask,
    updatePriorityTask,
    deletePriorityTask,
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
      return state.ventures.map((v) => ({
        id: v.id,
        title: v.name,
        meta: v.estimatedTimeline || v.shortDescription || `${v.tasks.length} tasks`,
      }));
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
        .map((c) => ({
          id: c.id,
          title: `${c.title} (${c.client})`,
          meta: `${c.stage} · ${c.effortHours}h`,
        }));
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

  const activePrimaryProgress = useMemo(() => {
    const cat = state.settings.primaryFocusCategory;
    const entityId = state.settings.primaryFocusEntityId;
    if (cat === 'Venture' && entityId) {
      const venture = state.ventures.find((v) => v.id === entityId);
      if (venture) return computeVentureTaskStats(venture).pct;
    }
    if (cat === 'Client' && entityId) {
      const project = state.clientProjects.find((c) => c.id === entityId);
      if (project && typeof project.progress === 'number') return project.progress;
    }
    if (cat === 'School' && entityId) {
      const unit = state.academicUnits.find((u) => u.id === entityId);
      if (unit) {
        if (unit.assignments.length > 0) {
          const done = unit.assignments.filter((a) => a.completed).length;
          return Math.round((done / unit.assignments.length) * 100);
        }
        return Math.round(unit.gradePct);
      }
    }
    return lockedProjectProgress;
  }, [state, lockedProjectProgress]);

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

  return (
    <section aria-label="Primary Focus">
      <article
        className={`bg-surface-container rounded-md p-4 sm:p-gutter-lg flex flex-col gap-gutter-md border transition-all ${
          state.focusLockActive
            ? 'border-primary/40 focus-card-glow'
            : 'border-outline-variant'
        }`}
      >
        <header className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="flex flex-col gap-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container border border-primary/30 font-label text-label-sm whitespace-nowrap">
                <Lock className="w-3 h-3" />
                {state.focusLockActive ? 'PRIMARY FOCUS LOCKED' : 'PRIMARY FOCUS'}
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-sm bg-surface-container-highest text-on-surface font-label text-label-sm whitespace-nowrap">
                {state.settings.primaryFocusCategory || state.settings.lockedProjectDomain}
              </span>
              {state.settings.primaryFocusTime && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-warning-container/70 text-on-warning-container border border-warning/30 font-mono text-mono-sm whitespace-nowrap">
                  <Calendar className="w-3 h-3" />
                  <span>{state.settings.primaryFocusTime}</span>
                </span>
              )}
              <button
                type="button"
                onClick={openPicker}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/40 font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap"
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
                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-lg hover:border-primary/50 hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
              >
                <CalendarRange className="w-4 h-4 text-primary shrink-0" />
                <span>Weekly Review</span>
              </button>
              <button
                type="button"
                onClick={() => setTunnelVisionOpen(true)}
                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container focus-visible:outline-2 focus-visible:outline-primary transition-colors cursor-pointer whitespace-nowrap"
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
            className="bg-surface-container-low border border-primary/45 rounded-md p-4 flex flex-col gap-3.5"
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
                    className={`flex items-center justify-center gap-2 px-3 py-2 rounded border font-label text-label-sm cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-primary/40'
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
                  className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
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
                  className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>

            {/* Specific Work Time Slot */}
            <div className="bg-surface-container border border-outline-variant rounded p-3 flex flex-col gap-2.5">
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
                        className="px-2 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant hover:border-primary/50 font-mono text-[11px] text-on-surface-variant hover:text-primary cursor-pointer whitespace-nowrap"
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
                      className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-mono text-on-surface-variant">Start Time</span>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-mono text-on-surface-variant">End Time</span>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectingFocus(false)}
                className="px-3.5 py-1.5 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-primary text-on-primary font-label text-label-lg cursor-pointer"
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task</span>
              </button>
            </div>
          </div>

          {showAddTask && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTaskTitle.trim()) return;
                addPriorityTask(newTaskTitle, newTaskTag, newTaskDuration);
                setNewTaskTitle('');
                setNewTaskDuration('45m');
                setShowAddTask(false);
              }}
              className="bg-surface-container-low border border-primary/40 rounded p-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2"
            >
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="New priority task..."
                className="w-full min-w-0 sm:col-span-2 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
              />
              <select
                value={newTaskTag}
                onChange={(e) => setNewTaskTag(e.target.value as PriorityTask['tag'])}
                className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="Deep Focus">Deep Focus</option>
                <option value="Venture">Venture</option>
                <option value="Academic">Academic</option>
                <option value="Physical">Physical</option>
                <option value="Admin">Admin</option>
              </select>
              <input
                type="text"
                value={newTaskDuration}
                onChange={(e) => setNewTaskDuration(e.target.value)}
                placeholder="Slot / Est. (45m)"
                className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
              />
              <div className="sm:col-span-2 flex items-center gap-1.5">
                <button
                  type="submit"
                  className="flex-1 px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddTask(false)}
                  className="px-2.5 py-1.5 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-2">
            {state.priorityTasks.length === 0 ? (
              <div className="bg-surface-container-low border border-dashed border-outline-variant rounded p-4 text-center flex flex-col items-center gap-2">
                <span className="text-body-sm text-on-surface-variant">
                  No priority tasks added yet. Add your top focus items for today.
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddTask(true)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded bg-primary-container text-on-primary-container font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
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
                      className="bg-surface-container-high border border-primary/50 rounded p-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-center"
                    >
                      <input
                        type="text"
                        value={editTaskTitle}
                        onChange={(e) => setEditTaskTitle(e.target.value)}
                        className="w-full min-w-0 sm:col-span-2 bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                      <select
                        value={editTaskTag}
                        onChange={(e) => setEditTaskTag(e.target.value as PriorityTask['tag'])}
                        className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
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
                        className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                      <div className="sm:col-span-2 flex items-center gap-1.5">
                        <button
                          type="submit"
                          className="flex-1 px-2.5 py-1 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTaskId(null)}
                          className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer whitespace-nowrap"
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
                    className={`group flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 p-3 rounded border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-surface-container-high border-primary/40'
                        : 'bg-surface-container-low border-outline-variant hover:bg-surface-container-high hover:border-primary/30'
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
