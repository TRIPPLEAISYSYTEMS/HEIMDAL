import {
  AcademicUnit,
  ClientProject,
  PrimaryFocusCategory,
  PriorityTask,
  VentureProduct,
  WorkHistoryEntry,
  WorkspaceState,
} from '../types/neuralTrack';
import { createId, formatTodayShort, getTodayDateInput } from './id';
import { computeVentureTaskStats } from './ventures';
import { computeClientProjectStats } from './clients';

export const FOCUS_CLEARED_TITLE = 'Focus Cleared — Select Next Project';
export const FOCUS_CLEARED_DOMAIN = 'Completed';

export function isFocusClearedState(state: WorkspaceState): boolean {
  return (
    !state.settings.primaryFocusEntityId &&
    (state.settings.lockedProjectDomain === FOCUS_CLEARED_DOMAIN ||
      state.settings.lockedProjectTitle === FOCUS_CLEARED_TITLE)
  );
}

export function extractProjectVersion(title: string): { stem: string; version: number } {
  const trimmed = title.trim();
  const parenMatch = trimmed.match(/^(.*?)\s*\(v(\d+)\)\s*$/i);
  if (parenMatch) {
    return {
      stem: parenMatch[1].trim() || trimmed,
      version: Math.max(1, parseInt(parenMatch[2], 10) || 1),
    };
  }
  const suffixMatch = trimmed.match(/^(.*?)\s+v(\d+)\s*$/i);
  if (suffixMatch) {
    return {
      stem: suffixMatch[1].trim() || trimmed,
      version: Math.max(1, parseInt(suffixMatch[2], 10) || 1),
    };
  }
  return { stem: trimmed, version: 1 };
}

export function buildNextVersionTitle(
  baseTitle: string,
  existingTitles: string[],
  knownVersion?: number
): { title: string; version: number } {
  const { stem, version } = extractProjectVersion(baseTitle);
  const existingSet = new Set(existingTitles.map((t) => t.trim().toLowerCase()));
  let nextVer = Math.max(version, knownVersion ?? 1) + 1;
  let candidate = `${stem} v${nextVer}`;
  while (existingSet.has(candidate.toLowerCase()) && nextVer < 999) {
    nextVer += 1;
    candidate = `${stem} v${nextVer}`;
  }
  return { title: candidate, version: nextVer };
}

export function inferCategoryFromEntry(entry: WorkHistoryEntry): PrimaryFocusCategory {
  if (entry.sourceCategory) return entry.sourceCategory;
  if (entry.domain === 'Ventures') return 'Venture';
  if (entry.domain === 'Clients') return 'Client';
  if (entry.domain === 'School') return 'School';
  return 'Task';
}

export function inferProjectTitleFromEntry(entry: WorkHistoryEntry): string {
  if (entry.projectTitle?.trim()) return entry.projectTitle.trim();
  let t = entry.title.trim();
  const prefixes = [
    'Completed Focus Venture:',
    'Completed Focus Client:',
    'Completed Focus Unit:',
    'Completed Focus Task:',
    'Completed Venture:',
    'Completed Client Milestones:',
    'Completed Unit Deliverables:',
    'Completed:',
  ];
  for (const prefix of prefixes) {
    if (t.toLowerCase().startsWith(prefix.toLowerCase())) {
      t = t.slice(prefix.length).trim();
      break;
    }
  }
  if (t.toLowerCase().endsWith(' delivered') && t.length > 10) {
    t = t.slice(0, -10).trim();
  }
  return t || entry.title;
}

export function isTrophyProjectEntry(entry: WorkHistoryEntry): boolean {
  if (entry.completedFromFocus || entry.sourceCategory || entry.projectTitle) return true;
  const t = entry.title;
  return (
    t.startsWith('Completed Venture: ') ||
    t.startsWith('Completed Client Milestones: ') ||
    t.startsWith('Completed Unit Deliverables: ') ||
    t.startsWith('Completed: ') ||
    t.endsWith(' Delivered')
  );
}

function getUnitRelatedDeliverables(state: WorkspaceState, unit: AcademicUnit) {
  const codePrefix = unit.code.split(' · ')[0].trim().toLowerCase();
  return state.academicDeliverables.filter((d) => {
    const dCode = d.unitCode.split(' · ')[0].trim().toLowerCase();
    return dCode === codePrefix || d.unitCode.toLowerCase() === unit.code.toLowerCase();
  });
}

