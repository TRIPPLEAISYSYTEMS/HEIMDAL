import { EffortTier, PriorityTask, WorkspaceState } from '../types/neuralTrack';
import { getEffortUrgencyMeta, normalizeEffortTier } from './effortUrgency';

export interface RankedFocusTask {
  task: PriorityTask;
  impactScore: number;
  reason: string;
}

export interface CrossModuleCandidate {
  id: string;
  sourceModule: 'Venture' | 'School' | 'Clients' | 'Waitlist';
  title: string;
  tag: PriorityTask['tag'];
  duration: string;
  detail: string;
  scratchpad: string;
  urgencyRank: number;
  effort?: EffortTier;
}

const TAG_WEIGHT: Record<PriorityTask['tag'], number> = {
  'Deep Focus': 40,
  Venture: 32,
  Academic: 28,
  Physical: 20,
  Admin: 14,
};

export function rankPriorityTasks(
  tasks: PriorityTask[],
  selectedTaskId: string
): RankedFocusTask[] {
  return [...tasks]
    .map((task) => {
      const tagScore = TAG_WEIGHT[task.tag] ?? 15;
      const doneSubs = task.subtasks.filter((s) => s.completed).length;
      const momentumScore = task.subtasks.length > 0 && doneSubs < task.subtasks.length ? 8 : 0;
      const selectedBoost = task.id === selectedTaskId ? 10 : 0;
      const completionPenalty = task.completed ? -100 : 0;

      const impactScore = tagScore + momentumScore + selectedBoost + completionPenalty;
      const reason = task.completed
        ? 'Completed'
        : task.tag === 'Deep Focus'
        ? 'Highest leverage sprint'
        : momentumScore > 0
        ? `${doneSubs}/${task.subtasks.length} subtasks done`
        : `${task.tag} block`;

      return { task, impactScore, reason };
    })
    .sort((a, b) => b.impactScore - a.impactScore);
}

export function collectCrossModuleCandidates(state: WorkspaceState): CrossModuleCandidate[] {
  const activeTitles = new Set(
    state.priorityTasks.map((t) => t.title.trim().toLowerCase())
  );

  const candidates: CrossModuleCandidate[] = [];

  for (const venture of state.ventures) {
    const nextTask = venture.tasks.find((t) => !t.completed);
    const title = nextTask ? `${venture.name}: ${nextTask.title}` : venture.name;
    if (activeTitles.has(title.toLowerCase())) continue;
    const urgency = getEffortUrgencyMeta(venture.effort);
    candidates.push({
      id: `cand-v-${venture.id}`,
      sourceModule: 'Venture',
      title,
      tag: 'Venture',
      duration: '45m',
      detail: `${urgency.effort} (${urgency.urgencyShort}) · ${
        venture.estimatedTimeline || venture.shortDescription || 'Active Venture'
      }`,
      scratchpad: `Pulled into Focus Mode from Venture "${venture.name}" (${urgency.effort}).`,
      urgencyRank: urgency.urgencyRank,
      effort: urgency.effort,
    });
  }

  for (const deliv of state.academicDeliverables) {
    if (deliv.completed) continue;
    const typeLabel =
      deliv.type === 'cat' ? 'CAT' : deliv.type === 'report' ? 'Report' : 'Assignment';
    const title = `${deliv.unitCode} · ${typeLabel}: ${deliv.title}`;
    if (activeTitles.has(title.toLowerCase())) continue;
    candidates.push({
      id: `cand-deliv-${deliv.id}`,
      sourceModule: 'School',
      title,
      tag: 'Academic',
      duration: '45m',
      detail: deliv.dueDate ? `Due ${deliv.dueDate}` : `${typeLabel} due`,
      scratchpad: `Pulled into Focus Mode from School (${typeLabel}).`,
      urgencyRank: 1,
    });
  }

  for (const project of state.clientProjects) {
    if (project.stage === 'Delivered') continue;
    const candidateTitle = `${project.title} (${project.stage})`;
    if (activeTitles.has(candidateTitle.toLowerCase())) continue;
    const effort = normalizeEffortTier(project.effort, project.effortHours);
    const urgency = getEffortUrgencyMeta(effort);
    candidates.push({
      id: `cand-cp-${project.id}`,
      sourceModule: 'Clients',
      title: candidateTitle,
      tag: 'Deep Focus',
      duration: '45m',
      detail: `${effort} (${urgency.urgencyShort}) · ${project.client}`,
      scratchpad: `Pulled into Focus Mode from Client Pipeline (${project.client}).`,
      urgencyRank: urgency.urgencyRank,
      effort,
    });
  }

  for (const unit of state.academicUnits) {
    const pendingAssignment = unit.assignments.find((a) => !a.completed);
    const title = pendingAssignment
      ? `${unit.code.split(' · ')[0]} · ${pendingAssignment.title}`
      : `${unit.code.split(' · ')[0]} · ${unit.nextMilestone}`;
    if (activeTitles.has(title.toLowerCase())) continue;
    candidates.push({
      id: `cand-ac-${unit.id}`,
      sourceModule: 'School',
      title,
      tag: 'Academic',
      duration: '25m',
      detail: `${unit.title} · Due ${unit.dueLabel}`,
      scratchpad: `Pulled into Focus Mode from ${unit.code} (${unit.dueLabel}).`,
      urgencyRank: 2,
    });
  }

  for (const idea of state.waitlistIdeas) {
    if (idea.promoted) continue;
    if (activeTitles.has(idea.title.toLowerCase())) continue;
    const urgency = getEffortUrgencyMeta(idea.effort);
    candidates.push({
      id: `cand-idea-${idea.id}`,
      sourceModule: 'Waitlist',
      title: idea.title,
      tag: idea.domain === 'Ventures' ? 'Venture' : idea.domain === 'School' ? 'Academic' : 'Deep Focus',
      duration: '30m',
      detail: `${urgency.effort} (${urgency.urgencyShort}) · ROI ${idea.roiScore}`,
      scratchpad: `Pulled from Waitlist (${idea.domain} · ${urgency.effort}).`,
      urgencyRank: urgency.urgencyRank,
      effort: urgency.effort,
    });
  }

  return candidates
    .sort((a, b) => a.urgencyRank - b.urgencyRank)
    .slice(0, 8);
}
