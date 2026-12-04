import React, { useState, useEffect, useRef } from 'react';
import {
  Flame,
  Calendar,
  Zap,
  Bell,
  PanelRightClose,
  PanelRightOpen,
  Check,
  Settings,
  LogOut,
  LogIn,
  AlarmClock,
  CalendarRange,
  Bot,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAuth } from '../context/AuthContext';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { safeHttpsUrl } from '../lib/workspaceSync';
import { DEFAULT_AGENT_SETTINGS, getProviderDefinition } from '../lib/agentProviders';
import { PWAInstallButton } from './PWAInstallButton';

export const TopBar: React.FC = () => {
  const {
    state,
    setActiveRoute,
    toggleDrawer,
    handleQuickCapture,
    pendingScopeCount,
    pendingScopeHours,
    activePipelineHours,
    longestVentureDaysActive,
    acknowledgeNotification,
    setSettingsOpen,
    setCommandPaletteOpen,
    setWeeklyReviewOpen,
  } = useWorkspace();

  const { user, signOutUser, exitGuestMode, authLoading } = useAuth();
  const { alarms, ringingAlarms, events, tasks, needsGoogleAuth, addPlatformAlarm } =
    useGoogleWorkspace();
  const safeAvatarUrl = safeHttpsUrl(user?.photoURL);
  const [captureValue, setCaptureValue] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);


  const placeholderByRoute: Record<typeof state.activeRoute, string> = {
    'command-center': 'Capture task or dump idea to waitlist...',
    school: 'Capture assignment or study block...',
    ventures: 'Log venture experiment or KPI...',
    clients: 'Log client deliverable or scope request...',
    wellness: 'Log lift, habit win, or trigger resisted...',
    waitlist: 'Dump raw idea to waitlist without breaking focus...',
    history: 'Log achievement, milestone, or completed win...',
    'calendar-tasks': 'Set quick 15m platform alarm label...',
    agent: 'Quick capture task or dump idea to waitlist...',
  };

  const onSubmitCapture = (e: React.FormEvent) => {
    e.preventDefault();
    if (!captureValue.trim()) return;
    if (state.activeRoute === 'calendar-tasks') {
      const targetIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      addPlatformAlarm(captureValue.trim(), targetIso, false);
    } else {
      handleQuickCapture(captureValue);
    }
    setCaptureValue('');
  };

  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const leadUnit = state.academicUnits[0];
  const warningUnit =
    state.academicUnits.find((u) => u.tone === 'warning') ?? state.academicUnits[0];
  const completedSessions = state.trainingDays.filter((d) => d.completed).length;
  const totalHabitWins = state.habits.reduce((sum, h) => sum + h.winsCount, 0);

  const notifications = [
    ...(warningUnit
      ? [
          {
            id: `unit-${warningUnit.id}`,
            title: `${warningUnit.code.split(' · ')[0]} · ${warningUnit.nextMilestone}`,
            detail: `${warningUnit.title} · ${warningUnit.dueLabel}`,
            tone: 'warning' as const,
          },
        ]
      : []),
    ...(pendingScopeCount > 0
      ? [
          {
            id: 'scope-alert',
            title: 'Client Scope Creep Alert',
            detail: `${pendingScopeCount} out-of-scope request${
              pendingScopeCount === 1 ? '' : 's'
            } (+${pendingScopeHours}h) awaiting review`,
            tone: 'primary' as const,
          },
        ]
      : []),
  ];

  const unreadCount = notifications.filter(
    (n) => !state.acknowledgedNotifications.includes(n.id)
  ).length;

  return (
    <header className="bg-surface-container-low border-b border-outline-variant px-4 lg:px-gutter-xl py-2.5 flex flex-wrap items-center justify-between gap-2.5 lg:gap-4">
      {/* Left: Mobile Brand + Date & Contextual Telemetry */}
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <span className="inline-flex lg:hidden items-center gap-1.5 font-headline text-title-sm text-on-surface whitespace-nowrap">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/image_c2112653.png`}
            alt="Brand logo"
            className="w-7 h-7 rounded object-cover border border-primary/40 shrink-0"
          />
          <span>Heimdal</span>
        </span>
        <span className="hidden sm:inline-block font-mono text-mono-md text-on-surface tabular-nums whitespace-nowrap">
          {todayLabel}
        </span>
        <span className="hidden sm:inline-block h-4 w-px bg-outline-variant" aria-hidden="true" />

        {state.activeRoute === 'command-center' && (
          <>
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-success-container text-on-success-container border border-success/30 font-label text-label-sm whitespace-nowrap"
            >
              <Flame className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">{state.gymRunStreakDays}d Streak</span>
            </span>
            {leadUnit && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container border border-warning/30 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  {leadUnit.code.split(' · ')[0]} · {leadUnit.dueLabel}
                </span>
              </span>
            )}
          </>
        )}

        {state.activeRoute === 'school' && (
          <>
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-success-container text-on-success-container border border-success/30 font-label text-label-sm whitespace-nowrap"
            >
              <Flame className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                {state.academicsStreakDays}d Study Streak
              </span>
            </span>
            {leadUnit && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container border border-warning/30 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  {leadUnit.code.split(' · ')[0]} · {leadUnit.dueLabel}
                </span>
              </span>
            )}
          </>
        )}

        {state.activeRoute === 'ventures' && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-success-container text-on-success-container border border-success/30 font-mono text-mono-sm tabular-nums whitespace-nowrap">
            {state.ventures.length} {state.ventures.length === 1 ? 'Venture' : 'Ventures'}
          </span>
        )}

        {state.activeRoute === 'clients' && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container border border-warning/30 font-label text-label-sm whitespace-nowrap">
            {pendingScopeCount} Scope Creep Alerts (+{pendingScopeHours}h out-of-scope)
          </span>
        )}

        {state.activeRoute === 'wellness' && (
          <>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-success-container text-on-success-container border border-success/30 font-mono text-mono-sm tabular-nums whitespace-nowrap">
              {state.habits.length} {state.habits.length === 1 ? 'Habit' : 'Habits'} · {totalHabitWins} Wins
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container border border-primary/30 font-mono text-mono-sm tabular-nums whitespace-nowrap">
              {completedSessions}/{state.trainingDays.length} Weekly Sessions
            </span>
          </>
        )}

        {state.activeRoute === 'waitlist' && (
          <span className="px-2.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container font-mono text-mono-sm tabular-nums whitespace-nowrap">
            {state.parkedIdeaCount} Ideas Parked
          </span>
        )}

        {state.activeRoute === 'history' && (
          <span className="px-2.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container border border-warning/30 font-mono text-mono-sm tabular-nums whitespace-nowrap">
            {state.workHistory.length} Verified Wins
          </span>
        )}

        {state.activeRoute === 'calendar-tasks' && (
          <span
            className={`px-2.5 py-0.5 rounded-sm border font-mono text-mono-sm tabular-nums whitespace-nowrap ${
              needsGoogleAuth
                ? 'bg-surface-container text-on-surface-variant border-outline-variant'
                : 'bg-success-container text-on-success-container border-success/30'
            }`}
          >
            {needsGoogleAuth
              ? 'Google Not Connected'
              : `${tasks.length} Tasks · ${events.length} Events`}
          </span>
        )}

        {state.activeRoute === 'agent' && (
          <span className="px-2.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container border border-primary/30 font-mono text-mono-sm whitespace-nowrap">
            {getProviderDefinition((state.settings.agent ?? DEFAULT_AGENT_SETTINGS).provider).name} ·{' '}
            {(state.settings.agent ?? DEFAULT_AGENT_SETTINGS).model}
          </span>
        )}
      </div>

      {/* Center: Global Quick-Capture Bar (wraps below on < xl so lg 1024px sidebar view stays uncrowded) */}
      <div className="order-3 xl:order-2 w-full xl:w-auto xl:flex-1 xl:min-w-[240px] xl:max-w-md">
        <form onSubmit={onSubmitCapture} className="relative flex items-center">
          <Zap
            className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={captureValue}
            onChange={(e) => setCaptureValue(e.target.value)}
            placeholder={placeholderByRoute[state.activeRoute]}
            aria-label="Global quick capture"
            className="w-full min-h-[40px] lg:min-h-0 bg-surface-container border border-outline-variant rounded pl-9 pr-20 py-2 lg:py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors"
          />
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            title="Open Command Palette & Multi-Module Capture (Ctrl/Cmd+K)"
            aria-label="Open Command Palette"
            className="absolute right-2 px-1.5 py-0.5 rounded-sm bg-surface-container-highest border border-outline-variant hover:border-primary/60 hover:text-primary font-mono text-mono-sm text-on-surface-variant cursor-pointer transition-colors whitespace-nowrap"
          >
            Ctrl+K
          </button>
        </form>
      </div>

      {/* Right: Contextual Telemetry + Actions + Notifications + Drawer Toggle */}
      <div className="order-2 xl:order-3 flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 ml-auto xl:ml-0 shrink-0">
        {state.activeRoute === 'clients' && (
          <span className="hidden md:inline-block font-mono text-mono-sm text-primary tabular-nums whitespace-nowrap">
            {activePipelineHours}h Active Sprint Load
          </span>
        )}
        {state.activeRoute === 'ventures' && (
          <span className="hidden md:inline-block font-mono text-mono-sm text-success tabular-nums whitespace-nowrap">
            {longestVentureDaysActive}d Active
          </span>
        )}
        {alarms.some((a) => a.status !== 'dismissed') && (
          <button
            type="button"
            onClick={() => setActiveRoute('calendar-tasks')}
            title="View scheduled & ringing alarms"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono text-mono-sm cursor-pointer transition-colors whitespace-nowrap ${
              ringingAlarms.length > 0
                ? 'bg-warning-container border-warning text-on-warning-container animate-pulse'
                : 'bg-surface-container border-outline-variant text-warning hover:border-warning/50'
            }`}
          >
            <AlarmClock className="w-3.5 h-3.5" />
            <span>
              {alarms.filter((a) => a.status !== 'dismissed').length}
            </span>
          </button>
        )}

        <PWAInstallButton variant="compact" />

        {/* Quick AI Agent Button */}
        <button
          type="button"
          onClick={() => setActiveRoute('agent')}
          aria-label="Open AI Agent"
          title="Open AI Agent & Live Voice"
          className={`inline-flex items-center justify-center w-10 h-10 lg:w-8 lg:h-8 rounded border transition-colors cursor-pointer ${
            state.activeRoute === 'agent'
              ? 'bg-primary-container border-primary/60 text-primary'
              : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/50'
          }`}
        >
          <Bot className="w-4 h-4" />
        </button>

        {/* Weekly Review Summary Button */}
        <button
          type="button"
          onClick={() => setWeeklyReviewOpen(true)}
          aria-label="Weekly Review Summary"
          title="Weekly Review Summary"
          className="inline-flex items-center justify-center w-10 h-10 lg:w-8 lg:h-8 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/50 transition-colors cursor-pointer"
        >
          <CalendarRange className="w-4 h-4" />
        </button>

        {/* Workspace Settings Button */}
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Workspace settings"
          title="Workspace settings"
          className="inline-flex items-center justify-center w-10 h-10 lg:w-8 lg:h-8 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/50 transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* Notification Bell */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label={`Notifications: ${unreadCount} escalating reminders`}
            className="relative inline-flex items-center justify-center w-10 h-10 lg:w-8 lg:h-8 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-primary/50 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-warning"
                aria-label="Escalating reminder active"
              />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-2rem))] bg-surface-container border border-outline-variant rounded-md p-3 shadow-xl z-40 flex flex-col gap-2.5">
              <div className="flex items-center justify-between border-b border-outline-variant pb-2">
                <span className="font-label text-label-sm text-on-surface uppercase tracking-wider">
                  Escalating Reminders
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant">
                  {unreadCount} active
                </span>
              </div>
              {notifications.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant py-2 text-center">
                  All clear — no active reminders or alerts.
                </p>
              ) : (
                notifications.map((n) => {
                  const acked = state.acknowledgedNotifications.includes(n.id);
                  return (
                    <div
                      key={n.id}
                      className={`p-2.5 rounded border flex items-start justify-between gap-2 ${
                        acked
                          ? 'bg-surface-container-low border-outline-variant opacity-60'
                          : 'bg-surface-container-high border-outline-variant'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-sm text-on-surface truncate">
                          {n.title}
                        </p>
                        <p className="text-body-sm text-on-surface-variant">{n.detail}</p>
                      </div>
                      {!acked && (
                        <button
                          type="button"
                          onClick={() => acknowledgeNotification(n.id)}
                          title="Acknowledge reminder"
                          className="shrink-0 p-1 rounded bg-surface-container text-on-surface-variant hover:text-success cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Context Drawer Toggle (visible on Command Center) */}
        {state.activeRoute === 'command-center' && (
          <button
            type="button"
            onClick={toggleDrawer}
            aria-label="Toggle context drawer"
            aria-expanded={state.drawerOpen}
            className="inline-flex items-center justify-center w-10 h-10 lg:w-8 lg:h-8 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-primary/50 transition-colors cursor-pointer"
          >
            {state.drawerOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>
        )}

        {/* Google Account Menu / Sign In */}
        <div className="relative" ref={accountRef}>
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                aria-label="Account menu"
                aria-expanded={accountOpen}
                className="inline-flex items-center gap-2 h-10 lg:h-8 px-1.5 sm:px-2 rounded bg-surface-container border border-outline-variant hover:border-primary/50 transition-colors cursor-pointer"
              >
                {safeAvatarUrl ? (
                  <img
                    src={safeAvatarUrl}
                    alt={user.displayName ?? 'User avatar'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 lg:w-5 lg:h-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 lg:w-5 lg:h-5 rounded-full bg-primary-container text-primary font-label text-[11px] inline-flex items-center justify-center">
                    {(user.displayName ?? user.email ?? 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden xl:inline-block font-label text-label-sm text-on-surface max-w-[110px] truncate">
                  {user.displayName?.split(' ')[0] ?? user.email?.split('@')[0] ?? 'Account'}
                </span>
              </button>

              {accountOpen && (
                <div className="absolute right-0 mt-2 w-[min(16rem,calc(100vw-2rem))] bg-[#09132E] border border-outline-variant rounded-md p-3 shadow-xl z-40 flex flex-col gap-2.5">
                  <div className="flex items-center gap-2.5 pb-2 border-b border-outline-variant">
                    {safeAvatarUrl ? (
                      <img
                        src={safeAvatarUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-primary-container text-primary font-headline text-title-sm inline-flex items-center justify-center shrink-0">
                        {(user.displayName ?? user.email ?? 'U').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="font-title text-title-sm text-on-surface truncate">
                        {user.displayName ?? 'Heimdal Account'}
                      </p>
                      <p className="text-body-sm text-on-surface-variant truncate">{user.email}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={async () => {
                      setAccountOpen(false);
                      await signOutUser();
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-warning/50 text-on-surface hover:text-warning font-label text-label-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={exitGuestMode}
              className="inline-flex items-center gap-1.5 h-10 lg:h-8 px-2.5 sm:px-3 rounded bg-primary text-on-primary hover:bg-on-primary-container font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
