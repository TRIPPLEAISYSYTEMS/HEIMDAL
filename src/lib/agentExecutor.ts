import type { WorkspaceContextValue } from '../context/WorkspaceContext';
import {
  DomainRoute,
  EffortTier,
  PipelineStage,
  PrimaryFocusCategory,
  PriorityTask,
  WorkHistoryEntry,
  WorkspaceState,
} from '../types/neuralTrack';
import { createId } from './id';
import { buildAttachmentFromFile, normalizeExternalUrl } from './attachmentStorage';

export interface ToolCallPayload {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ExecutedAgentAction {
  id: string;
  name: string;
  summary: string;
  routeTarget?: DomainRoute;
  ok: boolean;
  result: unknown;
}

const VALID_EFFORTS: readonly EffortTier[] = ['Low Effort', 'Medium Effort', 'High Effort'];
const VALID_STAGES: readonly PipelineStage[] = ['Discovery', 'In Progress', 'Review', 'Delivered'];
const VALID_ROUTES: readonly DomainRoute[] = [
  'command-center',
  'intelligence',
  'productivity',
  'ventures',
  'clients',
  'finance',
  'learning',
  'wellness',
  'knowledge',
  'automations',
  'pilot',
  'analytics',
  'settings',
  // Legacy routes
  'school',
  'waitlist',
  'history',
  'calendar-tasks',
  'agent',
];

function asEffort(raw: unknown, fallback: EffortTier = 'Medium Effort'): EffortTier {
  if (typeof raw === 'string') {
    const low = raw.toLowerCase();
    if (low.includes('low')) return 'Low Effort';
    if (low.includes('high')) return 'High Effort';
    if (low.includes('med')) return 'Medium Effort';
    if ((VALID_EFFORTS as readonly string[]).includes(raw)) return raw as EffortTier;
  }
  return fallback;
}

function asStage(raw: unknown, fallback: PipelineStage = 'Discovery'): PipelineStage {
  if (typeof raw === 'string') {
    const low = raw.toLowerCase();
    if (low.includes('deliv') || low.includes('done')) return 'Delivered';
    if (low.includes('rev')) return 'Review';
    if (low.includes('prog') || low.includes('active')) return 'In Progress';
    if ((VALID_STAGES as readonly string[]).includes(raw)) return raw as PipelineStage;
  }
  return fallback;
}

function findBestMatch<T extends { id: string }>(
  list: T[],
  id: unknown,
  query: unknown,
  fields: (item: T) => string[]
): T | undefined {
  if (typeof id === 'string' && id.trim()) {
    const byId = list.find((item) => item.id === id.trim());
    if (byId) return byId;
  }
  if (typeof query === 'string' && query.trim()) {
    const q = query.trim().toLowerCase();
    return (
      list.find((item) => fields(item).some((f) => f.toLowerCase() === q)) ??
      list.find((item) => fields(item).some((f) => f.toLowerCase().includes(q)))
    );
  }
  return undefined;
}

export function buildWorkspaceSnapshot(state: WorkspaceState) {
  return {
    activeRoute: state.activeRoute,
    focusLockActive: state.focusLockActive,
    primaryFocus: {
      title: state.settings.lockedProjectTitle,
      category: state.settings.primaryFocusCategory,
      entityId: state.settings.primaryFocusEntityId,
      timeWindow: state.settings.primaryFocusTime,
    },
    priorityTasks: state.priorityTasks.map((t) => ({
      id: t.id,
      title: t.title,
      tag: t.tag,
      duration: t.duration,
      completed: t.completed,
      subtasks: t.subtasks.map((s) => ({ id: s.id, title: s.title, completed: s.completed })),
    })),
    clientProjects: state.clientProjects.map((c) => ({
      id: c.id,
      client: c.client,
      title: c.title,
      stage: c.stage,
      effort: c.effort ?? 'Medium Effort',
      effortHours: c.effortHours,
      progress: c.progress ?? 0,
      deadline: c.deadline ?? '',
      statusLabel: c.statusLabel,
      description: c.description ?? '',
      deliverables: (c.deliverables ?? []).map((d) => ({
        id: d.id,
        title: d.title,
        dueDate: d.dueDate ?? '',
        completed: d.completed,
      })),
      tasks: (c.tasks ?? []).map((t) => ({ id: t.id, title: t.title, completed: t.completed })),
      attachmentsCount: (c.attachments ?? []).length,
    })),
    scopeCreepItems: state.scopeCreepItems,
    ventures: state.ventures.map((v) => ({
      id: v.id,
      name: v.name,
      shortDescription: v.shortDescription,
      effort: v.effort ?? 'Medium Effort',
      estimatedTimeline: v.estimatedTimeline,
      tasks: v.tasks.map((t) => ({ id: t.id, title: t.title, completed: t.completed })),
      attachmentsCount: (v.attachments ?? []).length,
    })),
    academicUnits: state.academicUnits.map((u) => ({
      id: u.id,
      code: u.code,
      title: u.title,
      credits: u.credits,
      gradePct: u.gradePct,
      nextMilestone: u.nextMilestone,
      dueLabel: u.dueLabel,
      assignments: u.assignments.map((a) => ({ id: a.id, title: a.title, completed: a.completed })),
    })),
    academicDeliverables: state.academicDeliverables,
    studyBlocks: state.studyBlocks,
    waitlistIdeas: state.waitlistIdeas.map((i) => ({
      id: i.id,
      title: i.title,
      domain: i.domain,
      impact: i.impact,
      effort: i.effort,
      roiScore: i.roiScore,
      promoted: Boolean(i.promoted),
      tasks: (i.tasks ?? []).map((t) => ({ id: t.id, title: t.title, completed: t.completed })),
    })),
    wellness: {
      gymRunStreakDays: state.gymRunStreakDays,
      academicsStreakDays: state.academicsStreakDays,
      habits: state.habits.map((h) => ({
        id: h.id,
        name: h.name,
        kind: h.kind,
        streakDays: h.streakDays,
        winsCount: h.winsCount,
      })),
      liftsKg: state.lifts.map((l) => ({
        id: l.id,
        name: l.name,
        weightKg: l.weightKg,
        sets: l.sets,
        reps: l.reps,
        deltaKg: l.deltaKg,
      })),
      trainingDays: state.trainingDays.map((d) => ({
        id: d.id,
        day: d.day,
        title: d.title,
        type: d.type,
        completed: d.completed,
        volumeKg: d.volumeKg ?? 0,
        distanceKm: d.distanceKm ?? 0,
      })),
    },
    workHistoryCount: state.workHistory.length,
    recentTrophies: state.workHistory.slice(0, 8),
  };
}

export async function executeAgentToolCalls(
  calls: ToolCallPayload[],
  workspace: WorkspaceContextValue,
  uploadedFiles: File[] = []
): Promise<ExecutedAgentAction[]> {
  const actions: ExecutedAgentAction[] = [];

  const attachFilesTo = async (
    domain: 'client' | 'venture' | 'waitlist' | 'unit',
    entityId: string
  ) => {
    if (!entityId || uploadedFiles.length === 0) return 0;
    let count = 0;
    for (const file of uploadedFiles) {
      const { item } = buildAttachmentFromFile(file);
      const ok = await workspace.addEntityAttachment(domain, entityId, item, file);
      if (ok) count += 1;
    }
    return count;
  };

  for (const call of calls) {
    const args = call.args ?? {};
    const liveState = workspace.getLatestState();

    try {
      switch (call.name) {
        case 'create_client_project': {
          const client = String(args.client || 'New Client').trim();
          const title = String(args.title || `${client} Engagement`).trim();
          const effort = asEffort(args.effort, 'Medium Effort');
          const stage = asStage(args.stage, 'Discovery');
          const effortHours = Math.max(1, Number(args.effortHours) || 10);
          const rawDeliverables = Array.isArray(args.deliverables) ? args.deliverables : [];
          const deliverables = rawDeliverables
            .map((d) => {
              if (!d || typeof d !== 'object') return null;
              const rec = d as Record<string, unknown>;
              const delivTitle = String(rec.title || '').trim();
              if (!delivTitle) return null;
              return {
                id: createId('cdel'),
                title: delivTitle,
                description: rec.description ? String(rec.description).trim() : undefined,
                dueDate: rec.dueDate ? String(rec.dueDate).trim() : undefined,
                completed: false,
              };
            })
            .filter((d): d is NonNullable<typeof d> => Boolean(d));

          const rawTasks = Array.isArray(args.tasks) ? args.tasks : [];
          const tasks = rawTasks
            .map((t) => String(t || '').trim())
            .filter(Boolean)
            .map((taskTitle) => ({
              id: createId('ct'),
              title: taskTitle,
              completed: false,
            }));

          const newId = workspace.addClientProject({
            client,
            title,
            description: args.description ? String(args.description).trim() : undefined,
            deadline: args.deadline ? String(args.deadline).trim() : undefined,
            effortHours,
            effort,
            stage,
            progress: stage === 'Delivered' ? 100 : stage === 'Review' ? 90 : stage === 'In Progress' ? 25 : 0,
            statusLabel: String(args.statusLabel || (stage === 'Discovery' ? 'Intake Logged' : stage)).trim(),
            deliverables,
            tasks,
            attachments: [],
          });

          const rawLinks = Array.isArray(args.links) ? args.links : [];
          for (const linkObj of rawLinks) {
            if (!linkObj || typeof linkObj !== 'object') continue;
            const rec = linkObj as Record<string, unknown>;
            const validUrl = normalizeExternalUrl(String(rec.url || ''));
            if (validUrl && newId) {
              await workspace.addEntityAttachment('client', newId, {
                name: String(rec.name || validUrl).trim().slice(0, 180),
                meta: validUrl,
                type: 'link',
              });
            }
          }

          let attachedFiles = 0;
          if (args.attachUploadedFiles && newId) {
            attachedFiles = await attachFilesTo('client', newId);
          }

          if (args.promoteToFocus && newId) {
            workspace.promoteToPrimaryFocus({
              category: 'Client',
              entityId: newId,
              title,
            });
          }

          actions.push({
            id: call.id,
            name: call.name,
            ok: true,
            routeTarget: 'clients',
            summary: `Created client project "${title}" for ${client} (${deliverables.length} deliverables, ${tasks.length} tasks${attachedFiles ? `, ${attachedFiles} file attached` : ''})`,
            result: {
              createdId: newId,
              client,
              title,
              effort,
              stage,
              deliverablesCount: deliverables.length,
              tasksCount: tasks.length,
              attachedFiles,
            },
          });
          break;
        }

        case 'update_client_project': {
          const target = findBestMatch(
            liveState.clientProjects,
            args.projectId,
            args.matchTitleOrClient,
            (c) => [c.title, c.client]
          );
          if (!target) {
            actions.push({
              id: call.id,
              name: call.name,
              ok: false,
              summary: 'Client project not found',
              result: { error: 'No matching client project found.' },
            });
            break;
          }
          const partial: Record<string, unknown> = {};
          if (args.stage !== undefined) partial.stage = asStage(args.stage, target.stage);
          if (args.progress !== undefined) {
            partial.progress = Math.max(0, Math.min(100, Math.round(Number(args.progress) || 0)));
          }
          if (args.deadline !== undefined) partial.deadline = String(args.deadline).trim();
          if (args.description !== undefined) partial.description = String(args.description).trim();
          if (args.effort !== undefined) partial.effort = asEffort(args.effort);
          if (args.effortHours !== undefined) partial.effortHours = Math.max(1, Number(args.effortHours) || target.effortHours);
          if (args.statusLabel !== undefined) partial.statusLabel = String(args.statusLabel).trim();
          if (typeof args.signedOff === 'boolean') partial.signedOff = args.signedOff;

          workspace.updateClientProject(target.id, partial);
          actions.push({
            id: call.id,
            name: call.name,
            ok: true,
            routeTarget: 'clients',
            summary: `Updated client project "${target.title}"`,
            result: { updatedId: target.id, title: target.title, partial },
          });
          break;
        }

        case 'add_client_deliverable_or_task': {
          const target = findBestMatch(
            liveState.clientProjects,
            args.projectId,
            args.matchTitleOrClient,
            (c) => [c.title, c.client]
          );
          if (!target) {
            actions.push({
              id: call.id,
              name: call.name,
              ok: false,
              summary: 'Client project not found',
              result: { error: 'No matching client project found.' },
            });
            break;
          }
          const kind = String(args.kind || 'task').toLowerCase();
          const action = String(args.action || 'add').toLowerCase();
          const title = String(args.title || '').trim();

          if (kind === 'deliverable') {
            if (action === 'toggle') {
              const deliv = findBestMatch(target.deliverables ?? [], undefined, title, (d) => [d.title]);
              if (!deliv) {
                actions.push({
                  id: call.id,
                  name: call.name,
                  ok: false,
                  summary: `Deliverable "${title}" not found`,
                  result: { error: 'Deliverable not found' },
                });
                break;
              }
              workspace.toggleClientDeliverable(target.id, deliv.id);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'clients',
                summary: `Toggled deliverable "${deliv.title}" on ${target.title}`,
                result: { toggledDeliverable: deliv.title },
              });
            } else {
              workspace.addClientDeliverable(target.id, {
                title,
                description: args.description ? String(args.description) : undefined,
                dueDate: args.dueDate ? String(args.dueDate) : undefined,
                completed: false,
              });
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'clients',
                summary: `Added deliverable "${title}" to ${target.title}`,
                result: { addedDeliverable: title, project: target.title },
              });
            }
          } else {
            if (action === 'toggle') {
              const task = findBestMatch(target.tasks ?? [], undefined, title, (t) => [t.title]);
              if (!task) {
                actions.push({
                  id: call.id,
                  name: call.name,
                  ok: false,
                  summary: `Task "${title}" not found`,
                  result: { error: 'Client task not found' },
                });
                break;
              }
              workspace.toggleClientTask(target.id, task.id);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'clients',
                summary: `Toggled task "${task.title}" on ${target.title}`,
                result: { toggledTask: task.title },
              });
            } else {
              workspace.addClientTask(target.id, title);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'clients',
                summary: `Added task "${title}" to ${target.title}`,
                result: { addedTask: title, project: target.title },
              });
            }
          }
          break;
        }

        case 'manage_scope_creep': {
          const action = String(args.action || 'add').toLowerCase();
          const title = String(args.title || '').trim();
          if (action === 'resolve') {
            const item = findBestMatch(liveState.scopeCreepItems, args.itemId, title, (s) => [s.title, s.client]);
            if (!item) {
              actions.push({
                id: call.id,
                name: call.name,
                ok: false,
                summary: 'Scope item not found',
                result: { error: 'Scope item not found' },
              });
              break;
            }
            const status =
              args.status === 'add-on-scoped' || args.status === 'deferred' || args.status === 'pending'
                ? args.status
                : 'add-on-scoped';
            workspace.resolveScopeCreep(item.id, status);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'clients',
              summary: `Marked scope request "${item.title}" as ${status}`,
              result: { itemId: item.id, status },
            });
          } else {
            const client = String(args.client || liveState.clientProjects[0]?.client || 'General Client').trim();
            const hours = Math.max(1, Number(args.hours) || 3);
            workspace.addScopeCreep(title, client, hours);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'clients',
              summary: `Logged scope creep "${title}" (+${hours}h for ${client})`,
              result: { title, client, hours },
            });
          }
          break;
        }

        case 'create_venture': {
          const name = String(args.name || 'New Venture').trim();
          const effort = asEffort(args.effort, 'Medium Effort');
          const tasks = (Array.isArray(args.tasks) ? args.tasks : [])
            .map((t) => String(t || '').trim())
            .filter(Boolean)
            .map((title) => ({ id: createId('vt'), title, completed: false }));

          const newId = workspace.addVenture({
            name,
            shortDescription: String(args.shortDescription || '').trim(),
            vision: String(args.vision || '').trim(),
            estimatedTimeline: String(args.estimatedTimeline || '').trim(),
            successCriteria: String(args.successCriteria || '').trim(),
            startedAt: new Date().toISOString().slice(0, 10),
            effort,
            tasks,
            tone: 'primary',
            attachments: [],
          });

          let attached = 0;
          if (args.attachUploadedFiles && newId) {
            attached = await attachFilesTo('venture', newId);
          }
          if (args.promoteToFocus && newId) {
            workspace.promoteToPrimaryFocus({ category: 'Venture', entityId: newId, title: name });
          }

          actions.push({
            id: call.id,
            name: call.name,
            ok: true,
            routeTarget: 'ventures',
            summary: `Created venture "${name}" (${tasks.length} tasks${attached ? `, ${attached} file attached` : ''})`,
            result: { createdId: newId, name, effort, tasksCount: tasks.length },
          });
          break;
        }

        case 'manage_venture_task': {
          const venture = findBestMatch(liveState.ventures, args.ventureId, args.ventureName, (v) => [v.name]);
          if (!venture) {
            actions.push({
              id: call.id,
              name: call.name,
              ok: false,
              summary: 'Venture not found',
              result: { error: 'No matching venture found' },
            });
            break;
          }
          const taskTitle = String(args.taskTitle || '').trim();
          if (String(args.action).toLowerCase() === 'toggle') {
            const task = findBestMatch(venture.tasks, undefined, taskTitle, (t) => [t.title]);
            if (!task) {
              actions.push({
                id: call.id,
                name: call.name,
                ok: false,
                summary: `Venture task "${taskTitle}" not found`,
                result: { error: 'Venture task not found' },
              });
              break;
            }
            workspace.toggleVentureTask(venture.id, task.id);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'ventures',
              summary: `Toggled venture task "${task.title}" on ${venture.name}`,
              result: { venture: venture.name, task: task.title },
            });
          } else {
            workspace.addVentureTask(venture.id, taskTitle);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'ventures',
              summary: `Added venture task "${taskTitle}" to ${venture.name}`,
              result: { venture: venture.name, addedTask: taskTitle },
            });
          }
          break;
        }

        case 'log_shipped_release': {
          const release = String(args.release || '').trim();
          const venture = String(args.venture || 'Venture').trim();
          const impact = String(args.impact || 'Shipped').trim();
          workspace.logRelease(release, venture, impact);
          actions.push({
            id: call.id,
            name: call.name,
            ok: true,
            routeTarget: 'ventures',
            summary: `Logged release "${release}" for ${venture}`,
            result: { release, venture, impact },
          });
          break;
        }

        case 'manage_school_work': {
          const op = String(args.operation || '').toLowerCase();
          if (op === 'create_unit') {
            const code = String(args.unitCode || 'COURSE-101').trim();
            const title = String(args.unitTitle || args.title || 'New Unit').trim();
            const newId = workspace.addAcademicUnit({
              code,
              title,
              credits: Math.max(1, Number(args.credits) || 3),
              gradePct: Math.max(0, Math.min(100, Number(args.gradePct) || 85)),
              gradeLetter: 'A',
              nextMilestone: String(args.nextMilestone || 'Module 1').trim(),
              dueLabel: String(args.dueLabel || 'Upcoming').trim(),
              tone: 'primary',
              attachments: [],
            });
            if (args.attachUploadedFiles && newId) {
              await attachFilesTo('unit', newId);
            }
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'school',
              summary: `Added academic unit ${code} — ${title}`,
              result: { createdId: newId, code, title },
            });
          } else if (op === 'add_assignment' || op === 'toggle_assignment') {
            const unit = findBestMatch(liveState.academicUnits, undefined, args.unitCode || args.unitTitle, (u) => [
              u.code,
              u.title,
            ]);
            if (!unit) {
              actions.push({
                id: call.id,
                name: call.name,
                ok: false,
                summary: 'Academic unit not found',
                result: { error: 'Academic unit not found' },
              });
              break;
            }
            const title = String(args.title || '').trim();
            if (op === 'toggle_assignment') {
              const a = findBestMatch(unit.assignments, undefined, title, (x) => [x.title]);
              if (!a) {
                actions.push({
                  id: call.id,
                  name: call.name,
                  ok: false,
                  summary: `Assignment "${title}" not found`,
                  result: { error: 'Assignment not found' },
                });
                break;
              }
              workspace.toggleAssignment(unit.id, a.id);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'school',
                summary: `Toggled assignment "${a.title}" in ${unit.code}`,
                result: { unit: unit.code, assignment: a.title },
              });
            } else {
              workspace.addAssignment(unit.id, title);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'school',
                summary: `Added assignment "${title}" to ${unit.code}`,
                result: { unit: unit.code, addedAssignment: title },
              });
            }
          } else if (op === 'add_deliverable' || op === 'toggle_deliverable') {
            const title = String(args.title || '').trim();
            if (op === 'toggle_deliverable') {
              const d = findBestMatch(liveState.academicDeliverables, undefined, title, (x) => [x.title]);
              if (!d) {
                actions.push({
                  id: call.id,
                  name: call.name,
                  ok: false,
                  summary: `Deliverable "${title}" not found`,
                  result: { error: 'Academic deliverable not found' },
                });
                break;
              }
              workspace.toggleAcademicDeliverable(d.id);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'school',
                summary: `Toggled academic deliverable "${d.title}"`,
                result: { deliverable: d.title },
              });
            } else {
              const dType =
                args.deliverableType === 'cat' || args.deliverableType === 'report'
                  ? args.deliverableType
                  : 'assignment';
              workspace.addAcademicDeliverable({
                type: dType,
                title,
                unitCode: String(args.unitCode || 'General').trim(),
                dueDate: String(args.dueLabel || '').trim(),
                notes: String(args.notes || '').trim(),
                completed: false,
              });
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'school',
                summary: `Added ${dType.toUpperCase()} "${title}"`,
                result: { type: dType, title },
              });
            }
          } else if (op === 'add_study_block' || op === 'toggle_study_block') {
            const title = String(args.title || 'Study Sprint').trim();
            if (op === 'toggle_study_block') {
              const b = findBestMatch(liveState.studyBlocks, undefined, title, (x) => [x.title]);
              if (b) {
                workspace.toggleStudyBlock(b.id);
                actions.push({
                  id: call.id,
                  name: call.name,
                  ok: true,
                  routeTarget: 'school',
                  summary: `Toggled study block "${b.title}"`,
                  result: { studyBlock: b.title },
                });
              }
            } else {
              const mins = Math.max(5, Number(args.minutes) || 25);
              workspace.addStudyBlock(title, mins);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'school',
                summary: `Added ${mins}m study block "${title}"`,
                result: { title, minutes: mins },
              });
            }
          }
          break;
        }

        case 'manage_focus_priority_task': {
          const op = String(args.operation || '').toLowerCase();
          const title = String(args.title || '').trim();
          if (op === 'add_task') {
            const tag = (['Deep Focus', 'Admin', 'Physical', 'Academic', 'Venture'].includes(
              String(args.tag)
            )
              ? args.tag
              : 'Deep Focus') as PriorityTask['tag'];
            const id = workspace.addPriorityTask(title, tag, String(args.duration || '30m'));
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'command-center',
              summary: `Added focus priority "${title}"`,
              result: { createdId: id, title, tag },
            });
          } else if (op === 'toggle_task') {
            const t = findBestMatch(liveState.priorityTasks, undefined, title, (x) => [x.title]);
            if (!t) {
              actions.push({
                id: call.id,
                name: call.name,
                ok: false,
                summary: `Focus task "${title}" not found`,
                result: { error: 'Priority task not found' },
              });
              break;
            }
            workspace.togglePriorityTask(t.id);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'command-center',
              summary: `Toggled focus task "${t.title}"`,
              result: { task: t.title },
            });
          } else if (op === 'add_subtask' || op === 'toggle_subtask') {
            const parent = findBestMatch(
              liveState.priorityTasks,
              undefined,
              args.parentTaskTitle || liveState.selectedTaskId,
              (x) => [x.title, x.id]
            );
            if (!parent) {
              actions.push({
                id: call.id,
                name: call.name,
                ok: false,
                summary: 'Parent priority task not found',
                result: { error: 'Parent task not found' },
              });
              break;
            }
            if (op === 'toggle_subtask') {
              const sub = findBestMatch(parent.subtasks, undefined, title, (s) => [s.title]);
              if (sub) {
                workspace.toggleSubtask(parent.id, sub.id);
                actions.push({
                  id: call.id,
                  name: call.name,
                  ok: true,
                  routeTarget: 'command-center',
                  summary: `Toggled subtask "${sub.title}"`,
                  result: { subtask: sub.title },
                });
              }
            } else {
              workspace.addSubtask(parent.id, title);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'command-center',
                summary: `Added subtask "${title}" to ${parent.title}`,
                result: { parent: parent.title, subtask: title },
              });
            }
          } else if (op === 'set_primary_focus') {
            const cat = (['Venture', 'School', 'Client', 'Task'].includes(String(args.category))
              ? args.category
              : 'Task') as PrimaryFocusCategory;
            workspace.promoteToPrimaryFocus({
              category: cat,
              entityId: '',
              title: title || 'Primary Focus',
              timeWindow: args.timeWindow ? String(args.timeWindow) : undefined,
            });
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'command-center',
              summary: `Set Primary Focus to "${title}" (${cat})`,
              result: { title, category: cat },
            });
          } else if (op === 'toggle_focus_lock') {
            workspace.toggleFocusLock();
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'command-center',
              summary: 'Toggled Focus Lock',
              result: { toggled: true },
            });
          }
          break;
        }

        case 'manage_waitlist_idea': {
          const op = String(args.operation || 'add').toLowerCase();
          const title = String(args.title || '').trim();
          if (op === 'promote') {
            const idea = findBestMatch(liveState.waitlistIdeas, undefined, title, (i) => [i.title]);
            if (!idea) {
              actions.push({
                id: call.id,
                name: call.name,
                ok: false,
                summary: `Waitlist idea "${title}" not found`,
                result: { error: 'Waitlist idea not found' },
              });
              break;
            }
            workspace.promoteIdeaToFocusSlot(idea.id);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'command-center',
              summary: `Promoted waitlist idea "${idea.title}" to Focus`,
              result: { promotedId: idea.id, title: idea.title },
            });
          } else {
            const effort = asEffort(args.effort, 'Low Effort');
            const impact = args.impact === 'Med Impact' ? 'Med Impact' : 'High Impact';
            const tasks = (Array.isArray(args.tasks) ? args.tasks : [])
              .map((t) => String(t || '').trim())
              .filter(Boolean)
              .map((tTitle) => ({ id: createId('it'), title: tTitle, completed: false }));
            const newId = workspace.addWaitlistIdea(
              title,
              String(args.domain || 'Ventures').trim(),
              impact,
              effort,
              undefined,
              undefined,
              tasks
            );
            if (args.summary && newId) {
              workspace.updateWaitlistIdea(newId, { summary: String(args.summary).trim() });
            }
            if (args.attachUploadedFiles && newId) {
              await attachFilesTo('waitlist', newId);
            }
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'waitlist',
              summary: `Added "${title}" to Idea/Project Waitlist (${effort})`,
              result: { createdId: newId, title, effort, impact },
            });
          }
          break;
        }

        case 'manage_wellness': {
          const op = String(args.operation || '').toLowerCase();
          const name = String(args.name || '').trim();
          if (op === 'add_lift') {
            const weightKg = Math.max(0, Number(args.weightKg) || 60);
            const sets = Math.max(1, Math.round(Number(args.sets) || 3));
            const reps = Math.max(1, Math.round(Number(args.reps) || 8));
            workspace.addLift(name, weightKg, sets, reps);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'wellness',
              summary: `Added lift ${name}: ${weightKg} kg · ${sets} sets × ${reps} reps`,
              result: { name, weightKg, sets, reps },
            });
          } else if (op === 'increment_lift') {
            const lift = findBestMatch(liveState.lifts, undefined, name, (l) => [l.name]);
            if (!lift) {
              actions.push({
                id: call.id,
                name: call.name,
                ok: false,
                summary: `Lift "${name}" not found`,
                result: { error: 'Lift not found' },
              });
              break;
            }
            const deltaKg = Number(args.deltaKg) || 2.5;
            workspace.incrementLiftWeight(lift.id, deltaKg);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'wellness',
              summary: `Updated ${lift.name} by ${deltaKg > 0 ? `+${deltaKg}` : deltaKg} kg`,
              result: { lift: lift.name, deltaKg },
            });
          } else if (op === 'add_habit') {
            const kind = args.habitKind === 'quit' ? 'quit' : 'build';
            workspace.addHabit({
              name,
              kind,
              targetLabel: args.targetLabel ? String(args.targetLabel) : undefined,
            });
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: 'wellness',
              summary: `Added ${kind} habit "${name}"`,
              result: { name, kind },
            });
          } else if (op === 'log_habit_win' || op === 'log_craving_resisted') {
            const habit = findBestMatch(liveState.habits, undefined, name, (h) => [h.name]);
            if (!habit) {
              actions.push({
                id: call.id,
                name: call.name,
                ok: false,
                summary: `Habit "${name}" not found`,
                result: { error: 'Habit not found' },
              });
              break;
            }
            if (op === 'log_craving_resisted') {
              workspace.logHabitCravingResisted(habit.id);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'wellness',
                summary: `Logged craving resisted for "${habit.name}"`,
                result: { habit: habit.name },
              });
            } else {
              workspace.logHabitWin(habit.id);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'wellness',
                summary: `Logged win for "${habit.name}"`,
                result: { habit: habit.name },
              });
            }
          } else if (op === 'toggle_training_day') {
            const day = findBestMatch(liveState.trainingDays, undefined, name, (d) => [d.day, d.title]);
            if (day) {
              workspace.toggleTrainingDay(day.id);
              actions.push({
                id: call.id,
                name: call.name,
                ok: true,
                routeTarget: 'wellness',
                summary: `Toggled training day ${day.day} (${day.title})`,
                result: { day: day.day, title: day.title },
              });
            }
          }
          break;
        }

        case 'log_milestone_trophy': {
          const domain = (['Clients', 'Ventures', 'School', 'Wellness', 'Focus'].includes(
            String(args.domain)
          )
            ? args.domain
            : 'Focus') as WorkHistoryEntry['domain'];
          const tier = (['legendary', 'epic', 'rare'].includes(String(args.tier))
            ? args.tier
            : 'epic') as WorkHistoryEntry['tier'];
          const title = String(args.title || 'Milestone Verified').trim();
          const impact = String(args.impact || 'Completed').trim();
          workspace.logMilestone(
            title,
            domain,
            impact,
            args.detail ? String(args.detail) : undefined,
            tier
          );
          actions.push({
            id: call.id,
            name: call.name,
            ok: true,
            routeTarget: 'history',
            summary: `Logged trophy milestone "${title}" (${domain})`,
            result: { title, domain, impact, tier },
          });
          break;
        }

        case 'navigate_to_domain': {
          const route = String(args.route || 'command-center') as DomainRoute;
          if ((VALID_ROUTES as readonly string[]).includes(route)) {
            workspace.setActiveRoute(route);
            actions.push({
              id: call.id,
              name: call.name,
              ok: true,
              routeTarget: route,
              summary: `Switched view to ${route}`,
              result: { activeRoute: route },
            });
          } else {
            actions.push({
              id: call.id,
              name: call.name,
              ok: false,
              summary: `Unknown route: ${route}`,
              result: { error: `Invalid route: ${route}` },
            });
          }
          break;
        }

        default: {
          actions.push({
            id: call.id,
            name: call.name,
            ok: false,
            summary: `Unsupported tool "${call.name}"`,
            result: { error: `Unknown tool: ${call.name}` },
          });
        }
      }
    } catch (err) {
      actions.push({
        id: call.id,
        name: call.name,
        ok: false,
        summary: `Failed "${call.name}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        result: { error: err instanceof Error ? err.message : 'Execution error' },
      });
    }
  }

  return actions;
}
