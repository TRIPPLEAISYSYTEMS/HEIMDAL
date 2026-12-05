import React from 'react';
import {
  LayoutDashboard,
  GraduationCap,
  Rocket,
  Briefcase,
  Dumbbell,
  Lightbulb,
  Lock,
  Trophy,
  Settings,
  CalendarClock,
  Bot,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { DomainRoute } from '../types/neuralTrack';
import { DEFAULT_AGENT_SETTINGS } from '../lib/agentProviders';

export const Sidebar: React.FC = () => {
  const {
    state,
    setActiveRoute,
    toggleFocusLock,
    lockedProjectProgress,
    pendingScopeCount,
    setSettingsOpen,
  } = useWorkspace();
  const { alarms, events, needsGoogleAuth } = useGoogleWorkspace();
  const activeAlarmCount = alarms.filter((a) => a.status !== 'dismissed').length;
  const bestHabitStreak = state.habits.reduce((max, h) => Math.max(max, h.streakDays), 0);

  const navItems: {
    id: DomainRoute;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: React.ReactNode;
  }[] = [
    {
      id: 'command-center',
      label: 'Command Center',
      icon: LayoutDashboard,
      badge:
        state.activeRoute === 'command-center' ? (
          <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
        ) : null,
    },
    {
      id: 'school',
      label: 'School',
      icon: GraduationCap,
      badge:
        state.academicUnits.length > 0 ? (
          <span className="font-mono text-mono-sm text-warning tabular-nums">
            {state.academicUnits.length}
          </span>
        ) : null,
    },
    {
      id: 'ventures',
      label: 'Ventures',
      icon: Rocket,
      badge:
        state.ventures.length > 0 ? (
          <span className="font-mono text-mono-sm text-success tabular-nums">
            {state.ventures.length}
          </span>
        ) : null,
    },
    {
      id: 'clients',
      label: 'Clients',
      icon: Briefcase,
      badge:
        pendingScopeCount > 0 ? (
          <span
            className="w-1.5 h-1.5 rounded-full bg-warning"
            title={`${pendingScopeCount} scope creep alerts`}
            aria-label="Scope creep alert"
          />
        ) : null,
    },
    {
      id: 'wellness',
      label: 'Personal Wellness',
      icon: Dumbbell,
      badge:
        bestHabitStreak > 0 ? (
          <span className="font-mono text-mono-sm text-success tabular-nums">
            {bestHabitStreak}d
          </span>
        ) : state.gymRunStreakDays > 0 ? (
          <span className="font-mono text-mono-sm text-primary tabular-nums">
            {state.gymRunStreakDays}d
          </span>
        ) : state.habits.length > 0 ? (
          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
            {state.habits.length}
          </span>
        ) : null,
    },
    {
      id: 'waitlist',
      label: 'Idea/Project Waitlist',
      icon: Lightbulb,
      badge: (
        <span
          role="status"
          className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-surface-container-highest text-on-surface font-mono text-mono-sm tabular-nums"
        >
          {state.parkedIdeaCount}
        </span>
      ),
    },
    {
      id: 'history',
      label: 'Work & Trophies',
      icon: Trophy,
      badge: (
        <span className="font-mono text-mono-sm text-warning tabular-nums">
          {state.workHistory.length}
        </span>
      ),
    },
    {
      id: 'calendar-tasks',
      label: 'Calendar & Tasks',
      icon: CalendarClock,
      badge:
        activeAlarmCount > 0 ? (
          <span className="font-mono text-mono-sm text-warning tabular-nums">
            {activeAlarmCount}
          </span>
        ) : !needsGoogleAuth && events.length > 0 ? (
          <span className="font-mono text-mono-sm text-success tabular-nums">
            {events.length}
          </span>
        ) : null,
    },
    {
      id: 'agent',
      label: 'AI Agent',
      icon: Bot,
      badge: (
        <span className="font-mono text-[10px] uppercase text-primary">
          {(state.settings.agent ?? DEFAULT_AGENT_SETTINGS).provider}
        </span>
      ),
    },
  ];

  return (
    <aside className="hidden lg:flex w-[240px] shrink-0 min-h-screen glass-chrome border-r border-outline-variant flex-col justify-between p-gutter-md gap-gutter-lg">
      <div className="flex flex-col gap-gutter-lg">
        {/* Brand Logo */}
        <div className="flex items-center justify-between px-2 pt-1">
          <button
            type="button"
            onClick={() => setActiveRoute('command-center')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-primary rounded"
          >
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/image_c2112653.png`}
              alt="Brand logo"
              className="w-8 h-8 rounded object-cover border border-primary/40 shadow-[0_0_12px_rgba(0,229,255,0.2)] shrink-0"
            />
            <span className="font-headline text-headline-md text-on-surface tracking-tight whitespace-nowrap">
              Heimdal
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Workspace settings"
            aria-label="Open workspace settings"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg glass-btn text-on-surface-variant hover:text-primary cursor-pointer"
          >
            <span className="font-mono text-mono-sm">v2.4</span>
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Prominent Glowing FOCUS LOCK Toggle */}
        <div
          className={`rounded-xl p-3 flex items-center justify-between gap-2 transition-all duration-150 ${
            state.focusLockActive
              ? 'glass-tint-cyan focus-card-glow'
              : 'glass-tint-slate'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
                state.focusLockActive ? 'bg-primary focus-glow' : 'bg-outline'
              }`}
              aria-hidden="true"
            />
            <div className="flex flex-col">
              <span
                className={`font-label text-label-sm uppercase tracking-wider ${
                  state.focusLockActive ? 'text-primary' : 'text-on-surface-variant'
                }`}
              >
                FOCUS LOCK
              </span>
              <span className="font-mono text-mono-sm text-on-surface">
                {state.focusLockActive ? 'ACTIVE' : 'PAUSED'}
              </span>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={state.focusLockActive}
            aria-label="Focus Lock Active"
            onClick={toggleFocusLock}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-primary ${
              state.focusLockActive
                ? 'bg-primary focus-glow'
                : 'bg-surface-container-highest'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full transition-transform duration-150 ${
                state.focusLockActive
                  ? 'translate-x-4 bg-on-primary'
                  : 'translate-x-1 bg-on-surface-variant'
              }`}
            />
          </button>
        </div>

        {/* Domain Navigation Items */}
        <nav aria-label="Workspace Domains" className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-col gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = state.activeRoute === item.id;
            const activeTintClass =
              item.id === 'ventures' || item.id === 'wellness'
                ? 'glass-btn-emerald text-on-success-container'
                : item.id === 'history' || item.id === 'school'
                ? 'glass-btn-amber text-on-warning-container'
                : item.id === 'clients' || item.id === 'agent'
                ? 'glass-btn-violet text-on-surface'
                : 'glass-btn-cyan text-on-primary-container';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveRoute(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-all duration-150 cursor-pointer whitespace-nowrap ${
                  isActive
                    ? activeTintClass
                    : 'border border-transparent text-on-surface-variant hover:bg-white/6 hover:border-outline-variant hover:text-on-surface'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      isActive ? 'text-on-surface' : ''
                    }`}
                  />
                  <span className="font-label text-label-lg truncate">{item.label}</span>
                </span>
                {item.badge}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Section: Primary Focus Mini-Card */}
      <button
        type="button"
        onClick={() => setActiveRoute('command-center')}
        className="hidden lg:flex glass-panel glass-tint-violet hover:border-primary/50 rounded-xl p-3.5 flex-col gap-2.5 text-left transition-all cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2 w-full">
          <span className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
            Primary Focus · {state.settings.primaryFocusCategory}
          </span>
          <Lock className="w-3.5 h-3.5 text-primary" />
        </div>
        <div className="flex items-baseline justify-between gap-2 w-full">
          <span className="font-title text-title-sm text-on-surface truncate">
            {state.settings.lockedProjectTitle}
          </span>
          <span className="font-mono text-mono-md text-primary tabular-nums">
            {lockedProjectProgress}%
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300"
            style={{ width: `${lockedProjectProgress}%` }}
          />
        </div>
      </button>
    </aside>
  );
};
