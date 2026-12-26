import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  Bell,
  BookOpen,
  Bot,
  CalendarRange,
  Check,
  LogIn,
  LogOut,
  Megaphone,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  WifiOff,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAuth } from '../context/AuthContext';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { safeHttpsUrl } from '../lib/workspaceSync';
import { normalizeV2Route } from '../lib/heimdalV2Helpers';
import { V2ModuleRoute } from '../types/neuralTrack';
import { PWAInstallButton } from './PWAInstallButton';
import { openReleaseNotesModal, useHasUnseenRelease } from './ReleaseNotesModal';

const MODULE_LABELS: Record<V2ModuleRoute, string> = {
  'command-center': 'Command Center',
  intelligence: 'Heimdal AI Workspace',
  productivity: 'Productivity & Calendar',
  ventures: 'Ventures & Opportunities',
  clients: 'Clients & CRM',
  finance: 'Personal Finance',
  learning: 'Study Hub',
  wellness: 'Wellness & Fitness',
  knowledge: 'Knowledge & Capture',
  automations: 'Automations & Integrations',
  pilot: 'Heimdal AI — Pilot',
  analytics: 'Growth, Analytics & Vault',
  settings: 'Settings & Governance',
};

export const TopBar: React.FC = () => {
  const {
    state,
    setActiveRoute,
    toggleDrawer,
    pendingScopeCount,
    pendingScopeHours,
    acknowledgeNotification,
    setCommandPaletteOpen,
    setWeeklyReviewOpen,
  } = useWorkspace();

  const {
    data,
    tutorialOpen,
    tutorialStepIndex,
    startTutorial,
    setTheme,
    setQuickCaptureOpen,
    markAllNotificationsRead,
    dismissNotification,
  } = useHeimdalV2();

  const { user, signOutUser, exitGuestMode, authLoading } = useAuth();
  const { alarms, ringingAlarms } = useGoogleWorkspace();
  const isOnline = useOnlineStatus();
  const hasUnseenRelease = useHasUnseenRelease();

  const safeAvatarUrl = safeHttpsUrl(user?.photoURL);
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

  const activeModule = normalizeV2Route(state.activeRoute);

  const todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: data.preferences.timezone || undefined,
  }).format(new Date());

  const warningUnit =
    state.academicUnits.find((u) => u.tone === 'warning') ?? state.academicUnits[0];

  const legacyAlerts = [
    ...(warningUnit
      ? [
          {
            id: `unit-${warningUnit.id}`,
            title: `${warningUnit.code.split(' · ')[0]} · ${warningUnit.nextMilestone}`,
            detail: `${warningUnit.title} · ${warningUnit.dueLabel}`,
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
          },
        ]
      : []),
  ];

  const unreadLegacy = legacyAlerts.filter(
    (n) => !state.acknowledgedNotifications.includes(n.id)
  ).length;
  const unreadV2 = data.notifications.filter((n) => !n.read).length;
  const totalUnread = unreadLegacy + unreadV2;
  const pendingSyncCount = data.syncQueue.filter((q) => q.status === 'pending').length;

  return (
    <header className="glass-chrome border-b border-outline-variant px-4 lg:px-gutter-xl py-2.5 flex items-center justify-between gap-3 relative z-30">
      {/* Left Zone: Module Title, Date & Sync Status */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => setActiveRoute('command-center')}
          aria-label="Go to Heimdal Command Center"
          className="inline-flex lg:hidden items-center gap-1.5 font-headline text-title-sm text-on-surface shrink-0 cursor-pointer"
        >
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/Electric_Blue_Cosmic_God_1c2c57f0.png`}
            alt=""
            aria-hidden="true"
            className="w-7 h-7 rounded object-cover object-top border border-primary/40"
          />
        </button>
        <div className="min-w-0 flex items-center gap-2">
          <span className="font-headline text-title-sm text-on-surface truncate">
            {MODULE_LABELS[activeModule]}
          </span>
          <span className="hidden sm:inline-block h-3.5 w-px bg-outline-variant" aria-hidden="true" />
          <span className="hidden sm:inline-block font-mono text-mono-sm text-on-surface-variant tabular-nums whitespace-nowrap">
            {todayLabel}
          </span>
        </div>
        {(!isOnline || pendingSyncCount > 0) && (
          <button
            type="button"
            onClick={() => setActiveRoute('settings')}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-mono text-[11px] whitespace-nowrap cursor-pointer"
          >
            <WifiOff className="w-3 h-3" />
            <span>{!isOnline ? `Offline (${pendingSyncCount})` : `${pendingSyncCount} Syncing`}</span>
          </button>
        )}
      </div>

      {/* Center Zone: Global Search & Quick Capture */}
      <div className="hidden md:flex items-center gap-2 flex-1 max-w-md mx-2">
        <button
          type="button"
          data-tour="topbar-search"
          onClick={() => setCommandPaletteOpen(true)}
          className="flex-1 min-h-[36px] glass-input rounded-lg px-3 flex items-center justify-between gap-2 text-body-sm text-on-surface-variant hover:text-on-surface cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Search across all modules or ask command...</span>
          </span>
          <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface-variant">
            Ctrl+K
          </kbd>
        </button>

        <button
          type="button"
          data-tour="topbar-capture"
          onClick={() => setQuickCaptureOpen(true)}
          title="Universal Quick Capture (Ctrl+Shift+C)"
          className="min-h-[36px] px-3 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Capture</span>
        </button>
      </div>

      {/* Right Zone: Theme Toggle, Alerts, AI, Weekly Review, Settings, Account */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Mobile search & capture icons */}
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label="Global Search"
          className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg glass-btn text-on-surface-variant cursor-pointer"
        >
          <Search className="w-4 h-4" />
        </button>

        {alarms.some((a) => a.status !== 'dismissed') && (
          <button
            type="button"
            onClick={() => setActiveRoute('productivity')}
            title="View active alarms"
            className={`inline-flex items-center gap-1 px-2 h-8 rounded-lg font-mono text-mono-sm cursor-pointer ${
              ringingAlarms.length > 0 ? 'glass-btn-amber animate-pulse' : 'glass-btn-amber'
            }`}
          >
            <AlarmClock className="w-3.5 h-3.5" />
            <span>{alarms.filter((a) => a.status !== 'dismissed').length}</span>
          </button>
        )}

        <PWAInstallButton variant="compact" />

        {/* 3-Mode Theme Switcher: Light / Dark / God Mode */}
        <div
          role="group"
          data-tour="topbar-theme"
          aria-label="Theme mode"
          className="inline-flex items-center rounded-lg glass-panel p-0.5 gap-0.5"
        >
          <button
            type="button"
            onClick={() => setTheme('light')}
            aria-label="Light Mode"
            title="Light Mode"
            aria-pressed={data.preferences.theme === 'light'}
            className={`inline-flex items-center justify-center w-8 h-7 rounded-md cursor-pointer transition-colors ${
              data.preferences.theme === 'light'
                ? 'glass-btn-cyan text-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            aria-label="Dark Mode"
            title="Dark Mode"
            aria-pressed={data.preferences.theme === 'dark'}
            className={`inline-flex items-center justify-center w-8 h-7 rounded-md cursor-pointer transition-colors ${
              data.preferences.theme === 'dark'
                ? 'glass-btn-cyan text-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setTheme('god')}
            aria-label="God Mode"
            title="God Mode (Interactive Particles & Cosmic Backdrop)"
            aria-pressed={data.preferences.theme === 'god'}
            className={`inline-flex items-center justify-center gap-1 px-2 h-7 rounded-md font-label text-[11px] cursor-pointer transition-colors ${
              data.preferences.theme === 'god'
                ? 'glass-btn-amber text-warning'
                : 'text-on-surface-variant hover:text-warning'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">God</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setActiveRoute('intelligence')}
          aria-label="Open Heimdal AI Workspace"
          title="Open Heimdal AI Workspace"
          className={`hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer ${
            activeModule === 'intelligence' || activeModule === 'pilot'
              ? 'glass-btn-cyan text-primary'
              : 'glass-btn text-on-surface-variant hover:text-primary'
          }`}
        >
          <Bot className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => openReleaseNotesModal('updates')}
          aria-label={hasUnseenRelease ? "What's New — unread update notes" : "What's New & Release Notes"}
          title="What's New & Release Notes"
          className="relative hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-primary cursor-pointer"
        >
          <Megaphone className="w-4 h-4" />
          {hasUnseenRelease && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-warning" />
          )}
        </button>

        <button
          type="button"
          onClick={() => startTutorial(tutorialStepIndex || 0)}
          aria-label="Open Step-by-Step Feature Guide"
          title="Step-by-Step Feature Guide"
          className={`hidden sm:inline-flex items-center justify-center gap-1.5 px-2.5 h-8 rounded-lg font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0 ${
            tutorialOpen
              ? 'glass-btn-cyan text-primary'
              : 'glass-btn text-on-surface-variant hover:text-primary'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xl:inline">Guide</span>
        </button>

        <button
          type="button"
          onClick={() => setWeeklyReviewOpen(true)}
          aria-label="Weekly Review Summary"
          title="Weekly Review Summary"
          className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-primary cursor-pointer"
        >
          <CalendarRange className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('settings')}
          aria-label="Settings & Governance"
          title="Settings & Governance"
          className={`hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer ${
            activeModule === 'settings'
              ? 'glass-btn-cyan text-primary'
              : 'glass-btn text-on-surface-variant hover:text-primary'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label={`Notifications: ${totalUnread} unread`}
            className="relative inline-flex items-center justify-center w-9 h-9 lg:w-8 lg:h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {totalUnread > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-warning" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] glass-modal rounded-xl p-3 z-40 flex flex-col gap-2.5 max-h-[70vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-outline-variant pb-2">
                <span className="font-label text-label-sm text-on-surface uppercase tracking-wider">
                  Notifications ({totalUnread})
                </span>
                {unreadV2 > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {legacyAlerts.length === 0 && data.notifications.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant py-3 text-center">
                  All clear — no active reminders or alerts.
                </p>
              ) : (
                <>
                  {legacyAlerts.map((n) => {
                    const acked = state.acknowledgedNotifications.includes(n.id);
                    return (
                      <div
                        key={n.id}
                        className={`p-2.5 rounded-lg flex items-start justify-between gap-2 ${
                          acked ? 'opacity-60 glass-panel' : 'glass-tint-amber'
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
                            className="shrink-0 p-1 rounded glass-btn text-on-surface-variant hover:text-success cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {data.notifications.slice(0, 10).map((n) => (
                    <div
                      key={n.id}
                      className={`p-2.5 rounded-lg flex items-start justify-between gap-2 glass-panel ${
                        n.read ? 'opacity-65' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (n.route) setActiveRoute(n.route);
                          setNotifOpen(false);
                        }}
                        className="min-w-0 text-left flex-1 cursor-pointer"
                      >
                        <p className="font-title text-title-sm text-on-surface truncate">
                          {n.title}
                        </p>
                        <p className="text-body-sm text-on-surface-variant">{n.message}</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => dismissNotification(n.id)}
                        title="Dismiss"
                        className="shrink-0 p-1 rounded glass-btn text-on-surface-variant hover:text-on-surface cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

        {/* Context Drawer Toggle on Command Center */}
        {activeModule === 'command-center' && (
          <button
            type="button"
            onClick={toggleDrawer}
            aria-label="Toggle context drawer"
            aria-expanded={state.drawerOpen}
            className="hidden xl:inline-flex items-center justify-center w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            {state.drawerOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>
        )}

        {/* Account Menu */}
        <div className="relative" ref={accountRef}>
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                aria-label="Account menu"
                aria-expanded={accountOpen}
                className="inline-flex items-center gap-2 h-9 lg:h-8 px-2 rounded-lg glass-btn cursor-pointer"
              >
                {safeAvatarUrl ? (
                  <img
                    src={safeAvatarUrl}
                    alt={user.displayName ?? 'User avatar'}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-full bg-primary-container text-primary font-label text-[11px] inline-flex items-center justify-center">
                    {(user.displayName ?? user.email ?? 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden xl:inline-block font-label text-label-sm text-on-surface max-w-[100px] truncate">
                  {user.displayName?.split(' ')[0] ?? user.email?.split('@')[0] ?? 'Account'}
                </span>
              </button>

              {accountOpen && (
                <div className="absolute right-0 mt-2 w-[min(16rem,calc(100vw-2rem))] glass-modal rounded-xl p-3 z-40 flex flex-col gap-2.5">
                  <div className="flex items-center gap-2.5 pb-2 border-b border-outline-variant">
                    {safeAvatarUrl ? (
                      <img
                        src={safeAvatarUrl}
                        alt=""
                        aria-hidden="true"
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
                      {user.agentProfile && (
                        <p className="font-mono text-[11px] text-primary mt-0.5 truncate">
                          AI Agent · ${user.agentProfile.subscription.priceUsd}/mo Pass
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      setActiveRoute('settings');
                    }}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-lg glass-btn text-on-surface font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Preferences &amp; Security</span>
                  </button>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={async () => {
                      setAccountOpen(false);
                      await signOutUser();
                    }}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-lg glass-btn-amber font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 h-9 lg:h-8 px-2.5 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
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
