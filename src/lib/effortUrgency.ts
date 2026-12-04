import { EffortTier } from '../types/neuralTrack';

export const EFFORT_TIERS: readonly EffortTier[] = [
  'Low Effort',
  'Medium Effort',
  'High Effort',
];

export interface EffortUrgencyMeta {
  effort: EffortTier;
  urgencyLabel: string;
  urgencyShort: string;
  urgencyRank: number;
  sortWeight: number;
  effortBadgeClass: string;
  urgencyBadgeClass: string;
}

export function normalizeEffortTier(val: unknown, fallbackHours?: number): EffortTier {
  if (val === 'Low Effort') return 'Low Effort';
  if (val === 'Medium Effort' || val === 'Med Effort') return 'Medium Effort';
  if (val === 'High Effort') return 'High Effort';

  if (typeof fallbackHours === 'number' && Number.isFinite(fallbackHours) && fallbackHours > 0) {
    if (fallbackHours <= 8) return 'Low Effort';
    if (fallbackHours <= 24) return 'Medium Effort';
    return 'High Effort';
  }
  return 'Medium Effort';
}

export function deriveHoursFromEffortTier(effort: EffortTier): number {
  if (effort === 'Low Effort') return 6;
  if (effort === 'High Effort') return 36;
  return 16;
}

export function getEffortUrgencyMeta(effort?: EffortTier | 'Med Effort'): EffortUrgencyMeta {
  const normalized = normalizeEffortTier(effort);

  if (normalized === 'Low Effort') {
    return {
      effort: 'Low Effort',
      urgencyLabel: 'Urgent · Work First',
      urgencyShort: 'Urgent',
      urgencyRank: 1,
      sortWeight: 30,
      effortBadgeClass: 'bg-success-container text-on-success-container border border-success/35',
      urgencyBadgeClass: 'bg-primary-container text-on-primary-container border border-primary/40',
    };
  }

  if (normalized === 'High Effort') {
    return {
      effort: 'High Effort',
      urgencyLabel: 'Deep Lift · Schedule',
      urgencyShort: 'Strategic Lift',
      urgencyRank: 3,
      sortWeight: 10,
      effortBadgeClass: 'bg-warning-container text-on-warning-container border border-warning/35',
      urgencyBadgeClass: 'bg-warning-container/60 text-on-warning-container border border-warning/35',
    };
  }

  return {
    effort: 'Medium Effort',
    urgencyLabel: 'High · Active Queue',
    urgencyShort: 'Active Queue',
    urgencyRank: 2,
    sortWeight: 20,
    effortBadgeClass: 'bg-surface-container-highest text-on-surface border border-outline-variant',
    urgencyBadgeClass: 'bg-primary/15 text-primary border border-primary/30',
  };
}

export function compareByEffortUrgency(
  a?: EffortTier | 'Med Effort',
  b?: EffortTier | 'Med Effort'
): number {
  return getEffortUrgencyMeta(a).urgencyRank - getEffortUrgencyMeta(b).urgencyRank;
}
