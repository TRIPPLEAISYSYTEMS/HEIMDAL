import { WorkspaceState } from '../types/neuralTrack';

export interface HeatmapCell {
  level: number;
  label: string;
}

export function computeSemesterPct(done: number, total: number): number {
  return Math.min(100, Math.round((done / Math.max(1, total)) * 100));
}

export function computeAdherencePct(state: WorkspaceState): number {
  const doneTasks = state.priorityTasks.filter((t) => t.completed).length;
  const doneBlocks = state.studyBlocks.filter((b) => b.completed).length;
  const doneDays = state.trainingDays.filter((d) => d.completed).length;
  const totalCheckables =
    state.priorityTasks.length + state.studyBlocks.length + state.trainingDays.length;
  const doneCheckables = doneTasks + doneBlocks + doneDays;

  if (
    totalCheckables > 0 &&
    (doneTasks > 0 || doneBlocks > 0 || doneDays > 0 || state.workHistory.length > 0)
  ) {
    return Math.round((doneCheckables / totalCheckables) * 100);
  }
  return 0;
}

export function buildMonthLabels(count = 4): string[] {
  return Array.from({ length: count }, (_, idx) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (count - 1 - idx));
    return d.toLocaleDateString('en-US', { month: 'short' });
  });
}

export function buildHeatmapCells(state: WorkspaceState, count = 48): HeatmapCell[] {
  const activityEntries: HeatmapCell[] = [
    ...state.workHistory.map((w) => ({
      label: `${w.date} · ${w.title}`,
      level: w.tier === 'legendary' ? 5 : w.tier === 'epic' ? 4 : 3,
    })),
    ...state.priorityTasks
      .filter((t) => t.completed)
      .map((t) => ({ label: `Completed · ${t.title}`, level: 4 })),
    ...state.studyBlocks
      .filter((b) => b.completed)
      .map((b) => ({ label: `Study · ${b.title}`, level: 3 })),
    ...state.trainingDays
      .filter((d) => d.completed)
      .map((d) => ({ label: `${d.day} · ${d.title}`, level: 4 })),
  ];

  return Array.from({ length: count }, (_, idx) => {
    const offsetFromEnd = count - 1 - idx;
    const entry = activityEntries[offsetFromEnd];
    return entry ?? { level: 0, label: 'No activity logged' };
  });
}
