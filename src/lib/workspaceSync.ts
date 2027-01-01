import {
  AcademicDeliverable,
  AcademicDeliverableType,
  AcademicUnit,
  AssignmentItem,
  AttachmentItem,
  ClientDeliverable,
  ClientProject,
  DomainRoute,
  HabitItem,
  HabitKind,
  HabitTrigger,
  LiftEntry,
  PipelineStage,
  PlatformAlarm,
  PrimaryFocusCategory,
  PriorityTask,
  ReminderStep,
  ScopeCreepItem,
  ShippedRelease,
  StudyBlock,
  SubtaskItem,
  TrainingDay,
  VentureProduct,
  WaitlistIdea,
  WorkHistoryEntry,
  WorkspaceSettings,
  WorkspaceState,
} from '../types/neuralTrack';
import { INITIAL_WORKSPACE_STATE } from '../data/initialState';
import { getTodayDateInput } from './id';
import { normalizeEffortTier } from './effortUrgency';

import {
  AGENT_PROVIDERS,
  AGENT_VOICE_OPTIONS,
  DEFAULT_AGENT_SETTINGS,
  type AgentProviderId,
  type AgentReasoningDepth,
  type AgentSettings,
  type AgentVoiceName,
  type RoutingMode,
  type TaskProfile,
} from './agentProviders';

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
  'analytics',
  'settings',
  'school',
  'waitlist',
  'history',
  'calendar-tasks',
  'agent',
];

const VALID_AGENT_PROVIDERS = AGENT_PROVIDERS.map((p) => p.id) as readonly AgentProviderId[];
const VALID_AGENT_VOICES = AGENT_VOICE_OPTIONS.map((v) => v.id) as readonly AgentVoiceName[];
const VALID_REASONING_DEPTHS: readonly AgentReasoningDepth[] = ['fast', 'balanced', 'deep'];

const VALID_TASK_TAGS: readonly PriorityTask['tag'][] = [
  'Deep Focus',
  'Admin',
  'Physical',
  'Academic',
  'Venture',
];

const VALID_REMINDER_STATES: readonly ReminderStep['state'][] = ['done', 'active', 'upcoming'];
const VALID_PIPELINE_STAGES: readonly PipelineStage[] = [
  'Discovery',
  'In Progress',
  'Review',
  'Delivered',
];
const VALID_SCOPE_STATUSES: readonly ScopeCreepItem['status'][] = [
  'pending',
  'add-on-scoped',
  'deferred',
];
const VALID_TRAINING_TYPES: readonly TrainingDay['type'][] = ['gym', 'run', 'recovery'];
const VALID_HABIT_KINDS: readonly HabitKind[] = ['build', 'quit'];
const VALID_HABIT_TONES: readonly HabitItem['tone'][] = ['success', 'primary', 'warning'];
const VALID_QUADRANTS: readonly WaitlistIdea['quadrant'][] = ['quick-win', 'big-bet', 'queue'];
const VALID_IMPACTS: readonly WaitlistIdea['impact'][] = ['High Impact', 'Med Impact'];
const VALID_HISTORY_DOMAINS: readonly WorkHistoryEntry['domain'][] = [
  'Clients',
  'Ventures',
  'School',
  'Wellness',
  'Focus',
];
const VALID_HISTORY_TIERS: readonly WorkHistoryEntry['tier'][] = ['legendary', 'epic', 'rare'];
const VALID_DELIVERABLE_TYPES: readonly AcademicDeliverableType[] = [
  'cat',
  'report',
  'assignment',
];
const VALID_PRIMARY_FOCUS_CATEGORIES: readonly PrimaryFocusCategory[] = [
  'Venture',
  'School',
  'Client',
  'Task',
];

const MAX_PAYLOAD_BYTES = 900_000;

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function asEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : fallback;
}

const clampInt = (val: unknown, fallback: number, min: number, max: number): number => {
  const num = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.min(max, Math.max(min, num));
};

const clampNum = (val: unknown, fallback: number, min: number, max: number): number => {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, Math.round(num * 100) / 100));
};

const clampStr = (val: unknown, fallback: string, maxLen: number): string => {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLen);
};

