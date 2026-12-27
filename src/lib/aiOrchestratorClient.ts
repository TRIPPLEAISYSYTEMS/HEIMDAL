import type { WorkspaceContextValue } from '../context/WorkspaceContext';
import type { useHeimdalV2 } from '../context/HeimdalV2Context';
import { executeAgentToolCalls, buildWorkspaceSnapshot } from './agentExecutor';
import type { ExecutedAgentAction, ToolCallPayload } from './agentExecutor';
import {
  AIPermissionLevel,
  AgentId,
  DEFAULT_CRM_STAGES,
  PendingToolApproval,
  V2ModuleRoute,
} from '../types/neuralTrack';
import { type AgentProviderId, type AgentSettings } from './agentProviders';
import { authorizedAgentFetch } from './ai/aiApiClient';
import type { RouteSelectionExplanation, RoutingMode, TaskProfile } from './ai/aiTypes';

type V2Ctx = ReturnType<typeof useHeimdalV2>;

const TOOL_RISK_MAP: Record<string, 'read' | 'reversible' | 'consequential'> = {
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

export function evaluateClientToolPermission(
  toolName: string,
  level: AIPermissionLevel
): { allowed: boolean; riskLevel: 'read' | 'reversible' | 'consequential'; reason: string } {
  const risk = TOOL_RISK_MAP[toolName] ?? 'consequential';
  if (risk === 'read') {
    return { allowed: true, riskLevel: risk, reason: 'Read-only access allowed.' };
  }
  if (level === 1) {
    return {
      allowed: false,
      riskLevel: risk,
      reason: 'Level 1 (Observer) blocks record modifications until explicitly approved.',
    };
  }
  if (level === 2) {
    return {
      allowed: false,
      riskLevel: risk,
      reason: 'Level 2 (Advisor) requires manual confirmation before executing actions.',
    };
  }
  if (risk === 'consequential') {
    return {
      allowed: false,
      riskLevel: risk,
      reason: 'Consequential action always requires explicit user approval.',
    };
  }
  if (level === 3) {
    return {
      allowed: false,
      riskLevel: risk,
      reason: 'Level 3 (Assisted Execution) asks confirmation before modifying records.',
    };
  }
  return {
    allowed: true,
    riskLevel: risk,
    reason: 'Level 4 (Restricted Autonomy) auto-executed bounded reversible tool.',
  };
}

export function buildUnifiedContextSnapshot(
  workspace: WorkspaceContextValue,
  v2: V2Ctx,
  excludedIds: string[] = []
) {
  const v1 = buildWorkspaceSnapshot(workspace.getLatestState());
  const d = v2.data;
  const activeMemories = d.memories
    .filter((m) => !excludedIds.includes(m.id))
    .filter((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > Date.now())
    .slice(0, 20);

  const txIncomeKes = d.transactions
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + t.amountKes, 0);
  const txExpenseKes = d.transactions
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + t.amountKes, 0);

  return {
    ...v1,
    preferences: {
      timezone: d.preferences.timezone,
      primaryCurrency: d.preferences.primaryCurrency,
      aiPermissionLevel: d.preferences.aiPermissionLevel,
      workingHours: `${d.preferences.workingHoursStart}-${d.preferences.workingHoursEnd}`,
    },
    aiMemories: activeMemories.map((m) => ({
      id: m.id,
      category: m.category,
      title: m.title,
      content: m.content,
    })),
    crmContacts: d.crmContacts
      .filter((c) => !excludedIds.includes(c.id))
      .slice(0, 25)
      .map((c) => ({
        id: c.id,
        name: c.name,
        organization: c.organization,
        stage: c.stage,
        opportunityValue: c.opportunityValue,
        currency: c.currency,
        nextFollowUpDate: c.nextFollowUpDate ?? '',
      })),
    financeSummaryKes: {
      accountsCount: d.financialAccounts.length,
      totalBalanceKes: d.financialAccounts.reduce((s, a) => s + a.balance, 0),
      incomeKes: txIncomeKes,
      expensesKes: txExpenseKes,
      netKes: txIncomeKes - txExpenseKes,
      budgetsCount: d.budgets.length,
    },
    notesCount: d.notes.length,
    recentNotes: d.notes
      .filter((n) => !excludedIds.includes(n.id))
      .slice(0, 12)
      .map((n) => ({ id: n.id, title: n.title, tags: n.tags })),
    opportunities: d.opportunities.slice(0, 15).map((o) => ({
      id: o.id,
      name: o.name,
      lifecycleStage: o.lifecycleStage,
      capitalKes: o.estimatedCapitalKes,
    })),
    calendarEvents: d.calendarEvents.slice(0, 20),
    customModules: d.customModules.slice(0, 25).map((m) => ({
      id: m.id,
      name: m.name,
      slug: m.slug,
      layout: m.layout,
      recordsCount: m.records.length,
    })),
    customTools: d.customTools.slice(0, 25).map((t) => ({
      id: t.id,
      name: t.name,
      actionType: t.actionType,
      targetModuleSlug: t.targetModuleSlug,
    })),
  };
}

