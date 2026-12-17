import { PlatformAlarm } from '../context/GoogleWorkspaceContext';
import { GoogleCalendarEvent, GoogleTaskItem } from './googleWorkspaceApi';
import { DomainRoute, HeimdalV2Data, WorkspaceState } from '../types/neuralTrack';
import { computeVentureDaysActive, computeVentureTaskStats } from './ventures';
import { formatMoney } from './heimdalV2Helpers';

export type PaletteItemKind = 'route' | 'action' | 'task' | 'entity' | 'google';

export type PaletteActionId =
  | 'open-weekly-review'
  | 'open-tunnel-vision'
  | 'open-settings'
  | 'open-quick-capture'
  | 'toggle-focus-lock';

export interface PaletteCommandItem {
  id: string;
  kind: PaletteItemKind;
  title: string;
  subtitle: string;
  badge: string;
  route?: DomainRoute;
  taskId?: string;
  actionId?: PaletteActionId;
  keywords: string;
}

export function buildPaletteItems(
  state: WorkspaceState,
  googleData: {
    tasks: GoogleTaskItem[];
    events: GoogleCalendarEvent[];
    alarms: PlatformAlarm[];
  },
  v2Data?: HeimdalV2Data
): PaletteCommandItem[] {
  const routes: PaletteCommandItem[] = [
    {
      id: 'route-command-center',
      kind: 'route',
      title: 'Command Center',
      subtitle: 'Briefings, Priority Matrix, Active Focus Lock & Domain Snapshots',
      badge: 'Module',
      route: 'command-center',
      keywords: 'home focus dashboard briefing priority matrix',
    },
    {
      id: 'route-intelligence',
      kind: 'route',
      title: 'AI Intelligence & Multi-Model Hub',
      subtitle: 'AI Chat Menu, Model Library & Provider Keys, Agent Memory & Credits Usage',
      badge: 'Module',
      route: 'intelligence',
      keywords: 'ai intelligence chat model library api keys memory credits usage',
    },
    {
      id: 'route-productivity',
      kind: 'route',
      title: 'Productivity & Intelligent Calendar',
      subtitle: 'Day/Week/Month/Agenda calendar, AI schedule, Google Sync & alarms',
      badge: 'Module',
      route: 'productivity',
      keywords: 'calendar tasks schedule alarms google sync productivity',
    },
    {
      id: 'route-ventures',
      kind: 'route',
      title: 'Ventures & Opportunity Intelligence',
      subtitle: `${state.ventures.length} ventures · ${v2Data?.opportunities.length ?? 0} scored opportunities`,
      badge: 'Module',
      route: 'ventures',
      keywords: 'ventures business portfolio incubator ideas opportunities',
    },
    {
      id: 'route-clients',
      kind: 'route',
      title: 'Clients & 11-Stage CRM',
      subtitle: `${state.clientProjects.length} projects · ${v2Data?.crmContacts.length ?? 0} CRM contacts`,
      badge: 'Module',
      route: 'clients',
      keywords: 'clients crm pipeline deals contacts scope creep',
    },
    {
      id: 'route-finance',
      kind: 'route',
      title: 'Personal Finance (KES)',
      subtitle: `${v2Data?.transactions.length ?? 0} transactions · ${v2Data?.budgets.length ?? 0} budgets`,
      badge: 'Module',
      route: 'finance',
      keywords: 'finance money kes mpesa budget transactions savings goals',
    },
    {
      id: 'route-learning',
      kind: 'route',
      title: 'Study Hub (Online Courses, Certs & School)',
      subtitle: `${v2Data?.onlineCourses.length ?? 0} online courses · ${state.academicUnits.length} school units · ${v2Data?.flashcards.length ?? 0} flashcards`,
      badge: 'Module',
      route: 'learning',
      keywords: 'study hub online courses coursera udemy certifications bootcamps self-study school university academic learning flashcards quizzes exams',
    },
    {
      id: 'route-wellness',
      kind: 'route',
      title: 'Personal Wellness & Fitness',
      subtitle: `${state.habits.length} habits · ${state.lifts.length} lifts · ${v2Data?.workouts.length ?? 0} workouts`,
      badge: 'Module',
      route: 'wellness',
      keywords: 'wellness gym workout nutrition sleep habits lifts kg',
    },
    {
      id: 'route-knowledge',
      kind: 'route',
      title: 'Knowledge Graph, Notes & Capture',
      subtitle: `${v2Data?.notes.length ?? 0} notes · ${v2Data?.captureItems.length ?? 0} captures`,
      badge: 'Module',
      route: 'knowledge',
      keywords: 'knowledge graph notes capture inbox documents',
    },
    {
      id: 'route-automations',
      kind: 'route',
      title: 'Automations & Integrations',
      subtitle: `${v2Data?.automationWorkflows.length ?? 0} workflows · n8n, GitHub, Telegram, Google`,
      badge: 'Module',
      route: 'automations',
      keywords: 'automations integrations n8n webhooks workflows github telegram',
    },
    {
      id: 'route-analytics',
      kind: 'route',
      title: 'Growth, Analytics & Work Vault',
      subtitle: `${state.workHistory.length} trophies · ${v2Data?.goals.length ?? 0} goals · PDF/CSV reports`,
      badge: 'Module',
      route: 'analytics',
      keywords: 'analytics reports goals skills trophies history vault',
    },
    {
      id: 'route-settings',
      kind: 'route',
      title: 'Settings & Governance',
      subtitle: 'Theme (Dark/Light), AI L1–L4 permissions, weights, sync & audit log',
      badge: 'Module',
      route: 'settings',
      keywords: 'settings preferences theme security audit sync backup',
    },
  ];

  const actions: PaletteCommandItem[] = [
    {
      id: 'act-quick-capture',
      kind: 'action',
      title: 'Open Universal Quick Capture',
      subtitle: 'Capture text, links, code, voice, or documents across modules',
      badge: 'Capture',
      actionId: 'open-quick-capture',
      keywords: 'capture inbox voice note upload quick add',
    },
    {
      id: 'act-tunnel-vision',
      kind: 'action',
      title: 'Enter Advanced Focus Mode (Timer & Log)',
      subtitle: 'Pomodoro / Deep Work countdown, distraction tracker & AI session summary',
      badge: 'Focus',
      actionId: 'open-tunnel-vision',
      keywords: 'tunnel vision focus pomodoro timer deep work',
    },
    {
      id: 'act-weekly-review',
      kind: 'action',
      title: 'Open Weekly Review Summary',
      subtitle: 'Audit recent wins, module progress, deadlines & carry-overs',
      badge: 'Review',
      actionId: 'open-weekly-review',
      keywords: 'weekly review summary deadlines carry over audit',
    },
    {
      id: 'act-focus-lock',
      kind: 'action',
      title: state.focusLockActive ? 'Pause Focus Lock' : 'Activate Focus Lock',
      subtitle: `Project: ${state.settings.lockedProjectTitle}`,
      badge: 'Toggle',
      actionId: 'toggle-focus-lock',
      keywords: 'focus lock pause activate',
    },
    {
      id: 'act-settings',
      kind: 'action',
      title: 'Open Workspace Targets Modal',
      subtitle: 'Primary focus, degree credits, AI backend & streaks',
      badge: 'Prefs',
      actionId: 'open-settings',
      keywords: 'settings targets modal',
    },
  ];

  const priorityTasks: PaletteCommandItem[] = state.priorityTasks.map((t) => ({
    id: `pt-${t.id}`,
    kind: 'task',
    title: t.title,
    subtitle: `${t.tag} · ${t.duration} · ${t.completed ? 'Completed' : 'Active Priority'}`,
    badge: t.completed ? 'Done' : 'Task',
    route: 'command-center',
    taskId: t.id,
    keywords: `priority task ${t.tag} ${t.title} ${t.completed ? 'done' : 'pending overdue'}`,
  }));

  const academicItems: PaletteCommandItem[] = [
    ...(v2Data?.onlineCourses ?? []).map((c) => {
      const pct =
        c.totalLessons > 0
          ? Math.min(100, Math.round((c.completedLessons / c.totalLessons) * 100))
          : 0;
      return {
        id: `ocrs-${c.id}`,
        kind: 'entity' as const,
        title: `${c.title} (${c.platform})`,
        subtitle: `${c.category} · ${pct}% (${c.completedLessons}/${c.totalLessons}) · ${c.hoursSpent}h`,
        badge: 'Course',
        route: 'learning' as const,
        keywords: `study hub online course certification ${c.platform} ${c.category} ${c.title} ${c.skillTag ?? ''}`,
      };
    }),
    ...state.academicUnits.map((u) => ({
      id: `unit-${u.id}`,
      kind: 'entity' as const,
      title: `${u.code} · ${u.title}`,
      subtitle: `Next: ${u.nextMilestone} (${u.dueLabel}) · ${u.gradePct}%`,
      badge: 'Unit',
      route: 'learning' as const,
      keywords: `study hub school course learning ${u.code} ${u.title} ${u.nextMilestone}`,
    })),
    ...state.academicDeliverables.map((d) => ({
      id: `deliv-${d.id}`,
      kind: 'entity' as const,
      title: d.title,
      subtitle: `${d.type.toUpperCase()} · ${d.unitCode}${d.dueDate ? ` · Due ${d.dueDate}` : ''}`,
      badge: d.type.toUpperCase(),
      route: 'learning' as const,
      keywords: `study hub school ${d.type} cat report assignment ${d.title} ${d.unitCode}`,
    })),
  ];

  const clientItems: PaletteCommandItem[] = [
    ...state.clientProjects.map((c) => ({
      id: `cp-${c.id}`,
      kind: 'entity' as const,
      title: `${c.title} (${c.client})`,
      subtitle: `${c.stage} · ${c.effortHours}h · ${c.statusLabel}`,
      badge: 'Project',
      route: 'clients' as const,
      keywords: `client project ${c.title} ${c.client} ${c.stage}`,
    })),
    ...(v2Data?.crmContacts ?? []).map((c) => ({
      id: `crm-${c.id}`,
      kind: 'entity' as const,
      title: `${c.name}${c.organization ? ` (${c.organization})` : ''}`,
      subtitle: `CRM ${c.stage} · ${formatMoney(c.opportunityValue, c.currency || 'KES')}`,
      badge: 'CRM',
      route: 'clients' as const,
      keywords: `crm contact lead deal pipeline ${c.name} ${c.organization} ${c.stage} ${c.email}`,
    })),
  ];

  const ventureItems: PaletteCommandItem[] = [
    ...state.ventures.map((v) => {
      const days = computeVentureDaysActive(v.startedAt);
      const stats = computeVentureTaskStats(v);
      return {
        id: `v-${v.id}`,
        kind: 'entity' as const,
        title: v.name,
        subtitle: `${days}d active · ${stats.done}/${stats.total} tasks`,
        badge: 'Venture',
        route: 'ventures' as const,
        keywords: `venture business ${v.name} ${v.shortDescription}`,
      };
    }),
    ...(v2Data?.opportunities ?? []).map((o) => ({
      id: `opp-${o.id}`,
      kind: 'entity' as const,
      title: o.name,
      subtitle: `Opportunity · ${o.lifecycleStage} · ${formatMoney(o.estimatedCapitalKes, 'KES')}`,
      badge: 'Idea',
      route: 'ventures' as const,
      keywords: `opportunity idea incubator ${o.name} ${o.targetMarket} ${o.lifecycleStage}`,
    })),
  ];

  const knowledgeItems: PaletteCommandItem[] = [
    ...(v2Data?.notes ?? []).map((n) => ({
      id: `note-${n.id}`,
      kind: 'entity' as const,
      title: n.title,
      subtitle: `Markdown Note · ${n.tags.join(', ') || 'untagged'}`,
      badge: 'Note',
      route: 'knowledge' as const,
      keywords: `note knowledge ${n.title} ${n.tags.join(' ')}`,
    })),
    ...(v2Data?.captureItems ?? []).slice(0, 12).map((c) => ({
      id: `cap-${c.id}`,
      kind: 'entity' as const,
      title: c.title,
      subtitle: `Capture (${c.aiCategory}) · ${c.status}`,
      badge: 'Capture',
      route: 'knowledge' as const,
      keywords: `capture inbox ${c.title} ${c.aiCategory}`,
    })),
  ];

  const financeItems: PaletteCommandItem[] = (v2Data?.financialAccounts ?? []).map((a) => ({
    id: `acc-${a.id}`,
    kind: 'entity' as const,
    title: a.name,
    subtitle: `${a.type} · ${formatMoney(a.balance, a.currency)}`,
    badge: a.currency,
    route: 'finance' as const,
    keywords: `finance account balance ${a.name} ${a.currency} ${a.institution}`,
  }));

  const calendarItems: PaletteCommandItem[] = [
    ...(v2Data?.calendarEvents ?? []).slice(0, 15).map((ev) => ({
      id: `cal-${ev.id}`,
      kind: 'entity' as const,
      title: ev.title,
      subtitle: `Calendar · ${ev.startIso.slice(0, 16).replace('T', ' ')}`,
      badge: 'Event',
      route: 'productivity' as const,
      keywords: `calendar event schedule ${ev.title} ${ev.category || ev.source}`,
    })),
    ...googleData.tasks.slice(0, 6).map((gt) => ({
      id: `gt-${gt.id}`,
      kind: 'google' as const,
      title: gt.title,
      subtitle: `Google Task${gt.due ? ` · Due ${gt.due.slice(0, 10)}` : ''}`,
      badge: 'G-Task',
      route: 'productivity' as const,
      keywords: `google task ${gt.title}`,
    })),
    ...googleData.events.slice(0, 6).map((ev) => ({
      id: `ev-${ev.id}`,
      kind: 'google' as const,
      title: ev.summary || '(Untitled event)',
      subtitle: `Google Calendar · ${ev.start.dateTime?.slice(0, 10) ?? ev.start.date ?? ''}`,
      badge: 'G-Event',
      route: 'productivity' as const,
      keywords: `google calendar event ${ev.summary ?? ''}`,
    })),
  ];

  return [
    ...actions,
    ...routes,
    ...priorityTasks,
    ...clientItems,
    ...ventureItems,
    ...knowledgeItems,
    ...financeItems,
    ...academicItems,
    ...calendarItems,
  ];
}

export function filterPaletteItems(
  items: PaletteCommandItem[],
  query: string
): PaletteCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return items.slice(0, 16);
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: { item: PaletteCommandItem; score: number }[] = [];

  for (const item of items) {
    const titleLower = item.title.toLowerCase();
    const subLower = item.subtitle.toLowerCase();
    const kwLower = item.keywords.toLowerCase();
    const combined = `${titleLower} ${subLower} ${kwLower}`;

    if (!tokens.every((t) => combined.includes(t))) continue;

    let score = 0;
    if (titleLower.startsWith(q)) score += 6;
    else if (titleLower.includes(q)) score += 4;
    if (item.kind === 'action' || item.kind === 'route') score += 2;
    if (item.kind === 'task') score += 1;
    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 22).map((s) => s.item);
}
