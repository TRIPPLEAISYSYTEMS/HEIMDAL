import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Calendar,
  Clock,
  Layers,
  Printer,
  RefreshCw,
  Sparkles,
  Sun,
  Sunset,
  X,
} from 'lucide-react';
import { FocusLockHeroCard } from '../components/command-center/FocusLockHeroCard';
import { DomainSnapshotGrid } from '../components/command-center/DomainSnapshotGrid';
import { AnalyticsWaitlistRow } from '../components/command-center/AnalyticsWaitlistRow';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import {
  buildProactiveRecommendations,
  generateDailyBriefingSnapshot,
} from '../lib/briefingEngine';
import { computePriorityScore, formatTimezoneDateKey } from '../lib/heimdalV2Helpers';
import { PriorityTier } from '../types/neuralTrack';
import { MarkdownRenderer } from '../components/ui/MarkdownRenderer';

const TIER_STYLES: Record<PriorityTier, string> = {
  critical: 'glass-tint-amber border-danger/50 text-danger',
  high: 'glass-tint-amber border-warning/40 text-warning',
  medium: 'glass-tint-cyan border-primary/40 text-primary',
  low: 'glass-tint-slate border-outline-variant text-on-surface-variant',
};

export const CommandCenterView: React.FC = () => {
  const { state, setActiveRoute, addPriorityTask, togglePriorityTask, pushToast } = useWorkspace();
  const {
    data,
    saveBriefing,
    setTaskPriorityMeta,
    setRecommendationState,
    createConversation,
    appendMessageToConversation,
    updateCustomWidget,
  } = useHeimdalV2();

  const pinnedWidgets = useMemo(
    () => data.customWidgets.filter((w) => w.pinned),
    [data.customWidgets]
  );
  const pinnedModules = useMemo(
    () => data.customModules.filter((m) => m.pinnedToCommandCenter),
    [data.customModules]
  );

  const [selectedBriefingId, setSelectedBriefingId] = useState<string>('');
  const [briefingPeriod, setBriefingPeriod] = useState<'morning' | 'evening'>(() =>
    new Date().getHours() < 16 ? 'morning' : 'evening'
  );

  // Idempotent daily auto-generation when enabled
  useEffect(() => {
    if (!data.preferences.autoBriefingsEnabled) return;
    const todayKey = formatTimezoneDateKey(data.preferences.timezone, new Date());
    const exists = data.dailyBriefings.some(
      (b) => b.dateKey === todayKey && b.period === briefingPeriod
    );
    if (!exists) {
      const snap = generateDailyBriefingSnapshot(state, data, briefingPeriod);
      saveBriefing(snap);
    }
  }, [
    data.preferences.autoBriefingsEnabled,
    data.preferences.timezone,
    briefingPeriod,
    data.dailyBriefings,
    saveBriefing,
    state,
    data,
  ]);

  const activeBriefing = useMemo(() => {
    if (selectedBriefingId) {
      return data.dailyBriefings.find((b) => b.id === selectedBriefingId) ?? data.dailyBriefings[0];
    }
    const todayKey = formatTimezoneDateKey(data.preferences.timezone, new Date());
    return (
      data.dailyBriefings.find((b) => b.dateKey === todayKey && b.period === briefingPeriod) ??
      data.dailyBriefings[0]
    );
  }, [data.dailyBriefings, selectedBriefingId, data.preferences.timezone, briefingPeriod]);

  const priorityMatrix = useMemo(() => {
    return state.priorityTasks
      .map((task) => {
        const meta = data.taskPriorityMeta[task.id];
        const result = computePriorityScore(meta, task.completed, data.preferences.priorityWeights);
        return { task, meta, result };
      })
      .sort((a, b) => Number(a.task.completed) - Number(b.task.completed) || b.result.score - a.result.score);
  }, [state.priorityTasks, data.taskPriorityMeta, data.preferences.priorityWeights]);

  const recommendations = useMemo(
    () => buildProactiveRecommendations(state, data),
    [state, data]
  );

  const handleGenerateBriefing = () => {
    const snap = generateDailyBriefingSnapshot(state, data, briefingPeriod);
    const saved = saveBriefing(snap);
    setSelectedBriefingId(saved.id);
    pushToast(`Generated ${briefingPeriod} briefing for ${snap.dateKey}.`, 'success');
  };

  const handleDiscussBriefingWithAi = () => {
    if (!activeBriefing) return;
    const conv = createConversation('executive', `Briefing · ${activeBriefing.dateKey}`);
    appendMessageToConversation(conv.id, {
      role: 'user',
      agentId: 'executive',
      content: `Review my ${activeBriefing.period} briefing and suggest the highest-leverage next step:\n\n${activeBriefing.contentMarkdown}`,
    });
    setActiveRoute('intelligence');
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-4 sm:gap-gutter-lg">
      {/* V1 Core Focus Lock + Hero */}
      <FocusLockHeroCard />

      {/* V2 Daily Intelligence Briefing & Proactive Insights */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Daily Briefing Panel */}
        <section className="xl:col-span-7 glass-panel rounded-xl p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
            <div className="flex items-center gap-2">
              {briefingPeriod === 'morning' ? (
                <Sun className="w-4 h-4 text-warning" />
              ) : (
                <Sunset className="w-4 h-4 text-primary" />
              )}
              <h2 className="font-title text-title-sm text-on-surface">
                Daily Intelligence Briefing
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBriefingPeriod('morning')}
                className={`px-2 py-1 rounded text-xs font-label cursor-pointer ${
                  briefingPeriod === 'morning' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                }`}
              >
                Morning
              </button>
              <button
                type="button"
                onClick={() => setBriefingPeriod('evening')}
                className={`px-2 py-1 rounded text-xs font-label cursor-pointer ${
                  briefingPeriod === 'evening' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                }`}
              >
                Evening
              </button>
              <button
                type="button"
                onClick={handleGenerateBriefing}
                title="Refresh briefing from live state"
                className="px-2.5 py-1 rounded glass-btn text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Generate</span>
              </button>
              {activeBriefing && (
                <>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    title="Print / Export PDF"
                    className="px-2 py-1 rounded glass-btn text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3 h-3" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscussBriefingWithAi}
                    className="px-2.5 py-1 rounded glass-btn-primary text-on-primary text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Bot className="w-3 h-3" />
                    <span>Discuss</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {data.dailyBriefings.length > 1 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-on-surface-variant">History:</span>
              <select
                value={activeBriefing?.id ?? ''}
                onChange={(e) => setSelectedBriefingId(e.target.value)}
                className="glass-input rounded px-2 py-1 font-mono text-xs text-on-surface"
              >
                {data.dailyBriefings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeBriefing ? (
            <div className="printable-section max-h-[290px] overflow-y-auto pr-1">
              <MarkdownRenderer content={activeBriefing.contentMarkdown} />
            </div>
          ) : (
            <p className="text-body-sm text-on-surface-variant">
              Click Generate to assemble today&apos;s grounded intelligence briefing.
            </p>
          )}
        </section>

        {/* Proactive Insights & Recommendations */}
        <section className="xl:col-span-5 glass-panel rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-outline-variant pb-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">
                Proactive Recommendations ({recommendations.length})
              </h2>
            </div>
            <span className="font-mono text-[11px] text-on-surface-variant">Explainable</span>
          </div>

          {recommendations.length === 0 ? (
            <p className="text-body-sm text-on-surface-variant py-6 text-center">
              All operational triggers are clear. No overdue items or stale leads flagged.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-[290px] overflow-y-auto">
              {recommendations.map((rec) => (
                <div key={rec.id} className="glass-tint-slate rounded-lg p-3 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveRoute(rec.moduleRoute)}
                      className="font-title text-title-sm text-on-surface text-left hover:text-primary cursor-pointer"
                    >
                      {rec.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecommendationState(rec.id, 'dismissed')}
                      title="Dismiss"
                      className="text-on-surface-variant hover:text-on-surface cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-on-surface-variant">{rec.explanation}</p>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRecommendationState(rec.id, 'deferred')}
                      className="px-2 py-1 rounded glass-btn text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Defer 24h</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        addPriorityTask(rec.actionTaskTitle, 'Deep Focus', '30m');
                        setRecommendationState(rec.id, 'converted');
                        pushToast(`Converted "${rec.actionTaskTitle}" to priority task.`, 'success');
                      }}
                      className="px-2 py-1 rounded glass-btn-cyan text-primary text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Create Task</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 4-Tier Adaptive Priority Matrix */}
      <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            <h2 className="font-title text-title-sm text-on-surface">
              Adaptive 4-Tier Priority Matrix
            </h2>
          </div>
          <span className="font-mono text-xs text-on-surface-variant">
            Scored via Urgency · Importance · Deadline · Strategy
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-outline-variant text-on-surface-variant">
                <th className="py-2 pr-3">Task</th>
                <th className="py-2 pr-3">Tier</th>
                <th className="py-2 pr-3">Score</th>
                <th className="py-2 pr-3">Urgency</th>
                <th className="py-2 pr-3">Importance</th>
                <th className="py-2 pr-3">Due</th>
                <th className="py-2">Manual Tier</th>
              </tr>
            </thead>
            <tbody>
              {priorityMatrix.slice(0, 8).map(({ task, meta, result }) => (
                <tr key={task.id} className="border-b border-outline-variant/40">
                  <td className="py-2 pr-3">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={task.completed}
                        onChange={() => togglePriorityTask(task.id)}
                        className="accent-primary"
                      />
                      <span className={task.completed ? 'line-through text-on-surface-variant' : 'text-on-surface font-medium'}>
                        {task.title}
                      </span>
                    </label>
                  </td>
                  <td className="py-2 pr-3">
                    <span className={`px-2 py-0.5 rounded font-mono text-[11px] uppercase border ${TIER_STYLES[result.tier]}`}>
                      {result.tier}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono tabular-nums text-on-surface">
                    {result.score}
                  </td>
                  <td className="py-2 pr-3">
                    <select
                      aria-label={`Urgency for ${task.title}`}
                      value={meta?.urgency ?? 3}
                      onChange={(e) => setTaskPriorityMeta(task.id, { urgency: Number(e.target.value) })}
                      className="glass-input rounded px-1.5 py-0.5 font-mono text-xs"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          U{n}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 pr-3">
                    <select
                      aria-label={`Importance for ${task.title}`}
                      value={meta?.importance ?? 3}
                      onChange={(e) => setTaskPriorityMeta(task.id, { importance: Number(e.target.value) })}
                      className="glass-input rounded px-1.5 py-0.5 font-mono text-xs"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          I{n}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-on-surface-variant" />
                      <input
                        type="date"
                        value={meta?.dueDateIso?.slice(0, 10) ?? ''}
                        onChange={(e) => setTaskPriorityMeta(task.id, { dueDateIso: e.target.value })}
                        className="glass-input rounded px-1.5 py-0.5 font-mono text-[11px]"
                      />
                    </div>
                  </td>
                  <td className="py-2">
                    <select
                      aria-label={`Manual tier override for ${task.title}`}
                      value={meta?.manualTierOverride ?? ''}
                      onChange={(e) =>
                        setTaskPriorityMeta(task.id, {
                          manualTierOverride: (e.target.value || undefined) as PriorityTier | undefined,
                        })
                      }
                      className="glass-input rounded px-1.5 py-0.5 font-mono text-[11px]"
                    >
                      <option value="">Auto</option>
                      <option value="critical">Critical</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pinned Agent-Built Modules & Custom Widgets */}
      {(pinnedWidgets.length > 0 || pinnedModules.length > 0) && (
        <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">
                Agent-Built Extensions ({pinnedModules.length + pinnedWidgets.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveRoute('agent-studio')}
              className="font-label text-xs text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Open Agent Studio</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {pinnedWidgets.map((w) => (
              <div
                key={w.id}
                className="bg-surface-container border border-outline-variant rounded-xl p-3 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-title text-title-sm text-on-surface truncate">
                    {w.title}
                  </span>
                  <span className="font-mono text-[11px] text-primary">{w.kind}</span>
                </div>
                {w.metricValue && (
                  <div className="font-mono text-headline-md text-primary tabular-nums">
                    {w.metricValue}
                  </div>
                )}
                {w.kind === 'checklist' && w.items ? (
                  <div className="flex flex-col gap-1 mt-1">
                    {w.items.map((item) => (
                      <label
                        key={item.id}
                        className="inline-flex items-center gap-2 text-xs text-on-surface cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() =>
                            updateCustomWidget(w.id, {
                              items: w.items?.map((it) =>
                                it.id === item.id ? { ...it, done: !it.done } : it
                              ),
                            })
                          }
                          className="accent-primary"
                        />
                        <span className={item.done ? 'line-through text-on-surface-variant' : ''}>
                          {item.label}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  w.content && (
                    <p className="text-xs text-on-surface-variant whitespace-pre-wrap line-clamp-4">
                      {w.content}
                    </p>
                  )
                )}
              </div>
            ))}

            {pinnedModules.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveRoute('agent-studio')}
                className="bg-surface-container border border-outline-variant hover:border-primary/60 rounded-xl p-3 text-left flex flex-col justify-between gap-2 cursor-pointer transition-colors"
              >
                <div>
                  <div className="font-title text-title-sm text-on-surface">{m.name}</div>
                  <div className="font-mono text-[11px] text-primary mt-0.5">
                    /{m.slug} · {m.layout}
                  </div>
                  {m.description && (
                    <p className="text-xs text-on-surface-variant mt-1 line-clamp-2">
                      {m.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs font-mono text-on-surface-variant">
                  <span>{m.fields.length} fields</span>
                  <span className="text-primary tabular-nums">{m.records.length} records</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Preserved V1 Domain Snapshot Grid + Analytics Waitlist Row */}
      <DomainSnapshotGrid />
      <AnalyticsWaitlistRow />
    </main>
  );
};
