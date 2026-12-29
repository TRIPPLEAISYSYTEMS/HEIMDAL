import React from 'react';
import {
  Activity,
  AlarmClock,
  BarChart3,
  BookOpen,
  Bot,
  Brain,
  Calendar,
  CalendarCheck,
  CalendarRange,
  CheckSquare,
  Clock,
  Cloud,
  Cpu,
  Dumbbell,
  Eye,
  FileText,
  FolderKanban,
  GitBranch,
  GraduationCap,
  HeartPulse,
  History,
  Inbox,
  Laptop,
  Layers,
  LayoutDashboard,
  Lightbulb,
  Lock,
  Megaphone,
  MessageSquare,
  Mic,
  MonitorUp,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Printer,
  Rocket,
  ScrollText,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Sunset,
  Target,
  Timer,
  Trophy,
  Unlock,
  Users,
  Vault,
  Wallet,
  Workflow,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { usePilot } from '../context/PilotContext';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { useSectionNav } from '../context/SectionNavContext';
import { normalizeV2Route } from '../lib/heimdalV2Helpers';
import {
  AI_PERMISSION_LEVELS,
  type AIPermissionLevel,
  type CurrencyCode,
  type V2ModuleRoute,
} from '../types/neuralTrack';
import { openReleaseNotesModal } from './ReleaseNotesModal';

const COMMON_TIMEZONES = [
  'Africa/Nairobi',
  'UTC',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Dubai',
  'Asia/Singapore',
];

interface SubsectionItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  count?: number | null;
  alert?: boolean;
  active: boolean;
  onSelect: () => void;
}

