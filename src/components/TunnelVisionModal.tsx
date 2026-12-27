import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  CheckCircle2,
  Focus,
  History,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { rankPriorityTasks } from '../lib/focusPrioritization';
import { DEFAULT_AGENT_SETTINGS } from '../lib/agentProviders';
import { authorizedAgentFetch } from '../lib/ai/aiApiClient';
import { useFocusTrap } from '../hooks/useFocusTrap';

export const TunnelVisionModal: React.FC = () => {
  const {
    state,
    setTunnelVisionOpen,
    togglePriorityTask,
    toggleSubtask,
    toggleVentureTask,
    toggleAssignment,
    toggleAcademicDeliverable,
    toggleClientDeliverable,
    toggleClientTask,
    deferTaskToWaitlist,
    pushToast,
  } = useWorkspace();
  const { data, addFocusSession, addNote } = useHeimdalV2();

  const [mode, setMode] = useState<'pomodoro' | 'deep_work' | 'custom'>('pomodoro');
  const [plannedMinutes, setPlannedMinutes] = useState(25);
  const [phase, setPhase] = useState<'work' | 'break'>('work');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [startedAtIso, setStartedAtIso] = useState<string>('');
  const [interruptions, setInterruptions] = useState(0);
  const [distractionInput, setDistractionInput] = useState('');
  const [distractionNotes, setDistractionNotes] = useState<string[]>([]);
  const [sessionNotes, setSessionNotes] = useState('');
  const [aiSummary, setAiSummary] = useState('');
  const [summarizing, setSummarizing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(dialogRef, state.tunnelVisionOpen);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && state.tunnelVisionOpen) {
        setTunnelVisionOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.tunnelVisionOpen, setTunnelVisionOpen]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          pushToast(
            phase === 'work' ? 'Focus timer complete — transition to break or save session.' : 'Break complete.',
            'success'
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, phase, pushToast]);

  const rankedTasks = useMemo(
    () => rankPriorityTasks(state.priorityTasks, state.selectedTaskId),
    [state.priorityTasks, state.selectedTaskId]
  );

  const focusedVenture = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'Venture' || !state.settings.primaryFocusEntityId) return null;
    return state.ventures.find((v) => v.id === state.settings.primaryFocusEntityId) ?? null;
  }, [state.settings, state.ventures]);

  const focusedUnit = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'School' || !state.settings.primaryFocusEntityId) return null;
    return state.academicUnits.find((u) => u.id === state.settings.primaryFocusEntityId) ?? null;
  }, [state.settings, state.academicUnits]);

  const focusedDeliverable = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'School' || !state.settings.primaryFocusEntityId) return null;
    return state.academicDeliverables.find((d) => d.id === state.settings.primaryFocusEntityId) ?? null;
  }, [state.settings, state.academicDeliverables]);

  const focusedClient = useMemo(() => {
    if (state.settings.primaryFocusCategory !== 'Client' || !state.settings.primaryFocusEntityId) return null;
    return state.clientProjects.find((c) => c.id === state.settings.primaryFocusEntityId) ?? null;
  }, [state.settings, state.clientProjects]);

  if (!state.tunnelVisionOpen) return null;

  const selectedEntry =
    rankedTasks.find((r) => r.task.id === state.selectedTaskId && !r.task.completed) ??
    rankedTasks.find((r) => !r.task.completed);
  const activeTask = selectedEntry?.task;

  const objectiveTitle =
    focusedVenture?.name ??
    (focusedUnit ? `${focusedUnit.code} · ${focusedUnit.title}` : null) ??
    focusedDeliverable?.title ??
    focusedClient?.title ??
    activeTask?.title ??
    state.settings.lockedProjectTitle;

  const selectPreset = (m: 'pomodoro' | 'deep_work' | 'custom', mins: number) => {
    setRunning(false);
    setPhase('work');
    setMode(m);
    setPlannedMinutes(mins);
    setSecondsLeft(mins * 60);
  };

  const handleToggleRun = () => {
    if (!running && !startedAtIso) {
      setStartedAtIso(new Date().toISOString());
    }
    setRunning((r) => !r);
  };

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

  const logDistraction = () => {
    setInterruptions((n) => n + 1);
    if (distractionInput.trim()) {
      setDistractionNotes((p) => [...p, distractionInput.trim()]);
      setDistractionInput('');
    }
  };

  const handleGenerateSummary = async () => {
    setSummarizing(true);
    const ag = state.settings.agent ?? DEFAULT_AGENT_SETTINGS;
    try {
      const res = await authorizedAgentFetch(
        '/api/agent/chat',
        {
          method: 'POST',
          body: JSON.stringify({
            provider: ag.provider,
            model: ag.model,
            routingMode: ag.routingMode ?? 'auto_free',
            taskProfile: 'fast',
            agentId: 'executive',
            agentConfig: { ...ag, reasoningDepth: 'fast' },
            workspaceContext: { objective: objectiveTitle },
            messages: [
              {
                id: 'sum',
                role: 'user',
                text: `Summarize this focus session in 3 concise bullet points and suggest 1 immediate next step.\nObjective: ${objectiveTitle}\nInterruptions: ${interruptions}\nSession notes: ${sessionNotes || '(none)'}`,
              },
            ],
          }),
        },
        ag.apiBaseUrl
      );
      if (res.ok) {
        const json = (await res.json()) as { replyText?: string };
        if (json.replyText) {
          setAiSummary(json.replyText);
          setSummarizing(false);
          return;
        }
      }
    } catch {
      // Structured fallback below if server/AI secret is offline
    }
    const elapsedMins = Math.max(1, Math.round((plannedMinutes * 60 - secondsLeft) / 60));
    setAiSummary(
      `Focus Summary (${elapsedMins}m on "${objectiveTitle}"):\n• Interruptions logged: ${interruptions}\n• Captured notes: ${
        sessionNotes.trim() || 'No scratchpad notes entered.'
      }`
    );
    setSummarizing(false);
  };

  const handleSaveAndFinish = (status: 'completed' | 'abandoned') => {
    const elapsedMins = Math.max(1, Math.round((plannedMinutes * 60 - secondsLeft) / 60));
    addFocusSession({
      taskId: activeTask?.id,
      objective: objectiveTitle,
      mode,
      plannedMinutes,
      actualMinutes: elapsedMins,
      interruptions,
      distractionNotes,
      notes: sessionNotes,
      aiSummary: aiSummary || undefined,
      status,
      startedAt: startedAtIso || new Date(Date.now() - elapsedMins * 60_000).toISOString(),
      endedAt: new Date().toISOString(),
    });
    if (sessionNotes.trim()) {
      addNote({
        title: `Focus Log · ${objectiveTitle}`,
        content: `${sessionNotes}\n\n${aiSummary ? `### Summary\n${aiSummary}` : ''}`,
        category: 'Reference',
        tags: ['focus-session'],
        pinned: false,
      });
    }
    setRunning(false);
    setStartedAtIso('');
    setInterruptions(0);
    setDistractionNotes([]);
    setSessionNotes('');
    setAiSummary('');
    pushToast(
      status === 'completed'
        ? `Saved ${elapsedMins}m focus session.`
        : `Recorded abandoned focus session (${elapsedMins}m).`,
      status === 'completed' ? 'success' : 'primary'
    );
    setTunnelVisionOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tunnel-modal-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto glass-modal rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded glass-tint-cyan text-primary font-label text-xs">
              <Focus className="w-3.5 h-3.5" />
              ADVANCED FOCUS MODE
            </span>
            <span className="px-2 py-0.5 rounded glass-tint-slate font-mono text-xs text-on-surface">
              {state.settings.primaryFocusCategory}: {state.settings.lockedProjectTitle}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowHistory((h) => !h)}
              className="px-2.5 py-1 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              <span>History ({data.focusSessions.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTunnelVisionOpen(false)}
              aria-label="Exit Focus Mode"
              className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Active Target Title */}
        <div>
          <span className="font-label text-xs uppercase text-on-surface-variant">
            Active Deep-Work Objective
          </span>
          <h2 id="tunnel-modal-title" className="font-headline text-headline-lg text-on-surface mt-0.5">
            {objectiveTitle}
          </h2>
        </div>

        {/* Timer & Phase Controls */}
        <div className="glass-tint-cyan rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => selectPreset('pomodoro', 25)}
                className={`px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                  mode === 'pomodoro' && phase === 'work' ? 'glass-btn-primary text-on-primary' : 'glass-btn'
                }`}
              >
                Pomodoro 25m
              </button>
              <button
                type="button"
                onClick={() => selectPreset('deep_work', 50)}
                className={`px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                  mode === 'deep_work' && phase === 'work' ? 'glass-btn-primary text-on-primary' : 'glass-btn'
                }`}
              >
                Deep 50m
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunning(false);
                  setPhase('break');
                  setSecondsLeft(5 * 60);
                }}
                className={`px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                  phase === 'break' ? 'glass-btn-emerald' : 'glass-btn'
                }`}
              >
                Break 5m
              </button>
              <label className="inline-flex items-center gap-1 text-xs font-mono">
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={plannedMinutes}
                  onChange={(e) => selectPreset('custom', Math.max(5, Number(e.target.value) || 25))}
                  className="w-14 glass-input rounded px-1.5 py-0.5 text-center"
                />
                <span>m</span>
              </label>
            </div>
            <div className="font-mono text-4xl sm:text-5xl font-bold text-on-surface tabular-nums">
              {minsDisplay}:{secsDisplay}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleRun}
              className="px-4 py-2.5 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{running ? 'Pause' : 'Start Timer'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setSecondsLeft(plannedMinutes * 60);
              }}
              aria-label="Reset timer"
              className="p-2.5 rounded-lg glass-btn cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleSaveAndFinish('completed')}
              className="px-3 py-2.5 rounded-lg glass-btn-emerald font-label text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Save Complete</span>
            </button>
            <button
              type="button"
              onClick={() => handleSaveAndFinish('abandoned')}
              className="px-3 py-2.5 rounded-lg glass-btn-amber font-label text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Abandon</span>
            </button>
          </div>
        </div>

        {/* Preserved Active Checklists — hide completed tasks immediately when ticked off */}
        {(() => {
          if (focusedVenture) {
            const openTasks = focusedVenture.tasks.filter((vt) => !vt.completed);
            if (focusedVenture.tasks.length === 0) return null;
            return (
              <div className="glass-panel rounded-lg p-3 flex flex-col gap-1.5">
                <span className="font-label text-xs uppercase text-primary">Venture Tasks</span>
                {openTasks.length === 0 ? (
                  <p className="text-body-sm text-success inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>All venture tasks completed and cleared from Focus Mode.</span>
                  </p>
                ) : (
                  openTasks.map((vt) => (
                    <label key={vt.id} className="flex items-center gap-2 text-body-sm cursor-pointer">
                      <input type="checkbox" checked={false} onChange={() => toggleVentureTask(focusedVenture.id, vt.id)} className="accent-success" />
                      <span>{vt.title}</span>
                    </label>
                  ))
                )}
              </div>
            );
          }

          if (focusedUnit) {
            const openAssignments = focusedUnit.assignments.filter((a) => !a.completed);
            if (focusedUnit.assignments.length === 0) return null;
            return (
              <div className="glass-panel rounded-lg p-3 flex flex-col gap-1.5">
                <span className="font-label text-xs uppercase text-primary">Course Assignments</span>
                {openAssignments.length === 0 ? (
                  <p className="text-body-sm text-success inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>All course assignments completed and cleared from Focus Mode.</span>
                  </p>
                ) : (
                  openAssignments.map((a) => (
                    <label key={a.id} className="flex items-center gap-2 text-body-sm cursor-pointer">
                      <input type="checkbox" checked={false} onChange={() => toggleAssignment(focusedUnit.id, a.id)} className="accent-primary" />
                      <span>{a.title}</span>
                    </label>
                  ))
                )}
              </div>
            );
          }

          if (focusedDeliverable) {
            return (
              <div className="glass-panel rounded-lg p-3">
                {focusedDeliverable.completed ? (
                  <p className="text-body-sm text-success inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Deliverable completed and cleared from Focus Mode.</span>
                  </p>
                ) : (
                  <label className="flex items-center gap-2 text-body-sm cursor-pointer">
                    <input type="checkbox" checked={false} onChange={() => toggleAcademicDeliverable(focusedDeliverable.id)} className="accent-primary" />
                    <span>
                      [{focusedDeliverable.type.toUpperCase()}] {focusedDeliverable.title}
                    </span>
                  </label>
                )}
              </div>
            );
          }

          if (focusedClient) {
            const allDeliverables = focusedClient.deliverables ?? [];
            const allTasks = focusedClient.tasks ?? [];
            if (allDeliverables.length === 0 && allTasks.length === 0) return null;
            const openDeliverables = allDeliverables.filter((d) => !d.completed);
            const openTasks = allTasks.filter((t) => !t.completed);
            return (
              <div className="glass-panel rounded-lg p-3 flex flex-col gap-1.5">
                <span className="font-label text-xs uppercase text-primary">Client Checklist</span>
                {openDeliverables.length === 0 && openTasks.length === 0 ? (
                  <p className="text-body-sm text-success inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>All client deliverables and tasks completed.</span>
                  </p>
                ) : (
                  <>
                    {openDeliverables.map((d) => (
                      <label key={d.id} className="flex items-center gap-2 text-body-sm cursor-pointer">
                        <input type="checkbox" checked={false} onChange={() => toggleClientDeliverable(focusedClient.id, d.id)} className="accent-primary" />
                        <span>{d.title}</span>
                      </label>
                    ))}
                    {openTasks.map((t) => (
                      <label key={t.id} className="flex items-center gap-2 text-body-sm cursor-pointer">
                        <input type="checkbox" checked={false} onChange={() => toggleClientTask(focusedClient.id, t.id)} className="accent-success" />
                        <span>{t.title}</span>
                      </label>
                    ))}
                  </>
                )}
              </div>
            );
          }

          if (activeTask && activeTask.subtasks.length > 0) {
            const openSubtasks = activeTask.subtasks.filter((s) => !s.completed);
            return (
              <div className="glass-panel rounded-lg p-3 flex flex-col gap-1.5">
                <span className="font-label text-xs uppercase text-on-surface-variant">Task Subtasks</span>
                {openSubtasks.length === 0 ? (
                  <p className="text-body-sm text-success inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>All subtasks completed.</span>
                  </p>
                ) : (
                  openSubtasks.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 text-body-sm cursor-pointer">
                      <input type="checkbox" checked={false} onChange={() => toggleSubtask(activeTask.id, s.id)} className="accent-primary" />
                      <span>{s.title}</span>
                    </label>
                  ))
                )}
              </div>
            );
          }

          if (!activeTask && rankedTasks.length > 0) {
            return (
              <div className="glass-panel rounded-lg p-3">
                <p className="text-body-sm text-success inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>All focus tasks completed and cleared from Focus Mode.</span>
                </p>
              </div>
            );
          }

          return null;
        })()}

        {/* Session Notes & Distraction Logger */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="glass-panel rounded-xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-xs uppercase text-on-surface-variant">
                Live Session Notes
              </span>
              <button
                type="button"
                disabled={summarizing}
                onClick={handleGenerateSummary}
                className="px-2 py-1 rounded glass-btn-cyan text-primary text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>{summarizing ? 'Summarizing...' : 'AI Summary'}</span>
              </button>
            </div>
            <textarea
              rows={4}
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder="Jot down implementation breakthroughs, blockers, or decisions..."
              className="glass-input rounded-lg px-2.5 py-2 text-xs text-on-surface resize-y"
            />
            {aiSummary && (
              <div className="glass-tint-emerald rounded-lg p-2.5 text-xs whitespace-pre-wrap">
                {aiSummary}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-xs uppercase text-on-surface-variant flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-warning" />
                <span>Interruptions ({interruptions})</span>
              </span>
              {activeTask && !activeTask.completed && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => deferTaskToWaitlist(activeTask.id)}
                    className="px-2 py-0.5 rounded glass-btn text-[11px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Archive className="w-3 h-3" />
                    <span>Park</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      togglePriorityTask(activeTask.id);
                      pushToast(`Completed "${activeTask.title}"`, 'success');
                    }}
                    className="px-2 py-0.5 rounded glass-btn-emerald text-[11px] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={distractionInput}
                onChange={(e) => setDistractionInput(e.target.value)}
                placeholder="Distraction note (e.g. client ping)..."
                className="flex-1 glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
              />
              <button
                type="button"
                onClick={logDistraction}
                className="px-3 py-1.5 rounded-lg glass-btn-amber text-xs font-label cursor-pointer"
              >
                +1 Log
              </button>
            </div>
            {distractionNotes.length > 0 && (
              <ul className="text-xs text-on-surface-variant list-disc pl-4">
                {distractionNotes.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Saved Focus History Drawer */}
        {showHistory && (
          <div className="glass-panel rounded-xl p-3 flex flex-col gap-2">
            <span className="font-label text-xs uppercase text-on-surface-variant">
              Saved Focus Sessions ({data.focusSessions.length})
            </span>
            {data.focusSessions.length === 0 ? (
              <p className="text-xs text-on-surface-variant">No saved focus sessions yet.</p>
            ) : (
              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                {data.focusSessions.slice(0, 12).map((s) => (
                  <div key={s.id} className="glass-tint-slate rounded px-3 py-2 flex items-center justify-between text-xs">
                    <div className="min-w-0">
                      <span className="font-medium text-on-surface truncate block">{s.objective}</span>
                      <span className="font-mono text-[10px] text-on-surface-variant">
                        {s.mode} · {s.actualMinutes}m · {s.interruptions} interruptions · {s.status}
                      </span>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
