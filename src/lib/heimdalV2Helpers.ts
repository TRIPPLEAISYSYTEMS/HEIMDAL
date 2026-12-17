import type {
  AchievementPointCategory,
  AchievementPointEntry,
  CalendarEventItem,
  CaptureCategory,
  CaptureInputType,
  CurrencyCode,
  DomainRoute,
  FinanceTransaction,
  FlashcardItem,
  HydrationConfig,
  IdeaEvaluationScores,
  IdeaEvaluationWeights,
  LiftProgressEntry,
  NutritionEntry,
  PriorityTier,
  PriorityWeights,
  TaskPriorityMeta,
  UserPreferences,
  V2ModuleRoute,
  WorkoutSessionRecord,
} from '../types/neuralTrack';

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = {
  urgency: 0.25,
  importance: 0.25,
  deadline: 0.2,
  strategicRelevance: 0.15,
  effortFit: 0.08,
  dependencyBoost: 0.07,
};

export const DEFAULT_IDEA_WEIGHTS: IdeaEvaluationWeights = {
  marketDemand: 1.5,
  revenuePotential: 1.5,
  startupCost: 1.0,
  competition: 1.0,
  technicalFeasibility: 1.2,
  operationalComplexity: 0.9,
  timeToLaunch: 0.9,
  strategicRelevance: 1.2,
  risk: 1.0,
};

export function getDefaultPreferences(): UserPreferences {
  const tz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Nairobi'
      : 'Africa/Nairobi';
  return {
    theme: 'god',
    timezone: tz,
    primaryCurrency: 'KES',
    workingHoursStart: '08:00',
    workingHoursEnd: '18:00',
    aiPermissionLevel: 3,
    defaultAgentId: 'executive',
    sidebarCollapsed: false,
    priorityWeights: { ...DEFAULT_PRIORITY_WEIGHTS },
    ideaEvaluationWeights: { ...DEFAULT_IDEA_WEIGHTS },
    quickCaptureHotkeys: true,
    autoBriefingsEnabled: true,
    tutorialCompleted: false,
    tutorialDismissed: false,
    tutorialStepIndex: 0,
  };
}

export function normalizeV2Route(route: DomainRoute): V2ModuleRoute {
  switch (route) {
    case 'agent':
      return 'intelligence';
    case 'school':
      return 'learning';
    case 'calendar-tasks':
      return 'productivity';
    case 'history':
      return 'analytics';
    case 'waitlist':
      return 'ventures';
    default:
      return (route as string) === 'agent-studio' ? 'command-center' : (route as V2ModuleRoute);
  }
}

// Reference FX rates into KES (base currency) for display conversions
const FX_TO_KES: Record<CurrencyCode, number> = {
  KES: 1,
  USD: 129.0,
  EUR: 139.5,
  GBP: 163.0,
  UGX: 0.035,
  TZS: 0.049,
};

export function convertToKes(amount: number, currency: CurrencyCode): number {
  const rate = FX_TO_KES[currency] ?? 1;
  return Math.round(amount * rate * 100) / 100;
}

export function convertFromKes(amountKes: number, targetCurrency: CurrencyCode): number {
  const rate = FX_TO_KES[targetCurrency] ?? 1;
  return Math.round((amountKes / rate) * 100) / 100;
}