export const Sidebar: React.FC = () => {
  const {
    state,
    setActiveRoute,
    toggleFocusLock,
    toggleDrawer,
    setTunnelVisionOpen,
    setWeeklyReviewOpen,
    lockedProjectProgress,
    pendingScopeCount,
  } = useWorkspace();
  const {
    data,
    updatePreferences,
    setTheme,
    setAIPermissionLevel,
    setQuickCaptureOpen,
  } = useHeimdalV2();
  const { devices, pendingApprovals, remoteSessions } = usePilot();
  const { addPlatformAlarm } = useGoogleWorkspace();
  const {
    subTabs,
    setSubTab,
    briefingPeriod,
    setBriefingPeriod,
    jumpToCommandSection,
  } = useSectionNav();

  const collapsed = data.preferences.sidebarCollapsed;
  const rawActiveV2 = normalizeV2Route(state.activeRoute);
  const activeV2: V2ModuleRoute = rawActiveV2 === 'pilot' ? 'intelligence' : rawActiveV2;

  const unprocessedCaptures = data.captureItems.filter((c) => c.status === 'unprocessed').length;
  const dueFlashcards = data.flashcards.filter(
    (c) => new Date(c.nextReviewAt).getTime() <= Date.now()
  ).length;
  const pendingProposals = data.scheduleProposals.filter((p) => p.status === 'pending').length;
  const unresolvedSync =
    data.syncConflicts.filter((c) => !c.resolved).length +
    data.syncQueue.filter((q) => q.status === 'pending').length;
  const activeWorkflows = data.automationWorkflows.filter((w) => w.enabled).length;
  const onlineDevices = devices.filter((d) => d.online).length;

  let sectionTitle = 'Command Center';
  let sectionSubtitle = 'Daily focus & overview';
  let subsections: SubsectionItem[] = [];

  if (activeV2 === 'command-center') {
    sectionTitle = 'Command Center';
    sectionSubtitle = 'Focus, briefings & overview';
    subsections = [
      {
        id: 'focus',
        label: 'Focus & Priorities',
        icon: Target,
        active: subTabs['command-center'] === 'focus',
        onSelect: () => jumpToCommandSection('focus'),
      },
      {
        id: 'briefing',
        label: 'Daily Briefing',
        icon: Sun,
        active: subTabs['command-center'] === 'briefing',
        onSelect: () => jumpToCommandSection('briefing'),
      },
      {
        id: 'matrix',
        label: 'Priority Matrix',
        icon: Layers,
        count: state.priorityTasks.length || null,
        active: subTabs['command-center'] === 'matrix',
        onSelect: () => jumpToCommandSection('matrix'),
      },
      {
        id: 'snapshots',
        label: 'Domain Snapshots',
        icon: LayoutDashboard,
        active: subTabs['command-center'] === 'snapshots',
        onSelect: () => jumpToCommandSection('snapshots'),
      },
    ];
  } else if (activeV2 === 'productivity') {
    sectionTitle = 'Productivity';
    sectionSubtitle = 'Calendar, tasks & alarms';
    subsections = [
      {
        id: 'calendar',
        label: 'Calendar',
        icon: Calendar,
        count: pendingProposals || null,
        active: subTabs.productivity === 'calendar',
        onSelect: () => setSubTab('productivity', 'calendar'),
      },
      {
        id: 'tasks',
        label: 'Tasks & Alarms',
        icon: CheckSquare,
        count: state.priorityTasks.filter((t) => !t.completed).length || null,
        active: subTabs.productivity === 'tasks',
        onSelect: () => setSubTab('productivity', 'tasks'),
      },
      {
        id: 'google',
        label: 'Google Sync',
        icon: Cloud,
        active: subTabs.productivity === 'google',
        onSelect: () => setSubTab('productivity', 'google'),
      },
    ];
  } else if (activeV2 === 'intelligence') {
    sectionTitle = 'Heimdal AI';
    sectionSubtitle = 'Chat, devices & models';
    subsections = [
      {
        id: 'chat',
        label: 'Chat',
        icon: MessageSquare,
        active: subTabs.intelligence === 'chat',
        onSelect: () => setSubTab('intelligence', 'chat'),
      },
      {
        id: 'devices',
        label: 'Devices',
        icon: Laptop,
        count: devices.length || null,
        active: subTabs.intelligence === 'devices',
        onSelect: () => setSubTab('intelligence', 'devices'),
      },
      {
        id: 'approvals',
        label: 'Approvals',
        icon: ShieldCheck,
        count: pendingApprovals.length || null,
        alert: pendingApprovals.length > 0,
        active: subTabs.intelligence === 'approvals',
        onSelect: () => setSubTab('intelligence', 'approvals'),
      },
      {
        id: 'voice',
        label: 'Voice',
        icon: Mic,
        active: subTabs.intelligence === 'voice',
        onSelect: () => setSubTab('intelligence', 'voice'),
      },
      {
        id: 'audit',
        label: 'Audit',
        icon: History,
        active: subTabs.intelligence === 'audit',
        onSelect: () => setSubTab('intelligence', 'audit'),
      },
      {
        id: 'library',
        label: 'Models & Keys',
        icon: Cpu,
        active: subTabs.intelligence === 'library',
        onSelect: () => setSubTab('intelligence', 'library'),
      },
      {
        id: 'memory',
        label: 'Memory',
        icon: Brain,
        count: data.memories.length || null,
        active: subTabs.intelligence === 'memory',
        onSelect: () => setSubTab('intelligence', 'memory'),
      },
      {
        id: 'usage',
        label: 'Usage',
        icon: BarChart3,
        active: subTabs.intelligence === 'usage',
        onSelect: () => setSubTab('intelligence', 'usage'),
      },
    ];
  } else if (activeV2 === 'knowledge') {
    sectionTitle = 'Notes & Capture';
    sectionSubtitle = 'Inbox, notes & links';
    subsections = [
      {
        id: 'inbox',
        label: 'Capture Inbox',
        icon: Inbox,
        count: unprocessedCaptures || null,
        active: subTabs.knowledge === 'inbox',
        onSelect: () => setSubTab('knowledge', 'inbox'),
      },
      {
        id: 'notes',
        label: 'Knowledge Notes',
        icon: FileText,
        count: data.notes.length || null,
        active: subTabs.knowledge === 'notes',
        onSelect: () => setSubTab('knowledge', 'notes'),
      },
      {
        id: 'graph',
        label: 'Graph View',
        icon: Network,
        active: subTabs.knowledge === 'graph',
        onSelect: () => setSubTab('knowledge', 'graph'),
      },
    ];
  } else if (activeV2 === 'ventures') {
    sectionTitle = 'Ventures & Ideas';
    sectionSubtitle = 'Portfolio & pipeline';
    const isWaitlist = state.activeRoute === 'waitlist';
    subsections = [
      {
        id: 'portfolio',
        label: 'Portfolio',
        icon: Rocket,
        count: state.ventures.length || null,
        active: !isWaitlist && subTabs.ventures === 'portfolio',
        onSelect: () => {
          setActiveRoute('ventures');
          setSubTab('ventures', 'portfolio');
        },
      },
      {
        id: 'opportunities',
        label: 'Opportunities',
        icon: Lightbulb,
        count: data.opportunities.length || null,
        active: !isWaitlist && subTabs.ventures === 'opportunities',
        onSelect: () => {
          setActiveRoute('ventures');
          setSubTab('ventures', 'opportunities');
        },
      },
      {
        id: 'waitlist',
        label: 'Idea Incubator',
        icon: Clock,
        count: state.waitlistIdeas.length || null,
        active: isWaitlist,
        onSelect: () => setActiveRoute('waitlist'),
      },
    ];
  } else if (activeV2 === 'clients') {
    sectionTitle = 'Clients & CRM';
    sectionSubtitle = 'Deals, delivery & copilot';
    subsections = [
      {
        id: 'crm',
        label: 'CRM Pipeline',
        icon: Users,
        count: data.crmContacts.length || null,
        active: subTabs.clients === 'crm',
        onSelect: () => setSubTab('clients', 'crm'),
      },
      {
        id: 'projects',
        label: 'Client Projects',
        icon: FolderKanban,
        count: state.clientProjects.length || null,
        alert: pendingScopeCount > 0,
        active: subTabs.clients === 'projects',
        onSelect: () => setSubTab('clients', 'projects'),
      },
      {
        id: 'copilot',
        label: 'Client Copilot',
        icon: Bot,
        active: subTabs.clients === 'copilot',
        onSelect: () => setSubTab('clients', 'copilot'),
      },
    ];
  } else if (activeV2 === 'finance') {
    sectionTitle = 'Finance';
    sectionSubtitle = 'Cashflow & accounts';
    subsections = [
      {
        id: 'overview',
        label: 'Overview',
        icon: Wallet,
        active: subTabs.finance === 'overview',
        onSelect: () => setSubTab('finance', 'overview'),
      },
      {
        id: 'ledger',
        label: 'Ledger',
        icon: ScrollText,
        count: data.transactions.length || null,
        active: subTabs.finance === 'ledger',
        onSelect: () => setSubTab('finance', 'ledger'),
      },
      {
        id: 'accounts',
        label: 'Accounts & Budgets',
        icon: Layers,
        count: data.financialAccounts.length || null,
        active: subTabs.finance === 'accounts',
        onSelect: () => setSubTab('finance', 'accounts'),
      },
    ];
  } else if (activeV2 === 'learning') {
    sectionTitle = 'Study Hub';
    sectionSubtitle = 'Courses, recall & quizzes';
    subsections = [
      {
        id: 'courses',
        label: 'Courses & Units',
        icon: GraduationCap,
        count: state.academicUnits.length + data.onlineCourses.length || null,
        active: subTabs.learning === 'courses',
        onSelect: () => setSubTab('learning', 'courses'),
      },
      {
        id: 'flashcards',
        label: 'Flashcards',
        icon: BookOpen,
        count: dueFlashcards || null,
        active: subTabs.learning === 'flashcards',
        onSelect: () => setSubTab('learning', 'flashcards'),
      },
      {
        id: 'quizzes',
        label: 'Quizzes',
        icon: CheckSquare,
        count: data.quizzes.length || null,
        active: subTabs.learning === 'quizzes',
        onSelect: () => setSubTab('learning', 'quizzes'),
      },
    ];
  } else if (activeV2 === 'wellness') {
    sectionTitle = 'Wellness';
    sectionSubtitle = 'Habits, training & recovery';
    subsections = [
      {
        id: 'habits',
        label: 'Daily Habits',
        icon: Activity,
        count: state.habits.length || null,
        active: subTabs.wellness === 'habits',
        onSelect: () => setSubTab('wellness', 'habits'),
      },
      {
        id: 'workouts',
        label: 'Workouts',
        icon: Dumbbell,
        active: subTabs.wellness === 'workouts',
        onSelect: () => setSubTab('wellness', 'workouts'),
      },
      {
        id: 'nutrition_sleep',
        label: 'Nutrition & Sleep',
        icon: HeartPulse,
        active: subTabs.wellness === 'nutrition_sleep',
        onSelect: () => setSubTab('wellness', 'nutrition_sleep'),
      },
    ];
  } else if (activeV2 === 'automations') {
    sectionTitle = 'Automations';
    sectionSubtitle = 'Rules & webhooks';
    subsections = [
      {
        id: 'workflows',
        label: 'Workflows',
        icon: Workflow,
        count: activeWorkflows || null,
        active: subTabs.automations === 'workflows',
        onSelect: () => setSubTab('automations', 'workflows'),
      },
      {
        id: 'integrations',
        label: 'Integrations',
        icon: Zap,
        active: subTabs.automations === 'integrations',
        onSelect: () => setSubTab('automations', 'integrations'),
      },
    ];
  } else if (activeV2 === 'remote') {
    sectionTitle = 'Remote Desktop';
    sectionSubtitle = 'Screen mirror & control';
    subsections = [
      {
        id: 'connect',
        label: 'Paired Devices',
        icon: Laptop,
        count: onlineDevices || null,
        active: subTabs.remote === 'connect',
        onSelect: () => setSubTab('remote', 'connect'),
      },
      {
        id: 'share',
        label: 'Share This Device',
        icon: MonitorUp,
        active: subTabs.remote === 'share',
        onSelect: () => setSubTab('remote', 'share'),
      },
      {
        id: 'sessions',
        label: 'Active Sessions',
        icon: Eye,
        count: remoteSessions.length || null,
        active: subTabs.remote === 'sessions',
        onSelect: () => setSubTab('remote', 'sessions'),
      },
    ];
  } else if (activeV2 === 'analytics') {
    sectionTitle = 'Analytics & Vault';
    sectionSubtitle = 'Metrics, goals & archive';
    const isHistory = state.activeRoute === 'history';
    subsections = [
      {
        id: 'analytics',
        label: 'Analytics',
        icon: BarChart3,
        active: !isHistory && subTabs.analytics === 'analytics',
        onSelect: () => {
          setActiveRoute('analytics');
          setSubTab('analytics', 'analytics');
        },
      },
      {
        id: 'goals',
        label: 'Goals & Skills',
        icon: Target,
        count: data.goals.length || null,
        active: !isHistory && subTabs.analytics === 'goals',
        onSelect: () => {
          setActiveRoute('analytics');
          setSubTab('analytics', 'goals');
        },
      },
      {
        id: 'reviews',
        label: 'Reviews',
        icon: CalendarCheck,
        active: !isHistory && subTabs.analytics === 'reviews',
        onSelect: () => {
          setActiveRoute('analytics');
          setSubTab('analytics', 'reviews');
        },
      },
      {
        id: 'vault',
        label: 'Vault',
        icon: Vault,
        active: !isHistory && subTabs.analytics === 'vault',
        onSelect: () => {
          setActiveRoute('analytics');
          setSubTab('analytics', 'vault');
        },
      },
      {
        id: 'history',
        label: 'Achievements',
        icon: Trophy,
        active: isHistory,
        onSelect: () => setActiveRoute('history'),
      },
    ];
  } else if (activeV2 === 'settings') {
    sectionTitle = 'Settings';
    sectionSubtitle = 'Preferences & governance';
    subsections = [
      {
        id: 'general',
        label: 'Preferences',
        icon: Sliders,
        active: subTabs.settings === 'general',
        onSelect: () => setSubTab('settings', 'general'),
      },
      {
        id: 'ai',
        label: 'AI & Providers',
        icon: Bot,
        active: subTabs.settings === 'ai',
        onSelect: () => setSubTab('settings', 'ai'),
      },
      {
        id: 'weights',
        label: 'Priority Weights',
        icon: Layers,
        active: subTabs.settings === 'weights',
        onSelect: () => setSubTab('settings', 'weights'),
      },
      {
        id: 'sync',
        label: 'Sync & Queue',
        icon: GitBranch,
        count: unresolvedSync || null,
        alert: unresolvedSync > 0,
        active: subTabs.settings === 'sync',
        onSelect: () => setSubTab('settings', 'sync'),
      },
      {
        id: 'audit',
        label: 'Audit Log',
        icon: History,
        count: data.auditLogs.length || null,
        active: subTabs.settings === 'audit',
        onSelect: () => setSubTab('settings', 'audit'),
      },
      {
        id: 'privacy',
        label: 'Privacy & Legal',
        icon: Shield,
        active: subTabs.settings === 'privacy',
        onSelect: () => setSubTab('settings', 'privacy'),
      },
    ];
  }

  return (
    <aside
      aria-label={`${sectionTitle} subsections and tweaks`}
      className={`hidden lg:flex shrink-0 lg:sticky lg:top-24 lg:h-[calc(100vh-6rem)] lg:overflow-y-auto glass-chrome border-r border-outline-variant flex-col justify-between transition-all duration-200 ${
        collapsed ? 'w-[60px] p-2' : 'w-[244px] p-4'
      }`}
    >
      <div className="flex flex-col gap-5">
        {/* Section Heading & Collapse Toggle */}
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-outline-variant/70">
          {!collapsed && (
            <div className="min-w-0">
              <h2 className="font-headline text-[15px] font-semibold text-on-surface leading-tight truncate">
                {sectionTitle}
              </h2>
              <p className="text-[12px] text-on-surface-variant mt-0.5 truncate">
                {sectionSubtitle}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => updatePreferences({ sidebarCollapsed: !collapsed })}
            title={collapsed ? 'Expand section panel' : 'Collapse section panel'}
            aria-label={collapsed ? 'Expand section panel' : 'Collapse section panel'}
            className={`w-7 h-7 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer ${
              collapsed ? 'mx-auto' : ''
            }`}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Section Subsections */}
        {subsections.length > 0 && (
          <nav aria-label={`${sectionTitle} subsections`} className="flex flex-col gap-1">
            {!collapsed && (
              <span className="px-2 pb-1 text-[11px] font-medium text-on-surface-variant tracking-wide">
                Subsections
              </span>
            )}
            {subsections.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  aria-current={item.active ? 'true' : undefined}
                  onClick={item.onSelect}
                  className={`w-full flex items-center ${
                    collapsed ? 'justify-center px-2' : 'justify-between px-2.5'
                  } py-2 rounded-lg text-left transition-colors cursor-pointer ${
                    item.active
                      ? 'bg-primary-container text-on-primary-container font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        item.active ? 'text-primary' : item.alert ? 'text-warning' : ''
                      }`}
                    />
                    {!collapsed && <span className="text-[13px] truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.count !== null && item.count !== undefined && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        item.alert
                          ? 'text-warning font-semibold'
                          : item.active
                          ? 'text-primary'
                          : 'text-on-surface-variant'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Section Tweaks & Minor Settings */}
        {!collapsed ? (
          <div className="flex flex-col gap-3 pt-4 border-t border-outline-variant/70">
            <span className="px-1 text-[11px] font-medium text-on-surface-variant tracking-wide">
              Quick tweaks
            </span>

            {/* Focus Lock toggle on relevant views */}
            {(activeV2 === 'command-center' ||
              activeV2 === 'productivity' ||
              activeV2 === 'learning' ||
              activeV2 === 'wellness') && (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="inline-flex items-center gap-2 text-[12px] text-on-surface min-w-0">
                  {state.focusLockActive ? (
                    <Lock className="w-3.5 h-3.5 text-primary shrink-0" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
                  )}
                  <span className="truncate">Focus Lock</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={state.focusLockActive}
                  aria-label="Toggle Focus Lock"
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
            )}

            {/* Command Center specific tweaks */}
            {activeV2 === 'command-center' && (
              <>
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[12px] text-on-surface truncate">Auto Briefings</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={data.preferences.autoBriefingsEnabled}
                    aria-label="Toggle Auto Briefings"
                    onClick={() =>
                      updatePreferences({
                        autoBriefingsEnabled: !data.preferences.autoBriefingsEnabled,
                      })
                    }
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      data.preferences.autoBriefingsEnabled
                        ? 'bg-primary'
                        : 'bg-surface-container-highest'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                        data.preferences.autoBriefingsEnabled
                          ? 'translate-x-4 bg-on-primary'
                          : 'translate-x-1 bg-on-surface-variant'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[12px] text-on-surface truncate">Task Context Drawer</span>
                  <button
                    type="button"
                    onClick={toggleDrawer}
                    aria-label="Toggle context drawer"
                    className="h-7 px-2 rounded-md glass-btn text-[11px] font-medium text-on-surface inline-flex items-center gap-1 cursor-pointer"
                  >
                    {state.drawerOpen ? (
                      <>
                        <PanelRightClose className="w-3 h-3" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <PanelRightOpen className="w-3 h-3" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-col gap-1.5 px-1">
                  <span className="text-[11px] text-on-surface-variant">Briefing window</span>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-surface-container-high border border-outline-variant">
                    <button
                      type="button"
                      onClick={() => setBriefingPeriod('morning')}
                      className={`h-7 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        briefingPeriod === 'morning'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <Sun className="w-3 h-3" />
                      <span>Morning</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBriefingPeriod('evening')}
                      className={`h-7 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        briefingPeriod === 'evening'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <Sunset className="w-3 h-3" />
                      <span>Evening</span>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setTunnelVisionOpen(true)}
                  className="w-full min-h-[36px] px-3 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Timer className="w-3.5 h-3.5" />
                  <span>Start Focus Timer</span>
                </button>
              </>
            )}

            {/* Productivity tweaks */}
            {activeV2 === 'productivity' && (
              <>
                <label className="flex flex-col gap-1 px-1">
                  <span className="text-[11px] text-on-surface-variant">Timezone</span>
                  <select
                    value={data.preferences.timezone}
                    onChange={(e) => updatePreferences({ timezone: e.target.value })}
                    className="w-full glass-input rounded-lg px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    addPlatformAlarm(
                      'Focus Check-in',
                      new Date(Date.now() + 15 * 60 * 1000).toISOString(),
                      false
                    )
                  }
                  className="w-full min-h-[36px] px-3 rounded-lg glass-btn-amber font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <AlarmClock className="w-3.5 h-3.5" />
                  <span>Quick +15m Alarm</span>
                </button>
              </>
            )}

            {/* Heimdal AI & Automations permission level tweak */}
            {(activeV2 === 'intelligence' || activeV2 === 'automations' || activeV2 === 'settings') && (
              <label className="flex flex-col gap-1 px-1">
                <span className="text-[11px] text-on-surface-variant">AI permission level</span>
                <select
                  value={data.preferences.aiPermissionLevel}
                  onChange={(e) => setAIPermissionLevel(Number(e.target.value) as AIPermissionLevel)}
                  className="w-full glass-input rounded-lg px-2.5 py-1.5 text-[12px]"
                >
                  {([1, 2, 3, 4] as AIPermissionLevel[]).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      L{lvl} · {AI_PERMISSION_LEVELS[lvl].short}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Currency tweak for Finance, Clients, Settings */}
            {(activeV2 === 'finance' || activeV2 === 'clients' || activeV2 === 'settings') && (
              <label className="flex flex-col gap-1 px-1">
                <span className="text-[11px] text-on-surface-variant">Primary currency</span>
                <select
                  value={data.preferences.primaryCurrency}
                  onChange={(e) =>
                    updatePreferences({ primaryCurrency: e.target.value as CurrencyCode })
                  }
                  className="w-full glass-input rounded-lg px-2.5 py-1.5 font-mono text-[12px]"
                >
                  {(['KES', 'USD', 'EUR', 'GBP'] as CurrencyCode[]).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Notes quick capture */}
            {activeV2 === 'knowledge' && (
              <button
                type="button"
                onClick={() => setQuickCaptureOpen(true)}
                className="w-full min-h-[36px] px-3 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Quick Capture</span>
              </button>
            )}

            {/* Ventures focus jump */}
            {activeV2 === 'ventures' && (
              <button
                type="button"
                onClick={() => setActiveRoute('command-center')}
                className="w-full min-h-[36px] px-3 rounded-lg glass-btn font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Target className="w-3.5 h-3.5 text-primary" />
                <span>Manage Focus Lock</span>
              </button>
            )}

            {/* Wellness timer */}
            {activeV2 === 'wellness' && (
              <button
                type="button"
                onClick={() => setTunnelVisionOpen(true)}
                className="w-full min-h-[36px] px-3 rounded-lg glass-btn font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Timer className="w-3.5 h-3.5 text-primary" />
                <span>Session Timer</span>
              </button>
            )}

            {/* Remote Desktop quick link */}
            {activeV2 === 'remote' && (
              <div className="flex flex-col gap-2 px-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-on-surface-variant">Online devices</span>
                  <span className="font-mono text-on-surface tabular-nums">
                    {onlineDevices}/{devices.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveRoute('intelligence');
                    setSubTab('intelligence', 'devices');
                  }}
                  className="w-full min-h-[34px] px-3 rounded-lg glass-btn font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Laptop className="w-3.5 h-3.5 text-primary" />
                  <span>Manage Paired Devices</span>
                </button>
              </div>
            )}

            {/* Analytics quick actions */}
            {activeV2 === 'analytics' && (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setWeeklyReviewOpen(true)}
                  className="w-full min-h-[34px] px-3 rounded-lg glass-btn font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CalendarRange className="w-3.5 h-3.5 text-primary" />
                  <span>Weekly Review</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full min-h-[34px] px-3 rounded-lg glass-btn font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-on-surface-variant" />
                  <span>Print Report</span>
                </button>
              </div>
            )}

            {/* Settings Theme Quick Picker & Release Notes */}
            {activeV2 === 'settings' && (
              <>
                <div className="flex flex-col gap-1.5 px-1">
                  <span className="text-[11px] text-on-surface-variant">Theme</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-surface-container-high border border-outline-variant">
                    <button
                      type="button"
                      onClick={() => setTheme('light')}
                      className={`h-7 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                        data.preferences.theme === 'light'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <Sun className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('dark')}
                      className={`h-7 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                        data.preferences.theme === 'dark'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <Moon className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('god')}
                      className={`h-7 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                        data.preferences.theme === 'god'
                          ? 'glass-btn-amber text-warning'
                          : 'text-on-surface-variant hover:text-warning'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openReleaseNotesModal('updates')}
                  className="w-full min-h-[34px] px-3 rounded-lg glass-btn font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Megaphone className="w-3.5 h-3.5 text-primary" />
                  <span>Release Notes</span>
                </button>
              </>
            )}

            {/* Compact Focus Study/AI summary for other sections */}
            {activeV2 === 'learning' && (
              <div className="flex items-center justify-between text-[12px] px-1">
                <span className="text-on-surface-variant">Cards due</span>
                <span className="font-mono text-on-surface tabular-nums">{dueFlashcards}</span>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={toggleFocusLock}
            title={`Focus Lock (${state.focusLockActive ? 'Active' : 'Paused'})`}
            className={`w-full py-2 rounded-lg flex items-center justify-center cursor-pointer ${
              state.focusLockActive
                ? 'bg-primary-container text-primary'
                : 'glass-btn text-on-surface-variant'
            }`}
          >
            <Lock className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Bottom Compact Focus Progress */}
      {!collapsed && (
        <button
          type="button"
          onClick={() => setActiveRoute('command-center')}
          className="mt-5 pt-3 border-t border-outline-variant/70 flex flex-col gap-1.5 text-left hover:opacity-90 transition-opacity cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] font-medium text-on-surface-variant truncate">
              Focus · {state.settings.primaryFocusCategory}
            </span>
            <span className="font-mono text-[11px] text-primary tabular-nums shrink-0">
              {lockedProjectProgress}%
            </span>
          </div>
          <span className="font-title text-[13px] text-on-surface truncate w-full">
            {state.settings.lockedProjectTitle}
          </span>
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
