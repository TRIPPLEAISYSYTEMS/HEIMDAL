import type {
  CustomAgentTool,
  CustomDashboardWidget,
  CustomSystemModule,
} from './agentOs';

export * from './agentOs';

export type ThemeMode = 'light' | 'dark' | 'god';

export type V2ModuleRoute =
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
  | 'settings';

export type AIPermissionLevel = 1 | 2 | 3 | 4;

export const AI_PERMISSION_LEVELS: Record<
  AIPermissionLevel,
  { label: string; short: string; description: string }
> = {
  1: {
    label: 'Level 1 — Observer',
    short: 'Observer',
    description: 'Read authorized records and provide analysis only.',
  },
  2: {
    label: 'Level 2 — Advisor',
    short: 'Advisor',
    description: 'Prepare drafts, recommendations, and plans without modifying records.',
  },
  3: {
    label: 'Level 3 — Assisted Execution',
    short: 'Assisted',
    description: 'Execute approved write operations after explicit user confirmation.',
  },
  4: {
    label: 'Level 4 — Restricted Autonomy',
    short: 'Autonomous (Low-Risk)',
    description: 'Auto-execute low-risk internal operations within defined bounds; confirm consequential actions.',
  },
};

export type AgentId =
  | 'executive'
  | 'business-intelligence'
  | 'research'
  | 'academic'
  | 'finance'
  | 'wellness'
  | 'crm-client';

export interface PriorityWeights {
  urgency: number;
  importance: number;
  deadline: number;
  strategicRelevance: number;
  effortFit: number;
  dependencyBoost: number;
}

export interface IdeaEvaluationWeights {
  marketDemand: number;
  revenuePotential: number;
  startupCost: number;
  competition: number;
  technicalFeasibility: number;
  operationalComplexity: number;
  timeToLaunch: number;
  strategicRelevance: number;
  risk: number;
}

export interface UserPreferences {
  theme: ThemeMode;
  timezone: string;
  primaryCurrency: CurrencyCode;
  workingHoursStart: string;
  workingHoursEnd: string;
  aiPermissionLevel: AIPermissionLevel;
  defaultAgentId: AgentId;
  sidebarCollapsed: boolean;
  priorityWeights: PriorityWeights;
  ideaEvaluationWeights: IdeaEvaluationWeights;
  quickCaptureHotkeys: boolean;
  autoBriefingsEnabled: boolean;
  tutorialCompleted?: boolean;
  tutorialDismissed?: boolean;
  tutorialStepIndex?: number;
}

export type CurrencyCode = 'KES' | 'USD' | 'EUR' | 'GBP' | 'UGX' | 'TZS';

export type PriorityTier = 'critical' | 'high' | 'medium' | 'low';

export interface TaskPriorityMeta {
  taskId: string;
  urgency: number; // 1-5
  importance: number; // 1-5
  strategicRelevance: number; // 1-5
  estimatedMinutes: number;
  dueDateIso?: string;
  dependencyIds: string[];
  manualTierOverride?: PriorityTier;
}

export interface FocusSessionRecord {
  id: string;
  taskId?: string;
  objective: string;
  mode: 'pomodoro' | 'custom' | 'deep_work';
  plannedMinutes: number;
  actualMinutes: number;
  interruptions: number;
  distractionNotes: string[];
  notes: string;
  aiSummary?: string;
  status: 'completed' | 'abandoned';
  startedAt: string;
  endedAt: string;
}

export interface DailyBriefing {
  id: string;
  dateKey: string; // YYYY-MM-DD in user timezone
  period: 'morning' | 'evening';
  timezone: string;
  title: string;
  contentMarkdown: string;
  generatedAt: string;
  metrics: {
    prioritiesCount: number;
    overdueCount: number;
    eventsCount: number;
    followUpsDueCount: number;
    completedCount: number;
  };
}

export type AIMemoryCategory =
  | 'user_preferences'
  | 'long_term_goals'
  | 'active_projects'
  | 'business_information'
  | 'important_contacts'
  | 'decisions'
  | 'ongoing_plans'
  | 'frequent_workflows'
  | 'historical_context';