const clampId = (val: unknown, fallbackPrefix: string, index: number): string => {
  if (typeof val === 'string' && val.trim().length > 0) {
    return val.trim().slice(0, 128);
  }
  return `${fallbackPrefix}-${index}`;
};

export function safeHttpsUrl(val: unknown, maxLen = 512): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, maxLen);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, maxLen);
  } catch {
    return '';
  }
}

export function safeHttpUrl(val: unknown, maxLen = 512): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, maxLen);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString().slice(0, maxLen);
  } catch {
    return '';
  }
}

const VALID_ROUTING_MODES: readonly RoutingMode[] = ['manual', 'auto_free', 'auto_best'];
const VALID_TASK_PROFILES: readonly TaskProfile[] = [
  'general',
  'reasoning',
  'coding',
  'vision',
  'long_context',
  'fast',
];
const MODEL_ID_REGEX = /^[a-zA-Z0-9._:/@-]{1,160}$/;

export function sanitizeAgentSettings(raw: unknown): AgentSettings {
  const base = DEFAULT_AGENT_SETTINGS;
  const src = isPlainRecord(raw) ? raw : {};
  const legacyOpenAi = src.provider === 'openai';
  const provider = legacyOpenAi
    ? base.provider
    : asEnum(src.provider, VALID_AGENT_PROVIDERS, base.provider);
  const providerDef = AGENT_PROVIDERS.find((p) => p.id === provider) ?? AGENT_PROVIDERS[0];
  const rawModel = clampStr(src.model, providerDef.models[0].id, 160).trim();
  const model =
    !legacyOpenAi && MODEL_ID_REGEX.test(rawModel)
      ? rawModel
      : providerDef.models[0].id;
  const rawBaseUrl = clampStr(src.apiBaseUrl, '', 240).trim().replace(/\/+$/, '');
  let safeApiBaseUrl = '';
  if (rawBaseUrl) {
    try {
      const parsed = new URL(rawBaseUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        safeApiBaseUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
      }
    } catch {
      safeApiBaseUrl = '';
    }
  }
  return {
    provider,
    model,
    routingMode: asEnum(src.routingMode, VALID_ROUTING_MODES, base.routingMode ?? 'auto_free'),
    taskProfile: asEnum(src.taskProfile, VALID_TASK_PROFILES, base.taskProfile ?? 'general'),
    allowPaidFallback: Boolean(src.allowPaidFallback),
    agentName: clampStr(src.agentName, base.agentName, 80) || base.agentName,
    customContext: clampStr(src.customContext, base.customContext, 4000),
    standingInstructions: clampStr(src.standingInstructions, base.standingInstructions, 4000),
    voiceName: asEnum(src.voiceName, VALID_AGENT_VOICES, base.voiceName),
    voicePreset:
      typeof src.voicePreset === 'string' &&
      ['tactical', 'calm', 'analyst', 'energetic', 'silent'].includes(src.voicePreset)
        ? (src.voicePreset as 'tactical' | 'calm' | 'analyst' | 'energetic' | 'silent')
        : base.voicePreset,
    speakingRate:
      typeof src.speakingRate === 'number' && Number.isFinite(src.speakingRate)
        ? Math.round(Math.max(0.85, Math.min(1.25, src.speakingRate)) * 100) / 100
        : base.speakingRate,
    autoSpeak: typeof src.autoSpeak === 'boolean' ? src.autoSpeak : base.autoSpeak,
    reasoningDepth: asEnum(src.reasoningDepth, VALID_REASONING_DEPTHS, base.reasoningDepth),
    apiBaseUrl: safeApiBaseUrl,
  };
}

