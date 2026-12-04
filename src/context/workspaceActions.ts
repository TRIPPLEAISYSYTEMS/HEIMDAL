import {
  PipelineStage,
  PriorityTask,
  StudyBlock,
  WaitlistIdea,
  WorkHistoryEntry,
  WorkspaceState,
} from '../types/neuralTrack';
import { createId, formatTodayShort } from '../lib/id';

export function countUnpromotedIdeas(ideas: WaitlistIdea[]): number {
  return ideas.filter((i) => !i.promoted).length;
}

export function buildTogglePriorityTaskState(
  prev: WorkspaceState,
  taskId: string
): WorkspaceState {
  const target = prev.priorityTasks.find((t) => t.id === taskId);
  const willComplete = Boolean(target && !target.completed);
  const nextHistory =
    willComplete && target && !prev.workHistory.some((w) => w.title === target.title)
      ? [
          {
            id: createId('wh-task'),
            title: target.title,
            domain: (target.tag === 'Physical'
              ? 'Wellness'
              : target.tag === 'Academic'
              ? 'School'
              : target.tag === 'Venture'
              ? 'Ventures'
              : 'Focus') as WorkHistoryEntry['domain'],
            date: formatTodayShort(),
            impact: `${target.duration} focus block`,
            detail: 'Completed from Top Non-Negotiable Priorities.',
            tier: 'epic' as const,
          },
          ...prev.workHistory,
        ]
      : prev.workHistory;

  return {
    ...prev,
    priorityTasks: prev.priorityTasks.map((t) =>
      t.id === taskId ? { ...t, completed: !t.completed } : t
    ),
    workHistory: nextHistory,
  };
}

export function buildToggleStudyBlockState(
  prev: WorkspaceState,
  blockId: string
): { nextState: WorkspaceState; completedBlock: StudyBlock | null } {
  const target = prev.studyBlocks.find((b) => b.id === blockId) ?? null;
  const willComplete = Boolean(target && !target.completed);
  const nextHistory =
    willComplete && target && !prev.workHistory.some((w) => w.title === target.title)
      ? [
          {
            id: createId('wh-sb'),
            title: target.title,
            domain: 'School' as const,
            date: formatTodayShort(),
            impact: `${target.minutes}m micro-block`,
            detail: 'Completed low-friction academic sprint block.',
            tier: 'rare' as const,
          },
          ...prev.workHistory,
        ]
      : prev.workHistory;

  return {
    completedBlock: willComplete ? target : null,
    nextState: {
      ...prev,
      studyBlocks: prev.studyBlocks.map((b) =>
        b.id === blockId ? { ...b, completed: !b.completed } : b
      ),
      workHistory: nextHistory,
    },
  };
}

export function buildAdvanceClientProjectState(
  prev: WorkspaceState,
  projectId: string
): { nextState: WorkspaceState; movedTitle: string | null; nextStage: PipelineStage | null } {
  const stages: PipelineStage[] = ['Discovery', 'In Progress', 'Review', 'Delivered'];
  let movedTitle: string | null = null;
  let movedStage: PipelineStage | null = null;
  let deliveredEntry: WorkHistoryEntry | null = null;

  const nextProjects = prev.clientProjects.map((p) => {
    if (p.id !== projectId) return p;
    const idx = stages.indexOf(p.stage);
    const targetStage = stages[Math.min(stages.length - 1, idx + 1)];
    movedTitle = p.title;
    movedStage = targetStage;

    const nextStatus =
      targetStage === 'In Progress'
        ? '35% complete'
        : targetStage === 'Review'
        ? 'Awaiting sign-off'
        : targetStage === 'Delivered'
        ? formatTodayShort()
        : p.statusLabel;

    if (targetStage === 'Delivered' && p.stage !== 'Delivered') {
      deliveredEntry = {
        id: createId('wh-cp'),
        title: `${p.title} Delivered`,
        domain: 'Clients',
        date: formatTodayShort(),
        impact: `${p.effortHours}h sprint shipped`,
        detail: `Completed full client delivery and handoff for ${p.client}.`,
        tier: 'legendary',
      };
    }

    return {
      ...p,
      stage: targetStage,
      progress:
        targetStage === 'In Progress' ? p.progress ?? 35 : targetStage === 'Review' ? 95 : 100,
      statusLabel: nextStatus,
      signedOff: targetStage === 'Delivered' ? true : p.signedOff,
    };
  });

  return {
    movedTitle,
    nextStage: movedStage,
    nextState: {
      ...prev,
      clientProjects: nextProjects,
      workHistory: deliveredEntry ? [deliveredEntry, ...prev.workHistory] : prev.workHistory,
    },
  };
}