export interface AIMemoryItem {
  id: string;
  category: AIMemoryCategory;
  title: string;
  content: string;
  sourceRef: string;
  confidence: number; // 0-1
  relevance: number; // 0-1
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSourceRef {
  id: string;
  title: string;
  module: string;
  url?: string;
}

export interface OrchestrationStep {
  id: string;
  agentId: AgentId;
  agentName: string;
  action: string;
  status: 'completed' | 'running' | 'failed' | 'pending_approval';
  detail?: string;
  timestamp: string;
}

export interface PendingToolApproval {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  reason: string;
  riskLevel: 'reversible' | 'consequential';
  status: 'pending' | 'approved' | 'rejected';
}

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  agentId: AgentId;
  content: string;
  createdAt: string;
  providerId?: string;
  modelId?: string;
  providerLabel?: string;
  modelLabel?: string;
  fallbackFrom?: string;
  routingReason?: string;
  isPartial?: boolean;
  errorCode?: string;
  sources?: ConversationSourceRef[];
  steps?: OrchestrationStep[];
  toolResults?: { name: string; ok: boolean; summary: string }[];
  pendingApprovals?: PendingToolApproval[];
  attachments?: { name: string; mimeType: string; sizeBytes: number; excerpt?: string }[];
  tokenEstimate?: number;
}