export function sanitizeSettings(raw: unknown): WorkspaceSettings {
  const base = INITIAL_WORKSPACE_STATE.settings;
  const src = isPlainRecord(raw) ? raw : {};
  return {
    lockedProjectTitle: clampStr(src.lockedProjectTitle, base.lockedProjectTitle, 160),
    lockedProjectDomain: clampStr(src.lockedProjectDomain, base.lockedProjectDomain, 80),
    primaryFocusCategory: asEnum(
      src.primaryFocusCategory,
      VALID_PRIMARY_FOCUS_CATEGORIES,
      base.primaryFocusCategory
    ),
    primaryFocusEntityId: clampStr(src.primaryFocusEntityId, base.primaryFocusEntityId, 128),
    primaryFocusTime: clampStr(src.primaryFocusTime, base.primaryFocusTime, 120),
    degreeCreditsDone: clampInt(src.degreeCreditsDone, base.degreeCreditsDone, 0, 500),
    degreeCreditsTotal: clampInt(src.degreeCreditsTotal, base.degreeCreditsTotal, 1, 500),
    daysRemaining: clampInt(src.daysRemaining, base.daysRemaining, 0, 3650),
    dailyStudyFloorMins: clampInt(src.dailyStudyFloorMins, base.dailyStudyFloorMins, 0, 1440),
    avgCycleTime: clampStr(src.avgCycleTime, base.avgCycleTime, 60),
    agent: sanitizeAgentSettings(src.agent),
  };
}

function sanitizeSubtasks(raw: unknown): SubtaskItem[] {
  if (!Array.isArray(raw)) return [];
  const out: SubtaskItem[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      id: clampId(item.id, 'sub', i),
      title: clampStr(item.title, 'Subtask', 240),
      completed: Boolean(item.completed),
    });
  }
  return out;
}

function sanitizeReminders(raw: unknown): ReminderStep[] {
  if (!Array.isArray(raw)) return [];
  const out: ReminderStep[] = [];
  for (let i = 0; i < raw.length && out.length < 10; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      id: clampId(item.id, 'rem', i),
      label: clampStr(item.label, 'Reminder', 48),
      state: asEnum(item.state, VALID_REMINDER_STATES, 'upcoming'),
    });
  }
  return out;
}

function sanitizeAttachments(raw: unknown): AttachmentItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AttachmentItem[] = [];
  for (let i = 0; i < raw.length && out.length < 30; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const type: AttachmentItem['type'] =
      item.type === 'file' || item.type === 'media' ? item.type : 'link';
    const rawMeta = clampStr(item.meta, '', 512);
    const meta = type === 'link' ? safeHttpUrl(rawMeta, 512) || '' : rawMeta.slice(0, 300);
    const entry: AttachmentItem = {
      id: clampId(item.id, 'att', i),
      name: clampStr(item.name, 'Attachment', 200),
      meta,
      type,
    };
    if (typeof item.mimeType === 'string' && item.mimeType.trim()) {
      entry.mimeType = clampStr(item.mimeType, '', 120);
    }
    if (typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes > 0) {
      entry.sizeBytes = clampInt(item.sizeBytes, 0, 1, 50_000_000);
    }
    if (typeof item.storageKey === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(item.storageKey)) {
      entry.storageKey = item.storageKey;
    }
    if (
      typeof item.storagePath === 'string' &&
      /^[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9_-]{1,128}$/.test(item.storagePath)
    ) {
      entry.storagePath = item.storagePath;
    }
    out.push(entry);
  }
  return out;
}

function sanitizePriorityTasks(raw: unknown): PriorityTask[] {
  if (!Array.isArray(raw)) return [];
  const out: PriorityTask[] = [];
  for (let i = 0; i < raw.length && out.length < 100; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      id: clampId(item.id, 'task', i),
      title: clampStr(item.title, 'Untitled Task', 240),
      tag: asEnum(item.tag, VALID_TASK_TAGS, 'Deep Focus'),
      duration: clampStr(item.duration, '30m', 32),
      completed: Boolean(item.completed),
      subtasks: sanitizeSubtasks(item.subtasks),
      reminders: sanitizeReminders(item.reminders),
      attachments: sanitizeAttachments(item.attachments),
      scratchpad: clampStr(item.scratchpad, '', 8000),
    });
  }
  return out;
}

function sanitizeAssignments(raw: unknown): AssignmentItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AssignmentItem[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      id: clampId(item.id, 'asgn', i),
      title: clampStr(item.title, 'Assignment', 200),
      completed: Boolean(item.completed),
    });
  }
  return out;
}