export function buildPromoteIdeaState(prev: WorkspaceState, ideaId: string): WorkspaceState {
  const idea = prev.waitlistIdeas.find((i) => i.id === ideaId);
  if (!idea) return prev;

  const existing = prev.priorityTasks.find((t) => t.title === idea.title);
  const starterSubtasks =
    idea.tasks && idea.tasks.length > 0
      ? idea.tasks.map((t) => ({ ...t }))
      : [
          {
            id: createId('sub-p'),
            title: 'Scope MVP acceptance criteria',
            completed: false,
          },
          {
            id: createId('sub-p2'),
            title: 'Ship initial prototype / validate outcome',
            completed: false,
          },
        ];

  const mappedTag: PriorityTask['tag'] =
    idea.domain === 'Ventures'
      ? 'Venture'
      : idea.domain === 'School'
      ? 'Academic'
      : idea.domain === 'Personal Wellness'
      ? 'Physical'
      : 'Deep Focus';

  const newTask: PriorityTask = {
    id: createId('task-promoted'),
    title: idea.title,
    tag: mappedTag,
    duration: '30m',
    completed: false,
    subtasks: starterSubtasks,
    reminders: [
      { id: createId('rem-p'), label: '24h ✓', state: 'done' },
      { id: createId('rem-p'), label: '2h Active', state: 'active' },
      { id: createId('rem-p'), label: '15m Lock', state: 'upcoming' },
    ],
    attachments: idea.attachments ? [...idea.attachments] : [],
    scratchpad: `Promoted from Idea/Project Waitlist (${idea.domain} · ${idea.effort}).`,
  };

  const targetTaskId = existing ? existing.id : newTask.id;

  const nextIdeas = prev.waitlistIdeas.map((i) =>
    i.id === ideaId ? { ...i, promoted: true } : i
  );

  return {
    ...prev,
    waitlistIdeas: nextIdeas,
    parkedIdeaCount: countUnpromotedIdeas(nextIdeas),
    priorityTasks: existing ? prev.priorityTasks : [newTask, ...prev.priorityTasks],
    selectedTaskId: targetTaskId,
    settings: {
      ...prev.settings,
      lockedProjectTitle: idea.title,
      lockedProjectDomain: 'Task',
      primaryFocusCategory: 'Task',
      primaryFocusEntityId: targetTaskId,
    },
  };
}

export function buildDeferredWaitlistState(
  prev: WorkspaceState,
  taskId: string
): { nextState: WorkspaceState; deferredTitle: string | null } {
  const target = prev.priorityTasks.find((t) => t.id === taskId);
  if (!target) {
    return { nextState: prev, deferredTitle: null };
  }

  const remainingTasks = prev.priorityTasks.filter((t) => t.id !== taskId);
  const domainMap: Record<PriorityTask['tag'], string> = {
    'Deep Focus': 'Clients',
    Admin: 'General',
    Physical: 'Wellness',
    Academic: 'School',
    Venture: 'Ventures',
  };

  const parkedIdea: WaitlistIdea = {
    id: createId('idea-deferred'),
    title: target.title,
    domain: domainMap[target.tag] ?? 'General',
    summary: target.scratchpad.trim() || `Deferred from Focus Slot (${target.duration})`,
    quadrant: 'queue',
    impact: 'Med Impact',
    effort: 'Medium Effort',
    roiScore: 7.8,
    statusBadge: 'Deferred',
    promoted: false,
    tasks: target.subtasks.map((s) => ({ ...s })),
  };

  const nextIdeas = [parkedIdea, ...prev.waitlistIdeas];
  return {
    deferredTitle: target.title,
    nextState: {
      ...prev,
      priorityTasks: remainingTasks,
      selectedTaskId:
        prev.selectedTaskId === taskId ? remainingTasks[0]?.id ?? '' : prev.selectedTaskId,
      waitlistIdeas: nextIdeas,
      parkedIdeaCount: countUnpromotedIdeas(nextIdeas),
    },
  };
}

export interface CarryOverInput {
  title: string;
  tag: PriorityTask['tag'];
  duration?: string;
  scratchpad?: string;
}

export function buildCarryOverFocusState(
  prev: WorkspaceState,
  input: CarryOverInput
): { nextState: WorkspaceState; alreadyExists: boolean } {
  const trimmed = input.title.trim();
  if (!trimmed) {
    return { nextState: prev, alreadyExists: true };
  }

  const existing = prev.priorityTasks.find(
    (t) => t.title.toLowerCase() === trimmed.toLowerCase() && !t.completed
  );
  if (existing) {
    return {
      alreadyExists: true,
      nextState: { ...prev, selectedTaskId: existing.id },
    };
  }

  const newTask: PriorityTask = {
    id: createId('task-carry'),
    title: trimmed,
    tag: input.tag,
    duration: input.duration?.trim() || '30m',
    completed: false,
    subtasks: [],
    reminders: [
      { id: createId('rem-c'), label: '24h ✓', state: 'done' },
      { id: createId('rem-c'), label: '2h Active', state: 'active' },
      { id: createId('rem-c'), label: '15m Lock', state: 'upcoming' },
    ],
    attachments: [],
    scratchpad: input.scratchpad?.trim() || 'Carried over from Weekly Review.',
  };

  return {
    alreadyExists: false,
    nextState: {
      ...prev,
      priorityTasks: [newTask, ...prev.priorityTasks],
      selectedTaskId: newTask.id,
    },
  };
}
