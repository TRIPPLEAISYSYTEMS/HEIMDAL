import React, { useState, useEffect, useRef } from 'react';
import { Settings, X, RotateCcw, Check, AlertTriangle, Bot, KeyRound, GitBranch, Code2, ExternalLink, Sun, Moon, Sparkles, Download, Upload, RefreshCw } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useAuth } from '../context/AuthContext';
import { parseFullHeimdalBackupJson } from '../lib/v2CloudSync';

import { PrimaryFocusCategory } from '../types/neuralTrack';
import { PWAInstallButton } from './PWAInstallButton';
import {
  AGENT_VOICE_OPTIONS,
  DEFAULT_AGENT_SETTINGS,
  getActiveAgentProviders,
  getComingSoonAgentProviders,
  getProviderDefinition,
  isProviderActive,
  type AgentProviderId,
  type AgentProviderStatus,
  type AgentReasoningDepth,
  type AgentVoiceName,
  type RoutingMode,
  type TaskProfile,
} from '../lib/agentProviders';
import { authorizedAgentFetch } from '../lib/ai/aiApiClient';
import { useFocusTrap } from '../hooks/useFocusTrap';

export const SettingsModal: React.FC = () => {
  const {
    state,
    setSettingsOpen,
    updateSettings,
    updateStreaks,
    resetWorkspace,
    importWorkspacePayload,
    forceSyncV1Now,
    pushToast,
  } = useWorkspace();
  const {
    data: v2Data,
    setTheme,
    exportAllV2Json,
    importAllV2Data,
    forceSyncV2Now,
  } = useHeimdalV2();
  const { user, emailVerified, supabaseConfigured } = useAuth();
  const modalRestoreInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [syncingModal, setSyncingModal] = useState(false);

  useFocusTrap(dialogRef, state.settingsOpen);

  const [lockedProjectTitle, setLockedProjectTitle] = useState(state.settings.lockedProjectTitle);
  const [primaryFocusCategory, setPrimaryFocusCategory] = useState<PrimaryFocusCategory>(
    state.settings.primaryFocusCategory
  );
  const [primaryFocusTime, setPrimaryFocusTime] = useState(state.settings.primaryFocusTime);

  const [degreeCreditsDone, setDegreeCreditsDone] = useState(state.settings.degreeCreditsDone);
  const [degreeCreditsTotal, setDegreeCreditsTotal] = useState(state.settings.degreeCreditsTotal);
  const [daysRemaining, setDaysRemaining] = useState(state.settings.daysRemaining);
  const [dailyStudyFloorMins, setDailyStudyFloorMins] = useState(state.settings.dailyStudyFloorMins);

  const [avgCycleTime, setAvgCycleTime] = useState(state.settings.avgCycleTime);

  const [gymRunStreakDays, setGymRunStreakDays] = useState(state.gymRunStreakDays);
  const [academicsStreakDays, setAcademicsStreakDays] = useState(state.academicsStreakDays);

  const initialAgent = state.settings.agent ?? DEFAULT_AGENT_SETTINGS;
  const [agentProvider, setAgentProvider] = useState<AgentProviderId>(initialAgent.provider);
  const [agentModel, setAgentModel] = useState<string>(initialAgent.model);
  const [agentName, setAgentName] = useState<string>(initialAgent.agentName);
  const [agentVoice, setAgentVoice] = useState<AgentVoiceName>(initialAgent.voiceName);
  const [agentDepth, setAgentDepth] = useState<AgentReasoningDepth>(initialAgent.reasoningDepth);
  const [agentContext, setAgentContext] = useState<string>(initialAgent.customContext);
  const [agentInstructions, setAgentInstructions] = useState<string>(
    initialAgent.standingInstructions
  );
  const [agentRoutingMode, setAgentRoutingMode] = useState<RoutingMode>(
    initialAgent.routingMode ?? 'auto_free'
  );
  const [agentTaskProfile, setAgentTaskProfile] = useState<TaskProfile>(
    initialAgent.taskProfile ?? 'general'
  );
  const [agentAllowPaidFallback, setAgentAllowPaidFallback] = useState<boolean>(
    Boolean(initialAgent.allowPaidFallback)
  );
  const [agentApiBaseUrl, setAgentApiBaseUrl] = useState<string>(initialAgent.apiBaseUrl ?? '');
  const [providerStatuses, setProviderStatuses] = useState<AgentProviderStatus[]>([]);

  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!state.settingsOpen) return;
    setLockedProjectTitle(state.settings.lockedProjectTitle);
    setPrimaryFocusCategory(state.settings.primaryFocusCategory);
    setPrimaryFocusTime(state.settings.primaryFocusTime);
    setDegreeCreditsDone(state.settings.degreeCreditsDone);
    setDegreeCreditsTotal(state.settings.degreeCreditsTotal);
    setDaysRemaining(state.settings.daysRemaining);
    setDailyStudyFloorMins(state.settings.dailyStudyFloorMins);
    setAvgCycleTime(state.settings.avgCycleTime);
    setGymRunStreakDays(state.gymRunStreakDays);
    setAcademicsStreakDays(state.academicsStreakDays);
    const ag = state.settings.agent ?? DEFAULT_AGENT_SETTINGS;
    const resolvedProvider: AgentProviderId = isProviderActive(ag.provider) ? ag.provider : 'nvidia';
    const resolvedDef = getProviderDefinition(resolvedProvider);
    setAgentProvider(resolvedProvider);
    setAgentModel(
      isProviderActive(ag.provider) && ag.model ? ag.model : resolvedDef.models[0]?.id ?? ''
    );
    setAgentName(ag.agentName);
    setAgentVoice(ag.voiceName);
    setAgentDepth(ag.reasoningDepth);
    setAgentRoutingMode(ag.routingMode ?? 'auto_free');
    setAgentTaskProfile(ag.taskProfile ?? 'general');
    setAgentAllowPaidFallback(Boolean(ag.allowPaidFallback));
    setAgentContext(ag.customContext);
    setAgentInstructions(ag.standingInstructions);
    setAgentApiBaseUrl(ag.apiBaseUrl ?? '');
    setConfirmReset(false);

    authorizedAgentFetch('/api/agent/providers', { method: 'GET' }, ag.apiBaseUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { providers?: AgentProviderStatus[] } | null) => {
        if (data?.providers) setProviderStatuses(data.providers);
      })
      .catch(() => {});
  }, [state.settingsOpen, state.settings, state.gymRunStreakDays, state.academicsStreakDays]);

  useEffect(() => {
    if (!state.settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.settingsOpen, setSettingsOpen]);

  if (!state.settingsOpen) return null;

  const activeProviders = getActiveAgentProviders();
  const comingSoonProviders = getComingSoonAgentProviders();
  const selectedProviderDef = getProviderDefinition(
    isProviderActive(agentProvider) ? agentProvider : activeProviders[0]?.id ?? 'nvidia'
  );
  const selectedProviderStatus = providerStatuses.find((p) => p.id === selectedProviderDef.id);

  const handleProviderChange = (nextProvider: AgentProviderId) => {
    setAgentProvider(nextProvider);
    const def = getProviderDefinition(nextProvider);
    setAgentModel(def.models[0]?.id ?? '');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      lockedProjectTitle: lockedProjectTitle.trim() || 'Primary Focus',
      lockedProjectDomain: primaryFocusCategory,
      primaryFocusCategory,
      primaryFocusTime: primaryFocusTime.trim(),
      degreeCreditsDone: Math.max(0, Number(degreeCreditsDone) || 0),
      degreeCreditsTotal: Math.max(1, Number(degreeCreditsTotal) || 120),
      daysRemaining: Math.max(0, Number(daysRemaining) || 0),
      dailyStudyFloorMins: Math.max(10, Number(dailyStudyFloorMins) || 90),
      avgCycleTime: avgCycleTime.trim() || '—',
      agent: {
        provider: agentProvider,
        model: agentModel || selectedProviderDef.models[0].id,
        routingMode: agentRoutingMode,
        taskProfile: agentTaskProfile,
        allowPaidFallback: agentAllowPaidFallback,
        agentName: agentName.trim() || DEFAULT_AGENT_SETTINGS.agentName,
        customContext: agentContext.trim(),
        standingInstructions:
          agentInstructions.trim() || DEFAULT_AGENT_SETTINGS.standingInstructions,
        voiceName: agentVoice,
        voicePreset: initialAgent.voicePreset,
        speakingRate: initialAgent.speakingRate,
        autoSpeak: initialAgent.autoSpeak,
        reasoningDepth: agentDepth,
        apiBaseUrl: agentApiBaseUrl.trim().replace(/\/+$/, ''),
      },
    });
    updateStreaks({
      gymRunStreakDays: Math.max(0, Number(gymRunStreakDays) || 0),
      academicsStreakDays: Math.max(0, Number(academicsStreakDays) || 0),
    });
    setSettingsOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-settings-title"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto glass-modal border-t sm:border border-primary/40 rounded-t-2xl sm:rounded-2xl p-4 sm:p-gutter-xl flex flex-col gap-5 sm:my-auto pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-outline-variant pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg glass-tint-cyan flex items-center justify-center text-primary">
              <Settings className="w-4 h-4" />
            </div>
            <div>
              <h2 id="workspace-settings-title" className="font-headline text-headline-md text-on-surface">
                Workspace Settings &amp; Targets
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Customize focus lock defaults, degree finish line, product KPIs, and habit streaks
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            aria-label="Close workspace settings"
            className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <form onSubmit={handleSave} className="flex flex-col gap-5">
          {/* Primary Focus & Schedule */}
          <section className="flex flex-col gap-3">
            <h3 className="font-label text-label-sm text-primary uppercase tracking-wider">
              Primary Focus &amp; Work Window
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 sm:col-span-2 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Primary Focus Title</span>
                <input
                  type="text"
                  value={lockedProjectTitle}
                  onChange={(e) => setLockedProjectTitle(e.target.value)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Category</span>
                <select
                  value={primaryFocusCategory}
                  onChange={(e) => setPrimaryFocusCategory(e.target.value as PrimaryFocusCategory)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="Venture">Venture</option>
                  <option value="School">School</option>
                  <option value="Client">Client</option>
                  <option value="Task">Task</option>
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-body-sm text-on-surface-variant">
                Scheduled Work Time Window (optional)
              </span>
              <input
                type="text"
                value={primaryFocusTime}
                onChange={(e) => setPrimaryFocusTime(e.target.value)}
                placeholder="e.g. Today · 14:00–16:00"
                className="w-full min-w-0 glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
          </section>

          {/* Academics Finish Line */}
          <section className="flex flex-col gap-3 pt-3 border-t border-outline-variant">
            <h3 className="font-label text-label-sm text-primary uppercase tracking-wider">
              Academics Finish Line
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-body-sm text-on-surface-variant">Credits Done</span>
                <input
                  type="number"
                  min={0}
                  value={degreeCreditsDone}
                  onChange={(e) => setDegreeCreditsDone(Number(e.target.value))}
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-body-sm text-on-surface-variant">Total Credits</span>
                <input
                  type="number"
                  min={1}
                  value={degreeCreditsTotal}
                  onChange={(e) => setDegreeCreditsTotal(Number(e.target.value))}
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-body-sm text-on-surface-variant">Days Left</span>
                <input
                  type="number"
                  min={0}
                  value={daysRemaining}
                  onChange={(e) => setDaysRemaining(Number(e.target.value))}
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-body-sm text-on-surface-variant">Study Floor (m/d)</span>
                <input
                  type="number"
                  min={10}
                  value={dailyStudyFloorMins}
                  onChange={(e) => setDailyStudyFloorMins(Number(e.target.value))}
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none tabular-nums"
                />
              </label>
            </div>
          </section>

          {/* Delivery Benchmark */}
          <section className="flex flex-col gap-3 pt-3 border-t border-outline-variant">
            <h3 className="font-label text-label-sm text-success uppercase tracking-wider">
              Delivery Benchmark
            </h3>
            <label className="flex flex-col gap-1 max-w-xs">
              <span className="text-body-sm text-on-surface-variant">Avg Cycle Time</span>
              <input
                type="text"
                value={avgCycleTime}
                onChange={(e) => setAvgCycleTime(e.target.value)}
                className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-success focus:outline-none"
              />
            </label>
          </section>

          {/* Wellness Streaks */}
          <section className="flex flex-col gap-3 pt-3 border-t border-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-label text-label-sm text-warning uppercase tracking-wider">
                Training &amp; Study Streaks
              </h3>
              <span className="font-mono text-mono-sm text-on-surface-variant">
                {state.habits.length} {state.habits.length === 1 ? 'habit' : 'habits'} tracked in Wellness
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-body-sm text-on-surface-variant">Gym+Run (d)</span>
                <input
                  type="number"
                  min={0}
                  value={gymRunStreakDays}
                  onChange={(e) => setGymRunStreakDays(Number(e.target.value))}
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-warning focus:outline-none tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-body-sm text-on-surface-variant">Academics (d)</span>
                <input
                  type="number"
                  min={0}
                  value={academicsStreakDays}
                  onChange={(e) => setAcademicsStreakDays(Number(e.target.value))}
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-warning focus:outline-none tabular-nums"
                />
              </label>
            </div>
          </section>

          {/* AI Agent, Multi-Model Routing & Context */}
          <section className="flex flex-col gap-3 pt-3 border-t border-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-primary" />
                <h3 className="font-label text-label-sm text-primary uppercase tracking-wider">
                  AI Agent, Routing &amp; Context
                </h3>
              </div>
              <span className="font-mono text-mono-sm text-on-surface-variant">
                NVIDIA NIM active · {comingSoonProviders.length} more coming soon
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Active AI Provider</span>
                <select
                  value={selectedProviderDef.id}
                  onChange={(e) => handleProviderChange(e.target.value as AgentProviderId)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  {activeProviders.map((p) => {
                    const st = providerStatuses.find((s) => s.id === p.id);
                    const tag = st ? (st.configured ? ' [Key Ready]' : ' [Missing Secret]') : '';
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {tag}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Model</span>
                <select
                  value={agentModel}
                  onChange={(e) => setAgentModel(e.target.value)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  {selectedProviderDef.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.tierHint})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Default Routing Mode</span>
                <select
                  value={agentRoutingMode}
                  onChange={(e) => setAgentRoutingMode(e.target.value as RoutingMode)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="auto_free">Auto Free (Verified Free Only)</option>
                  <option value="manual">Manual (Exact Model Only)</option>
                  <option value="auto_best">Auto Best ($0 Cap Default)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Default Task Profile</span>
                <select
                  value={agentTaskProfile}
                  onChange={(e) => setAgentTaskProfile(e.target.value as TaskProfile)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="general">General</option>
                  <option value="reasoning">Reasoning</option>
                  <option value="coding">Coding</option>
                  <option value="vision">Vision</option>
                  <option value="long_context">Long Context</option>
                  <option value="fast">Fast</option>
                </select>
              </label>
            </div>

            {/* Server-side Secret Status Info (no browser API key input fields) */}
            <div className="rounded-xl glass-tint-violet px-3 py-2.5 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-body-sm text-on-surface">
                  <KeyRound className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>
                    Server Secret:{' '}
                    <code className="font-mono text-primary">{selectedProviderDef.envVar}</code>
                  </span>
                </span>
                <span
                  className={`font-mono text-mono-sm ${
                    selectedProviderStatus?.configured ? 'text-success' : 'text-warning'
                  }`}
                >
                  {selectedProviderStatus
                    ? selectedProviderStatus.configured
                      ? 'Configured on Server'
                      : 'Not Configured Yet'
                    : 'Server Check Pending'}
                </span>
              </div>
              <p className="text-[11px] text-on-surface-variant leading-relaxed">
                {selectedProviderDef.description} To plug in or switch keys safely, set{' '}
                <code className="font-mono text-on-surface">{selectedProviderDef.envVar}</code> in{' '}
                <strong>AI Studio Settings &gt; Secrets</strong> (or server{' '}
                <code className="font-mono">.env</code>). Keys stay server-side and are never stored in the browser.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activeProviders.map((p) => {
                  const st = providerStatuses.find((s) => s.id === p.id);
                  const active = p.id === selectedProviderDef.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleProviderChange(p.id)}
                      className={`px-2 py-0.5 rounded-md font-mono text-[11px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'glass-btn-cyan text-primary'
                          : st?.configured
                          ? 'glass-btn-emerald'
                          : 'glass-btn text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
              <div className="pt-2 border-t border-outline-variant/60 flex flex-col gap-1.5">
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
                  Coming Soon ({comingSoonProviders.length})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {comingSoonProviders.map((p) => (
                    <span
                      key={p.id}
                      className="px-2 py-0.5 rounded-md bg-surface-container border border-outline-variant/60 font-mono text-[11px] text-on-surface-variant/80 whitespace-nowrap"
                    >
                      {p.name} · Soon
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-body-sm text-on-surface-variant">
                Agent Backend Server URL (required for GitHub Pages / static hosting; leave blank on full-stack host)
              </span>
              <input
                type="url"
                value={agentApiBaseUrl}
                onChange={(e) => setAgentApiBaseUrl(e.target.value)}
                placeholder="https://your-heimdal-backend.onrender.com"
                className="w-full min-w-0 glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Agent Name</span>
                <input
                  type="text"
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Reasoning Depth</span>
                <select
                  value={agentDepth}
                  onChange={(e) => setAgentDepth(e.target.value as AgentReasoningDepth)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="fast">Fast</option>
                  <option value="balanced">Balanced</option>
                  <option value="deep">Deep</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-body-sm text-on-surface-variant">Live Voice (Gemini)</span>
                <select
                  value={agentVoice}
                  onChange={(e) => setAgentVoice(e.target.value as AgentVoiceName)}
                  className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  {AGENT_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} ({v.character})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-body-sm text-on-surface-variant">
                Workspace Context (who you are, clients, semester goals, priorities)
              </span>
              <textarea
                rows={2}
                value={agentContext}
                onChange={(e) => setAgentContext(e.target.value)}
                placeholder="e.g. Final-year CS student running two freelance retainers and building Heimdal..."
                className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none resize-y"
              />
            </label>

            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-body-sm text-on-surface-variant">
                Standing Instructions (how the agent should act on commands &amp; meeting notes)
              </span>
              <textarea
                rows={2}
                value={agentInstructions}
                onChange={(e) => setAgentInstructions(e.target.value)}
                className="w-full min-w-0 glass-input rounded px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none resize-y"
              />
            </label>
          </section>

          <PWAInstallButton variant="card" />

          <section className="glass-tint-slate rounded-md p-3.5 flex flex-col gap-2.5">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              Appearance Theme
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`px-3 py-2 rounded-lg font-label text-label-sm inline-flex items-center gap-2 cursor-pointer ${
                  v2Data.preferences.theme === 'light'
                    ? 'glass-btn-cyan text-primary'
                    : 'glass-btn text-on-surface-variant'
                }`}
              >
                <Sun className="w-4 h-4 shrink-0" />
                <span>Light Mode</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`px-3 py-2 rounded-lg font-label text-label-sm inline-flex items-center gap-2 cursor-pointer ${
                  v2Data.preferences.theme === 'dark'
                    ? 'glass-btn-cyan text-primary'
                    : 'glass-btn text-on-surface-variant'
                }`}
              >
                <Moon className="w-4 h-4 shrink-0" />
                <span>Dark Mode</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('god')}
                className={`px-3 py-2 rounded-lg font-label text-label-sm inline-flex items-center gap-2 cursor-pointer ${
                  v2Data.preferences.theme === 'god'
                    ? 'glass-btn-amber text-warning'
                    : 'glass-btn text-on-surface-variant'
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>God Mode</span>
              </button>
            </div>
          </section>

          <section className="glass-tint-slate rounded-md p-3.5 flex flex-col gap-2.5">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              Cloud Sync &amp; JSON Backup
            </span>
            <input
              ref={modalRestoreInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const raw = await file.text();
                  const parsed = parseFullHeimdalBackupJson(raw);
                  if (parsed.v1Payload) importWorkspacePayload(parsed.v1Payload);
                  if (parsed.v2Data) importAllV2Data(parsed.v2Data);
                  pushToast('Restored workspace backup from JSON.', 'success');
                  if (user && emailVerified && supabaseConfigured) {
                    setSyncingModal(true);
                    await Promise.all([forceSyncV1Now(), forceSyncV2Now()]);
                    setSyncingModal(false);
                  }
                } catch (err) {
                  pushToast(
                    err instanceof Error ? err.message : 'Invalid backup JSON file.',
                    'warning'
                  );
                }
              }}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const payload = {
                    exportedAt: new Date().toISOString(),
                    v1Workspace: state,
                    v2Data: JSON.parse(exportAllV2Json()),
                  };
                  const blob = new Blob([JSON.stringify(payload, null, 2)], {
                    type: 'application/json',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `heimdal-export-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  pushToast('Exported full workspace backup JSON.', 'success');
                }}
                className="px-3 py-2 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Export Backup</span>
              </button>
              <button
                type="button"
                onClick={() => modalRestoreInputRef.current?.click()}
                className="px-3 py-2 rounded-lg glass-btn-emerald font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Restore Backup</span>
              </button>
              {user && emailVerified && supabaseConfigured && (
                <button
                  type="button"
                  disabled={syncingModal}
                  onClick={async () => {
                    setSyncingModal(true);
                    const [ok1, ok2] = await Promise.all([forceSyncV1Now(), forceSyncV2Now()]);
                    setSyncingModal(false);
                    pushToast(
                      ok1 && ok2 ? 'All V1 & V2 data synced to Supabase.' : 'Cloud sync encountered an error.',
                      ok1 && ok2 ? 'success' : 'warning'
                    );
                  }}
                  className="px-3 py-2 rounded-lg glass-btn font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${syncingModal ? 'animate-spin' : ''}`} />
                  <span>{syncingModal ? 'Syncing...' : 'Sync to Cloud'}</span>
                </button>
              )}
            </div>
          </section>

          <section className="glass-tint-slate rounded-md p-3.5 flex flex-col gap-2.5">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">
              Repository &amp; Developer Environment
            </span>
            <div className="flex flex-wrap gap-2.5">
              <a
                href="https://github.com/TRIPPLEAISYSYTEMS/HEIMDAL"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-2 text-primary"
              >
                <GitBranch className="w-4 h-4 shrink-0" />
                <span>Open GitHub Repository</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
              </a>
              <a
                href="https://ai.studio/apps/e88856ed-cdd2-4ea4-a52f-7d6cd7572bcb"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-lg glass-btn-emerald font-label text-label-sm inline-flex items-center gap-2 text-success"
              >
                <Code2 className="w-4 h-4 shrink-0" />
                <span>Open AI Studio Dev Environment</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
              </a>
            </div>
          </section>

          {/* Footer: Reset + Save */}
          <footer className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-outline-variant">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-btn-amber font-label text-label-sm cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Workspace</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-body-sm text-warning whitespace-nowrap">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Restore defaults?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    resetWorkspace();
                    setConfirmReset(false);
                    setSettingsOpen(false);
                  }}
                  className="px-2.5 py-1 rounded-lg glass-btn-rose font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1 rounded-lg glass-btn text-on-surface-variant font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-4 py-2 rounded-lg glass-btn text-on-surface font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg glass-btn-primary text-on-primary font-label text-label-lg cursor-pointer whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>Save Settings</span>
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
};