function sanitizeAcademicUnits(raw: unknown): AcademicUnit[] {
  if (!Array.isArray(raw)) return [];
  const out: AcademicUnit[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const tone: AcademicUnit['tone'] =
      item.tone === 'warning' || item.tone === 'success' ? item.tone : 'primary';
    out.push({
      id: clampId(item.id, 'unit', i),
      code: clampStr(item.code, 'COURSE', 64),
      credits: clampInt(item.credits, 3, 0, 30),
      title: clampStr(item.title, 'Course Unit', 200),
      gradePct: clampNum(item.gradePct, 0, 0, 100),
      gradeLetter: clampStr(item.gradeLetter, '—', 12),
      nextMilestone: clampStr(item.nextMilestone, 'Upcoming Milestone', 160),
      dueLabel: clampStr(item.dueLabel, 'TBD', 64),
      tone,
      assignments: sanitizeAssignments(item.assignments),
      attachments: sanitizeAttachments(item.attachments),
    });
  }
  return out;
}

function sanitizeAcademicDeliverables(raw: unknown): AcademicDeliverable[] {
  if (!Array.isArray(raw)) return [];
  const out: AcademicDeliverable[] = [];
  for (let i = 0; i < raw.length && out.length < 200; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      id: clampId(item.id, 'deliv', i),
      type: asEnum(item.type, VALID_DELIVERABLE_TYPES, 'assignment'),
      title: clampStr(item.title, 'Deliverable', 200),
      unitCode: clampStr(item.unitCode, 'General', 64),
      dueDate: clampStr(item.dueDate, '', 64),
      notes: clampStr(item.notes, '', 400),
      completed: Boolean(item.completed),
    });
  }
  return out;
}

function sanitizeStudyBlocks(raw: unknown): StudyBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: StudyBlock[] = [];
  for (let i = 0; i < raw.length && out.length < 100; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      id: clampId(item.id, 'sb', i),
      title: clampStr(item.title, 'Study Block', 200),
      minutes: clampInt(item.minutes, 25, 1, 600),
      completed: Boolean(item.completed),
    });
  }
  return out;
}

function sanitizeVentures(raw: unknown): VentureProduct[] {
  if (!Array.isArray(raw)) return [];
  const fallbackDate = getTodayDateInput();
  const out: VentureProduct[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const legacyMilestone = clampStr(item.milestoneTitle, '', 160);
    const tasks = sanitizeSubtasks(item.tasks);
    if (tasks.length === 0 && legacyMilestone) {
      tasks.push({
        id: clampId(undefined, `vt-${i}`, 0),
        title: legacyMilestone,
        completed: typeof item.milestonePct === 'number' && item.milestonePct >= 100,
      });
    }
    out.push({
      id: clampId(item.id, 'v', i),
      name: clampStr(item.name, 'Venture', 160),
      shortDescription: clampStr(item.shortDescription, '', 320),
      vision: clampStr(item.vision, '', 500),
      estimatedTimeline: clampStr(item.estimatedTimeline, '', 160),
      successCriteria: clampStr(item.successCriteria, '', 400),
      startedAt: clampStr(item.startedAt, fallbackDate, 32) || fallbackDate,
      effort: normalizeEffortTier(item.effort, 16),
      tasks,
      tone: item.tone === 'success' ? 'success' : 'primary',
      attachments: sanitizeAttachments(item.attachments),
    });
  }
  return out;
}

function sanitizeShippedReleases(raw: unknown): ShippedRelease[] {
  if (!Array.isArray(raw)) return [];
  const out: ShippedRelease[] = [];
  for (let i = 0; i < raw.length && out.length < 200; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      id: clampId(item.id, 'rel', i),
      release: clampStr(item.release, 'Release', 200),
      venture: clampStr(item.venture, 'General Venture', 120),
      impact: clampStr(item.impact, '+1 milestone', 120),
      tone: item.tone === 'success' ? 'success' : 'primary',
      date: clampStr(item.date, '', 48),
    });
  }
  return out;
}

function sanitizeClientDeliverables(raw: unknown): ClientDeliverable[] {
  if (!Array.isArray(raw)) return [];
  const out: ClientDeliverable[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const entry: ClientDeliverable = {
      id: clampId(item.id, 'cdel', i),
      title: clampStr(item.title, 'Deliverable', 200),
      completed: Boolean(item.completed),
    };
    if (typeof item.description === 'string' && item.description.trim()) {
      entry.description = clampStr(item.description, '', 500);
    }
    if (typeof item.dueDate === 'string' && item.dueDate.trim()) {
      entry.dueDate = clampStr(item.dueDate, '', 64);
    }
    out.push(entry);
  }
  return out;
}