export function computePrimaryFocusProgress(state: WorkspaceState): number {
  if (isFocusClearedState(state)) return 0;

  const { primaryFocusCategory, primaryFocusEntityId } = state.settings;
  if (primaryFocusCategory === 'Venture' && primaryFocusEntityId) {
    const venture = state.ventures.find((v) => v.id === primaryFocusEntityId);
    if (venture) return computeVentureTaskStats(venture).pct;
  }
  if (primaryFocusCategory === 'Client' && primaryFocusEntityId) {
    const client = state.clientProjects.find((c) => c.id === primaryFocusEntityId);
    if (client) return computeClientProjectStats(client).pct;
  }
  if (primaryFocusCategory === 'School' && primaryFocusEntityId) {
    const deliv = state.academicDeliverables.find((d) => d.id === primaryFocusEntityId);
    if (deliv) return deliv.completed ? 100 : 0;
    const unit = state.academicUnits.find((u) => u.id === primaryFocusEntityId);
    if (unit) {
      const related = getUnitRelatedDeliverables(state, unit);
      const total = unit.assignments.length + related.length;
      if (total > 0) {
        const done =
          unit.assignments.filter((a) => a.completed).length +
          related.filter((d) => d.completed).length;
        return Math.round((done / total) * 100);
      }
      return Math.round(unit.gradePct);
    }
  }
  if (primaryFocusCategory === 'Task' && primaryFocusEntityId) {
    const task = state.priorityTasks.find((t) => t.id === primaryFocusEntityId);
    if (task) {
      if (task.completed) return 100;
      if (task.subtasks.length > 0) {
        const done = task.subtasks.filter((s) => s.completed).length;
        return Math.round((done / task.subtasks.length) * 100);
      }
      return 0;
    }
  }

  if (state.priorityTasks.length === 0) return 0;
  const checkedCount = state.priorityTasks.filter((t) => t.completed).length;
  return Math.min(100, Math.round((checkedCount / state.priorityTasks.length) * 100));
}

function clearFocusSettings(state: WorkspaceState): WorkspaceState {
  const remainingNextTask =
    state.priorityTasks.find(
      (t) => t.id !== state.settings.primaryFocusEntityId && !t.completed
    )?.id ?? '';

  return {
    ...state,
    focusLockActive: false,
    selectedTaskId:
      state.settings.primaryFocusCategory === 'Task' &&
      state.selectedTaskId === state.settings.primaryFocusEntityId
        ? remainingNextTask
        : state.selectedTaskId,
    settings: {
      ...state.settings,
      lockedProjectTitle: FOCUS_CLEARED_TITLE,
      lockedProjectDomain: FOCUS_CLEARED_DOMAIN,
      primaryFocusEntityId: '',
      primaryFocusTime: '',
    },
  };
}

export interface FocusClearResult {
  nextState: WorkspaceState;
  clearedProjectTitle: string | null;
}

/**
 * Checks whether the currently focused project/unit/client/task just hit 100% completion.
 * If so, archives a rich Trophy entry in `workHistory` and clears the Focus panel.
 */
