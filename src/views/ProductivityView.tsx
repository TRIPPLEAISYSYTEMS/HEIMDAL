import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import { useSectionNav } from '../context/SectionNavContext';
import { GoogleSyncView } from './GoogleSyncView';
import { computePriorityScore } from '../lib/heimdalV2Helpers';
import { CalendarEventItem } from '../types/neuralTrack';

export const ProductivityView: React.FC = () => {
  const { state, addPriorityTask, togglePriorityTask, pushToast } = useWorkspace();
  const v2 = useHeimdalV2();
  const { data } = v2;
  const { subTabs, setSubTab: setSectionSubTab } = useSectionNav();

  const subTab = subTabs.productivity;
  const setSubTab = (next: 'calendar' | 'tasks' | 'google') => setSectionSubTab('productivity', next);
  const [calMode, setCalMode] = useState<'week' | 'day' | 'month' | 'agenda'>('week');
  const [anchorDate, setAnchorDate] = useState(() => new Date().toISOString().slice(0, 10));

  // New event form
  const [evTitle, setEvTitle] = useState('');
  const [evStart, setEvStart] = useState(() => `${new Date().toISOString().slice(0, 10)}T09:00`);
  const [evDurationMins, setEvDurationMins] = useState(60);
  const [evRecurrence, setEvRecurrence] = useState<CalendarEventItem['recurrence']>('none');
  const [evModule, setEvModule] = useState('productivity');
  const [conflictWarning, setConflictWarning] = useState('');

  // Quick Task creation
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDuration, setTaskDuration] = useState('45m');
  const [taskTag, setTaskTag] = useState<'Deep Focus' | 'Admin' | 'Physical' | 'Academic' | 'Venture'>('Deep Focus');

  const weekDays = useMemo(() => {
    const base = new Date(`${anchorDate}T00:00:00`);
    const dayOffset = (base.getDay() + 6) % 7; // Monday start
    const start = new Date(base);
    start.setDate(base.getDate() - dayOffset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d.toISOString().slice(0, 10);
    });
  }, [anchorDate]);

  const monthDays = useMemo(() => {
    const base = new Date(`${anchorDate}T00:00:00`);
    const year = base.getFullYear();
    const month = base.getMonth();
    const total = new Date(year, month + 1, 0).getDate();
    return Array.from({ length: total }, (_, i) => {
      const d = new Date(year, month, i + 1);
      return d.toISOString().slice(0, 10);
    });
  }, [anchorDate]);

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    const startDate = new Date(evStart);
    const endDate = new Date(startDate.getTime() + Math.max(15, evDurationMins) * 60_000);
    const { conflicts } = v2.addCalendarEvent({
      title: evTitle.trim(),
      description: '',
      startIso: startDate.toISOString(),
      endIso: endDate.toISOString(),
      category: evModule,
      recurrence: evRecurrence,
      reminderMinutes: 15,
      source: 'heimdal',
    });
    if (conflicts.length > 0) {
      setConflictWarning(
        `Scheduled with overlap against: ${conflicts.map((c) => c.title).join(', ')}`
      );
      pushToast(`Schedule overlap detected with ${conflicts[0].title}`, 'warning');
    } else {
      setConflictWarning('');
      pushToast(`Scheduled "${evTitle.trim()}".`, 'success');
    }
    setEvTitle('');
  };

  const handleDropEventOnDay = (eventId: string, targetDateStr: string) => {
    const ev = data.calendarEvents.find((e) => e.id === eventId);
    if (!ev) return;
    const oldStart = new Date(ev.startIso);
    const oldEnd = new Date(ev.endIso);
    const durationMs = Math.max(15 * 60_000, oldEnd.getTime() - oldStart.getTime());

    const [y, m, d] = targetDateStr.split('-').map(Number);
    const nextStart = new Date(oldStart);
    nextStart.setFullYear(y, m - 1, d);
    const nextEnd = new Date(nextStart.getTime() + durationMs);

    v2.updateCalendarEvent(eventId, {
      startIso: nextStart.toISOString(),
      endIso: nextEnd.toISOString(),
    });
    pushToast(`Moved "${ev.title}" to ${targetDateStr}.`, 'primary');
  };

  const handleGenerateAiProposals = () => {
    const open = state.priorityTasks.filter((t) => !t.completed).slice(0, 3);
    if (open.length === 0) {
      pushToast('No open priority tasks available to propose schedule blocks.', 'primary');
      return;
    }
    const startHour = Number(data.preferences.workingHoursStart.split(':')[0]) || 9;
    open.forEach((task, idx) => {
      const slot = new Date(`${anchorDate}T00:00:00`);
      slot.setHours(startHour + idx * 2, 0, 0, 0);
      const end = new Date(slot.getTime() + 60 * 60_000);
      v2.addScheduleProposal({
        rationale: `Focus Block: ${task.title} — Ranked ${task.tag} priority (${task.duration}) inside working hours (${data.preferences.workingHoursStart}–${data.preferences.workingHoursEnd}).`,
        blocks: [
          {
            id: `prop-blk-${task.id}-${idx}`,
            title: `Focus Block: ${task.title}`,
            description: `Priority task focus window (${task.duration})`,
            startIso: slot.toISOString(),
            endIso: end.toISOString(),
            source: 'ai_proposed',
            reminderMinutes: 10,
            linkedTaskId: task.id,
            category: 'productivity',
          },
        ],
        conflictsDetected: [],
        status: 'pending',
      });
    });
    pushToast(`Generated ${open.length} schedule proposals for your review.`, 'success');
  };

  const pendingProposals = data.scheduleProposals.filter((p) => p.status === 'pending');

  return (
    <main className="flex-1 min-w-0 p-4 lg:p-gutter-xl flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">
            Productivity &amp; Intelligent Calendar
          </h1>
          <p className="text-body-sm text-on-surface-variant">
            Multi-view scheduling with drag-and-drop rescheduling, AI time-blocking proposals, tasks, and Google Sync.
          </p>
        </div>
        <div className="flex lg:hidden flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('calendar')}
            className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              subTab === 'calendar' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Calendar ({data.calendarEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tasks')}
            className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              subTab === 'tasks' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Priority Tasks ({state.priorityTasks.filter((t) => !t.completed).length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('google')}
            className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              subTab === 'google' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Google Sync &amp; Alarms
          </button>
        </div>
      </header>

      {subTab === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Event Creator & AI Schedule Proposer */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <form onSubmit={handleAddEvent} className="glass-panel rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary" />
                <h2 className="font-title text-title-sm text-on-surface">Schedule Time Block</h2>
              </div>

              {conflictWarning && (
                <div className="glass-tint-amber rounded-lg p-2.5 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
                  <span>{conflictWarning}</span>
                </div>
              )}

              <input
                type="text"
                required
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="Event or deep-work block title..."
                className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
              />
              <input
                type="datetime-local"
                value={evStart}
                onChange={(e) => setEvStart(e.target.value)}
                className="glass-input rounded-lg px-3 py-2 font-mono text-xs text-on-surface"
              />
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-on-surface-variant">Duration (mins)</span>
                  <input
                    type="number"
                    min={15}
                    step={15}
                    value={evDurationMins}
                    onChange={(e) => setEvDurationMins(Number(e.target.value))}
                    className="glass-input rounded-lg px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-on-surface-variant">Recurrence</span>
                  <select
                    value={evRecurrence}
                    onChange={(e) => setEvRecurrence(e.target.value as CalendarEventItem['recurrence'])}
                    className="glass-input rounded-lg px-2.5 py-1.5 text-xs"
                  >
                    <option value="none">One-time</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </label>
              </div>
              <select
                value={evModule}
                onChange={(e) => setEvModule(e.target.value)}
                className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface"
              >
                <option value="productivity">Productivity / Deep Work</option>
                <option value="clients">Client Meeting</option>
                <option value="ventures">Venture Sprint</option>
                <option value="learning">Academic Study Block</option>
                <option value="wellness">Training / Wellness</option>
              </select>
              <button
                type="submit"
                className="py-2 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add to Calendar</span>
              </button>
            </form>

            {/* AI Schedule Proposer */}
            <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <h2 className="font-title text-title-sm text-on-surface">
                    AI Schedule Proposer
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateAiProposals}
                  className="px-2.5 py-1 rounded-lg glass-btn-cyan text-primary text-xs font-label cursor-pointer"
                >
                  Propose Blocks
                </button>
              </div>

              {pendingProposals.length === 0 ? (
                <p className="text-xs text-on-surface-variant">
                  Click Propose Blocks to suggest conflict-free time slots from your open tasks; approve or dismiss individually.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {pendingProposals.map((p) => {
                    const firstBlock = p.blocks[0];
                    return (
                      <div key={p.id} className="glass-tint-slate rounded-lg p-2.5 flex flex-col gap-1.5 text-xs">
                        <span className="font-title text-on-surface">
                          {firstBlock?.title || 'AI Schedule Block'}
                        </span>
                        {firstBlock?.startIso && (
                          <span className="font-mono text-[11px] text-primary">
                            {firstBlock.startIso.slice(0, 16).replace('T', ' ')}
                          </span>
                        )}
                        <p className="text-on-surface-variant">{p.rationale}</p>
                        <div className="flex gap-1.5 justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => v2.dismissScheduleProposal(p.id)}
                          className="px-2 py-1 rounded glass-btn text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Dismiss</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => v2.approveScheduleProposal(p.id)}
                          className="px-2 py-1 rounded glass-btn-emerald text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Approve</span>
                        </button>
                      </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Right: Multi-View Calendar Canvas (Day / Week / Month / Agenda) */}
          <section className="lg:col-span-8 glass-panel rounded-xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
              <div className="flex items-center gap-1.5">
                {(['day', 'week', 'month', 'agenda'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCalMode(m)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-label capitalize cursor-pointer ${
                      calMode === m ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <input
                type="date"
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
                className="glass-input rounded-lg px-2.5 py-1 font-mono text-xs text-on-surface"
              />
            </div>

            {calMode === 'week' && (
              <div className="grid grid-cols-1 sm:grid-cols-7 gap-2">
                {weekDays.map((dayStr) => {
                  const dayEvents = data.calendarEvents.filter((ev) => ev.startIso.slice(0, 10) === dayStr);
                  return (
                    <div
                      key={dayStr}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        const evId = e.dataTransfer.getData('text/plain');
                        if (evId) handleDropEventOnDay(evId, dayStr);
                      }}
                      className={`rounded-lg p-2 min-h-[180px] border flex flex-col gap-1.5 ${
                        dayStr === anchorDate
                          ? 'glass-tint-cyan border-primary/40'
                          : 'bg-surface-container-low border-outline-variant'
                      }`}
                    >
                      <span className="font-mono text-[11px] font-semibold text-on-surface">
                        {new Date(`${dayStr}T12:00:00`).toLocaleDateString('en-US', {
                          weekday: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      {dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData('text/plain', ev.id)}
                          className="glass-panel rounded p-1.5 text-[11px] cursor-grab flex items-start justify-between gap-1"
                        >
                          <div className="min-w-0">
                            <span className="block font-medium text-on-surface truncate">
                              {ev.title}
                            </span>
                            <span className="font-mono text-[10px] text-primary">
                              {ev.startIso.slice(11, 16)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => v2.deleteCalendarEvent(ev.id)}
                            className="text-on-surface-variant hover:text-danger cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}

            {calMode === 'day' && (
              <div className="flex flex-col gap-2">
                <span className="font-mono text-xs text-primary">{anchorDate}</span>
                {data.calendarEvents
                  .filter((ev) => ev.startIso.slice(0, 10) === anchorDate)
                  .sort((a, b) => a.startIso.localeCompare(b.startIso))
                  .map((ev) => (
                    <div key={ev.id} className="glass-tint-slate rounded-lg p-3 flex items-center justify-between">
                      <div>
                        <p className="font-title text-title-sm text-on-surface">{ev.title}</p>
                        <p className="font-mono text-xs text-on-surface-variant">
                          {ev.startIso.slice(11, 16)} – {ev.endIso.slice(11, 16)} · {ev.category || ev.source} · {ev.recurrence || 'none'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => v2.deleteCalendarEvent(ev.id)}
                        className="p-1.5 rounded glass-btn text-danger cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            )}

            {calMode === 'month' && (
              <div className="grid grid-cols-7 gap-1.5 text-xs">
                {monthDays.map((dayStr) => {
                  const count = data.calendarEvents.filter((ev) => ev.startIso.slice(0, 10) === dayStr).length;
                  return (
                    <button
                      key={dayStr}
                      type="button"
                      onClick={() => {
                        setAnchorDate(dayStr);
                        setCalMode('day');
                      }}
                      className={`p-2 rounded border text-left cursor-pointer ${
                        dayStr === anchorDate
                          ? 'glass-tint-cyan border-primary'
                          : 'bg-surface-container-low border-outline-variant'
                      }`}
                    >
                      <span className="font-mono font-semibold">{Number(dayStr.slice(8))}</span>
                      {count > 0 && (
                        <span className="block text-[10px] font-mono text-primary mt-1">
                          {count} ev
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {calMode === 'agenda' && (
              <div className="flex flex-col gap-2 max-h-[420px] overflow-y-auto">
                {data.calendarEvents.length === 0 ? (
                  <p className="text-body-sm text-on-surface-variant py-8 text-center">
                    No local calendar events scheduled yet. Drag events across Week columns after creating them!
                  </p>
                ) : (
                  [...data.calendarEvents]
                    .sort((a, b) => a.startIso.localeCompare(b.startIso))
                    .map((ev) => (
                      <div key={ev.id} className="glass-tint-slate rounded-lg p-3 flex items-center justify-between">
                        <div>
                          <p className="font-title text-title-sm text-on-surface">{ev.title}</p>
                          <p className="font-mono text-xs text-on-surface-variant flex items-center gap-1.5">
                            <Clock className="w-3 h-3" />
                            <span>
                              {ev.startIso.slice(0, 16).replace('T', ' ')} ({ev.category || ev.source})
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => v2.deleteCalendarEvent(ev.id)}
                          className="p-1.5 rounded glass-btn text-danger cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!taskTitle.trim()) return;
              addPriorityTask(taskTitle.trim(), taskTag, taskDuration);
              setTaskTitle('');
              pushToast('Added task to priority queue.', 'success');
            }}
            className="lg:col-span-4 glass-panel rounded-xl p-4 flex flex-col gap-3 h-fit"
          >
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">New Priority Task</h2>
            </div>
            <input
              type="text"
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Actionable task title..."
              className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={taskTag}
                onChange={(e) =>
                  setTaskTag(e.target.value as 'Deep Focus' | 'Admin' | 'Physical' | 'Academic' | 'Venture')
                }
                className="glass-input rounded-lg px-2.5 py-2 text-xs"
              >
                <option value="Deep Focus">Deep Focus</option>
                <option value="Venture">Venture</option>
                <option value="Academic">Academic</option>
                <option value="Physical">Physical</option>
                <option value="Admin">Admin</option>
              </select>
              <input
                type="text"
                value={taskDuration}
                onChange={(e) => setTaskDuration(e.target.value)}
                placeholder="Duration (45m)"
                className="glass-input rounded-lg px-2.5 py-2 font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              className="py-2 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer"
            >
              Add Task
            </button>
          </form>

          <section className="lg:col-span-8 glass-panel rounded-xl p-4 flex flex-col gap-2.5">
            <h2 className="font-title text-title-sm text-on-surface">All Workspace Tasks</h2>
            {state.priorityTasks.map((t) => {
              const score = computePriorityScore(
                data.taskPriorityMeta[t.id],
                t.completed,
                data.preferences.priorityWeights
              );
              return (
                <div key={t.id} className="glass-tint-slate rounded-lg p-3 flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={t.completed}
                      onChange={() => togglePriorityTask(t.id)}
                      className="accent-primary"
                    />
                    <div className="min-w-0">
                      <span className={`block text-body-sm truncate ${t.completed ? 'line-through text-on-surface-variant' : 'text-on-surface font-medium'}`}>
                        {t.title}
                      </span>
                      <span className="font-mono text-[11px] text-on-surface-variant">
                        {t.tag} · {t.duration} · Score {score.score} ({score.tier})
                      </span>
                    </div>
                  </label>
                </div>
              );
            })}
          </section>
        </div>
      )}

      {subTab === 'google' && <GoogleSyncView />}
    </main>
  );
};