function sanitizeClientProjects(raw: unknown): ClientProject[] {
  if (!Array.isArray(raw)) return [];
  const out: ClientProject[] = [];
  for (let i = 0; i < raw.length && out.length < 100; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const hours = clampNum(item.effortHours, 0, 0, 10000);
    const project: ClientProject = {
      id: clampId(item.id, 'cp', i),
      title: clampStr(item.title, 'Client Project', 200),
      client: clampStr(item.client, 'Client', 120),
      effortHours: hours,
      effort: normalizeEffortTier(item.effort, hours),
      stage: asEnum(item.stage, VALID_PIPELINE_STAGES, 'Discovery'),
      statusLabel: clampStr(item.statusLabel, 'Active', 80),
      deliverables: sanitizeClientDeliverables(item.deliverables),
      tasks: sanitizeSubtasks(item.tasks),
      attachments: sanitizeAttachments(item.attachments),
    };
    if (typeof item.description === 'string' && item.description.trim()) {
      project.description = clampStr(item.description, '', 800);
    }
    if (typeof item.deadline === 'string' && item.deadline.trim()) {
      project.deadline = clampStr(item.deadline, '', 64);
    }
    if (typeof item.signedOff === 'boolean') project.signedOff = item.signedOff;
    if (typeof item.progress === 'number' && Number.isFinite(item.progress)) {
      project.progress = clampInt(item.progress, 0, 0, 100);
    }
    if (typeof item.isLocked === 'boolean') project.isLocked = item.isLocked;
    out.push(project);
  }
  return out;
}

function sanitizeScopeCreepItems(raw: unknown): ScopeCreepItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ScopeCreepItem[] = [];
  for (let i = 0; i < raw.length && out.length < 100; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      id: clampId(item.id, 'sc', i),
      title: clampStr(item.title, 'Scope Request', 200),
      client: clampStr(item.client, 'Client', 120),
      hours: clampNum(item.hours, 1, 0, 5000),
      status: asEnum(item.status, VALID_SCOPE_STATUSES, 'pending'),
    });
  }
  return out;
}

function sanitizeTrainingDays(raw: unknown): TrainingDay[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return INITIAL_WORKSPACE_STATE.trainingDays;
  }
  const out: TrainingDay[] = [];
  for (let i = 0; i < raw.length && out.length < 14; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const day: TrainingDay = {
      id: clampId(item.id, 'td', i),
      day: clampStr(item.day, 'DAY', 16),
      title: clampStr(item.title, 'Training', 120),
      subtitle: clampStr(item.subtitle, '', 120),
      completed: Boolean(item.completed),
      type: asEnum(item.type, VALID_TRAINING_TYPES, 'gym'),
    };
    if (typeof item.isToday === 'boolean') day.isToday = item.isToday;
    if (typeof item.volumeKg === 'number' && Number.isFinite(item.volumeKg)) {
      day.volumeKg = clampNum(item.volumeKg, 0, 0, 1000000);
    } else if (typeof item.volumeLb === 'number' && Number.isFinite(item.volumeLb)) {
      day.volumeKg = Math.round(clampNum(item.volumeLb, 0, 0, 1000000) * 0.453592);
    }
    if (typeof item.distanceKm === 'number' && Number.isFinite(item.distanceKm)) {
      day.distanceKm = clampNum(item.distanceKm, 0, 0, 1000);
    }
    out.push(day);
  }
  return out.length > 0 ? out : INITIAL_WORKSPACE_STATE.trainingDays;
}

function sanitizeLifts(raw: unknown): LiftEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: LiftEntry[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const weightKg =
      typeof item.weightKg === 'number' && Number.isFinite(item.weightKg)
        ? clampNum(item.weightKg, 60, 0, 1500)
        : typeof item.weightLb === 'number' && Number.isFinite(item.weightLb)
        ? Math.round(clampNum(item.weightLb, 135, 0, 3000) * 0.453592 * 2) / 2
        : 60;
    const deltaKg =
      typeof item.deltaKg === 'number' && Number.isFinite(item.deltaKg)
        ? clampNum(item.deltaKg, 0, -500, 500)
        : typeof item.deltaLb === 'number' && Number.isFinite(item.deltaLb)
        ? Math.round(clampNum(item.deltaLb, 0, -1000, 1000) * 0.453592 * 2) / 2
        : 0;
    const entry: LiftEntry = {
      id: clampId(item.id, 'lift', i),
      name: clampStr(item.name, 'Lift', 120),
      weightKg,
      sets: clampInt(item.sets, 3, 1, 100),
      reps: clampInt(item.reps, 8, 1, 500),
      deltaKg,
    };
    if (item.accent === 'success' || item.accent === 'primary' || item.accent === 'muted') {
      entry.accent = item.accent;
    }
    out.push(entry);
  }
  return out;
}