export async function executeUnifiedToolCall(
  call: ToolCallPayload,
  workspace: WorkspaceContextValue,
  v2: V2Ctx,
  uploadedFiles: File[] = []
): Promise<ExecutedAgentAction> {
  const args = call.args ?? {};
  const d = v2.data;
  const st = workspace.getLatestState();

  switch (call.name) {
    case 'create_task': {
      const title = String(args.title || 'New Task').trim();
      const id = workspace.addPriorityTask(
        title,
        (String(args.tag || 'Deep Focus') as 'Deep Focus' | 'Admin' | 'Physical' | 'Academic' | 'Venture'),
        String(args.duration || '30m')
      );
      if (args.urgency || args.importance || args.dueDateIso) {
        v2.setTaskPriorityMeta(id, {
          urgency: args.urgency ? Number(args.urgency) : 3,
          importance: args.importance ? Number(args.importance) : 4,
          dueDateIso: args.dueDateIso ? String(args.dueDateIso) : undefined,
        });
      }
      return { id: call.id, name: call.name, ok: true, summary: `Created task "${title}"`, result: { id, title } };
    }
    case 'update_task': {
      const q = String(args.title || '').toLowerCase();
      const t = st.priorityTasks.find((x) => x.title.toLowerCase().includes(q));
      if (!t) return { id: call.id, name: call.name, ok: false, summary: `Task "${args.title}" not found`, result: { error: 'Not found' } };
      v2.setTaskPriorityMeta(t.id, {
        ...(args.urgency ? { urgency: Number(args.urgency) } : {}),
        ...(args.importance ? { importance: Number(args.importance) } : {}),
        ...(args.dueDateIso ? { dueDateIso: String(args.dueDateIso) } : {}),
      });
      return { id: call.id, name: call.name, ok: true, summary: `Updated priority metadata on "${t.title}"`, result: { id: t.id } };
    }
    case 'complete_task': {
      const q = String(args.title || '').toLowerCase();
      const t = st.priorityTasks.find((x) => x.title.toLowerCase().includes(q));
      if (!t) return { id: call.id, name: call.name, ok: false, summary: `Task "${args.title}" not found`, result: { error: 'Not found' } };
      if (!t.completed) workspace.togglePriorityTask(t.id);
      return { id: call.id, name: call.name, ok: true, summary: `Completed task "${t.title}"`, result: { id: t.id } };
    }
    case 'create_project': {
      const kind = String(args.kind || 'venture').toLowerCase();
      if (kind === 'client') {
        const id = workspace.addClientProject({
          client: String(args.client || 'Client').trim(),
          title: String(args.title || 'Project').trim(),
          description: args.description ? String(args.description) : undefined,
          deadline: args.deadline ? String(args.deadline) : undefined,
          effortHours: 10,
          effort: 'Medium Effort',
          stage: 'Discovery',
          progress: 0,
          statusLabel: 'Active',
          deliverables: [],
          tasks: [],
          attachments: [],
        });
        return { id: call.id, name: call.name, ok: true, summary: `Created client project "${args.title}"`, result: { id } };
      }
      const id = workspace.addVenture({
        name: String(args.title || 'Venture').trim(),
        shortDescription: String(args.description || '').trim(),
        vision: '',
        estimatedTimeline: String(args.deadline || '').trim(),
        successCriteria: '',
        startedAt: new Date().toISOString().slice(0, 10),
        effort: 'Medium Effort',
        tasks: [],
        tone: 'primary',
        attachments: [],
      });
      return { id: call.id, name: call.name, ok: true, summary: `Created venture "${args.title}"`, result: { id } };
    }
    case 'update_project': {
      const q = String(args.title || '').toLowerCase();
      const cp = st.clientProjects.find((c) => c.title.toLowerCase().includes(q));
      if (!cp) return { id: call.id, name: call.name, ok: false, summary: `Project "${args.title}" not found`, result: { error: 'Not found' } };
      workspace.updateClientProject(cp.id, {
        ...(args.progress !== undefined ? { progress: Number(args.progress) } : {}),
        ...(args.stage ? { stage: String(args.stage) as 'Discovery' | 'In Progress' | 'Review' | 'Delivered' } : {}),
      });
      return { id: call.id, name: call.name, ok: true, summary: `Updated project "${cp.title}"`, result: { id: cp.id } };
    }
    case 'search_projects': {
      const q = String(args.query || '').toLowerCase();
      const ventures = st.ventures.filter((v) => v.name.toLowerCase().includes(q)).map((v) => v.name);
      const clients = st.clientProjects.filter((c) => c.title.toLowerCase().includes(q) || c.client.toLowerCase().includes(q)).map((c) => `${c.client}: ${c.title}`);
      return { id: call.id, name: call.name, ok: true, summary: `Found ${ventures.length + clients.length} matching projects`, result: { ventures, clients } };
    }
    case 'create_client':
    case 'create_lead': {
      const stage = String(args.stage || 'New prospect');
      const validStage = (DEFAULT_CRM_STAGES as readonly string[]).includes(stage) ? stage : 'New prospect';
      const contact = v2.addCRMContact({
        name: String(args.name || 'Prospect').trim(),
        organization: String(args.organization || args.company || '').trim(),
        jobTitle: String(args.jobTitle || '').trim(),
        email: String(args.email || '').trim(),
        phone: String(args.phone || '').trim(),
        website: '',
        location: '',
        industry: '',
        leadSource: String(args.source || 'AI Agent').trim(),
        notes: String(args.notes || '').trim(),
        tags: ['ai-created'],
        relationshipOwner: 'Heimdal User',
        stage: validStage,
        opportunityValue: Number(args.opportunityValue ?? args.estimatedValueKes) || 0,
        currency: 'KES',
      });
      return { id: call.id, name: call.name, ok: true, summary: `Added CRM contact "${contact.name}" (${contact.stage})`, result: { id: contact.id } };
    }
    case 'update_client':
    case 'update_lead_stage': {
      const q = String(args.nameOrCompany || '').toLowerCase();
      const c = d.crmContacts.find(
        (x) => x.name.toLowerCase().includes(q) || x.organization.toLowerCase().includes(q)
      );
      if (!c) return { id: call.id, name: call.name, ok: false, summary: `CRM contact "${args.nameOrCompany}" not found`, result: { error: 'Not found' } };
      v2.updateCRMContact(c.id, {
        ...(args.stage ? { stage: String(args.stage) } : {}),
        ...(args.notes ? { notes: String(args.notes) } : {}),
        ...(args.opportunityValue !== undefined || args.estimatedValueKes !== undefined
          ? { opportunityValue: Number(args.opportunityValue ?? args.estimatedValueKes) }
          : {}),
        ...(args.nextFollowUpDate || args.nextFollowUpAt
          ? { nextFollowUpDate: String(args.nextFollowUpDate ?? args.nextFollowUpAt) }
          : {}),
      });
      return { id: call.id, name: call.name, ok: true, summary: `Updated CRM contact "${c.name}"`, result: { id: c.id } };
    }
    case 'schedule_event': {
      const startIso = String(args.startIso || new Date(Date.now() + 3600_000).toISOString());
      const endIso = args.endIso
        ? String(args.endIso)
        : new Date(new Date(startIso).getTime() + 60 * 60 * 1000).toISOString();
      const { event, conflicts } = v2.addCalendarEvent({
        title: String(args.title || 'Scheduled Block').trim(),
        description: args.notes ? String(args.notes) : '',
        startIso,
        endIso,
        category: String(args.module || 'productivity'),
        recurrence: 'none',
        reminderMinutes: 15,
        source: 'ai_proposed',
      });
      return {
        id: call.id,
        name: call.name,
        ok: true,
        summary: `Scheduled "${event.title}"${conflicts.length > 0 ? ` (${conflicts.length} conflict detected)` : ''}`,
        result: { event, conflictsCount: conflicts.length },
      };
    }
    case 'search_calendar': {
      const q = String(args.query || '').toLowerCase();
      const matches = d.calendarEvents.filter((e) => !q || e.title.toLowerCase().includes(q));
      return { id: call.id, name: call.name, ok: true, summary: `Found ${matches.length} calendar events`, result: matches.slice(0, 15) };
    }
    case 'create_note': {
      const note = v2.addNote({
        title: String(args.title || 'Untitled Note').trim(),
        content: String(args.content || args.contentMarkdown || '').trim(),
        category: 'Reference',
        tags: Array.isArray(args.tags) ? args.tags.map(String) : ['ai'],
        pinned: false,
      });
      return { id: call.id, name: call.name, ok: true, summary: `Created note "${note.title}"`, result: { id: note.id } };
    }
    case 'search_knowledge': {
      const q = String(args.query || '').toLowerCase();
      const notes = d.notes.filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
      const captures = d.captureItems.filter((c) => c.title.toLowerCase().includes(q) || c.rawContent.toLowerCase().includes(q));
      return {
        id: call.id,
        name: call.name,
        ok: true,
        summary: `Found ${notes.length} notes and ${captures.length} captures`,
        result: { notes: notes.slice(0, 8), captures: captures.slice(0, 8) },
      };
    }
    case 'retrieve_document': {
      const q = String(args.title || '').toLowerCase();
      const note = d.notes.find((n) => n.title.toLowerCase().includes(q));
      const lr = d.learningResources.find((r) => r.title.toLowerCase().includes(q));
      return {
        id: call.id,
        name: call.name,
        ok: Boolean(note || lr),
        summary: note ? `Retrieved note "${note.title}"` : lr ? `Retrieved resource "${lr.title}"` : 'Document not found',
        result: note ?? lr ?? { error: 'Not found' },
      };
    }
    case 'generate_report': {
      const report = buildUnifiedContextSnapshot(workspace, v2);
      return { id: call.id, name: call.name, ok: true, summary: 'Compiled live workspace metrics digest', result: report };
    }
    case 'create_reminder': {
      v2.pushNotification({
        title: String(args.title || 'Reminder').trim(),
        message: String(args.detail || 'Created via AI Assistant').trim(),
        category: 'reminder',
        severity: 'warning',
      });
      return { id: call.id, name: call.name, ok: true, summary: `Created reminder "${args.title}"`, result: { ok: true } };
    }
    case 'retrieve_financial_summary': {
      const income = d.transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amountKes, 0);
      const expense = d.transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountKes, 0);
      return {
        id: call.id,
        name: call.name,
        ok: true,
        summary: `Read financial summary (KES ${income - expense} net cashflow)`,
        result: { accounts: d.financialAccounts, incomeKes: income, expenseKes: expense, budgets: d.budgets },
      };
    }
    case 'create_opportunity': {
      const opp = v2.addOpportunity({
        name: String(args.name || args.title || 'New Opportunity').trim(),
        description: String(args.problemStatement || args.description || '').trim(),
        problem: String(args.problemStatement || '').trim(),
        solution: '',
        targetMarket: String(args.targetMarket || '').trim(),
        revenueModel: String(args.revenueModel || '').trim(),
        estimatedCapitalKes: Number(args.estimatedCapitalKes) || 0,
        requiredResources: '',
        skillsRequired: '',
        competition: '',
        risks: '',
        lifecycleStage: 'Captured',
        scores: {
          marketDemand: 5,
          revenuePotential: 5,
          startupCost: 5,
          competition: 5,
          technicalFeasibility: 5,
          operationalComplexity: 5,
          timeToLaunch: 5,
          strategicRelevance: 5,
          risk: 5,
        },
        researchNotes: [],
        nextActions: ['Validate customer demand'],
      });
      return { id: call.id, name: call.name, ok: true, summary: `Created opportunity "${opp.name}"`, result: { id: opp.id } };
    }
    case 'generate_study_material': {
      const topic = String(args.topic || 'Study Topic').trim();
      const unitCode = String(args.unitCode || 'GEN').trim();
      const unit = st.academicUnits.find((u) => u.code.toLowerCase() === unitCode.toLowerCase()) ?? st.academicUnits[0];
      const items = Array.isArray(args.items) ? args.items : [];
      const cards = (items.length > 0
        ? items
        : [{ front: `Core principle of ${topic}`, back: 'Review unit summary and formula sheet.' }]
      ).map((it: { front?: unknown; back?: unknown }) => ({
        unitId: unit?.id ?? unitCode,
        topic,
        front: String(it.front || topic),
        back: String(it.back || ''),
      }));
      v2.addFlashcards(cards);
      return { id: call.id, name: call.name, ok: true, summary: `Generated ${cards.length} flashcards for ${topic}`, result: { count: cards.length } };
    }
    case 'retrieve_workout_history': {
      return {
        id: call.id,
        name: call.name,
        ok: true,
        summary: `Retrieved ${d.workouts.length} workouts and ${st.lifts.length} lifts`,
        result: { liftsKg: st.lifts, recentWorkouts: d.workouts.slice(0, 10), sleepLogs: d.sleepLogs.slice(0, 7) },
      };
    }
    case 'navigate_to_domain': {
      const target = String(args.route || 'command-center') as V2ModuleRoute;
      workspace.setActiveRoute(target);
      return { id: call.id, name: call.name, ok: true, summary: `Navigated to ${target}`, result: { route: target } };
    }
    case 'design_custom_module': {
      const name = String(args.name || 'Custom Module').trim();
      const rawSlug = String(args.slug || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const validLayouts = new Set(['table', 'kanban', 'metrics', 'form', 'json']);
      const layout = validLayouts.has(String(args.layout))
        ? (String(args.layout) as 'table' | 'kanban' | 'metrics' | 'form' | 'json')
        : 'table';
      const validFieldTypes = new Set([
        'text',
        'number',
        'currency',
        'date',
        'boolean',
        'select',
        'json',
      ]);
      const rawFields = Array.isArray(args.fields) ? args.fields : [];
      const fields = rawFields
        .map((f, idx) => {
          const rec = f && typeof f === 'object' ? (f as Record<string, unknown>) : {};
          const rawKey = String(rec.key || `field_${idx + 1}`)
            .trim()
            .replace(/[^a-zA-Z0-9_]+/g, '_');
          const rawType = String(rec.type || 'text');
          const type = (validFieldTypes.has(rawType) ? rawType : 'text') as
            | 'text'
            | 'number'
            | 'currency'
            | 'date'
            | 'boolean'
            | 'select'
            | 'json';
          return {
            id: `fld_${idx}_${Date.now()}`,
            key: rawKey || `field_${idx + 1}`,
            label: String(rec.label || rawKey || `Field ${idx + 1}`).trim(),
            type,
            options: Array.isArray(rec.options) ? rec.options.map(String) : undefined,
            required: Boolean(rec.required),
          };
        })
        .slice(0, 60);

      const initialRecords = Array.isArray(args.records)
        ? args.records
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
            .map((r, idx) => ({
              id: typeof r.id === 'string' && r.id ? r.id : `crec_${idx}_${Date.now()}`,
              createdAt: new Date().toISOString(),
              ...r,
            }))
        : [];

      const created = v2.addCustomModule({
        name,
        slug: rawSlug || `module-${Date.now()}`,
        description: String(args.description || '').trim(),
        layout,
        pinnedToCommandCenter: Boolean(args.pinToCommandCenter),
        authoredBy: 'ai_agent',
        fields:
          fields.length > 0
            ? fields
            : [{ id: `fld_default_${Date.now()}`, key: 'title', label: 'Title', type: 'text', required: true }],
        records: initialRecords,
      });

      return {
        id: call.id,
        name: call.name,
        ok: true,
        summary: `Designed & created custom module "${created.name}" (${created.fields.length} fields, ${created.records.length} records)`,
        result: { id: created.id, slug: created.slug, name: created.name, layout: created.layout },
      };
    }
    case 'add_custom_module_record': {
      const q = String(args.moduleSlug || '').trim().toLowerCase();
      const target = d.customModules.find(
        (m) =>
          m.slug.toLowerCase() === q ||
          m.name.toLowerCase() === q ||
          m.name.toLowerCase().includes(q)
      );
      if (!target) {
        return {
          id: call.id,
          name: call.name,
          ok: false,
          summary: `Custom module "${args.moduleSlug}" not found`,
          result: { error: 'Not found' },
        };
      }
      const record =
        args.record && typeof args.record === 'object'
          ? (args.record as Record<string, unknown>)
          : {};
      v2.addCustomModuleRecord(target.id, record);
      return {
        id: call.id,
        name: call.name,
        ok: true,
        summary: `Added record to custom module "${target.name}"`,
        result: { moduleId: target.id, moduleSlug: target.slug, record },
      };
    }
    case 'register_custom_tool': {
      const validActions = new Set([
        'create_note',
        'create_task',
        'log_memory',
        'custom_record',
        'webhook_dispatch',
      ]);
      const rawAction = String(args.actionType || 'create_note');
      const actionType = (validActions.has(rawAction) ? rawAction : 'create_note') as
        | 'create_note'
        | 'create_task'
        | 'log_memory'
        | 'custom_record'
        | 'webhook_dispatch';
      const parametersSchema =
        args.parametersSchema && typeof args.parametersSchema === 'object'
          ? (args.parametersSchema as Record<string, unknown>)
          : { type: 'object', properties: {} };
      const tool = v2.addCustomTool({
        name: String(args.name || 'custom_action'),
        description: String(args.description || 'User/agent-published tool'),
        parametersSchema,
        actionType,
        targetModuleSlug: args.targetModuleSlug ? String(args.targetModuleSlug) : undefined,
      });
      return {
        id: call.id,
        name: call.name,
        ok: true,
        summary: `Published custom tool "${tool.name}" (${tool.actionType})`,
        result: { id: tool.id, name: tool.name, actionType: tool.actionType },
      };
    }
    default: {
      const userTool = d.customTools.find(
        (t) => t.name.toLowerCase() === call.name.toLowerCase()
      );
      if (userTool) {
        if (userTool.actionType === 'create_note') {
          const note = v2.addNote({
            title: String(args.title || `${userTool.name} output`),
            content: String(args.content || JSON.stringify(args, null, 2)),
            category: 'Reference',
            tags: ['custom-tool', userTool.name],
            pinned: false,
          });
          return {
            id: call.id,
            name: call.name,
            ok: true,
            summary: `Executed custom tool "${userTool.name}" -> note "${note.title}"`,
            result: { noteId: note.id },
          };
        }
        if (userTool.actionType === 'create_task') {
          const title = String(args.title || `${userTool.name} task`);
          const id = workspace.addPriorityTask(title, 'Deep Focus', '30m');
          return {
            id: call.id,
            name: call.name,
            ok: true,
            summary: `Executed custom tool "${userTool.name}" -> task "${title}"`,
            result: { taskId: id },
          };
        }
        if (userTool.actionType === 'log_memory') {
          const mem = v2.addMemoryItem({
            category: 'frequent_workflows',
            title: String(args.title || userTool.name),
            content: String(args.content || JSON.stringify(args)),
            sourceRef: `custom_tool:${userTool.name}`,
            confidence: 0.9,
            relevance: 0.9,
          });
          return {
            id: call.id,
            name: call.name,
            ok: true,
            summary: `Executed custom tool "${userTool.name}" -> memory "${mem.title}"`,
            result: { memoryId: mem.id },
          };
        }
        if (userTool.actionType === 'custom_record' && userTool.targetModuleSlug) {
          const targetMod = d.customModules.find(
            (m) => m.slug.toLowerCase() === userTool.targetModuleSlug?.toLowerCase()
          );
          if (targetMod) {
            v2.addCustomModuleRecord(targetMod.id, args);
            return {
              id: call.id,
              name: call.name,
              ok: true,
              summary: `Executed custom tool "${userTool.name}" -> module "${targetMod.name}"`,
              result: { moduleId: targetMod.id },
            };
          }
        }
        return {
          id: call.id,
          name: call.name,
          ok: true,
          summary: `Triggered custom tool "${userTool.name}"`,
          result: { actionType: userTool.actionType, args },
        };
      }
      // Fallback to existing V1 tool executor
      const res = await executeAgentToolCalls([call], workspace, uploadedFiles);
      return res[0];
    }
  }
}