export function archiveAndClearCompletedFocus(
  prev: WorkspaceState,
  triggerCategory?: PrimaryFocusCategory,
  triggerEntityId?: string
): FocusClearResult {
  const { primaryFocusCategory, primaryFocusEntityId } = prev.settings;
  if (!primaryFocusEntityId) {
    return { nextState: prev, clearedProjectTitle: null };
  }

  if (triggerCategory && triggerCategory !== primaryFocusCategory) {
    return { nextState: prev, clearedProjectTitle: null };
  }
  if (
    triggerEntityId &&
    triggerEntityId !== primaryFocusEntityId &&
    primaryFocusCategory !== 'School'
  ) {
    return { nextState: prev, clearedProjectTitle: null };
  }

  let entry: WorkHistoryEntry | null = null;
  let updatedState = prev;

  if (primaryFocusCategory === 'Venture') {
    const venture = prev.ventures.find((v) => v.id === primaryFocusEntityId);
    if (venture && venture.tasks.length > 0 && venture.tasks.every((t) => t.completed)) {
      const parsed = extractProjectVersion(venture.name);
      entry = {
        id: createId('wh-focus'),
        title: `Completed: ${venture.name}`,
        domain: 'Ventures',
        date: formatTodayShort(),
        impact: `${venture.tasks.length}/${venture.tasks.length} tasks done`,
        detail: `All checklist tasks completed on Focus for ${venture.name}.`,
        tier: 'legendary',
        sourceCategory: 'Venture',
        sourceEntityId: venture.id,
        projectTitle: venture.name,
        version: parsed.version,
        seedTasks: venture.tasks.map((t) => t.title),
        completedFromFocus: true,
      };
    }
  } else if (primaryFocusCategory === 'Client') {
    const client = prev.clientProjects.find((c) => c.id === primaryFocusEntityId);
    if (client) {
      const delivs = client.deliverables ?? [];
      const tasks = client.tasks ?? [];
      const totalItems = delivs.length + tasks.length;
      const allChecklistDone =
        totalItems > 0 &&
        delivs.every((d) => d.completed) &&
        tasks.every((t) => t.completed);

      if (allChecklistDone || client.stage === 'Delivered') {
        const parsed = extractProjectVersion(client.title);
        const seedTasks = [...delivs.map((d) => d.title), ...tasks.map((t) => t.title)];
        entry = {
          id: createId('wh-focus'),
          title: `Completed: ${client.title}`,
          domain: 'Clients',
          date: formatTodayShort(),
          impact:
            totalItems > 0
              ? `${totalItems}/${totalItems} deliverables & tasks done`
              : `${client.effortHours}h delivered`,
          detail: `Completed client focus project "${client.title}" for ${client.client}.`,
          tier: 'legendary',
          sourceCategory: 'Client',
          sourceEntityId: client.id,
          projectTitle: client.title,
          version: parsed.version,
          seedTasks,
          completedFromFocus: true,
        };
      }
    }
  } else if (primaryFocusCategory === 'School') {
    const unit = prev.academicUnits.find((u) => u.id === primaryFocusEntityId);
    if (unit) {
      const related = getUnitRelatedDeliverables(prev, unit);
      const totalItems = unit.assignments.length + related.length;
      const allDone =
        totalItems > 0 &&
        unit.assignments.every((a) => a.completed) &&
        related.every((d) => d.completed);
      if (allDone) {
        const fullTitle = `${unit.code} · ${unit.title}`;
        const parsed = extractProjectVersion(fullTitle);
        entry = {
          id: createId('wh-focus'),
          title: `Completed: ${fullTitle}`,
          domain: 'School',
          date: formatTodayShort(),
          impact: `${totalItems}/${totalItems} coursework done`,
          detail: `Completed all tracked coursework and deliverables for ${fullTitle}.`,
          tier: 'epic',
          sourceCategory: 'School',
          sourceEntityId: unit.id,
          projectTitle: fullTitle,
          version: parsed.version,
          seedTasks: [
            ...unit.assignments.map((a) => a.title),
            ...related.map((d) => d.title),
          ],
          completedFromFocus: true,
        };
      }
    } else {
      const deliv = prev.academicDeliverables.find((d) => d.id === primaryFocusEntityId);
      if (deliv && deliv.completed) {
        const parsed = extractProjectVersion(deliv.title);
        entry = {
          id: createId('wh-focus'),
          title: `Completed: ${deliv.title}`,
          domain: 'School',
          date: formatTodayShort(),
          impact: `${deliv.type.toUpperCase()} completed`,
          detail: `Completed focused deliverable "${deliv.title}" (${deliv.unitCode}).`,
          tier: 'epic',
          sourceCategory: 'School',
          sourceEntityId: deliv.id,
          projectTitle: deliv.title,
          version: parsed.version,
          seedTasks: [deliv.title],
          completedFromFocus: true,
        };
      }
    }
  } else if (primaryFocusCategory === 'Task') {
    const task = prev.priorityTasks.find((t) => t.id === primaryFocusEntityId);
    if (task) {
      const allSubtasksDone =
        task.subtasks.length > 0 && task.subtasks.every((s) => s.completed);
      if (task.completed || allSubtasksDone) {
        const syncedTasks = prev.priorityTasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                completed: true,
                subtasks: t.subtasks.map((s) => ({ ...s, completed: true })),
              }
            : t
        );
        updatedState = { ...prev, priorityTasks: syncedTasks };
        const parsed = extractProjectVersion(task.title);
        const mappedDomain: WorkHistoryEntry['domain'] =
          task.tag === 'Physical'
            ? 'Wellness'
            : task.tag === 'Academic'
            ? 'School'
            : task.tag === 'Venture'
            ? 'Ventures'
            : 'Focus';
        entry = {
          id: createId('wh-focus'),
          title: `Completed: ${task.title}`,
          domain: mappedDomain,
          date: formatTodayShort(),
          impact:
            task.subtasks.length > 0
              ? `${task.subtasks.length}/${task.subtasks.length} steps done`
              : `${task.duration} focus completed`,
          detail: `Completed focused project & action checklist "${task.title}".`,
          tier: task.subtasks.length >= 2 ? 'legendary' : 'epic',
          sourceCategory: 'Task',
          sourceEntityId: task.id,
          projectTitle: task.title,
          version: parsed.version,
          seedTasks:
            task.subtasks.length > 0 ? task.subtasks.map((s) => s.title) : [task.title],
          completedFromFocus: true,
        };
      }
    }
  }

  if (!entry) {
    return { nextState: prev, clearedProjectTitle: null };
  }

  const clearedState = clearFocusSettings(updatedState);
  return {
    clearedProjectTitle: entry.projectTitle ?? entry.title,
    nextState: {
      ...clearedState,
      workHistory: [entry, ...clearedState.workHistory],
    },
  };
}

function findMatchingVenture(state: WorkspaceState, entry: WorkHistoryEntry, title: string) {
  return (
    (entry.sourceEntityId
      ? state.ventures.find((v) => v.id === entry.sourceEntityId)
      : undefined) ??
    state.ventures.find((v) => v.name.trim().toLowerCase() === title.trim().toLowerCase())
  );
}

function findMatchingClient(state: WorkspaceState, entry: WorkHistoryEntry, title: string) {
  return (
    (entry.sourceEntityId
      ? state.clientProjects.find((c) => c.id === entry.sourceEntityId)
      : undefined) ??
    state.clientProjects.find((c) => c.title.trim().toLowerCase() === title.trim().toLowerCase())
  );
}

