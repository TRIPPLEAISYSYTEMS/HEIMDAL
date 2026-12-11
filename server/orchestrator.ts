import { z } from 'zod';
import type { AgentId, AIPermissionLevel } from '../src/types/heimdalV2.ts';

export type ToolRiskLevel = 'read' | 'reversible' | 'consequential';

export interface SpecializedAgentSpec {
  id: AgentId;
  name: string;
  role: string;
  instructions: string;
  allowedTools: string[];
  keywords: RegExp;
}

export const SPECIALIZED_AGENTS: Record<AgentId, SpecializedAgentSpec> = {
  executive: {
    id: 'executive',
    name: 'Executive Orchestrator',
    role: 'Primary general assistant, triage, scheduling, priority management, and multi-agent routing.',
    instructions:
      'Coordinate priorities, deadlines, focus locks, briefings, and cross-domain tasks. Route specialized deep analysis to Finance, CRM, Academic, Business Intelligence, Research, or Wellness perspectives when appropriate.',
    allowedTools: ['*'],
    keywords: /\b(briefing|priority|priorities|schedule|calendar|focus|task|tasks|remind)\b/i,
  },
  'business-intelligence': {
    id: 'business-intelligence',
    name: 'Business Intelligence Agent',
    role: 'Venture strategy, KPIs, weighted idea evaluation, revenue/profit analysis, and opportunity conversion.',
    instructions:
      'Analyze multi-venture metrics strictly attributing figures per venture. Evaluate opportunities across the 9 scoring factors while clearly distinguishing user assumptions from verified market facts.',
    allowedTools: [
      'create_venture',
      'manage_venture_task',
      'log_shipped_release',
      'create_project',
      'update_project',
      'search_projects',
      'create_opportunity',
      'generate_report',
      'search_knowledge',
      'navigate_to_domain',
    ],
    keywords: /\b(venture|ventures|startup|opportunity|opportunities|idea|ideas|kpi|kpis|revenue|profit|strategy)\b/i,
  },
  research: {
    id: 'research',
    name: 'Research & Synthesis Agent',
    role: 'Structured synthesis of notes, documents, URLs, and cross-module knowledge graph connections.',
    instructions:
      'Search notes and captured documents carefully. Always cite exact note/document titles as sources and never invent facts beyond provided documents.',
    allowedTools: [
      'create_note',
      'search_knowledge',
      'retrieve_document',
      'generate_report',
      'create_opportunity',
      'navigate_to_domain',
    ],
    keywords: /\b(research|synthesize|note|notes|document|documents|knowledge|graph|source|summary)\b/i,
  },
  academic: {
    id: 'academic',
    name: 'Academic & Study Agent',
    role: 'Coursework management, CAT/exam readiness, study blocks, flashcards, and adaptive study scheduling.',
    instructions:
      'Help the user master academic units, generate clear study guides, flashcards, and practice quizzes from uploaded material, and schedule spaced study blocks.',
    allowedTools: [
      'manage_school_work',
      'generate_study_material',
      'create_note',
      'schedule_event',
      'create_task',
      'navigate_to_domain',
    ],
    keywords: /\b(study|exam|exams|cat|cats|course|courses|unit|units|assignment|assignments|flashcard|flashcards|quiz|quizzes|semester|grade)\b/i,
  },
  finance: {
    id: 'finance',
    name: 'Financial Intelligence Agent',
    role: 'Strictly read-only/advisory personal finance analysis in KES & multi-currency, budgets, and cash-flow trends.',
    instructions:
      'Provide grounded analysis of transactions, budgets, savings goals, and burn rate using KES as primary reference currency. STRICT GUARDRAIL: You are advisory only and must NEVER claim to execute bank, M-Pesa, or financial transfers.',
    allowedTools: [
      'retrieve_financial_summary',
      'generate_report',
      'search_knowledge',
      'navigate_to_domain',
    ],
    keywords: /\b(finance|budget|budgets|expense|expenses|income|kes|mpesa|m-pesa|spending|cash|saving|savings)\b/i,
  },
  wellness: {
    id: 'wellness',
    name: 'Wellness & Fitness Agent',
    role: 'Training programs, lifts in kg, habits, nutrition, hydration, and sleep/recovery patterns.',
    instructions:
      'Track workouts in kilograms (kg), sets, and reps, support habit streaks, and surface sleep/recovery observations factually without medical diagnosis.',
    allowedTools: [
      'manage_wellness',
      'retrieve_workout_history',
      'schedule_event',
      'create_reminder',
      'navigate_to_domain',
    ],
    keywords: /\b(workout|workouts|gym|lift|lifts|kg|habit|habits|sleep|nutrition|calorie|calories|water|streak|fitness)\b/i,
  },
  'crm-client': {
    id: 'crm-client',
    name: 'CRM & Client Ops Agent',
    role: '11-stage client pipeline progression, outreach drafting, follow-up reminders, and scope-creep protection.',
    instructions:
      'Manage client engagements, CRM pipeline leads, discovery call prep, and outreach drafts. Always flag neglected leads and require explicit confirmation before consequential outreach or client record mutations.',
    allowedTools: [
      'create_client_project',
      'update_client_project',
      'add_client_deliverable_or_task',
      'manage_scope_creep',
      'create_client',
      'update_client',
      'create_lead',
      'update_lead_stage',
      'create_reminder',
      'schedule_event',
      'navigate_to_domain',
    ],
    keywords: /\b(client|clients|crm|lead|leads|prospect|prospects|proposal|proposals|follow-?up|pipeline|outreach|scope)\b/i,
  },
};