export async function processOrchestratedToolCalls(
  calls: ToolCallPayload[],
  workspace: WorkspaceContextValue,
  v2: V2Ctx,
  uploadedFiles: File[] = []
): Promise<{
  executed: ExecutedAgentAction[];
  pendingApprovals: PendingToolApproval[];
}> {
  const executed: ExecutedAgentAction[] = [];
  const pendingApprovals: PendingToolApproval[] = [];
  const level = v2.data.preferences.aiPermissionLevel;

  for (const call of calls) {
    const check = evaluateClientToolPermission(call.name, level);
    if (!check.allowed && check.riskLevel !== 'read') {
      pendingApprovals.push({
        id: call.id,
        toolName: call.name,
        args: call.args ?? {},
        reason: check.reason,
        riskLevel: check.riskLevel,
        status: 'pending',
      });
      v2.recordAuditLog({
        actor: 'agent',
        action: call.name,
        resourceType: 'ai_tool',
        permissionLevel: level,
        status: 'pending_approval',
        detail: JSON.stringify(call.args ?? {}).slice(0, 120),
      });
      continue;
    }

    const res = await executeUnifiedToolCall(call, workspace, v2, uploadedFiles);
    executed.push(res);
    v2.recordAuditLog({
      actor: 'agent',
      action: call.name,
      resourceType: 'ai_tool',
      permissionLevel: level,
      status: res.ok ? 'success' : 'failed',
      detail: res.summary.slice(0, 120),
    });
  }

  return { executed, pendingApprovals };
}