function findMatchingUnit(state: WorkspaceState, entry: WorkHistoryEntry, title: string) {
  return (
    (entry.sourceEntityId
      ? state.academicUnits.find((u) => u.id === entry.sourceEntityId)
      : undefined) ??
    state.academicUnits.find(
      (u) => `${u.code} · ${u.title}`.trim().toLowerCase() === title.trim().toLowerCase()
    )
  );
}

function findMatchingTask(state: WorkspaceState, entry: WorkHistoryEntry, title: string) {
  return (
    (entry.sourceEntityId
      ? state.priorityTasks.find((t) => t.id === entry.sourceEntityId)
      : undefined) ??
    state.priorityTasks.find((t) => t.title.trim().toLowerCase() === title.trim().toLowerCase())
  );
}

export function continueTrophyProjectState(
  prev: WorkspaceState,
  entryId: string
): { nextState: WorkspaceState; title: string | null } {
  const entry = prev.workHistory.find((w) => w.id === entryId);
  if (!entry) return { nextState: prev, title: null };

  const category = inferCategoryFromEntry(entry);
  const projectTitle = inferProjectTitleFromEntry(entry);

  if (category === 'Venture') {
    const existing = findMatchingVenture(prev, entry, projectTitle);
    if (existing) {
      const hasOpen = existing.tasks.some((t) => !t.completed);
      const nextVentures = prev.ventures.map((v) =>
        v.id === existing.id
          ? {
              ...v,
              tasks: hasOpen
                ? v.tasks
                : [
                    ...v.tasks,
                    {
                      id: createId('vt'),
                      title: 'Continue iteration & next milestone',
                      completed: false,
                    },
                  ],
            }
          : v
      );
      return {
        title: existing.name,
        nextState: {
          ...prev,
          activeRoute: 'command-center',
          focusLockActive: true,
          ventures: nextVentures,
          settings: {
            ...prev.settings,
            lockedProjectTitle: existing.name,
            lockedProjectDomain: 'Venture',
            primaryFocusCategory: 'Venture',
            primaryFocusEntityId: existing.id,
          },
        },
      };
    }

    const newId = createId('v');
    const created: VentureProduct = {
      id: newId,
      name: projectTitle,
      shortDescription: 'Continued from Trophies Vault',
      vision: entry.detail || 'Ongoing product execution',
      estimatedTimeline: 'Active Sprint',
      successCriteria: 'Next milestone shipped',
      startedAt: getTodayDateInput(),
      effort: 'Medium Effort',
      tone: 'success',
      tasks: [
        ...(entry.seedTasks ?? []).map((t) => ({
          id: createId('vt'),
          title: t,
          completed: true,
        })),
        { id: createId('vt'), title: 'Continue iteration & next milestone', completed: false },
      ],
      attachments: [],
    };
    return {
      title: created.name,
      nextState: {
        ...prev,
        activeRoute: 'command-center',
        focusLockActive: true,
        ventures: [created, ...prev.ventures],
        settings: {
          ...prev.settings,
          lockedProjectTitle: created.name,
          lockedProjectDomain: 'Venture',
          primaryFocusCategory: 'Venture',
          primaryFocusEntityId: created.id,
        },
      },
    };
  }

  if (category === 'Client') {
    const existing = findMatchingClient(prev, entry, projectTitle);
    if (existing) {
      const hasOpen =
        (existing.deliverables ?? []).some((d) => !d.completed) ||
        (existing.tasks ?? []).some((t) => !t.completed);
      const nextClients = prev.clientProjects.map((c) =>
        c.id === existing.id
          ? {
              ...c,
              stage: c.stage === 'Delivered' ? ('In Progress' as const) : c.stage,
              signedOff: false,
              tasks: hasOpen
                ? c.tasks ?? []
                : [
                    ...(c.tasks ?? []),
                    {
                      id: createId('ct'),
                      title: 'Continue follow-up client phase',
                      completed: false,
                    },
                  ],
            }
          : c
      );
      return {
        title: existing.title,
        nextState: {
          ...prev,
          activeRoute: 'command-center',
          focusLockActive: true,
          clientProjects: nextClients,
          settings: {
            ...prev.settings,
            lockedProjectTitle: existing.title,
            lockedProjectDomain: 'Client',
            primaryFocusCategory: 'Client',
            primaryFocusEntityId: existing.id,
          },
        },
      };
    }

    const newId = createId('cp');
    const created: ClientProject = {
      id: newId,
      title: projectTitle,
      client: 'Client Continuation',
      effortHours: 8,
      effort: 'Medium Effort',
      stage: 'In Progress',
      statusLabel: 'Resumed from Trophies',
      deliverables: [],
      tasks: [
        { id: createId('ct'), title: 'Continue follow-up client phase', completed: false },
      ],
      attachments: [],
    };
    return {
      title: created.title,
      nextState: {
        ...prev,
        activeRoute: 'command-center',
        focusLockActive: true,
        clientProjects: [created, ...prev.clientProjects],
        settings: {
          ...prev.settings,
          lockedProjectTitle: created.title,
          lockedProjectDomain: 'Client',
          primaryFocusCategory: 'Client',
          primaryFocusEntityId: created.id,
        },
      },
    };
  }

  if (category === 'School') {
    const existingUnit = findMatchingUnit(prev, entry, projectTitle);
    if (existingUnit) {
      const related = getUnitRelatedDeliverables(prev, existingUnit);
      const hasOpen =
        existingUnit.assignments.some((a) => !a.completed) ||
        related.some((d) => !d.completed);
      const nextUnits = prev.academicUnits.map((u) =>
        u.id === existingUnit.id
          ? {
              ...u,
              assignments: hasOpen
                ? u.assignments
                : [
                    ...u.assignments,
                    { id: createId('a'), title: 'Continue review & next exercises', completed: false },
                  ],
            }
          : u
      );
      const fullTitle = `${existingUnit.code} · ${existingUnit.title}`;
      return {
        title: fullTitle,
        nextState: {
          ...prev,
          activeRoute: 'command-center',
          focusLockActive: true,
          academicUnits: nextUnits,
          settings: {
            ...prev.settings,
            lockedProjectTitle: fullTitle,
            lockedProjectDomain: 'School',
            primaryFocusCategory: 'School',
            primaryFocusEntityId: existingUnit.id,
          },
        },
      };
    }

    const existingDeliv = entry.sourceEntityId
      ? prev.academicDeliverables.find((d) => d.id === entry.sourceEntityId)
      : undefined;
    if (existingDeliv) {
      return {
        title: existingDeliv.title,
        nextState: {
          ...prev,
          activeRoute: 'command-center',
          focusLockActive: true,
          academicDeliverables: prev.academicDeliverables.map((d) =>
            d.id === existingDeliv.id ? { ...d, completed: false } : d
          ),
          settings: {
            ...prev.settings,
            lockedProjectTitle: `${existingDeliv.unitCode} · ${existingDeliv.title}`,
            lockedProjectDomain: 'School',
            primaryFocusCategory: 'School',
            primaryFocusEntityId: existingDeliv.id,
          },
        },
      };
    }
  }

  // Fallback / Task category
  const existingTask = findMatchingTask(prev, entry, projectTitle);
  if (existingTask) {
    const allSubtasksDone =
      existingTask.subtasks.length > 0 && existingTask.subtasks.every((s) => s.completed);
    const nextTasks = prev.priorityTasks.map((t) =>
      t.id === existingTask.id
        ? {
            ...t,
            completed: false,
            subtasks: allSubtasksDone
              ? [
                  ...t.subtasks,
                  { id: createId('sub'), title: 'Continue next step', completed: false },
                ]
              : t.subtasks,
          }
        : t
    );
    return {
      title: existingTask.title,
      nextState: {
        ...prev,
        activeRoute: 'command-center',
        focusLockActive: true,
        selectedTaskId: existingTask.id,
        priorityTasks: nextTasks,
        settings: {
          ...prev.settings,
          lockedProjectTitle: existingTask.title,
          lockedProjectDomain: 'Task',
          primaryFocusCategory: 'Task',
          primaryFocusEntityId: existingTask.id,
        },
      },
    };
  }

  const newTaskId = createId('task');
  const createdTask: PriorityTask = {
    id: newTaskId,
    title: projectTitle,
    tag: entry.domain === 'School' ? 'Academic' : entry.domain === 'Wellness' ? 'Physical' : 'Deep Focus',
    duration: '45m',
    completed: false,
    subtasks: [
      ...(entry.seedTasks ?? [])
        .filter((s) => s.trim().toLowerCase() !== projectTitle.trim().toLowerCase())
        .map((s) => ({ id: createId('sub'), title: s, completed: true })),
      { id: createId('sub'), title: 'Continue next execution phase', completed: false },
    ],
    reminders: [
      { id: createId('rem'), label: '24h ✓', state: 'done' },
      { id: createId('rem'), label: '2h Active', state: 'active' },
      { id: createId('rem'), label: '15m Lock', state: 'upcoming' },
    ],
    attachments: [],
    scratchpad: entry.detail || 'Resumed from Trophies Vault.',
  };

  return {
    title: createdTask.title,
    nextState: {
      ...prev,
      activeRoute: 'command-center',
      focusLockActive: true,
      selectedTaskId: createdTask.id,
      priorityTasks: [createdTask, ...prev.priorityTasks],
      settings: {
        ...prev.settings,
        lockedProjectTitle: createdTask.title,
        lockedProjectDomain: 'Task',
        primaryFocusCategory: 'Task',
        primaryFocusEntityId: createdTask.id,
      },
    },
  };
}

