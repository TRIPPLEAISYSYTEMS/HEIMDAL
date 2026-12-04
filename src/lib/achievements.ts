import { WorkHistoryEntry, WorkspaceState } from '../types/neuralTrack';
import { computeVentureDaysActive } from './ventures';

export type AchievementIconKey =
  | 'flame'
  | 'dumbbell'
  | 'rocket'
  | 'trophy'
  | 'shield'
  | 'graduation'
  | 'target'
  | 'sparkles';

export interface AchievementBadge {
  id: string;
  title: string;
  subtitle: string;
  domain: WorkHistoryEntry['domain'];
  rarity: 'Legendary' | 'Epic' | 'Rare';
  unlocked: boolean;
  progressCurrent: number;
  progressTarget: number;
  progressLabel: string;
  earnedDate: string;
  criteria: string;
  metricHighlight: string;
  iconKey: AchievementIconKey;
}

export interface DomainStat {
  domain: WorkHistoryEntry['domain'];
  count: number;
  pct: number;
}

export interface TrophyPointsBreakdown {
  totalPoints: number;
  ventureTaskPoints: number;
  schoolTaskPoints: number;
  focusTaskPoints: number;
  clientTaskPoints: number;
}

export function computeTrophyPoints(state: WorkspaceState): TrophyPointsBreakdown {
  const ventureTaskPoints = state.ventures.reduce(
    (sum, v) => sum + v.tasks.filter((t) => t.completed).length,
    0
  );

  const unitAssignmentPoints = state.academicUnits.reduce(
    (sum, u) => sum + u.assignments.filter((a) => a.completed).length,
    0
  );
  const deliverablePoints = state.academicDeliverables.filter((d) => d.completed).length;
  const studyBlockPoints = state.studyBlocks.filter((b) => b.completed).length;
  const schoolTaskPoints = unitAssignmentPoints + deliverablePoints + studyBlockPoints;

  const priorityDonePoints = state.priorityTasks.filter((t) => t.completed).length;
  const prioritySubtaskPoints = state.priorityTasks.reduce(
    (sum, t) => sum + t.subtasks.filter((s) => s.completed).length,
    0
  );
  const focusTaskPoints = priorityDonePoints + prioritySubtaskPoints;

  const clientTaskPoints = state.clientProjects.reduce(
    (sum, c) =>
      sum +
      (c.tasks ?? []).filter((t) => t.completed).length +
      (c.deliverables ?? []).filter((d) => d.completed).length,
    0
  );

  return {
    totalPoints: ventureTaskPoints + schoolTaskPoints + focusTaskPoints + clientTaskPoints,
    ventureTaskPoints,
    schoolTaskPoints,
    focusTaskPoints,
    clientTaskPoints,
  };
}

