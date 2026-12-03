import { GoogleCalendarEvent, GoogleTaskItem } from './googleWorkspaceApi';
import { PriorityTask, WorkHistoryEntry, WorkspaceState } from '../types/neuralTrack';
import { computeVentureDaysActive } from './ventures';

export interface WeeklyDeadlineItem {
  id: string;
  source: 'Priority' | 'School' | 'Clients' | 'Google Task' | 'Calendar';
  title: string;
  dueLabel: string;
  tone: 'warning' | 'primary' | 'success';
  carryOver?: {
    title: string;
    tag: PriorityTask['tag'];
    duration: string;
    scratchpad: string;
  };
}

export interface WeeklyReviewSummary {
  recentWins: WorkHistoryEntry[];
  completedPriorityCount: number;
  totalPriorityCount: number;
  completedStudyBlocksCount: number;
  totalStudyBlocksCount: number;
  completedStudyMinutes: number;
  completedTrainingDaysCount: number;
  totalTrainingDaysCount: number;
  degreePct: number;
  activePipelineHours: number;
  pendingScopeCount: number;
  pendingScopeHours: number;
  ventureTasksDone: number;
  ventureTasksTotal: number;
  longestVentureDaysActive: number;
  deadlines: WeeklyDeadlineItem[];
  quickWinCarryOvers: {
    id: string;
    title: string;
    domain: string;
    roiScore: number;
  }[];
}

export function buildWeeklyReviewSummary(
  state: WorkspaceState,
  googleTasks: GoogleTaskItem[],
  googleEvents: GoogleCalendarEvent[]
): WeeklyReviewSummary {
  const completedPriorityCount = state.priorityTasks.filter((t) => t.completed).length;
  const completedStudyBlocks = state.studyBlocks.filter((b) => b.completed);
  const completedStudyMinutes = completedStudyBlocks.reduce((s, b) => s + b.minutes, 0);
  const completedTrainingDaysCount = state.trainingDays.filter((d) => d.completed).length;

  const degreePct = Math.min(
    100,
    Math.round(
      (state.settings.degreeCreditsDone / Math.max(1, state.settings.degreeCreditsTotal)) * 100
    )
  );

  const activePipelineHours = state.clientProjects
    .filter((p) => p.stage !== 'Delivered')
    .reduce((sum, p) => sum + p.effortHours, 0);

  const pendingScopeItems = state.scopeCreepItems.filter((s) => s.status === 'pending');
  const pendingScopeHours = pendingScopeItems.reduce((s, i) => s + i.hours, 0);
  const ventureTasksDone = state.ventures.reduce(
    (sum, v) => sum + v.tasks.filter((t) => t.completed).length,
    0
  );
  const ventureTasksTotal = state.ventures.reduce((sum, v) => sum + v.tasks.length, 0);
  const longestVentureDaysActive = state.ventures.reduce(
    (maxDays, v) => Math.max(maxDays, computeVentureDaysActive(v.startedAt)),
    0
  );

  const activeTaskTitles = new Set(
    state.priorityTasks.filter((t) => !t.completed).map((t) => t.title.toLowerCase())
  );

  const deadlines: WeeklyDeadlineItem[] = [];

  for (const deliv of state.academicDeliverables) {
    if (deliv.completed) continue;
    const typeLabel =
      deliv.type === 'cat' ? 'CAT' : deliv.type === 'report' ? 'Report' : 'Assignment';
    const title = `${deliv.unitCode} · ${typeLabel}: ${deliv.title}`;
    deadlines.push({
      id: `dl-deliv-${deliv.id}`,
      source: 'School',
      title,
      dueLabel: deliv.dueDate || 'Due soon',
      tone: deliv.type === 'cat' ? 'warning' : 'primary',
      carryOver: activeTaskTitles.has(title.toLowerCase())
        ? undefined
        : {
            title,
            tag: 'Academic',
            duration: '45m',
            scratchpad: `${typeLabel} due (${deliv.dueDate || 'TBD'}) carried over from Weekly Review.`,
          },
    });
  }

  for (const unit of state.academicUnits) {
    const title = `${unit.code.split(' · ')[0]} · ${unit.nextMilestone}`;
    deadlines.push({
      id: `dl-unit-${unit.id}`,
      source: 'School',
      title,
      dueLabel: unit.dueLabel,
      tone: unit.tone === 'warning' ? 'warning' : 'primary',
      carryOver: activeTaskTitles.has(title.toLowerCase())
        ? undefined
        : {
            title,
            tag: 'Academic',
            duration: '30m',
            scratchpad: `Academic deadline (${unit.dueLabel}) carried over from Weekly Review.`,
          },
    });
  }

  for (const project of state.clientProjects) {
    if (project.stage === 'Delivered') continue;
    const title = `${project.title} (${project.client})`;
    deadlines.push({
      id: `dl-cp-${project.id}`,
      source: 'Clients',
      title,
      dueLabel: project.statusLabel,
      tone: project.stage === 'Review' ? 'warning' : 'primary',
      carryOver: activeTaskTitles.has(title.toLowerCase())
        ? undefined
        : {
            title,
            tag: 'Deep Focus',
            duration: '45m',
            scratchpad: `Client sprint (${project.stage}) carried over from Weekly Review.`,
          },
    });
  }

  for (const task of state.priorityTasks) {
    if (task.completed) continue;
    deadlines.push({
      id: `dl-pt-${task.id}`,
      source: 'Priority',
      title: task.title,
      dueLabel: task.duration,
      tone: 'primary',
    });
  }

  for (const gt of googleTasks) {
    if (gt.status === 'completed') continue;
    deadlines.push({
      id: `dl-gt-${gt.id}`,
      source: 'Google Task',
      title: gt.title,
      dueLabel: gt.due ? `Due ${gt.due.slice(0, 10)}` : 'Open',
      tone: 'success',
      carryOver: activeTaskTitles.has(gt.title.toLowerCase())
        ? undefined
        : {
            title: gt.title,
            tag: 'Admin',
            duration: '25m',
            scratchpad: gt.notes || 'Synced from Google Tasks via Weekly Review.',
          },
    });
  }

  for (const ev of googleEvents.slice(0, 4)) {
    const label = ev.summary || '(Untitled event)';
    deadlines.push({
      id: `dl-ev-${ev.id}`,
      source: 'Calendar',
      title: label,
      dueLabel: ev.start.dateTime ? ev.start.dateTime.slice(0, 10) : ev.start.date ?? 'Upcoming',
      tone: 'success',
    });
  }

  const quickWinCarryOvers = state.waitlistIdeas
    .filter((i) => !i.promoted && (i.quadrant === 'quick-win' || i.impact === 'High Impact'))
    .slice(0, 4)
    .map((i) => ({
      id: i.id,
      title: i.title,
      domain: i.domain,
      roiScore: i.roiScore,
    }));

  return {
    recentWins: state.workHistory.slice(0, 8),
    completedPriorityCount,
    totalPriorityCount: state.priorityTasks.length,
    completedStudyBlocksCount: completedStudyBlocks.length,
    totalStudyBlocksCount: state.studyBlocks.length,
    completedStudyMinutes,
    completedTrainingDaysCount,
    totalTrainingDaysCount: state.trainingDays.length,
    degreePct,
    activePipelineHours,
    pendingScopeCount: pendingScopeItems.length,
    pendingScopeHours,
    ventureTasksDone,
    ventureTasksTotal,
    longestVentureDaysActive,
    deadlines: deadlines.slice(0, 10),
    quickWinCarryOvers,
  };
}