export function buildOnTrophyProjectState(
  prev: WorkspaceState,
  entryId: string,
  rawTasks: string[],
  nextTitle?: string
): { nextState: WorkspaceState; title: string | null; addedCount: number } {
  const entry = prev.workHistory.find((w) => w.id === entryId);
  if (!entry) return { nextState: prev, title: null, addedCount: 0 };

  const taskTitles = rawTasks.map((t) => t.trim()).filter(Boolean);
  const finalTaskTitles =
    taskTitles.length > 0 ? taskTitles : ['Build next feature / milestone on top'];

  const category = inferCategoryFromEntry(entry);
  const baseTitle = inferProjectTitleFromEntry(entry);
  const resolvedTitle = nextTitle?.trim() || baseTitle;

  if (category === 'Venture') {
    const existing = findMatchingVenture(prev, entry, baseTitle);
    if (existing) {
      const targetName = nextTitle?.trim() || existing.name;
      const appended = finalTaskTitles.map((title) => ({
        id: createId('vt'),
        title,
        completed: false,
      }));
      return {
        title: targetName,
        addedCount: appended.length,
        nextState: {
          ...prev,
          activeRoute: 'command-center',
          focusLockActive: true,
          ventures: prev.ventures.map((v) =>
            v.id === existing.id
              ? { ...v, name: targetName, tasks: [...v.tasks, ...appended] }
              : v
          ),
          settings: {
            ...prev.settings,
            lockedProjectTitle: targetName,
            lockedProjectDomain: 'Venture',
            primaryFocusCategory: 'Venture',
            primaryFocusEntityId: existing.id,
          },
        },
      };
    }

    const newId = createId('v');
    const created: VentureProduct = {
      id: newId,
      name: resolvedTitle,
      shortDescription: 'Built on top from Trophies Vault',
      vision: entry.detail || 'Phase expansion',
      estimatedTimeline: 'Next Milestone',
      successCriteria: 'All stacked tasks shipped',
      startedAt: getTodayDateInput(),
      effort: 'Medium Effort',
      tone: 'success',
      tasks: [
        ...(entry.seedTasks ?? []).map((t) => ({
          id: createId('vt'),
          title: t,
          completed: true,
        })),
        ...finalTaskTitles.map((t) => ({ id: createId('vt'), title: t, completed: false })),
      ],
      attachments: [],
    };
    return {
      title: created.name,
      addedCount: finalTaskTitles.length,
      nextState: {
        ...prev,
        activeRoute: 'command-center',
        focusLockActive: true,
        ventures: [created, ...prev.ventures],
        settings: {
          ...prev.settings,
          lockedProjectTitle: created.name,
          lockedProjectDomain: 'Venture',
          primaryFocusCategory: 'Venture',
          primaryFocusEntityId: created.id,
        },
      },
    };
  }

  if (category === 'Client') {
    const existing = findMatchingClient(prev, entry, baseTitle);
    if (existing) {
      const targetTitle = nextTitle?.trim() || existing.title;
      const appended = finalTaskTitles.map((title) => ({
        id: createId('ct'),
        title,
        completed: false,
      }));
      return {
        title: targetTitle,
        addedCount: appended.length,
        nextState: {
          ...prev,
          activeRoute: 'command-center',
          focusLockActive: true,
          clientProjects: prev.clientProjects.map((c) =>
            c.id === existing.id
              ? {
                  ...c,
                  title: targetTitle,
                  stage: c.stage === 'Delivered' ? ('In Progress' as const) : c.stage,
                  signedOff: false,
                  tasks: [...(c.tasks ?? []), ...appended],
                }
              : c
          ),
          settings: {
            ...prev.settings,
            lockedProjectTitle: targetTitle,
            lockedProjectDomain: 'Client',
            primaryFocusCategory: 'Client',
            primaryFocusEntityId: existing.id,
          },
        },
      };
    }

    const newId = createId('cp');
    const created: ClientProject = {
      id: newId,
      title: resolvedTitle,
      client: 'Follow-On Scope',
      effortHours: finalTaskTitles.length * 3,
      effort: 'Medium Effort',
      stage: 'In Progress',
      statusLabel: 'Phase 2 Stacked',
      deliverables: [],
      tasks: finalTaskTitles.map((t) => ({ id: createId('ct'), title: t, completed: false })),
      attachments: [],
    };
    return {
      title: created.title,
      addedCount: finalTaskTitles.length,
      nextState: {
        ...prev,
        activeRoute: 'command-center',
        focusLockActive: true,
        clientProjects: [created, ...prev.clientProjects],
        settings: {
          ...prev.settings,
          lockedProjectTitle: created.title,
          lockedProjectDomain: 'Client',
          primaryFocusCategory: 'Client',
          primaryFocusEntityId: created.id,
        },
      },
    };
  }

  if (category === 'School') {
    const existingUnit = findMatchingUnit(prev, entry, baseTitle);
    if (existingUnit) {
      const appended = finalTaskTitles.map((title) => ({
        id: createId('a'),
        title,
        completed: false,
      }));
      const fullTitle = `${existingUnit.code} · ${existingUnit.title}`;
      return {
        title: fullTitle,
        addedCount: appended.length,
        nextState: {
          ...prev,
          activeRoute: 'command-center',
          focusLockActive: true,
          academicUnits: prev.academicUnits.map((u) =>
            u.id === existingUnit.id
              ? { ...u, assignments: [...u.assignments, ...appended] }
              : u
          ),
          settings: {
            ...prev.settings,
            lockedProjectTitle: fullTitle,
            lockedProjectDomain: 'School',
            primaryFocusCategory: 'School',
            primaryFocusEntityId: existingUnit.id,
          },
        },
      };
    }
  }

  // Task or School deliverable fallback
  const existingTask = findMatchingTask(prev, entry, baseTitle);
  if (existingTask) {
    const targetTitle = nextTitle?.trim() || existingTask.title;
    const appended = finalTaskTitles.map((title) => ({
      id: createId('sub'),
      title,
      completed: false,
    }));
    return {
      title: targetTitle,
      addedCount: appended.length,
      nextState: {
        ...prev,
        activeRoute: 'command-center',
        focusLockActive: true,
        selectedTaskId: existingTask.id,
        priorityTasks: prev.priorityTasks.map((t) =>
          t.id === existingTask.id
            ? {
                ...t,
                title: targetTitle,
                completed: false,
                subtasks: [...t.subtasks, ...appended],
              }
            : t
        ),
        settings: {
          ...prev.settings,
          lockedProjectTitle: targetTitle,
          lockedProjectDomain: 'Task',
          primaryFocusCategory: 'Task',
          primaryFocusEntityId: existingTask.id,
        },
      },
    };
  }

  const newTaskId = createId('task');
  const createdTask: PriorityTask = {
    id: newTaskId,
    title: resolvedTitle,
    tag: entry.domain === 'School' ? 'Academic' : entry.domain === 'Wellness' ? 'Physical' : 'Deep Focus',
    duration: '45m',
    completed: false,
    subtasks: finalTaskTitles.map((t) => ({ id: createId('sub'), title: t, completed: false })),
    reminders: [
      { id: createId('rem'), label: '24h ✓', state: 'done' },
      { id: createId('rem'), label: '2h Active', state: 'active' },
      { id: createId('rem'), label: '15m Lock', state: 'upcoming' },
    ],
    attachments: [],
    scratchpad: `Stacked ${finalTaskTitles.length} follow-up tasks onto "${baseTitle}".`,
  };
  return {
    title: createdTask.title,
    addedCount: finalTaskTitles.length,
    nextState: {
      ...prev,
      activeRoute: 'command-center',
      focusLockActive: true,
      selectedTaskId: createdTask.id,
      priorityTasks: [createdTask, ...prev.priorityTasks],
      settings: {
        ...prev.settings,
        lockedProjectTitle: createdTask.title,
        lockedProjectDomain: 'Task',
        primaryFocusCategory: 'Task',
        primaryFocusEntityId: createdTask.id,
      },
    },
  };
}