export function formatMoney(amount: number, currency: CurrencyCode = 'KES'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: Math.abs(safe) % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${currency} ${formatted}`;
}

export function computePriorityScore(
  meta: Partial<TaskPriorityMeta> | undefined,
  completed: boolean,
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS,
  nowMs: number = Date.now()
): { score: number; tier: PriorityTier; reason: string } {
  if (completed) {
    return { score: 0, tier: 'low', reason: 'Completed' };
  }

  const urgency = Math.min(5, Math.max(1, meta?.urgency ?? 3)) / 5;
  const importance = Math.min(5, Math.max(1, meta?.importance ?? 3)) / 5;
  const strategic = Math.min(5, Math.max(1, meta?.strategicRelevance ?? 3)) / 5;

  let deadlineFactor = 0.4;
  let deadlineNote = '';
  if (meta?.dueDateIso) {
    const dueMs = new Date(meta.dueDateIso).getTime();
    if (Number.isFinite(dueMs)) {
      const hoursLeft = (dueMs - nowMs) / 3_600_000;
      if (hoursLeft <= 0) {
        deadlineFactor = 1.0;
        deadlineNote = 'Overdue deadline';
      } else if (hoursLeft <= 24) {
        deadlineFactor = 0.92;
        deadlineNote = 'Due within 24h';
      } else if (hoursLeft <= 72) {
        deadlineFactor = 0.72;
        deadlineNote = 'Due within 3d';
      } else {
        deadlineFactor = 0.45;
      }
    }
  }

  const mins = meta?.estimatedMinutes ?? 30;
  const effortFit = mins <= 30 ? 0.9 : mins <= 60 ? 0.7 : 0.45;
  const depCount = meta?.dependencyIds?.length ?? 0;
  const dependencyBoost = depCount > 0 ? Math.min(1, depCount * 0.4) : 0.2;

  const totalWeight =
    weights.urgency +
    weights.importance +
    weights.deadline +
    weights.strategicRelevance +
    weights.effortFit +
    weights.dependencyBoost;

  const raw =
    (urgency * weights.urgency +
      importance * weights.importance +
      deadlineFactor * weights.deadline +
      strategic * weights.strategicRelevance +
      effortFit * weights.effortFit +
      dependencyBoost * weights.dependencyBoost) /
    Math.max(0.01, totalWeight);

  const score = Math.round(raw * 100);

  let tier: PriorityTier =
    score >= 80 ? 'critical' : score >= 62 ? 'high' : score >= 42 ? 'medium' : 'low';
  if (meta?.manualTierOverride) {
    tier = meta.manualTierOverride;
  }

  const reason =
    meta?.manualTierOverride
      ? `Manual tier: ${meta.manualTierOverride.toUpperCase()}`
      : deadlineNote || `Score ${score}/100 (U${Math.round(urgency * 5)} · I${Math.round(importance * 5)})`;

  return { score, tier, reason };
}

export function computeWeightedIdeaScore(
  scores: IdeaEvaluationScores,
  weights: IdeaEvaluationWeights = DEFAULT_IDEA_WEIGHTS
): number {
  const keys = Object.keys(weights) as (keyof IdeaEvaluationWeights)[];
  let weightedSum = 0;
  let totalWeight = 0;
  for (const k of keys) {
    const w = Math.max(0, weights[k] ?? 1);
    const s = Math.min(10, Math.max(0, scores[k] ?? 5));
    weightedSum += w * s;
    totalWeight += w;
  }
  if (totalWeight <= 0) return 0;
  return Math.round((weightedSum / totalWeight) * 10) / 10;
}

export function detectCalendarConflicts(
  startIso: string,
  endIso: string,
  existingEvents: CalendarEventItem[],
  ignoreEventId?: string
): CalendarEventItem[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return [];
  }

  return existingEvents.filter((ev) => {
    if (ignoreEventId && ev.id === ignoreEventId) return false;
    const evStart = new Date(ev.startIso).getTime();
    const evEnd = new Date(ev.endIso).getTime();
    if (!Number.isFinite(evStart) || !Number.isFinite(evEnd)) return false;
    return startMs < evEnd && endMs > evStart;
  });
}

export function computeSm2NextReview(
  card: Pick<FlashcardItem, 'easeFactor' | 'intervalDays' | 'repetitions'>,
  quality: 0 | 1 | 2 | 3 | 4 | 5,
  now: Date = new Date()
): Pick<FlashcardItem, 'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt'> {
  let easeFactor = card.easeFactor || 2.5;
  let intervalDays = card.intervalDays || 0;
  let repetitions = card.repetitions || 0;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.round(intervalDays * easeFactor);
    repetitions += 1;
  }

  easeFactor = Math.max(
    1.3,
    Math.round((easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))) * 100) / 100
  );

  const next = new Date(now.getTime() + intervalDays * 86_400_000);
  return {
    easeFactor,
    intervalDays,
    repetitions,
    nextReviewAt: next.toISOString(),
  };
}

export function parseFinanceCsv(
  csvText: string,
  defaultAccountId: string
): Omit<FinanceTransaction, 'id' | 'createdAt'>[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const header = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const dateIdx = header.findIndex((h) => h.includes('date'));
  const descIdx = header.findIndex((h) => h.includes('desc') || h.includes('title') || h.includes('memo'));
  const amtIdx = header.findIndex((h) => h.includes('amount') || h.includes('value'));
  const typeIdx = header.findIndex((h) => h.includes('type'));
  const catIdx = header.findIndex((h) => h.includes('cat'));
  const curIdx = header.findIndex((h) => h.includes('curr'));

  const out: Omit<FinanceTransaction, 'id' | 'createdAt'>[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const rawAmt = Number((cols[amtIdx >= 0 ? amtIdx : 2] ?? '0').replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(rawAmt) || rawAmt === 0) continue;

    const rawType = (cols[typeIdx] ?? '').toLowerCase();
    const type: FinanceTransaction['type'] =
      rawType === 'income' || rawType === 'refund' || rawType === 'transfer'
        ? (rawType as FinanceTransaction['type'])
        : rawAmt > 0 && rawType === '' && header.includes('credit')
        ? 'income'
        : rawAmt < 0
        ? 'expense'
        : rawType === 'expense'
        ? 'expense'
        : 'expense';

    const absAmt = Math.abs(rawAmt);
    const currencyRaw = (cols[curIdx] ?? 'KES').toUpperCase();
    const currency: CurrencyCode =
      currencyRaw === 'USD' ||
      currencyRaw === 'EUR' ||
      currencyRaw === 'GBP' ||
      currencyRaw === 'UGX' ||
      currencyRaw === 'TZS'
        ? currencyRaw
        : 'KES';

    const dateStr = (cols[dateIdx >= 0 ? dateIdx : 0] ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const description = cols[descIdx >= 0 ? descIdx : 1] || 'Imported transaction';
    const category = cols[catIdx] || (type === 'income' ? 'Revenue' : 'Operations');

    out.push({
      accountId: defaultAccountId,
      type,
      amount: absAmt,
      currency,
      amountKes: convertToKes(absAmt, currency),
      category,
      description,
      notes: 'CSV import',
      paymentStatus: 'paid',
      reconciled: false,
      date: dateStr,
    });
  }
  return out;
}

export function findDuplicateTransactions<
  T extends Pick<FinanceTransaction, 'date' | 'amountKes' | 'description' | 'type'>
>(
  incoming: T[],
  existing: FinanceTransaction[]
): { unique: T[]; duplicates: T[] } {
  const sig = (t: Pick<FinanceTransaction, 'date' | 'amountKes' | 'description' | 'type'>) =>
    `${t.date}|${t.type}|${Math.round(t.amountKes * 100)}|${t.description.trim().toLowerCase()}`;

  const seen = new Set(existing.map(sig));
  const unique: T[] = [];
  const duplicates: T[] = [];

  for (const row of incoming) {
    const k = sig(row);
    if (seen.has(k)) {
      duplicates.push(row);
    } else {
      seen.add(k);
      unique.push(row);
    }
  }
  return { unique, duplicates };
}

export function classifyCaptureHeuristic(
  rawText: string,
  inputType: CaptureInputType
): {
  category: CaptureCategory;
  confidence: number;
  tags: string[];
  suggestedAction: string;
  needsClarification: boolean;
  clarificationQuestion?: string;
} {
  const lower = rawText.toLowerCase();
  const tags: string[] = [];

  if (/\b(kes|usd|invoice|budget|expense|paid|receipt|mpesa|m-pesa|salary|tax)\b/.test(lower)) {
    tags.push('finance');
    return {
      category: 'Financial',
      confidence: 0.86,
      tags,
      suggestedAction: 'Route to Finance as transaction or receipt record',
      needsClarification: false,
    };
  }
  if (/\b(client|lead|proposal|discovery|crm|contract|follow.?up|meeting)\b/.test(lower)) {
    tags.push('crm', 'outreach');
    return {
      category: 'Client',
      confidence: 0.84,
      tags,
      suggestedAction: 'Create or update CRM contact / follow-up reminder',
      needsClarification: false,
    };
  }
  if (/\b(exam|cat|course|lecture|syllabus|study|flashcard|assignment|unit)\b/.test(lower)) {
    tags.push('academic');
    return {
      category: 'Academic',
      confidence: 0.85,
      tags,
      suggestedAction: 'Attach to Learning module & extract study concepts',
      needsClarification: false,
    };
  }
  if (/\b(idea|opportunity|startup|mvp|validate|market)\b/.test(lower)) {
    tags.push('opportunity');
    return {
      category: 'Idea',
      confidence: 0.8,
      tags,
      suggestedAction: 'Add to Opportunity Intelligence & evaluate 9 factors',
      needsClarification: false,
    };
  }
  if (/\b(todo|task|deadline|tomorrow|remind|call|send|fix|build|ship)\b/.test(lower)) {
    tags.push('actionable');
    return {
      category: 'Task',
      confidence: 0.82,
      tags,
      suggestedAction: 'Create prioritized task in Productivity',
      needsClarification: false,
    };
  }
  if (inputType === 'code' || /\b(function|const |import |select |sql|api)\b/.test(lower)) {
    tags.push('engineering', 'reference');
    return {
      category: 'Reference',
      confidence: 0.78,
      tags,
      suggestedAction: 'Save to Knowledge notes with code tags',
      needsClarification: false,
    };
  }
  if (inputType === 'link' || lower.startsWith('http')) {
    tags.push('research', 'bookmark');
    return {
      category: 'Research',
      confidence: 0.74,
      tags,
      suggestedAction: 'Save to Knowledge inbox for research summary',
      needsClarification: false,
    };
  }

  return {
    category: 'Other',
    confidence: 0.45,
    tags: ['inbox'],
    suggestedAction: 'Review and assign module destination',
    needsClarification: true,
    clarificationQuestion: 'Should this become a Task, Note, Opportunity Idea, or Client item?',
  };
}

export function extractNaturalLanguageFilter(query: string): {
  intent: 'all' | 'overdue_tasks' | 'neglected_clients' | 'proposals' | 'notes';
  subject: string;
} {
  const q = query.trim().toLowerCase();
  if (q.includes('overdue') && (q.includes('task') || q.includes('priority') || q.includes('deadline'))) {
    return { intent: 'overdue_tasks', subject: q };
  }
  if ((q.includes('client') || q.includes('lead')) && (q.includes('not contacted') || q.includes('neglected') || q.includes('stale'))) {
    return { intent: 'neglected_clients', subject: q };
  }
  if (q.includes('proposal')) {
    const match = q.match(/proposal(?:s)?\s+(?:for|to|about)?\s*(.+)$/i);
    return { intent: 'proposals', subject: match?.[1]?.trim() || '' };
  }
  if (q.startsWith('find my notes about ') || q.startsWith('notes about ')) {
    return {
      intent: 'notes',
      subject: q.replace(/^find my notes about\s+/i, '').replace(/^notes about\s+/i, '').trim(),
    };
  }
  return { intent: 'all', subject: q };
}

export function formatTimezoneDateKey(timezone: string, date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
    return parts; // YYYY-MM-DD
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatLapDuration(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3600000);
  const mins = Math.floor((safe % 3600000) / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  const cc = String(centis).padStart(2, '0');
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}.${cc}` : `${mm}:${ss}.${cc}`;
}

