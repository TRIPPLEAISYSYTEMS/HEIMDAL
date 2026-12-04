import { PlatformAlarm } from '../context/GoogleWorkspaceContext';
import { GoogleCalendarEvent, GoogleTaskItem } from './googleWorkspaceApi';
import { DomainRoute, WorkspaceState } from '../types/neuralTrack';
import { computeVentureDaysActive, computeVentureTaskStats } from './ventures';

export type PaletteItemKind = 'route' | 'action' | 'task' | 'entity' | 'google';

export type PaletteActionId =
  | 'open-weekly-review'
  | 'open-tunnel-vision'
  | 'open-settings'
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
  }
): PaletteCommandItem[] {
  const routes: PaletteCommandItem[] = [
    {
      id: 'route-command-center',
      kind: 'route',
      title: 'Command Center',
      subtitle: 'Active Focus Lock, Top Priorities, Domain Snapshots',
      badge: 'View',
      route: 'command-center',
      keywords: 'home focus dashboard lock priorities',
    },
    {
      id: 'route-school',
      kind: 'route',
      title: 'Academic Units',
      subtitle: `${state.academicUnits.length} courses · ${state.studyBlocks.length} study blocks`,
      badge: 'View',
      route: 'school',
      keywords: 'school university degree credits study courses',
    },
    {
      id: 'route-ventures',
      kind: 'route',
      title: 'Ventures',
      subtitle: `${state.ventures.length} active ventures · ${state.shippedReleases.length} milestones`,
      badge: 'View',
      route: 'ventures',
      keywords: 'ventures business checklist vision timeline days active',
    },
    {
      id: 'route-clients',
      kind: 'route',
      title: 'Client Pipeline & Scope',
      subtitle: `${state.clientProjects.length} projects · ${state.scopeCreepItems.filter((s) => s.status === 'pending').length} pending scope alerts`,
      badge: 'View',
      route: 'clients',
      keywords: 'clients sprint scope creep pipeline',
    },
    {
      id: 'route-wellness',
      kind: 'route',
      title: 'Personal Wellness & Habits',
      subtitle: `${state.habits.length} habits · ${state.lifts.length} tracked lifts`,
      badge: 'View',
      route: 'wellness',
      keywords: 'gym training wellness lifts streaks habits cravings wins',
    },
    {
      id: 'route-waitlist',
      kind: 'route',
      title: 'Idea/Project Waitlist & Incubator',
      subtitle: `${state.parkedIdeaCount} parked ideas & projects ranked by Effort & ROI`,
      badge: 'View',
      route: 'waitlist',
      keywords: 'ideas projects waitlist incubator backlog',
    },
    {
      id: 'route-history',
      kind: 'route',
      title: 'Achievements & Work History',
      subtitle: `${state.workHistory.length} verified wins logged`,
      badge: 'View',
      route: 'history',
      keywords: 'achievements trophies work history wins',
    },
    {
      id: 'route-calendar',
      kind: 'route',
      title: 'Google Calendar, Tasks & Alarms',
      subtitle: `${googleData.tasks.length} tasks · ${googleData.events.length} events · ${googleData.alarms.length} alarms`,
      badge: 'View',
      route: 'calendar-tasks',
      keywords: 'google calendar tasks alarms reminders sync',
    },
    {
      id: 'route-agent',
      kind: 'route',
      title: 'AI Agent & Live Voice',
      subtitle: 'Autonomous platform agent, meeting-notes intake & voice commands',
      badge: 'View',
      route: 'agent',
      keywords: 'ai agent voice gemini live nvidia qwen meeting notes automation',
    },
  ];

  const actions: PaletteCommandItem[] = [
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
      id: 'act-tunnel-vision',
      kind: 'action',
      title: 'Enter Tunnel Vision Focus Mode',
      subtitle: 'Mute distractions and focus on top-impact sprint work',
      badge: 'Focus',
      actionId: 'open-tunnel-vision',
      keywords: 'tunnel vision focus deep work primary',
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
      title: 'Open Workspace Settings',
      subtitle: 'Primary focus, degree credits, delivery benchmark & reset',
      badge: 'Prefs',
      actionId: 'open-settings',
      keywords: 'settings preferences targets configuration',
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
    keywords: `priority task ${t.tag} ${t.title}`,
  }));

  const academicItems: PaletteCommandItem[] = [
    ...state.academicUnits.map((u) => ({
      id: `unit-${u.id}`,
      kind: 'entity' as const,
      title: `${u.code} · ${u.title}`,
      subtitle: `Next: ${u.nextMilestone} (${u.dueLabel}) · ${u.gradePct}%`,
      badge: 'Course',
      route: 'school' as const,
      keywords: `school course ${u.code} ${u.title} ${u.nextMilestone}`,
    })),
    ...state.academicDeliverables.map((d) => ({
      id: `deliv-${d.id}`,
      kind: 'entity' as const,
      title: d.title,
      subtitle: `${d.type.toUpperCase()} · ${d.unitCode}${d.dueDate ? ` · Due ${d.dueDate}` : ''}`,
      badge: d.type === 'cat' ? 'CAT' : d.type === 'report' ? 'Report' : 'Assign',
      route: 'school' as const,
      keywords: `school ${d.type} cat report assignment ${d.title} ${d.unitCode}`,
    })),
    ...state.studyBlocks.map((b) => ({
      id: `sb-${b.id}`,
      kind: 'entity' as const,
      title: b.title,
      subtitle: `Study Block · ${b.minutes}m · ${b.completed ? 'Done' : 'Queued'}`,
      badge: 'Study',
      route: 'school' as const,
      keywords: `study block ${b.title}`,
    })),
  ];

  const clientItems: PaletteCommandItem[] = [
    ...state.clientProjects.map((c) => ({
      id: `cp-${c.id}`,
      kind: 'entity' as const,
      title: `${c.title} (${c.client})`,
      subtitle: `${c.stage} · ${c.effortHours}h · ${c.statusLabel}`,
      badge: 'Client',
      route: 'clients' as const,
      keywords: `client project ${c.title} ${c.client} ${c.stage}`,
    })),
    ...state.scopeCreepItems.map((s) => ({
      id: `sc-${s.id}`,
      kind: 'entity' as const,
      title: s.title,
      subtitle: `Scope Creep · ${s.client} (+${s.hours}h · ${s.status})`,
      badge: 'Scope',
      route: 'clients' as const,
      keywords: `scope creep ${s.title} ${s.client}`,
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
        subtitle: `${days}d active · ${stats.done}/${stats.total} tasks · ${v.estimatedTimeline || v.shortDescription || 'Active venture'}`,
        badge: 'Venture',
        route: 'ventures' as const,
        keywords: `venture business ${v.name} ${v.shortDescription} ${v.vision}`,
      };
    }),
    ...state.shippedReleases.slice(0, 6).map((r) => ({
      id: `rel-${r.id}`,
      kind: 'entity' as const,
      title: r.release,
      subtitle: `${r.venture} · ${r.impact} · ${r.date}`,
      badge: 'Release',
      route: 'ventures' as const,
      keywords: `release shipped ${r.release} ${r.venture}`,
    })),
  ];

  const wellnessItems: PaletteCommandItem[] = [
    ...state.habits.map((h) => ({
      id: `hab-${h.id}`,
      kind: 'entity' as const,
      title: h.name,
      subtitle: `${h.kind === 'quit' ? 'Break' : 'Build'} Habit · ${h.streakDays}d streak · ${h.winsCount} wins · ${h.cravingsResisted} cravings`,
      badge: 'Habit',
      route: 'wellness' as const,
      keywords: `habit streak win craving wellness ${h.name} ${h.kind}`,
    })),
    ...state.lifts.map((l) => ({
      id: `lift-${l.id}`,
      kind: 'entity' as const,
      title: l.name,
      subtitle: `${l.weightKg} kg · ${l.sets} sets × ${l.reps} reps`,
      badge: 'Lift',
      route: 'wellness' as const,
      keywords: `lift gym wellness ${l.name}`,
    })),
  ];

  const waitlistItems: PaletteCommandItem[] = state.waitlistIdeas.map((idea) => ({
    id: `idea-${idea.id}`,
    kind: 'entity' as const,
    title: idea.title,
    subtitle: `${idea.domain} · ${idea.impact} · ${idea.effort} (ROI ${idea.roiScore})`,
    badge: idea.promoted ? 'Promoted' : 'Idea',
    route: 'waitlist' as const,
    keywords: `idea waitlist ${idea.title} ${idea.domain}`,
  }));

  const historyItems: PaletteCommandItem[] = state.workHistory.slice(0, 8).map((w) => ({
    id: `wh-${w.id}`,
    kind: 'entity' as const,
    title: w.title,
    subtitle: `${w.domain} · ${w.impact} · ${w.date}`,
    badge: 'Win',
    route: 'history' as const,
    keywords: `history achievement win ${w.title} ${w.domain}`,
  }));

  const googleItems: PaletteCommandItem[] = [
    ...googleData.tasks.slice(0, 8).map((gt) => ({
      id: `gt-${gt.id}`,
      kind: 'google' as const,
      title: gt.title,
      subtitle: `Google Task${gt.due ? ` · Due ${gt.due.slice(0, 10)}` : ''}`,
      badge: 'G-Task',
      route: 'calendar-tasks' as const,
      keywords: `google task ${gt.title}`,
    })),
    ...googleData.events.slice(0, 8).map((ev) => ({
      id: `ev-${ev.id}`,
      kind: 'google' as const,
      title: ev.summary || '(Untitled event)',
      subtitle: `Calendar Event · ${ev.start.dateTime?.slice(0, 10) ?? ev.start.date ?? ''}`,
      badge: 'Event',
      route: 'calendar-tasks' as const,
      keywords: `google calendar event ${ev.summary ?? ''}`,
    })),
  ];

  return [
    ...actions,
    ...routes,
    ...priorityTasks,
    ...academicItems,
    ...clientItems,
    ...ventureItems,
    ...wellnessItems,
    ...waitlistItems,
    ...historyItems,
    ...googleItems,
  ];
}

export function filterPaletteItems(
  items: PaletteCommandItem[],
  query: string
): PaletteCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return items.slice(0, 14);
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
  return scored.slice(0, 18).map((s) => s.item);
}