function sanitizeHabits(raw: unknown): HabitItem[] {
  if (!Array.isArray(raw)) return [];
  const out: HabitItem[] = [];
  for (let i = 0; i < raw.length && out.length < 100; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const streakDays = clampInt(item.streakDays, 0, 0, 100000);
    const bestStreakDays = Math.max(streakDays, clampInt(item.bestStreakDays, streakDays, 0, 100000));
    const habit: HabitItem = {
      id: clampId(item.id, 'hab', i),
      name: clampStr(item.name, 'Habit', 160),
      kind: asEnum(item.kind, VALID_HABIT_KINDS, 'build'),
      streakDays,
      bestStreakDays,
      winsCount: clampInt(item.winsCount, 0, 0, 1000000),
      cravingsResisted: clampInt(item.cravingsResisted, 0, 0, 1000000),
      lastCheckedDate: clampStr(item.lastCheckedDate, '', 32),
      tone: asEnum(item.tone, VALID_HABIT_TONES, 'success'),
    };
    if (typeof item.targetLabel === 'string' && item.targetLabel.trim()) {
      habit.targetLabel = clampStr(item.targetLabel, '', 120);
    }
    out.push(habit);
  }
  return out;
}

function sanitizeHabitTriggers(raw: unknown): HabitTrigger[] {
  if (!Array.isArray(raw)) return [];
  const out: HabitTrigger[] = [];
  for (let i = 0; i < raw.length && out.length < 100; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const entry: HabitTrigger = {
      id: clampId(item.id, 'ht', i),
      title: clampStr(item.title, 'Habit Trigger', 200),
      replacement: clampStr(item.replacement, 'Redirected cleanly', 240),
      badgeText: clampStr(item.badgeText, 'Resisted', 48),
      tone: item.tone === 'success' ? 'success' : 'primary',
    };
    if (typeof item.habitName === 'string' && item.habitName.trim()) {
      entry.habitName = clampStr(item.habitName, '', 160);
    }
    out.push(entry);
  }
  return out;
}

function sanitizeWaitlistIdeas(raw: unknown): WaitlistIdea[] {
  if (!Array.isArray(raw)) return [];
  const out: WaitlistIdea[] = [];
  for (let i = 0; i < raw.length && out.length < 200; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const idea: WaitlistIdea = {
      id: clampId(item.id, 'idea', i),
      title: clampStr(item.title, 'Idea', 200),
      domain: clampStr(item.domain, 'General', 80),
      summary: clampStr(item.summary, '', 400),
      quadrant: asEnum(item.quadrant, VALID_QUADRANTS, 'queue'),
      impact: asEnum(item.impact, VALID_IMPACTS, 'High Impact'),
      effort: normalizeEffortTier(item.effort, 6),
      roiScore: clampNum(item.roiScore, 8, 0, 10),
      tasks: sanitizeSubtasks(item.tasks),
      attachments: sanitizeAttachments(item.attachments),
    };
    if (typeof item.statusBadge === 'string') {
      idea.statusBadge = clampStr(item.statusBadge, '', 48);
    }
    if (typeof item.promoted === 'boolean') {
      idea.promoted = item.promoted;
    }
    out.push(idea);
  }
  return out;
}