export function buildExerciseProgressTimeline(
  liftHistory: LiftProgressEntry[],
  workouts: WorkoutSessionRecord[],
  exerciseName: string
): LiftProgressEntry[] {
  const target = exerciseName.trim().toLowerCase();
  if (!target) return [];

  const direct = liftHistory.filter((entry) => entry.exerciseName.trim().toLowerCase() === target);
  const fromWorkouts: LiftProgressEntry[] = [];

  for (const w of workouts) {
    const matchingSets = w.sets.filter((s) => s.exerciseName.trim().toLowerCase() === target);
    if (matchingSets.length === 0) continue;
    const peakSet = matchingSets.reduce((best, s) => (s.weightKg > best.weightKg ? s : best), matchingSets[0]);
    const alreadyRecorded = direct.some(
      (d) =>
        d.note?.includes(w.id) ||
        (Math.abs(new Date(d.recordedAt).getTime() - new Date(w.performedAt).getTime()) < 5000 &&
          d.weightKg === peakSet.weightKg)
    );
    if (!alreadyRecorded) {
      fromWorkouts.push({
        id: `wo-${w.id}-${peakSet.id}`,
        exerciseName: peakSet.exerciseName,
        weightKg: peakSet.weightKg,
        sets: matchingSets.length,
        reps: peakSet.reps,
        deltaKg: 0,
        isPr: Boolean(peakSet.isPr),
        note: `Workout: ${w.title}`,
        recordedAt: w.performedAt,
      });
    }
  }

  const combined = [...direct, ...fromWorkouts].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
  );

  let runningMax = 0;
  return combined.map((item, idx) => {
    const prev = idx > 0 ? combined[idx - 1].weightKg : item.weightKg;
    const computedDelta = idx === 0 ? item.deltaKg : Math.round((item.weightKg - prev) * 10) / 10;
    const isPr = idx === 0 ? true : item.weightKg > runningMax;
    runningMax = Math.max(runningMax, item.weightKg);
    return {
      ...item,
      deltaKg: idx === 0 ? 0 : computedDelta,
      isPr,
    };
  });
}

