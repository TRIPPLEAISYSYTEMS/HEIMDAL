import { VentureProduct } from '../types/neuralTrack';
import { getTodayDateInput } from './id';

export function computeVentureDaysActive(startedAt?: string): number {
  const raw = (startedAt ?? '').trim();
  if (!raw) return 1;
  const parsed = new Date(`${raw}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 1;

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.floor((todayMidnight.getTime() - parsed.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays < 0) return 0;
  return diffDays + 1;
}

export function computeVentureTaskStats(venture: VentureProduct): {
  done: number;
  total: number;
  pct: number;
} {
  const total = venture.tasks.length;
  const done = venture.tasks.filter((t) => t.completed).length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return { done, total, pct };
}

export function getDefaultVentureStartDate(): string {
  return getTodayDateInput();
}