export interface AIConversation {
  id: string;
  title: string;
  agentId: AgentId;
  providerId: string;
  modelId: string;
  routingMode?: 'manual' | 'auto_free' | 'auto_best';
  taskProfile?: 'general' | 'reasoning' | 'coding' | 'vision' | 'long_context' | 'fast';
  attachedContext: { id: string; type: string; label: string }[];
  excludedContextIds: string[];
  messages: AIChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AIUsageRecord {
  id: string;
  providerId: string;
  modelId: string;
  agentId: AgentId;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: 'ok' | 'error';
  errorCode?: string;
  routingMode?: 'manual' | 'auto_free' | 'auto_best';
  quotaSource?: 'provider_reported' | 'locally_estimated' | 'unknown';
  fallbackUsed?: boolean;
  createdAt: string;
}

export type CaptureInputType =
  | 'text'
  | 'voice'
  | 'image'
  | 'screenshot'
  | 'pdf'
  | 'document'
  | 'link'
  | 'code'
  | 'audio';

export type CaptureCategory =
  | 'Task'
  | 'Idea'
  | 'Project'
  | 'Business'
  | 'Client'
  | 'Research'
  | 'Academic'
  | 'Personal'
  | 'Financial'
  | 'Reference'
  | 'Other';

export interface CaptureItem {
  id: string;
  inputType: CaptureInputType;
  title: string;
  rawContent: string;
  extractedText: string;
  sourceUrl?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  aiCategory: CaptureCategory;
  aiConfidence: number;
  needsClarification?: boolean;
  clarificationQuestion?: string;
  suggestedTags: string[];
  suggestedAction: string;
  suggestedEntityLabel?: string;
  status: 'unprocessed' | 'suggested' | 'approved' | 'archived';
  routedModule?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NoteRecord {
  id: string;
  title: string;
  content: string;
  category: CaptureCategory;
  tags: string[];
  pinned: boolean;
  linkedEntityType?: string;
  linkedEntityId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeNode {
  id: string;
  entityType:
    | 'person'
    | 'organization'
    | 'venture'
    | 'project'
    | 'task'
    | 'document'
    | 'note'
    | 'conversation'
    | 'opportunity'
    | 'decision';
  label: string;
  summary: string;
  moduleRoute?: V2ModuleRoute;
  refId?: string;
}

export interface KnowledgeEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relationship: string;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  description: string;
  startIso: string;
  endIso: string;
  allDay?: boolean;
  recurrence?: 'none' | 'daily' | 'weekly' | 'monthly';
  source: 'heimdal' | 'google' | 'ai_proposed';
  reminderMinutes: number;
  linkedTaskId?: string;
  category?: string;
}

export interface AIScheduleProposal {
  id: string;
  createdAt: string;
  rationale: string;
  blocks: CalendarEventItem[];
  conflictsDetected: string[];
  status: 'pending' | 'approved' | 'dismissed';
}

export interface VentureExtendedProfile {
  ventureId: string;
  industry: string;
  stage: string;
  website: string;
  location: string;
  currency: CurrencyCode;
  targetMarket: string;
  productsServices: string;
  status: 'active' | 'paused' | 'launched' | 'archived';
  financialPeriods: {
    id: string;
    periodLabel: string;
    revenue: number;
    expenses: number;
    outstandingPayments: number;
    leadsCount: number;
    customersCount: number;
  }[];
  teamMembers: { id: string; name: string; role: string }[];
  risks: { id: string; title: string; severity: 'low' | 'medium' | 'high'; mitigation: string }[];
  goals: { id: string; title: string; target: string; current: string; dueDate?: string }[];
  meetings: { id: string; title: string; date: string; summary: string }[];
  strategicNotes: string;
}

export const DEFAULT_CRM_STAGES = [
  'New prospect',
  'Researching',
  'Contacted',
  'Responded',
  'Discovery scheduled',
  'Discovery completed',
  'Proposal sent',
  'Negotiation',
  'Won',
  'Lost',
  'Follow-up later',
] as const;

export type CRMStageName = (typeof DEFAULT_CRM_STAGES)[number] | string;

export interface CRMContact {
  id: string;
  name: string;
  organization: string;
  jobTitle: string;
  email: string;
  phone: string;
  website: string;
  location: string;
  industry: string;
  leadSource: string;
  notes: string;
  tags: string[];
  assignedVentureId?: string;
  relationshipOwner: string;
  stage: CRMStageName;
  opportunityValue: number;
  currency: CurrencyCode;
  nextFollowUpDate?: string;
  lastContactedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CRMActivity {
  id: string;
  contactId: string;
  type: 'note' | 'call' | 'email' | 'meeting' | 'stage_change' | 'proposal';
  summary: string;
  createdAt: string;
}

export interface CRMCommunication {
  id: string;
  contactId: string;
  channel: 'email' | 'call' | 'whatsapp' | 'telegram' | 'meeting';
  direction: 'inbound' | 'outbound' | 'draft';
  subject: string;
  body: string;
  approved: boolean;
  sentAt?: string;
  createdAt: string;
}

export interface FinancialAccount {
  id: string;
  name: string;
  type: 'cash' | 'bank' | 'mobile_money' | 'savings' | 'investment';
  currency: CurrencyCode;
  balance: number;
  institution: string;
  notes: string;
}

export interface FinanceTransaction {
  id: string;
  accountId: string;
  targetAccountId?: string;
  ventureId?: string;
  type: 'income' | 'expense' | 'transfer' | 'refund';
  amount: number;
  currency: CurrencyCode;
  amountKes: number;
  category: string;
  description: string;
  notes: string;
  paymentStatus: 'paid' | 'pending' | 'overdue' | 'reconciled';
  reconciled: boolean;
  isRecurring?: boolean;
  date: string; // YYYY-MM-DD
  createdAt: string;
}

export interface FinanceBudget {
  id: string;
  category: string;
  monthKey: string; // YYYY-MM
  limitKes: number;
  alertThresholdPct: number;
}

export interface FinanceGoal {
  id: string;
  title: string;
  targetKes: number;
  currentKes: number;
  targetDate?: string;
}

export interface RecurringTransaction {
  id: string;
  accountId: string;
  title: string;
  type: 'income' | 'expense' | 'transfer';
  amount: number;
  currency: CurrencyCode;
  category: string;
  cadence: 'weekly' | 'monthly' | 'quarterly' | 'annual';
  nextDueDate: string;
  active: boolean;
}

export type OpportunityLifecycleStage =
  | 'Captured'
  | 'Researching'
  | 'Evaluating'
  | 'Shortlisted'
  | 'Validating'
  | 'Planning'
  | 'In execution'
  | 'Launched'
  | 'Rejected'
  | 'Archived';

export interface IdeaEvaluationScores {
  marketDemand: number;
  revenuePotential: number;
  startupCost: number; // higher = more favorable (lower cost)
  competition: number; // higher = less saturated / stronger edge
  technicalFeasibility: number;
  operationalComplexity: number; // higher = simpler to operate
  timeToLaunch: number; // higher = faster to launch
  strategicRelevance: number;
  risk: number; // higher = lower risk
}

export interface OpportunityRecord {
  id: string;
  legacyIdeaId?: string;
  name: string;
  description: string;
  problem: string;
  solution: string;
  targetMarket: string;
  revenueModel: string;
  estimatedCapitalKes: number;
  requiredResources: string;
  skillsRequired: string;
  competition: string;
  risks: string;
  lifecycleStage: OpportunityLifecycleStage;
  relatedVentureId?: string;
  convertedProjectId?: string;
  researchNotes: { id: string; title: string; sourceUrl?: string; findings: string; createdAt: string }[];
  nextActions: string[];
  scores: IdeaEvaluationScores;
  isAiScored?: boolean;
  evaluationRationale?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LearningResourceRecord {
  id: string;
  unitId: string;
  title: string;
  mimeType: string;
  extractedText: string;
  summary: string;
  chapters: { title: string; summary: string; pageRef?: string }[];
  concepts: string[];
  createdAt: string;
}

export type OnlineCoursePlatform =
  | 'Coursera'
  | 'Udemy'
  | 'edX'
  | 'YouTube'
  | 'freeCodeCamp'
  | 'MIT OCW'
  | 'DeepLearning.AI'
  | 'Frontend Masters'
  | 'Pluralsight'
  | 'Book / Docs'
  | 'Bootcamp'
  | 'Other';

export type OnlineCourseCategory =
  | 'Online Course'
  | 'Certification'
  | 'Bootcamp'
  | 'Self-Study / Book'
  | 'Workshop';

export type OnlineCourseStatus = 'not_started' | 'in_progress' | 'paused' | 'completed';

export interface CourseModuleItem {
  id: string;
  title: string;
  completed: boolean;
  durationMins?: number;
}

export interface OnlineCourseRecord {
  id: string;
  title: string;
  platform: OnlineCoursePlatform;
  category: OnlineCourseCategory;
  instructorOrOrg?: string;
  courseUrl?: string;
  status: OnlineCourseStatus;
  completedLessons: number;
  totalLessons: number;
  hoursSpent: number;
  targetHours?: number;
  targetDate?: string;
  certificateEarned?: boolean;
  certificateUrl?: string;
  skillTag?: string;
  notes?: string;
  modules: CourseModuleItem[];
  createdAt: string;
  updatedAt: string;
}

export interface FlashcardItem {
  id: string;
  unitId: string;
  topic: string;
  front: string;
  back: string;
  sourceRef?: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
}

export interface QuizQuestion {
  id: string;
  type: 'mcq' | 'short';
  prompt: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  topic: string;
}

export interface QuizRecord {
  id: string;
  unitId: string;
  title: string;
  questions: QuizQuestion[];
  lastScorePct?: number;
  weakTopics?: string[];
  createdAt: string;
}

export interface ExerciseDefinition {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  isCustom?: boolean;
}

export interface WorkoutProgram {
  id: string;
  name: string;
  description: string;
  exercises: { exerciseName: string; targetSets: number; targetReps: number }[];
}

export interface WorkoutSessionRecord {
  id: string;
  title: string;
  durationMinutes: number;
  sets: {
    id: string;
    exerciseName: string;
    setNumber: number;
    reps: number;
    weightKg: number;
    restSeconds: number;
    isPr?: boolean;
  }[];
  totalVolumeKg: number;
  notes: string;
  performedAt: string;
}

export interface BodyMeasurement {
  id: string;
  date: string;
  weightKg: number;
  bodyFatPct?: number;
  waistCm?: number;
  notes?: string;
}

export interface NutritionEntry {
  id: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'hydration';
  foodName: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  waterMl: number;
}

export interface SleepRecoveryLog {
  id: string;
  date: string;
  hoursSlept: number;
  qualityScore: number; // 1-10
  isRestDay: boolean;
  notes: string;
}

export interface LiftProgressEntry {
  id: string;
  liftId?: string;
  exerciseName: string;
  weightKg: number;
  sets: number;
  reps: number;
  deltaKg: number;
  isPr: boolean;
  note?: string;
  recordedAt: string;
}

export interface LapSplit {
  index: number;
  splitMs: number;
  totalMs: number;
}

export interface LapTimerSession {
  id: string;
  label: string;
  totalMs: number;
  laps: LapSplit[];
  performedAt: string;
}

export interface HydrationConfig {
  dailyTargetMl: number;
  reminderEnabled: boolean;
  reminderIntervalMinutes: number;
  targetBodyWeightKg?: number;
  lastRemindedAt?: string;
  snoozedUntil?: string;
}

export type AchievementPointCategory =
  | 'lift'
  | 'lap_timer'
  | 'body_weight'
  | 'hydration'
  | 'workout'
  | 'habit'
  | 'sleep'
  | 'trophy';

export interface AchievementPointEntry {
  id: string;
  category: AchievementPointCategory;
  title: string;
  points: number;
  detail?: string;
  sourceKey?: string;
  createdAt: string;
}

export interface GoalRecord {
  id: string;
  title: string;
  description: string;
  domain: 'Personal' | 'Business' | 'Academic' | 'Finance' | 'Wellness';
  targetDate?: string;
  progressPct: number;
  successCriteria: string;
  milestones: { id: string; title: string; completed: boolean }[];
  status: 'active' | 'achieved' | 'paused';
  createdAt: string;
}

export interface SkillRecord {
  id: string;
  name: string;
  category: string;
  status: 'developing' | 'acquired';
  proficiencyPct: number;
  certification?: string;
  notes?: string;
}

export interface PeriodicReviewRecord {
  id: string;
  periodType: 'weekly' | 'monthly' | 'quarterly' | 'annual';
  periodLabel: string;
  summary: string;
  wins: string[];
  gapsIdentified: string[];
  nextPriorities: string[];
  createdAt: string;
}

export interface IntegrationStatusRecord {
  key: string;
  name: string;
  description: string;
  category: 'workspace' | 'ai' | 'messaging' | 'automation' | 'developer';
  status: 'connected' | 'awaiting_credentials' | 'error' | 'disconnected';
  requiredEnvVars: string[];
  lastCheckedAt?: string;
  healthMessage: string;
  setupInstructions: string;
}

export interface AutomationWorkflow {
  id: string;
  name: string;
  triggerEvent:
    | 'lead.created'
    | 'task.completed'
    | 'briefing.generated'
    | 'opportunity.shortlisted'
    | 'client.followup_due'
    | 'capture.approved';
  conditionField?: string;
  conditionEquals?: string;
  actionType: 'create_task' | 'create_notification' | 'trigger_n8n' | 'log_memory';
  actionConfig: Record<string, string>;
  n8nWebhookUrl?: string;
  enabled: boolean;
  lastRunAt?: string;
  runCount: number;
}

export interface AutomationExecutionRecord {
  id: string;
  workflowId: string;
  workflowName: string;
  triggerEvent: string;
  idempotencyKey: string;
  status: 'succeeded' | 'failed' | 'skipped_duplicate';
  detail: string;
  executedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: 'user' | 'ai' | 'agent' | 'automation' | 'system';
  action: string;
  resourceType: string;
  resourceId?: string;
  permissionLevel?: AIPermissionLevel;
  status: 'success' | 'denied' | 'failed' | 'pending_approval';
  detail: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  route?: V2ModuleRoute;
  read: boolean;
  dismissed?: boolean;
  createdAt: string;
}

export interface SyncOperationRecord {
  operationId: string;
  entityType: string;
  entityId: string;
  action: 'create' | 'update' | 'delete';
  timestamp: string;
  attempts: number;
  status: 'pending' | 'synced' | 'conflict' | 'failed';
  errorMessage?: string;
}

export interface SyncConflictRecord {
  id: string;
  entityType: string;
  entityId: string;
  localUpdatedAt: string;
  remoteUpdatedAt: string;
  localSummary: string;
  remoteSummary: string;
  resolved?: 'local' | 'remote';
}

export interface DismissedRecommendation {
  id: string;
  status: 'dismissed' | 'deferred' | 'converted';
  untilIso?: string;
}

export interface HeimdalV2Data {
  preferences: UserPreferences;
  taskPriorityMeta: Record<string, TaskPriorityMeta>;
  focusSessions: FocusSessionRecord[];
  dailyBriefings: DailyBriefing[];
  dismissedRecommendations: Record<string, DismissedRecommendation>;
  conversations: AIConversation[];
  activeConversationId: string;
  memories: AIMemoryItem[];
  usageRecords: AIUsageRecord[];
  captureItems: CaptureItem[];
  notes: NoteRecord[];
  knowledgeNodes: KnowledgeNode[];
  knowledgeEdges: KnowledgeEdge[];
  calendarEvents: CalendarEventItem[];
  scheduleProposals: AIScheduleProposal[];
  ventureProfiles: Record<string, VentureExtendedProfile>;
  crmContacts: CRMContact[];
  crmStages: string[];
  crmActivities: CRMActivity[];
  crmCommunications: CRMCommunication[];
  financialAccounts: FinancialAccount[];
  transactions: FinanceTransaction[];
  budgets: FinanceBudget[];
  financialGoals: FinanceGoal[];
  recurringTransactions: RecurringTransaction[];
  opportunities: OpportunityRecord[];
  onlineCourses: OnlineCourseRecord[];
  learningResources: LearningResourceRecord[];
  flashcards: FlashcardItem[];
  quizzes: QuizRecord[];
  exercises: ExerciseDefinition[];
  workoutPrograms: WorkoutProgram[];
  workouts: WorkoutSessionRecord[];
  bodyMeasurements: BodyMeasurement[];
  nutritionEntries: NutritionEntry[];
  sleepLogs: SleepRecoveryLog[];
  liftProgressHistory: LiftProgressEntry[];
  lapTimerSessions: LapTimerSession[];
  hydrationConfig: HydrationConfig;
  achievementPointsLog: AchievementPointEntry[];
  goals: GoalRecord[];
  skills: SkillRecord[];
  periodicReviews: PeriodicReviewRecord[];
  automationWorkflows: AutomationWorkflow[];
  automationExecutions: AutomationExecutionRecord[];
  auditLogs: AuditLogEntry[];
  notifications: AppNotification[];
  recentSearches: string[];
  syncQueue: SyncOperationRecord[];
  syncConflicts: SyncConflictRecord[];
  customModules: CustomSystemModule[];
  customTools: CustomAgentTool[];
  customWidgets: CustomDashboardWidget[];
}