function sanitizeWorkHistory(raw: unknown): WorkHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WorkHistoryEntry[] = [];
  for (let i = 0; i < raw.length && out.length < 300; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const entry: WorkHistoryEntry = {
      id: clampId(item.id, 'wh', i),
      title: clampStr(item.title, 'Milestone', 200),
      domain: asEnum(item.domain, VALID_HISTORY_DOMAINS, 'Focus'),
      date: clampStr(item.date, '', 48),
      impact: clampStr(item.impact, 'Verified', 120),
      detail: clampStr(item.detail, '', 500),
      tier: asEnum(item.tier, VALID_HISTORY_TIERS, 'epic'),
    };
    if (
      typeof item.sourceCategory === 'string' &&
      (VALID_PRIMARY_FOCUS_CATEGORIES as readonly string[]).includes(item.sourceCategory)
    ) {
      entry.sourceCategory = item.sourceCategory as PrimaryFocusCategory;
    }
    if (typeof item.sourceEntityId === 'string' && item.sourceEntityId.trim()) {
      entry.sourceEntityId = clampStr(item.sourceEntityId.trim(), '', 128);
    }
    if (typeof item.projectTitle === 'string' && item.projectTitle.trim()) {
      entry.projectTitle = clampStr(item.projectTitle.trim(), '', 200);
    }
    if (typeof item.version === 'number' && Number.isFinite(item.version)) {
      entry.version = clampInt(item.version, 1, 1, 999);
    }
    if (Array.isArray(item.seedTasks)) {
      const cleaned = item.seedTasks
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .slice(0, 50)
        .map((t) => clampStr(t.trim(), '', 240));
      if (cleaned.length > 0) {
        entry.seedTasks = cleaned;
      }
    }
    if (typeof item.completedFromFocus === 'boolean') {
      entry.completedFromFocus = item.completedFromFocus;
    }
    out.push(entry);
  }
  return out;
}

const VALID_ALARM_STATUSES: readonly PlatformAlarm['status'][] = [
  'scheduled',
  'ringing',
  'dismissed',
];

function sanitizePlatformAlarms(raw: unknown): PlatformAlarm[] {
  if (!Array.isArray(raw)) return [];
  const out: PlatformAlarm[] = [];
  for (let i = 0; i < raw.length && out.length < 100; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const rawIso = clampStr(item.triggerAtIso, '', 64);
    const parsedTime = rawIso ? new Date(rawIso).getTime() : NaN;
    if (!Number.isFinite(parsedTime)) continue;
    out.push({
      id: clampId(item.id, 'alarm', i),
      title: clampStr(item.title, 'Heimdal Alarm', 200),
      triggerAtIso: new Date(parsedTime).toISOString(),
      status: asEnum(item.status, VALID_ALARM_STATUSES, 'scheduled'),
      syncedToCalendar: Boolean(item.syncedToCalendar),
    });
  }
  return out;
}

export interface PersistedWorkspacePayload {
  activeRoute: DomainRoute;
  focusLockActive: boolean;
  selectedTaskId: string;
  settings: WorkspaceSettings;
  priorityTasks: WorkspaceState['priorityTasks'];
  academicUnits: WorkspaceState['academicUnits'];
  academicDeliverables: WorkspaceState['academicDeliverables'];
  studyBlocks: WorkspaceState['studyBlocks'];
  ventures: WorkspaceState['ventures'];
  shippedReleases: WorkspaceState['shippedReleases'];
  clientProjects: WorkspaceState['clientProjects'];
  scopeCreepItems: WorkspaceState['scopeCreepItems'];
  habits: WorkspaceState['habits'];
  gymRunStreakDays: number;
  academicsStreakDays: number;
  trainingDays: WorkspaceState['trainingDays'];
  lifts: WorkspaceState['lifts'];
  habitTriggers: WorkspaceState['habitTriggers'];
  waitlistIdeas: WorkspaceState['waitlistIdeas'];
  parkedIdeaCount: number;
  acknowledgedNotifications: string[];
  workHistory: WorkspaceState['workHistory'];
  platformAlarms: WorkspaceState['platformAlarms'];
}