export function computeAchievements(
  state: WorkspaceState,
  longestVentureDaysActive: number
): AchievementBadge[] {
  const deliveredProjects = state.clientProjects.filter((p) => p.stage === 'Delivered');
  const deliveredHours = deliveredProjects.reduce((sum, p) => sum + p.effortHours, 0);
  const scopedHoursProtected = state.scopeCreepItems
    .filter((s) => s.status !== 'pending')
    .reduce((sum, s) => sum + s.hours, 0);
  const completedTasksCount = state.priorityTasks.filter((t) => t.completed).length;
  const primaryLift =
    state.lifts.find((l) => l.name.toLowerCase().includes('bench')) ?? state.lifts[0];
  const primaryLiftWeight = primaryLift?.weightKg ?? 0;
  const topLiftsSummary =
    state.lifts.length > 0
      ? state.lifts
          .slice(0, 3)
          .map((l) => `${l.weightKg} kg (${l.sets}×${l.reps}) ${l.name}`)
          .join(' · ')
      : 'No lifts tracked yet';
  const weeklyLiftVolume = state.trainingDays
    .filter((d) => d.completed && d.type === 'gym')
    .reduce((sum, d) => sum + (d.volumeKg ?? 0), 0);
  const promotedIdeasCount = state.waitlistIdeas.filter((i) => i.promoted).length;
  const completedStudyBlocks = state.studyBlocks.filter((b) => b.completed).length;
  const ventureTasksDone = state.ventures.reduce(
    (sum, v) => sum + v.tasks.filter((t) => t.completed).length,
    0
  );
  const leadVentureDays =
    longestVentureDaysActive > 0
      ? longestVentureDaysActive
      : state.ventures.reduce((m, v) => Math.max(m, computeVentureDaysActive(v.startedAt)), 0);
  const bestHabitStreak = state.habits.reduce((max, h) => Math.max(max, h.streakDays), 0);
  const totalHabitWins = state.habits.reduce((sum, h) => sum + h.winsCount, 0);
  const totalCravingsBeaten = state.habits.reduce((sum, h) => sum + h.cravingsResisted, 0);

  const ventureCompletionTrophies: AchievementBadge[] = state.ventures.map((v) => {
    const done = v.tasks.filter((t) => t.completed).length;
    const total = v.tasks.length;
    const unlocked = total > 0 && done === total;
    return {
      id: `ach-venture-${v.id}`,
      title: `${v.name} Trophy`,
      subtitle:
        total === 0
          ? 'Add tasks inside this venture to unlock'
          : `${done} / ${total} Venture Tasks Crossed Off`,
      domain: 'Ventures',
      rarity: total >= 3 ? 'Legendary' : 'Epic',
      unlocked,
      progressCurrent: done,
      progressTarget: Math.max(1, total),
      progressLabel: `${done} / ${total} tasks`,
      earnedDate: unlocked ? 'All Tasks Complete' : 'In Progress',
      criteria: `Complete every checklist task for "${v.name}".`,
      metricHighlight: `+${done} trophy ${done === 1 ? 'point' : 'points'} earned from ${v.name}`,
      iconKey: 'trophy',
    };
  });

  const milestoneEntries = state.workHistory.filter(
    (entry) => !entry.title.startsWith('Completed Venture: ')
  );
  const milestoneTrophies: AchievementBadge[] = milestoneEntries
    .slice(0, 8)
    .map((entry) => ({
      id: `ach-milestone-${entry.id}`,
      title: entry.title,
      subtitle: `${entry.domain} Milestone · ${entry.impact}`,
      domain: entry.domain,
      rarity:
        entry.tier === 'legendary'
          ? 'Legendary'
          : entry.tier === 'epic'
          ? 'Epic'
          : 'Rare',
      unlocked: true,
      progressCurrent: 1,
      progressTarget: 1,
      progressLabel: '1 / 1 milestone',
      earnedDate: entry.date || 'Reached',
      criteria: entry.detail || 'Milestone reached and verified in Heimdal.',
      metricHighlight: entry.impact || 'Milestone Verified',
      iconKey: entry.domain === 'Ventures' ? 'rocket' : 'trophy',
    }));

  const milestoneTotalCount = state.workHistory.length + state.shippedReleases.length;

  return [
    ...ventureCompletionTrophies,
    ...milestoneTrophies,
    {
      id: 'ach-milestone-first',
      title: 'Milestone Trailblazer',
      subtitle: `${milestoneTotalCount} Milestone${milestoneTotalCount === 1 ? '' : 's'} Reached`,
      domain: 'Focus',
      rarity: 'Epic',
      unlocked: milestoneTotalCount >= 1,
      progressCurrent: Math.min(1, milestoneTotalCount),
      progressTarget: 1,
      progressLabel: `${Math.min(1, milestoneTotalCount)} / 1 milestone`,
      earnedDate: milestoneTotalCount >= 1 ? 'Unlocked' : 'In Progress',
      criteria: 'Reach and log your first shipped milestone or completed venture.',
      metricHighlight: `${state.workHistory.length} wins logged · ${state.shippedReleases.length} releases shipped`,
      iconKey: 'trophy',
    },
    {
      id: 'ach-habit-mastery',
      title: 'Habit Discipline',
      subtitle: `${bestHabitStreak}-Day Top Habit Streak`,
      domain: 'Wellness',
      rarity: 'Legendary',
      unlocked: bestHabitStreak >= 21,
      progressCurrent: bestHabitStreak,
      progressTarget: 21,
      progressLabel: `${bestHabitStreak} / 21 days`,
      earnedDate: bestHabitStreak >= 21 ? 'Unlocked' : 'In Progress',
      criteria: 'Maintain a 21+ day streak on any tracked habit while shipping work.',
      metricHighlight: `${state.habits.length} habits · ${totalHabitWins} wins · ${totalCravingsBeaten} cravings beaten`,
      iconKey: 'flame',
    },
    {
      id: 'ach-double-plate',
      title: 'Heavy Iron Vanguard',
      subtitle: topLiftsSummary,
      domain: 'Wellness',
      rarity: 'Legendary',
      unlocked: primaryLiftWeight >= 100,
      progressCurrent: primaryLiftWeight,
      progressTarget: 100,
      progressLabel: primaryLift
        ? `${primaryLiftWeight} / 100 kg ${primaryLift.name}`
        : '0 / 100 kg',
      earnedDate: primaryLiftWeight >= 100 ? 'Unlocked' : 'In Progress',
      criteria: 'Hit progressive overload PR of 100 kg+ on a compound lift.',
      metricHighlight: `${weeklyLiftVolume.toLocaleString()} kg completed volume · ${state.gymRunStreakDays}d gym+run streak`,
      iconKey: 'dumbbell',
    },
    {
      id: 'ach-product-shipper',
      title: 'Venture Builder',
      subtitle: `${ventureTasksDone} Tasks Done Across ${state.ventures.length} Ventures`,
      domain: 'Ventures',
      rarity: 'Legendary',
      unlocked: ventureTasksDone >= 10 || state.shippedReleases.length >= 5,
      progressCurrent: ventureTasksDone,
      progressTarget: 10,
      progressLabel: `${ventureTasksDone} / 10 checklist tasks`,
      earnedDate: ventureTasksDone >= 10 ? 'Unlocked' : 'In Progress',
      criteria: 'Complete 10+ checklist milestones across your active business ventures.',
      metricHighlight: `${leadVentureDays}d longest active venture · ${state.shippedReleases.length} releases`,
      iconKey: 'rocket',
    },
    {
      id: 'ach-pipeline-closer',
      title: 'Pipeline Closer',
      subtitle: `Shipped ${deliveredProjects.length} Client Sprint${
        deliveredProjects.length === 1 ? '' : 's'
      } (${deliveredHours}h)`,
      domain: 'Clients',
      rarity: 'Epic',
      unlocked: deliveredHours >= 20,
      progressCurrent: deliveredHours,
      progressTarget: 20,
      progressLabel: `${deliveredHours} / 20h delivered`,
      earnedDate: deliveredHours >= 20 ? 'Unlocked' : 'In Progress',
      criteria: 'Deliver 20h+ of client sprint scope on schedule with stakeholder sign-off.',
      metricHighlight:
        deliveredProjects.length > 0
          ? `${deliveredProjects[0].client} · ${deliveredProjects[0].title}`
          : 'Deliver a client project on Clients view to progress',
      iconKey: 'trophy',
    },
    {
      id: 'ach-scope-guardian',
      title: 'Zero Scope Bleed',
      subtitle: 'Scope Discipline & Boundary Guard',
      domain: 'Clients',
      rarity: 'Epic',
      unlocked: scopedHoursProtected > 0,
      progressCurrent: scopedHoursProtected > 0 ? 1 : 0,
      progressTarget: 1,
      progressLabel: scopedHoursProtected > 0 ? `${scopedHoursProtected}h bounded` : '0 / 1 bounded',
      earnedDate: scopedHoursProtected > 0 ? 'Unlocked' : 'In Progress',
      criteria: 'Contain an out-of-scope client request via formal Add-On or Phase 3 deferral.',
      metricHighlight:
        scopedHoursProtected > 0
          ? `+${scopedHoursProtected}h protected from scope creep`
          : 'Resolve a scope item on Clients view to unlock',
      iconKey: 'shield',
    },
    {
      id: 'ach-gpa-guardian',
      title: 'Study Floor Guardian',
      subtitle: '14-Day Low-Burnout Study Streak',
      domain: 'School',
      rarity: 'Epic',
      unlocked: state.academicsStreakDays >= 14,
      progressCurrent: state.academicsStreakDays,
      progressTarget: 14,
      progressLabel: `${state.academicsStreakDays} / 14 days`,
      earnedDate: state.academicsStreakDays >= 14 ? 'Unlocked' : 'In Progress',
      criteria: `Sustain at least ${state.settings.dailyStudyFloorMins}m/day academic execution for 14 straight days.`,
      metricHighlight: `${state.settings.degreeCreditsDone} / ${state.settings.degreeCreditsTotal} credits · ${completedStudyBlocks} blocks done today`,
      iconKey: 'graduation',
    },
    {
      id: 'ach-sprint-sweeper',
      title: 'Non-Negotiable Sweeper',
      subtitle: 'Clear All 3 Daily Focus Priorities',
      domain: 'Focus',
      rarity: 'Rare',
      unlocked: completedTasksCount >= 3,
      progressCurrent: completedTasksCount,
      progressTarget: 3,
      progressLabel: `${completedTasksCount} / 3 tasks cleared`,
      earnedDate: completedTasksCount >= 3 ? 'Unlocked' : 'In Progress',
      criteria: 'Complete 3+ Top Non-Negotiable Priorities in Command Center.',
      metricHighlight:
        completedTasksCount >= 3
          ? 'Daily priority sweep achieved'
          : `${Math.max(0, 3 - completedTasksCount)} remaining in Command Center`,
      iconKey: 'target',
    },
    {
      id: 'ach-idea-catalyst',
      title: 'Waitlist Catalyst',
      subtitle: 'Promote High-Impact Incubator Idea',
      domain: 'Focus',
      rarity: 'Rare',
      unlocked: promotedIdeasCount > 0,
      progressCurrent: promotedIdeasCount,
      progressTarget: 1,
      progressLabel: `${promotedIdeasCount} / 1 promoted`,
      earnedDate: promotedIdeasCount > 0 ? 'Unlocked' : 'In Progress',
      criteria: 'Promote a validated Quick Win from the Idea/Project Waitlist into Focus Slot.',
      metricHighlight:
        promotedIdeasCount > 0
          ? `${promotedIdeasCount} high-impact idea promoted`
          : 'Promote an idea from Waitlist to unlock',
      iconKey: 'sparkles',
    },
  ];
}