export function createNewVersionFromTrophyState(
  prev: WorkspaceState,
  entryId: string,
  customVersionTitle?: string,
  customTasks?: string[]
): { nextState: WorkspaceState; versionTitle: string | null } {
  const entry = prev.workHistory.find((w) => w.id === entryId);
  if (!entry) return { nextState: prev, versionTitle: null };

  const category = inferCategoryFromEntry(entry);
  const baseTitle = inferProjectTitleFromEntry(entry);

  const existingTitles = [
    ...prev.ventures.map((v) => v.name),
    ...prev.clientProjects.map((c) => c.title),
    ...prev.academicUnits.map((u) => `${u.code} · ${u.title}`),
    ...prev.priorityTasks.map((t) => t.title),
  ];

  const autoNext = buildNextVersionTitle(baseTitle, existingTitles, entry.version);
  const versionTitle = customVersionTitle?.trim() || autoNext.title;

  const cleanedCustom = (customTasks ?? []).map((t) => t.trim()).filter(Boolean);
  let baseSeed = cleanedCustom;

  if (baseSeed.length === 0 && entry.seedTasks && entry.seedTasks.length > 0) {
    baseSeed = entry.seedTasks;
  }

  if (category === 'Venture') {
    const source = findMatchingVenture(prev, entry, baseTitle);
    if (baseSeed.length === 0 && source && source.tasks.length > 0) {
      baseSeed = source.tasks.map((t) => t.title);
    }
    if (baseSeed.length === 0) {
      baseSeed = [`Define ${versionTitle} architecture`, `Ship ${versionTitle} core build`];
    }
    const newId = createId('v');
    const created: VentureProduct = {
      id: newId,
      name: versionTitle,
      shortDescription: source?.shortDescription || `Next-generation release from ${baseTitle}`,
      vision: source?.vision || entry.detail || 'Upgraded version sprint',
      estimatedTimeline: source?.estimatedTimeline || 'Active Version',
      successCriteria: source?.successCriteria || `Ship ${versionTitle} cleanly`,
      startedAt: getTodayDateInput(),
      effort: source?.effort ?? 'Medium Effort',
      tone: 'primary',
      tasks: baseSeed.map((t) => ({ id: createId('vt'), title: t, completed: false })),
      attachments: source?.attachments ? [...source.attachments] : [],
    };
    return {
      versionTitle: created.name,
      nextState: {
        ...prev,
        activeRoute: 'command-center',
        focusLockActive: true,
        ventures: [created, ...prev.ventures],
        settings: {
          ...prev.settings,
          lockedProjectTitle: created.name,
          lockedProjectDomain: 'Venture',
          primaryFocusCategory: 'Venture',
          primaryFocusEntityId: created.id,
        },
      },
    };
  }

  if (category === 'Client') {
    const source = findMatchingClient(prev, entry, baseTitle);
    if (baseSeed.length === 0 && source) {
      baseSeed = [
        ...(source.deliverables ?? []).map((d) => d.title),
        ...(source.tasks ?? []).map((t) => t.title),
      ];
    }
    if (baseSeed.length === 0) {
      baseSeed = [`Scope ${versionTitle} deliverables`, `Ship ${versionTitle} handoff`];
    }
    const newId = createId('cp');
    const created: ClientProject = {
      id: newId,
      title: versionTitle,
      client: source?.client || 'Client Retainer',
      description: source?.description || `Versioned release derived from ${baseTitle}`,
      effortHours: source?.effortHours || Math.max(4, baseSeed.length * 3),
      effort: source?.effort ?? 'Medium Effort',
      stage: 'Discovery',
      statusLabel: `v${autoNext.version} Kickoff`,
      deliverables: [],
      tasks: baseSeed.map((t) => ({ id: createId('ct'), title: t, completed: false })),
      attachments: source?.attachments ? [...source.attachments] : [],
    };
    return {
      versionTitle: created.title,
      nextState: {
        ...prev,
        activeRoute: 'command-center',
        focusLockActive: true,
        clientProjects: [created, ...prev.clientProjects],
        settings: {
          ...prev.settings,
          lockedProjectTitle: created.title,
          lockedProjectDomain: 'Client',
          primaryFocusCategory: 'Client',
          primaryFocusEntityId: created.id,
        },
      },
    };
  }

  if (category === 'School') {
    const sourceUnit = findMatchingUnit(prev, entry, baseTitle);
    if (sourceUnit) {
      if (baseSeed.length === 0) {
        baseSeed = sourceUnit.assignments.map((a) => a.title);
      }
      if (baseSeed.length === 0) {
        baseSeed = [`Complete ${versionTitle} review set`];
      }
      const newUnitId = createId('unit');
      const nextCode = `${sourceUnit.code.replace(/\s+v\d+$/i, '')} v${autoNext.version}`;
      const newUnit: AcademicUnit = {
        ...sourceUnit,
        id: newUnitId,
        code: nextCode,
        title: customVersionTitle?.trim() || `${sourceUnit.title} (v${autoNext.version})`,
        nextMilestone: 'Version Review Milestone',
        dueLabel: 'Active',
        assignments: baseSeed.map((t) => ({ id: createId('a'), title: t, completed: false })),
      };
      const fullTitle = `${newUnit.code} · ${newUnit.title}`;
      return {
        versionTitle: fullTitle,
        nextState: {
          ...prev,
          activeRoute: 'command-center',
          focusLockActive: true,
          academicUnits: [newUnit, ...prev.academicUnits],
          settings: {
            ...prev.settings,
            lockedProjectTitle: fullTitle,
            lockedProjectDomain: 'School',
            primaryFocusCategory: 'School',
            primaryFocusEntityId: newUnit.id,
          },
        },
      };
    }
  }

  // Task / general fallback
  const sourceTask = findMatchingTask(prev, entry, baseTitle);
  if (baseSeed.length === 0 && sourceTask && sourceTask.subtasks.length > 0) {
    baseSeed = sourceTask.subtasks.map((s) => s.title);
  }
  if (baseSeed.length === 0) {
    baseSeed = [`Execute ${versionTitle} milestone`];
  }
  const newTaskId = createId('task');
  const createdTask: PriorityTask = {
    id: newTaskId,
    title: versionTitle,
    tag:
      sourceTask?.tag ??
      (entry.domain === 'School'
        ? 'Academic'
        : entry.domain === 'Wellness'
        ? 'Physical'
        : 'Deep Focus'),
    duration: sourceTask?.duration || '45m',
    completed: false,
    subtasks: baseSeed.map((t) => ({ id: createId('sub'), title: t, completed: false })),
    reminders: [
      { id: createId('rem'), label: '24h ✓', state: 'done' },
      { id: createId('rem'), label: '2h Active', state: 'active' },
      { id: createId('rem'), label: '15m Lock', state: 'upcoming' },
    ],
    attachments: sourceTask?.attachments ? [...sourceTask.attachments] : [],
    scratchpad: `New version created from "${baseTitle}" in Trophies.`,
  };
  return {
    versionTitle: createdTask.title,
    nextState: {
      ...prev,
      activeRoute: 'command-center',
      focusLockActive: true,
      selectedTaskId: createdTask.id,
      priorityTasks: [createdTask, ...prev.priorityTasks],
      settings: {
        ...prev.settings,
        lockedProjectTitle: createdTask.title,
        lockedProjectDomain: 'Task',
        primaryFocusCategory: 'Task',
        primaryFocusEntityId: createdTask.id,
      },
    },
  };
}