export function summarizeHydrationProgress(
  nutritionEntries: NutritionEntry[],
  dateKey: string,
  config: HydrationConfig,
  nowMs: number = Date.now()
): {
  consumedMl: number;
  targetMl: number;
  remainingMl: number;
  pct: number;
  goalReached: boolean;
  shouldRemind: boolean;
} {
  const consumedMl = nutritionEntries
    .filter((n) => n.date === dateKey)
    .reduce((sum, n) => sum + Math.max(0, n.waterMl || 0), 0);
  const targetMl = Math.max(500, config.dailyTargetMl || 3000);
  const remainingMl = Math.max(0, targetMl - consumedMl);
  const pct = Math.min(100, Math.round((consumedMl / targetMl) * 100));
  const goalReached = consumedMl >= targetMl;

  let shouldRemind = false;
  if (config.reminderEnabled && !goalReached) {
    const snoozedUntilMs = config.snoozedUntil ? new Date(config.snoozedUntil).getTime() : 0;
    const lastRemindedMs = config.lastRemindedAt ? new Date(config.lastRemindedAt).getTime() : 0;
    const intervalMs = Math.max(15, config.reminderIntervalMinutes || 120) * 60_000;
    if (nowMs >= snoozedUntilMs && (lastRemindedMs === 0 || nowMs - lastRemindedMs >= intervalMs)) {
      shouldRemind = true;
    }
  }

  return { consumedMl, targetMl, remainingMl, pct, goalReached, shouldRemind };
}

export function computeAchievementPointsTotals(entries: AchievementPointEntry[]): {
  totalPoints: number;
  byCategory: Record<AchievementPointCategory, number>;
} {
  const byCategory: Record<AchievementPointCategory, number> = {
    lift: 0,
    lap_timer: 0,
    body_weight: 0,
    hydration: 0,
    workout: 0,
    habit: 0,
    sleep: 0,
    trophy: 0,
  };
  let totalPoints = 0;
  for (const e of entries) {
    const pts = Number(e.points) || 0;
    totalPoints += pts;
    byCategory[e.category] = (byCategory[e.category] ?? 0) + pts;
  }
  return { totalPoints, byCategory };
}