export interface StreamTurnResult {
  replyText: string;
  toolCalls: ToolCallPayload[];
  providerUsed: AgentProviderId;
  modelUsed: string;
  agentUsed: AgentId;
  handoffReason?: string;
  routing?: RouteSelectionExplanation;
  toolsDisabledReason?: string;
  streamed?: boolean;
  usage: { inputTokens: number; outputTokens: number; estimatedCostUsd: number; latencyMs: number };
}

export async function streamAgentTurn(
  params: {
    provider: AgentProviderId;
    model: string;
    routingMode?: RoutingMode;
    taskProfile?: TaskProfile;
    allowPaidFallback?: boolean;
    agentId: AgentId;
    agentConfig: AgentSettings;
    workspaceContext: unknown;
    messages: {
      id: string;
      role: 'user' | 'assistant' | 'tool';
      text: string;
      attachments?: { name: string; mimeType: string; textContent?: string; base64Data?: string }[];
      toolCalls?: ToolCallPayload[];
      toolResults?: { id: string; name: string; result: unknown }[];
    }[];
  },
  onDelta: (chunk: string) => void,
  onStep: (step: { agentId: AgentId; action: string; status: string }) => void,
  options?: {
    abortSignal?: AbortSignal;
    onRoute?: (routing: RouteSelectionExplanation) => void;
  }
): Promise<StreamTurnResult> {
  const res = await authorizedAgentFetch(
    '/api/agent/stream',
    {
      method: 'POST',
      body: JSON.stringify(params),
      signal: options?.abortSignal,
    },
    params.agentConfig.apiBaseUrl
  );

  if (!res.ok || !res.body) {
    const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errJson?.error || `Stream failed (HTTP ${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: StreamTurnResult | null = null;
  let streamError: string | null = null;

  const processFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventType = 'message';
    let dataLine = '';
    for (const line of lines) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) eventType = line.slice(6).trim();
      if (line.startsWith('data:')) dataLine += line.slice(5).trim();
    }
    if (!dataLine) return;
    try {
      const parsed = JSON.parse(dataLine);
      if (eventType === 'delta' && typeof parsed.text === 'string') {
        onDelta(parsed.text);
      } else if (eventType === 'step') {
        onStep(parsed);
      } else if (eventType === 'route') {
        options?.onRoute?.(parsed as RouteSelectionExplanation);
      } else if (eventType === 'result') {
        finalResult = parsed as StreamTurnResult;
      } else if (eventType === 'error' && typeof parsed.error === 'string') {
        streamError = parsed.error;
      }
    } catch {
      // Ignore malformed SSE chunk
    }
  };

  try {
    while (true) {
      if (options?.abortSignal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Stream cancelled by user.', 'AbortError');
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        processFrame(frame);
      }
    }
    if (buffer.trim()) {
      processFrame(buffer);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore already released lock
    }
  }

  if (streamError) {
    throw new Error(streamError);
  }
  if (!finalResult) {
    throw new Error('Agent stream closed before returning a result.');
  }
  return finalResult;
}
