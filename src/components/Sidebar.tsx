import React from 'react';
import {
  LayoutDashboard,
  Bot,
  CalendarCheck,
  Rocket,
  Briefcase,
  Wallet,
  GraduationCap,
  Dumbbell,
  Network,
  Workflow,
  BarChart3,
  Settings,
  Lock,
  MonitorSmartphone,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { usePilot } from '../context/PilotContext';
import { normalizeV2Route } from '../lib/heimdalV2Helpers';
import { AI_PERMISSION_LEVELS, V2ModuleRoute } from '../types/neuralTrack';

export const Sidebar: React.FC = () => {
  const {
    state,
    setActiveRoute,
    toggleFocusLock,
    lockedProjectProgress,
    pendingScopeCount,
  } = useWorkspace();
  const { data, updatePreferences } = useHeimdalV2();
  const { pendingApprovals } = usePilot();
  const { user } = useAuth();

  const collapsed = data.preferences.sidebarCollapsed;
  const rawActiveV2 = normalizeV2Route(state.activeRoute);
  const activeV2 = rawActiveV2 === 'pilot' ? 'intelligence' : rawActiveV2;

  const unprocessedCaptures = data.captureItems.filter((c) => c.status === 'unprocessed').length;
  const dueFlashcards = data.flashcards.filter(
    (c) => new Date(c.nextReviewAt).getTime() <= Date.now()
  ).length;
  const activeWorkflows = data.automationWorkflows.filter((w) => w.enabled).length;

  const groups: {
    title: string;
    items: {
      id: V2ModuleRoute;
      label: string;
      icon: React.FC<{ className?: string }>;
      badge?: string | number | null;
    }[];
  }[] = [
    {
      title: 'Core',
      items: [
        { id: 'command-center', label: 'Command Center', icon: LayoutDashboard },
        {
          id: 'intelligence',
          label: 'Heimdal AI',
          icon: Bot,
          badge: pendingApprovals.length || null,
        },
        {
          id: 'productivity',
          label: 'Productivity',
          icon: CalendarCheck,
          badge:
            data.scheduleProposals.filter((p) => p.status === 'pending').length || null,
        },
        {
          id: 'remote',
          label: 'Remote Desktop',
          icon: MonitorSmartphone,
        },
      ],
    },
    {
      title: 'Business',
      items: [
        {
          id: 'ventures',
          label: 'Ventures & Ideas',
          icon: Rocket,
          badge: state.ventures.length + data.opportunities.length || null,
        },
        {
          id: 'clients',
          label: 'Clients & CRM',
          icon: Briefcase,
          badge: pendingScopeCount + data.crmContacts.length || null,
        },
        {
          id: 'finance',
          label: 'Finance',
          icon: Wallet,
          badge: data.transactions.length || null,
        },
      ],
    },
    {
      title: 'Growth & Systems',
      items: [
        {
          id: 'learning',
          label: 'Study Hub',
          icon: GraduationCap,
          badge: dueFlashcards || (state.academicUnits.length + data.onlineCourses.length) || null,
        },
        {
          id: 'wellness',
          label: 'Wellness',
          icon: Dumbbell,
          badge: state.habits.length || null,
        },
        {
          id: 'knowledge',
          label: 'Knowledge & Capture',
          icon: Network,
          badge: unprocessedCaptures || null,
        },
        {
          id: 'automations',
          label: 'Automations',
          icon: Workflow,
          badge: activeWorkflows || null,
        },
        { id: 'analytics', label: 'Analytics & Vault', icon: BarChart3 },
        { id: 'settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  return (
    <aside
      className={`hidden lg:flex shrink-0 min-h-screen glass-chrome border-r border-outline-variant flex-col justify-between transition-all duration-200 ${
        collapsed ? 'w-[76px] p-2.5' : 'w-[248px] p-3.5'
      }`}
    >
      <div className="flex flex-col gap-3.5">
        {/* Brand Header & Collapse Toggle */}
        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          <button
            type="button"
            onClick={() => setActiveRoute('command-center')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-primary rounded min-w-0 cursor-pointer"
          >
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/Electric_Blue_Cosmic_God_1c2c57f0.png`}
              alt="Heimdal"
              className="w-8 h-8 rounded object-cover object-top border border-primary/40 shrink-0"
            />
            {!collapsed && (
              <div className="min-w-0">
                <span className="block font-headline text-headline-md text-on-surface tracking-tight leading-none">
                  Heimdal
                </span>
                <span className="block font-mono text-[10px] text-on-surface-variant mt-0.5 truncate">
                  {user?.agentProfile
                    ? `@${user.agentProfile.handle} · $29 Pass`
                    : `${AI_PERMISSION_LEVELS[data.preferences.aiPermissionLevel].short} AI`}
                </span>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => updatePreferences({ sidebarCollapsed: !collapsed })}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-7 h-7 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Focus Lock Switch */}
        {!collapsed ? (
          <div
            className={`rounded-xl p-2.5 flex items-center justify-between gap-2 transition-all duration-150 ${
              state.focusLockActive ? 'glass-tint-cyan focus-card-glow' : 'glass-tint-slate'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  state.focusLockActive ? 'bg-primary' : 'bg-outline'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <span className="block font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
                  Focus Lock
                </span>
                <span className="block font-mono text-mono-sm text-on-surface">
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
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                state.focusLockActive ? 'bg-primary' : 'bg-surface-container-highest'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                  state.focusLockActive
                    ? 'translate-x-4 bg-on-primary'
                    : 'translate-x-1 bg-on-surface-variant'
                }`}
              />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={toggleFocusLock}
            title={`Focus Lock (${state.focusLockActive ? 'Active' : 'Paused'})`}
            className={`w-full py-2 rounded-lg flex items-center justify-center cursor-pointer ${
              state.focusLockActive ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            <Lock className="w-4 h-4" />
          </button>
        )}

        {/* 12-Module Navigation Groups */}
        <nav data-tour="sidebar-nav" aria-label="Heimdal Modules" className="flex flex-col gap-3">
          {groups.map((group) => (
            <div key={group.title} className="flex flex-col gap-1">
              {!collapsed && (
                <span className="px-2.5 font-label text-[10px] uppercase tracking-wider text-on-surface-variant">
                  {group.title}
                </span>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeV2 === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed ? item.label : undefined}
                    onClick={() => setActiveRoute(item.id)}
                    className={`w-full flex items-center ${
                      collapsed ? 'justify-center px-2' : 'justify-between px-2.5'
                    } py-2 rounded-lg text-left transition-all duration-150 cursor-pointer ${
                      isActive
                        ? 'glass-btn-cyan text-primary'
                        : 'border border-transparent text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-[17px] h-[17px] shrink-0" />
                      {!collapsed && (
                        <span className="font-label text-label-lg truncate">{item.label}</span>
                      )}
                    </span>
                    {!collapsed && item.badge !== null && item.badge !== undefined && (
                      <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Primary Focus Progress Card */}
      {!collapsed && (
        <button
          type="button"
          onClick={() => setActiveRoute('command-center')}
          className="mt-4 glass-panel rounded-xl p-3 flex flex-col gap-2 text-left hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="font-label text-[11px] text-on-surface-variant uppercase tracking-wider truncate">
              Focus · {state.settings.primaryFocusCategory}
            </span>
            <Lock className="w-3.5 h-3.5 text-primary shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2 w-full">
            <span className="font-title text-title-sm text-on-surface truncate">
              {state.settings.lockedProjectTitle}
            </span>
            <span className="font-mono text-mono-sm text-primary tabular-nums">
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
      )}
    </aside>
  );
};