export const TOOL_RISK_LEVELS: Record<string, ToolRiskLevel> = {
  search_projects: 'read',
  search_calendar: 'read',
  search_knowledge: 'read',
  retrieve_document: 'read',
  generate_report: 'read',
  retrieve_financial_summary: 'read',
  retrieve_workout_history: 'read',
  navigate_to_domain: 'read',

  create_task: 'reversible',
  update_task: 'reversible',
  complete_task: 'reversible',
  create_project: 'reversible',
  update_project: 'reversible',
  create_note: 'reversible',
  create_reminder: 'reversible',
  create_opportunity: 'reversible',
  generate_study_material: 'reversible',
  schedule_event: 'reversible',
  manage_focus_priority_task: 'reversible',
  manage_waitlist_idea: 'reversible',
  manage_school_work: 'reversible',
  manage_wellness: 'reversible',
  manage_venture_task: 'reversible',
  log_milestone_trophy: 'reversible',

  create_client_project: 'consequential',
  update_client_project: 'consequential',
  add_client_deliverable_or_task: 'reversible',
  manage_scope_creep: 'consequential',
  create_venture: 'consequential',
  log_shipped_release: 'reversible',
  create_client: 'consequential',
  update_client: 'consequential',
  create_lead: 'reversible',
  update_lead_stage: 'consequential',
  design_custom_module: 'reversible',
  add_custom_module_record: 'reversible',
  register_custom_tool: 'reversible',
};

export function getToolRiskLevel(toolName: string): ToolRiskLevel {
  return TOOL_RISK_LEVELS[toolName] ?? 'consequential';
}

export function evaluateToolPermission(
  toolName: string,
  level: AIPermissionLevel
): { allowed: boolean; requiresConfirmation: boolean; risk: ToolRiskLevel; reason: string } {
  const risk = getToolRiskLevel(toolName);
  if (risk === 'read') {
    return {
      allowed: true,
      requiresConfirmation: false,
      risk,
      reason: 'Read-only inspection permitted at Level 1+.',
    };
  }
  if (level === 1) {
    return {
      allowed: false,
      requiresConfirmation: true,
      risk,
      reason: `Level 1 (Observer) blocks modifying records via "${toolName}". Confirm manually or switch AI permission to Level 3+.`,
    };
  }
  if (level === 2) {
    return {
      allowed: false,
      requiresConfirmation: true,
      risk,
      reason: `Level 2 (Advisor) requires your approval before running "${toolName}".`,
    };
  }
  if (risk === 'consequential') {
    return {
      allowed: false,
      requiresConfirmation: true,
      risk,
      reason: `"${toolName}" is classified as a consequential action and always requires explicit approval.`,
    };
  }
  if (level === 3) {
    return {
      allowed: false,
      requiresConfirmation: true,
      risk,
      reason: `Level 3 (Assisted Execution) asks confirmation before executing "${toolName}".`,
    };
  }
  // Level 4 allows reversible low-risk mutations automatically
  return {
    allowed: true,
    requiresConfirmation: false,
    risk,
    reason: 'Auto-approved under Level 4 (Restricted Autonomy) bounded internal rules.',
  };
}

