import type { AgentSettings } from '../lib/agentProviders';
export * from './heimdalV2';

export type DomainRoute =
  | 'command-center'
  | 'intelligence'
  | 'productivity'
  | 'ventures'
  | 'clients'
  | 'finance'
  | 'learning'
  | 'wellness'
  | 'knowledge'
  | 'automations'
  | 'pilot'
  | 'remote'
  | 'analytics'
  | 'settings'
  // Legacy V1 route identifiers retained for backward compatibility
  | 'school'
  | 'waitlist'
  | 'history'
  | 'calendar-tasks'
  | 'agent';

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface ReminderStep {
  id: string;
  label: string;
  state: 'done' | 'active' | 'upcoming';
}

export interface AttachmentItem {
  id: string;
  name: string;
  meta: string;
  type: 'file' | 'link' | 'media';
  mimeType?: string;
  sizeBytes?: number;
  storageKey?: string;
  storagePath?: string;
}

export interface PriorityTask {
  id: string;
  title: string;
  tag: 'Deep Focus' | 'Admin' | 'Physical' | 'Academic' | 'Venture';
  duration: string;
  completed: boolean;
  subtasks: SubtaskItem[];
  reminders: ReminderStep[];
  attachments: AttachmentItem[];
  scratchpad: string;
}

export interface AssignmentItem {
  id: string;
  title: string;
  completed: boolean;
}

export type AcademicDeliverableType = 'cat' | 'report' | 'assignment';

export interface AcademicDeliverable {
  id: string;
  type: AcademicDeliverableType;
  title: string;
  unitCode: string;
  dueDate: string;
  notes: string;
  completed: boolean;
}

export interface AcademicUnit {
  id: string;
  code: string;
  credits: number;
  title: string;
  gradePct: number;
  gradeLetter: string;
  nextMilestone: string;
  dueLabel: string;
  tone: 'warning' | 'primary' | 'success';
  assignments: AssignmentItem[];
  attachments?: AttachmentItem[];
}

export interface StudyBlock {
  id: string;
  title: string;
  minutes: number;
  completed: boolean;
}

export type EffortTier = 'Low Effort' | 'Medium Effort' | 'High Effort';

export interface VentureProduct {
  id: string;
  name: string;
  shortDescription: string;
  vision: string;
  estimatedTimeline: string;
  successCriteria: string;
  startedAt: string;
  effort?: EffortTier;
  tasks: SubtaskItem[];
  tone: 'success' | 'primary';
  attachments?: AttachmentItem[];
}

export interface ShippedRelease {
  id: string;
  release: string;
  venture: string;
  impact: string;
  tone: 'success' | 'primary';
  date: string;
}

export type PipelineStage = 'Discovery' | 'In Progress' | 'Review' | 'Delivered';

export interface ClientDeliverable {
  id: string;
  title: string;
  description?: string;
  dueDate?: string;
  completed: boolean;
}

export interface ClientProject {
  id: string;
  title: string;
  client: string;
  description?: string;
  deadline?: string;
  effortHours: number;
  effort?: EffortTier;
  signedOff?: boolean;
  stage: PipelineStage;
  progress?: number;
  statusLabel: string;
  isLocked?: boolean;
  deliverables?: ClientDeliverable[];
  tasks?: SubtaskItem[];
  attachments?: AttachmentItem[];
}

export interface ScopeCreepItem {
  id: string;
  title: string;
  client: string;
  hours: number;
  status: 'pending' | 'add-on-scoped' | 'deferred';
}

export interface TrainingDay {
  id: string;
  day: string;
  title: string;
  subtitle: string;
  completed: boolean;
  isToday?: boolean;
  type: 'gym' | 'run' | 'recovery';
  volumeKg?: number;
  distanceKm?: number;
}

export interface LiftEntry {
  id: string;
  name: string;
  weightKg: number;
  sets: number;
  reps: number;
  deltaKg: number;
  accent?: 'success' | 'primary' | 'muted';
}

export type HabitKind = 'build' | 'quit';

export interface HabitItem {
  id: string;
  name: string;
  kind: HabitKind;
  streakDays: number;
  bestStreakDays: number;
  winsCount: number;
  cravingsResisted: number;
  lastCheckedDate: string;
  targetLabel?: string;
  tone: 'success' | 'primary' | 'warning';
}

export interface HabitTrigger {
  id: string;
  title: string;
  replacement: string;
  badgeText: string;
  tone: 'success' | 'primary';
  habitName?: string;
}

export interface WaitlistIdea {
  id: string;
  title: string;
  domain: string;
  summary: string;
  quadrant: 'quick-win' | 'big-bet' | 'queue';
  impact: 'High Impact' | 'Med Impact';
  effort: EffortTier;
  roiScore: number;
  statusBadge?: string;
  promoted?: boolean;
  tasks?: SubtaskItem[];
  attachments?: AttachmentItem[];
}

export interface WorkHistoryEntry {
  id: string;
  title: string;
  domain: 'Clients' | 'Ventures' | 'School' | 'Wellness' | 'Focus';
  date: string;
  impact: string;
  detail: string;
  tier: 'legendary' | 'epic' | 'rare';
  sourceCategory?: PrimaryFocusCategory;
  sourceEntityId?: string;
  projectTitle?: string;
  version?: number;
  seedTasks?: string[];
  completedFromFocus?: boolean;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'primary' | 'success' | 'warning';
}

export type PrimaryFocusCategory = 'Venture' | 'School' | 'Client' | 'Task';

export interface WorkspaceSettings {
  lockedProjectTitle: string;
  lockedProjectDomain: string;
  primaryFocusCategory: PrimaryFocusCategory;
  primaryFocusEntityId: string;
  primaryFocusTime: string;
  degreeCreditsDone: number;
  degreeCreditsTotal: number;
  daysRemaining: number;
  dailyStudyFloorMins: number;
  avgCycleTime: string;
  agent?: AgentSettings;
}

export interface PlatformAlarm {
  id: string;
  title: string;
  triggerAtIso: string;
  status: 'scheduled' | 'ringing' | 'dismissed';
  syncedToCalendar: boolean;
}

export interface WorkspaceState {
  activeRoute: DomainRoute;
  focusLockActive: boolean;
  drawerOpen: boolean;
  tunnelVisionOpen: boolean;
  settingsOpen: boolean;
  selectedTaskId: string;
  settings: WorkspaceSettings;
  priorityTasks: PriorityTask[];
  academicUnits: AcademicUnit[];
  academicDeliverables: AcademicDeliverable[];
  studyBlocks: StudyBlock[];
  ventures: VentureProduct[];
  shippedReleases: ShippedRelease[];
  clientProjects: ClientProject[];
  scopeCreepItems: ScopeCreepItem[];
  habits: HabitItem[];
  gymRunStreakDays: number;
  academicsStreakDays: number;
  trainingDays: TrainingDay[];
  lifts: LiftEntry[];
  habitTriggers: HabitTrigger[];
  waitlistIdeas: WaitlistIdea[];
  parkedIdeaCount: number;
  acknowledgedNotifications: string[];
  workHistory: WorkHistoryEntry[];
  platformAlarms: PlatformAlarm[];
}

