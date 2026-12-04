import { ClientProject } from '../types/neuralTrack';

export interface ClientProjectProgressStats {
  deliverablesDone: number;
  deliverablesTotal: number;
  tasksDone: number;
  tasksTotal: number;
  doneItems: number;
  totalItems: number;
  pct: number;
}

export function computeClientProjectStats(project: ClientProject): ClientProjectProgressStats {
  const deliverables = project.deliverables ?? [];
  const tasks = project.tasks ?? [];
  const deliverablesTotal = deliverables.length;
  const deliverablesDone = deliverables.filter((d) => d.completed).length;
  const tasksTotal = tasks.length;
  const tasksDone = tasks.filter((t) => t.completed).length;
  const totalItems = deliverablesTotal + tasksTotal;
  const doneItems = deliverablesDone + tasksDone;

  let pct = 0;
  if (totalItems > 0) {
    pct = Math.round((doneItems / totalItems) * 100);
  } else if (project.stage === 'Delivered' || project.signedOff) {
    pct = 100;
  } else if (typeof project.progress === 'number' && Number.isFinite(project.progress)) {
    pct = Math.min(100, Math.max(0, Math.round(project.progress)));
  } else {
    pct = project.stage === 'Review' ? 85 : project.stage === 'In Progress' ? 35 : 10;
  }

  return {
    deliverablesDone,
    deliverablesTotal,
    tasksDone,
    tasksTotal,
    doneItems,
    totalItems,
    pct,
  };
}

export interface DeadlineBadgeInfo {
  label: string;
  tone: 'warning' | 'primary' | 'success';
}

export function getDeadlineBadgeInfo(
  deadline?: string,
  delivered?: boolean
): DeadlineBadgeInfo | null {
  const trimmed = deadline?.trim();
  if (!trimmed) return null;

  if (delivered) {
    return { label: `Target ${trimmed}`, tone: 'success' };
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { label: trimmed, tone: 'primary' };
  }

  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(target.getTime())) {
    return { label: trimmed, tone: 'primary' };
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  if (diffDays < 0) {
    return {
      label: `Overdue ${Math.abs(diffDays)}d (${trimmed})`,
      tone: 'warning',
    };
  }
  if (diffDays === 0) {
    return {
      label: `Due Today (${trimmed})`,
      tone: 'warning',
    };
  }
  if (diffDays <= 3) {
    return {
      label: `Due in ${diffDays}d (${trimmed})`,
      tone: 'warning',
    };
  }
  return {
    label: `Due ${trimmed}`,
    tone: 'primary',
  };
}