export function computeDomainStats(workHistory: WorkHistoryEntry[]): DomainStat[] {
  const domains: WorkHistoryEntry['domain'][] = [
    'Clients',
    'Ventures',
    'School',
    'Wellness',
    'Focus',
  ];
  const total = Math.max(1, workHistory.length);
  return domains.map((d) => {
    const count = workHistory.filter((w) => w.domain === d).length;
    return {
      domain: d,
      count,
      pct: Math.round((count / total) * 100),
    };
  });
}

export function rarityStyles(rarity: AchievementBadge['rarity'], unlocked: boolean) {
  if (!unlocked) {
    return {
      card: 'bg-surface-container-low border-outline-variant opacity-80 hover:opacity-100',
      badgeBg: 'bg-surface-container-highest text-on-surface-variant border-outline-variant',
      iconBox: 'bg-surface-container border-outline-variant text-on-surface-variant',
      bar: 'bg-outline',
      accentText: 'text-on-surface-variant',
    };
  }
  if (rarity === 'Legendary') {
    return {
      card: 'bg-surface-container border-warning/50 shadow-[0_0_28px_rgba(245,158,11,0.12)] hover:border-warning',
      badgeBg: 'bg-warning-container/80 text-on-warning-container border-warning/40',
      iconBox: 'bg-warning-container border-warning/50 text-warning shadow-[0_0_16px_rgba(245,158,11,0.28)]',
      bar: 'bg-warning',
      accentText: 'text-warning',
    };
  }
  if (rarity === 'Epic') {
    return {
      card: 'bg-surface-container border-primary/45 shadow-[0_0_24px_rgba(0,229,255,0.10)] hover:border-primary',
      badgeBg: 'bg-primary-container/80 text-on-primary-container border-primary/40',
      iconBox: 'bg-primary-container border-primary/50 text-primary shadow-[0_0_16px_rgba(0,229,255,0.28)]',
      bar: 'bg-primary',
      accentText: 'text-primary',
    };
  }
  return {
    card: 'bg-surface-container border-success/45 shadow-[0_0_24px_rgba(16,185,129,0.10)] hover:border-success',
    badgeBg: 'bg-success-container/80 text-on-success-container border-success/40',
    iconBox: 'bg-success-container border-success/50 text-success shadow-[0_0_16px_rgba(16,185,129,0.25)]',
    bar: 'bg-success',
    accentText: 'text-success',
  };
}

export function domainAccent(domain: WorkHistoryEntry['domain']) {
  switch (domain) {
    case 'Clients':
      return { dot: 'bg-primary', text: 'text-primary', bar: 'bg-primary' };
    case 'Ventures':
      return { dot: 'bg-success', text: 'text-success', bar: 'bg-success' };
    case 'School':
      return { dot: 'bg-warning', text: 'text-warning', bar: 'bg-warning' };
    case 'Wellness':
      return { dot: 'bg-success', text: 'text-success', bar: 'bg-emerald-400' };
    default:
      return { dot: 'bg-primary', text: 'text-primary', bar: 'bg-cyan-300' };
  }
}