function byteSize(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

function enforceByteBudget(payload: PersistedWorkspacePayload): PersistedWorkspacePayload {
  if (byteSize(payload) <= MAX_PAYLOAD_BYTES) {
    return payload;
  }
  // Progressive trimming to stay safely within the 900 KB Supabase payload budget
  const bounded: PersistedWorkspacePayload = {
    ...payload,
    priorityTasks: payload.priorityTasks.map((t) => ({
      ...t,
      scratchpad: t.scratchpad.slice(0, 2000),
    })),
    workHistory: payload.workHistory.slice(0, 150),
    waitlistIdeas: payload.waitlistIdeas.slice(0, 100),
    shippedReleases: payload.shippedReleases.slice(0, 100),
  };
  while (byteSize(bounded) > MAX_PAYLOAD_BYTES && bounded.workHistory.length > 20) {
    bounded.workHistory = bounded.workHistory.slice(0, Math.floor(bounded.workHistory.length * 0.75));
  }
  while (byteSize(bounded) > MAX_PAYLOAD_BYTES && bounded.priorityTasks.length > 20) {
    bounded.priorityTasks = bounded.priorityTasks.slice(0, Math.floor(bounded.priorityTasks.length * 0.75));
  }
  return bounded;
}

export function sanitizePersistedPayload(raw: unknown): PersistedWorkspacePayload {
  const src = isPlainRecord(raw) ? raw : {};
  const ackRaw = Array.isArray(src.acknowledgedNotifications) ? src.acknowledgedNotifications : [];
  const acknowledgedNotifications = ackRaw
    .filter((id): id is string => typeof id === 'string' && id.length > 0)
    .map((id) => id.slice(0, 128))
    .slice(0, 50);

  const waitlistIdeas = sanitizeWaitlistIdeas(src.waitlistIdeas);
  const priorityTasks = sanitizePriorityTasks(src.priorityTasks);
  const rawSelectedTaskId = clampStr(
    src.selectedTaskId,
    INITIAL_WORKSPACE_STATE.selectedTaskId,
    128
  );
  const selectedTaskId = priorityTasks.some((t) => t.id === rawSelectedTaskId)
    ? rawSelectedTaskId
    : priorityTasks[0]?.id ?? '';

  const sanitized: PersistedWorkspacePayload = {
    activeRoute: asEnum(src.activeRoute, VALID_ROUTES, INITIAL_WORKSPACE_STATE.activeRoute),
    focusLockActive:
      typeof src.focusLockActive === 'boolean'
        ? src.focusLockActive
        : INITIAL_WORKSPACE_STATE.focusLockActive,
    selectedTaskId,
    settings: sanitizeSettings(src.settings),
    priorityTasks,
    academicUnits: sanitizeAcademicUnits(src.academicUnits),
    academicDeliverables: sanitizeAcademicDeliverables(src.academicDeliverables),
    studyBlocks: sanitizeStudyBlocks(src.studyBlocks),
    ventures: sanitizeVentures(src.ventures),
    shippedReleases: sanitizeShippedReleases(src.shippedReleases),
    clientProjects: sanitizeClientProjects(src.clientProjects),
    scopeCreepItems: sanitizeScopeCreepItems(src.scopeCreepItems),
    habits: sanitizeHabits(src.habits),
    gymRunStreakDays: clampInt(src.gymRunStreakDays, 0, 0, 100000),
    academicsStreakDays: clampInt(src.academicsStreakDays, 0, 0, 100000),
    trainingDays: sanitizeTrainingDays(src.trainingDays),
    lifts: sanitizeLifts(src.lifts),
    habitTriggers: sanitizeHabitTriggers(src.habitTriggers),
    waitlistIdeas,
    parkedIdeaCount: waitlistIdeas.filter((idea) => !idea.promoted).length,
    acknowledgedNotifications,
    workHistory: sanitizeWorkHistory(src.workHistory),
    platformAlarms: sanitizePlatformAlarms(src.platformAlarms),
  };

  return enforceByteBudget(sanitized);
}

export function sanitizeWorkspacePayload(state: WorkspaceState): PersistedWorkspacePayload {
  return sanitizePersistedPayload(state as unknown);
}

export function hydrateWorkspaceFromDoc(
  remote: Record<string, unknown>,
  prevUI: Pick<WorkspaceState, 'drawerOpen' | 'tunnelVisionOpen' | 'settingsOpen'>
): WorkspaceState {
  const safePayload = sanitizePersistedPayload(remote);
  return {
    ...INITIAL_WORKSPACE_STATE,
    ...safePayload,
    drawerOpen: prevUI.drawerOpen,
    tunnelVisionOpen: prevUI.tunnelVisionOpen,
    settingsOpen: prevUI.settingsOpen,
  };
}