export function selectOrchestratedAgent(
  requestedAgent: AgentId,
  latestUserText: string
): { routedAgentId: AgentId; handoffReason?: string } {
  if (requestedAgent !== 'executive') {
    return { routedAgentId: requestedAgent };
  }
  const text = latestUserText.trim();
  if (!text) return { routedAgentId: 'executive' };

  const candidates: AgentId[] = [
    'finance',
    'crm-client',
    'academic',
    'wellness',
    'business-intelligence',
    'research',
  ];
  for (const id of candidates) {
    if (SPECIALIZED_AGENTS[id].keywords.test(text)) {
      return {
        routedAgentId: id,
        handoffReason: `Executive Orchestrator routed to ${SPECIALIZED_AGENTS[id].name}`,
      };
    }
  }
  return { routedAgentId: 'executive' };
}

export function validateExternalHttpUrl(rawUrl: string, allowLocal = false): {
  ok: boolean;
  url?: string;
  error?: string;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && !(allowLocal && parsed.protocol === 'http:')) {
      return { ok: false, error: 'Only HTTPS external URLs are permitted.' };
    }
    const host = parsed.hostname.toLowerCase();
    const isPrivateHost =
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

    if (isPrivateHost && !allowLocal) {
      return {
        ok: false,
        error: 'Private or loopback network hosts are blocked by SSRF policy unless ALLOW_LOCAL_AI=true.',
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Malformed URL.' };
  }
}

export const TOOL_ARG_SCHEMAS: Record<string, z.ZodTypeAny> = {
  create_task: z.object({
    title: z.string().min(1).max(200),
    tag: z.string().optional(),
    duration: z.string().optional(),
  }),
  update_task: z.object({
    title: z.string().min(1),
    urgency: z.number().min(1).max(5).optional(),
    importance: z.number().min(1).max(5).optional(),
    dueDateIso: z.string().optional(),
  }),
  complete_task: z.object({
    title: z.string().min(1),
  }),
  create_note: z.object({
    title: z.string().min(1).max(200),
    contentMarkdown: z.string().min(1),
    tags: z.array(z.string()).optional(),
  }),
  schedule_event: z.object({
    title: z.string().min(1).max(200),
    startIso: z.string().min(8),
    endIso: z.string().optional(),
    module: z.string().optional(),
  }),
  create_client: z.object({
    name: z.string().min(1).max(160),
    company: z.string().optional(),
    email: z.string().optional(),
    stage: z.string().optional(),
    estimatedValueKes: z.number().nonnegative().optional(),
  }),
  update_lead_stage: z.object({
    nameOrCompany: z.string().min(1),
    stage: z.string().min(1),
  }),
  create_opportunity: z.object({
    title: z.string().min(1).max(200),
    problemStatement: z.string().optional(),
    targetMarket: z.string().optional(),
    estimatedCapitalKes: z.number().nonnegative().optional(),
  }),
  create_reminder: z.object({
    title: z.string().min(1).max(200),
    detail: z.string().optional(),
    triggerAtIso: z.string().optional(),
  }),
  design_custom_module: z.object({
    name: z.string().min(1).max(120),
    slug: z.string().min(1).max(100).optional(),
    description: z.string().max(1000).optional(),
    layout: z.enum(['table', 'kanban', 'metrics', 'form', 'json']).optional(),
    fields: z
      .array(
        z.object({
          key: z.string().min(1).max(60),
          label: z.string().min(1).max(120),
          type: z.enum(['text', 'number', 'currency', 'date', 'boolean', 'select', 'json']),
          options: z.array(z.string()).optional(),
          required: z.boolean().optional(),
        })
      )
      .min(1)
      .max(60),
    records: z.array(z.record(z.string(), z.unknown())).optional(),
    pinToCommandCenter: z.boolean().optional(),
  }),
  add_custom_module_record: z.object({
    moduleSlug: z.string().min(1).max(120),
    record: z.record(z.string(), z.unknown()),
  }),
  register_custom_tool: z.object({
    name: z.string().min(2).max(80),
    description: z.string().min(2).max(400),
    actionType: z.enum([
      'create_note',
      'create_task',
      'log_memory',
      'custom_record',
      'webhook_dispatch',
    ]),
    targetModuleSlug: z.string().optional(),
    parametersSchema: z.record(z.string(), z.unknown()).optional(),
  }),
};

export function validateToolArgs(toolName: string, args: Record<string, unknown>): {
  ok: boolean;
  error?: string;
} {
  const schema = TOOL_ARG_SCHEMAS[toolName];
  if (!schema) return { ok: true };
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => `${i.path.join('.') || 'arg'}: ${i.message}`).join('; '),
    };
  }
  return { ok: true };
}
