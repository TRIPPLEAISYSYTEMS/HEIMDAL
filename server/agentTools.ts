import { Type } from '@google/genai';
import type { FunctionDeclaration, Schema } from '@google/genai';
import type { AgentSettings } from '../src/lib/agentProviders.ts';

export interface AgentToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export const AGENT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'create_client_project',
    description:
      'Create a new client project in the Clients Pipeline with full metadata, effort tier, deadline, deliverables, and tasks. Ideal when processing client meeting notes or onboarding a new client.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        client: { type: Type.STRING, description: 'Client organization or stakeholder name' },
        title: { type: Type.STRING, description: 'Project or engagement title' },
        description: {
          type: Type.STRING,
          description: 'Detailed project scope, goals, and notes from the meeting',
        },
        deadline: {
          type: Type.STRING,
          description: 'Deadline date (YYYY-MM-DD or short label like Dec 18)',
        },
        effortHours: {
          type: Type.NUMBER,
          description: 'Estimated sprint effort in hours (e.g. 12)',
        },
        effort: {
          type: Type.STRING,
          description: 'Effort tier: Low Effort, Medium Effort, or High Effort',
        },
        stage: {
          type: Type.STRING,
          description: 'Pipeline stage: Discovery, In Progress, Review, or Delivered',
        },
        statusLabel: {
          type: Type.STRING,
          description: 'Short status badge text (e.g. Kickoff Done, Scoping, Active Sprint)',
        },
        deliverables: {
          type: Type.ARRAY,
          description: 'List of concrete client deliverables extracted from the request or notes',
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              dueDate: { type: Type.STRING },
            },
            required: ['title'],
          },
        },
        tasks: {
          type: Type.ARRAY,
          description: 'Checklist action items for this client project',
          items: { type: Type.STRING },
        },
        links: {
          type: Type.ARRAY,
          description: 'Optional external URLs mentioned in meeting notes',
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              url: { type: Type.STRING },
            },
            required: ['url'],
          },
        },
        attachUploadedFiles: {
          type: Type.BOOLEAN,
          description: 'Set true to attach the currently uploaded files/meeting notes to this project',
        },
        promoteToFocus: {
          type: Type.BOOLEAN,
          description: 'Set true to also make this project the Primary Focus',
        },
      },
      required: ['client', 'title'],
    },
  },
  {
    name: 'update_client_project',
    description:
      'Update an existing client project by ID or title/client match (stage, progress percentage, deadline, description, effort tier, statusLabel, signedOff).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        projectId: { type: Type.STRING, description: 'Existing project ID if known' },
        matchTitleOrClient: {
          type: Type.STRING,
          description: 'Client name or project title substring if ID is not supplied',
        },
        stage: { type: Type.STRING, description: 'Discovery | In Progress | Review | Delivered' },
        progress: { type: Type.NUMBER, description: '0 to 100 percentage' },
        deadline: { type: Type.STRING },
        description: { type: Type.STRING },
        effort: { type: Type.STRING, description: 'Low Effort | Medium Effort | High Effort' },
        effortHours: { type: Type.NUMBER },
        statusLabel: { type: Type.STRING },
        signedOff: { type: Type.BOOLEAN },
      },
    },
  },
  {
    name: 'add_client_deliverable_or_task',
    description:
      'Add a deliverable or checklist task (or mark one completed) on an existing client project.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        projectId: { type: Type.STRING },
        matchTitleOrClient: { type: Type.STRING },
        kind: { type: Type.STRING, description: 'deliverable or task' },
        action: { type: Type.STRING, description: 'add or toggle' },
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        dueDate: { type: Type.STRING },
      },
      required: ['kind', 'action', 'title'],
    },
  },
  {
    name: 'manage_scope_creep',
    description:
      'Log a new out-of-scope client request or update status (pending, add-on-scoped, deferred) on an existing scope creep alert.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'add or resolve' },
        itemId: { type: Type.STRING },
        title: { type: Type.STRING },
        client: { type: Type.STRING },
        hours: { type: Type.NUMBER },
        status: { type: Type.STRING, description: 'pending | add-on-scoped | deferred' },
      },
      required: ['action', 'title'],
    },
  },
  {
    name: 'create_venture',
    description:
      'Create a new Venture / Business product with vision, timeline, effort tier, success criteria, and tasks.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        shortDescription: { type: Type.STRING },
        vision: { type: Type.STRING },
        estimatedTimeline: { type: Type.STRING },
        successCriteria: { type: Type.STRING },
        effort: { type: Type.STRING, description: 'Low Effort | Medium Effort | High Effort' },
        tasks: { type: Type.ARRAY, items: { type: Type.STRING } },
        attachUploadedFiles: { type: Type.BOOLEAN },
        promoteToFocus: { type: Type.BOOLEAN },
      },
      required: ['name'],
    },
  },
  {
    name: 'manage_venture_task',
    description: 'Add or cross off (toggle) a task inside an existing Venture.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        ventureId: { type: Type.STRING },
        ventureName: { type: Type.STRING },
        action: { type: Type.STRING, description: 'add or toggle' },
        taskTitle: { type: Type.STRING },
      },
      required: ['action', 'taskTitle'],
    },
  },
  {
    name: 'log_shipped_release',
    description: 'Record a shipped release for a venture.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        release: { type: Type.STRING, description: 'Release name or version (e.g. v1.2 Onboarding)' },
        venture: { type: Type.STRING },
        impact: { type: Type.STRING },
      },
      required: ['release', 'venture', 'impact'],
    },
  },
  {
    name: 'manage_school_work',
    description:
      'Create or update an Academic Unit, add/toggle an assignment, add/toggle a CAT/Report/Assignment deliverable, or add/complete a study block.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        operation: {
          type: Type.STRING,
          description:
            'create_unit | add_assignment | toggle_assignment | add_deliverable | toggle_deliverable | add_study_block | toggle_study_block',
        },
        unitCode: { type: Type.STRING },
        unitTitle: { type: Type.STRING },
        credits: { type: Type.NUMBER },
        gradePct: { type: Type.NUMBER },
        nextMilestone: { type: Type.STRING },
        dueLabel: { type: Type.STRING },
        deliverableType: { type: Type.STRING, description: 'cat | report | assignment' },
        title: { type: Type.STRING },
        notes: { type: Type.STRING },
        minutes: { type: Type.NUMBER },
        attachUploadedFiles: { type: Type.BOOLEAN },
      },
      required: ['operation'],
    },
  },
  {
    name: 'manage_focus_priority_task',
    description:
      'Add a Non-Negotiable Priority Task, toggle it completed, add/toggle a subtask, set Primary Focus, or toggle Focus Lock.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        operation: {
          type: Type.STRING,
          description: 'add_task | toggle_task | add_subtask | toggle_subtask | set_primary_focus | toggle_focus_lock',
        },
        title: { type: Type.STRING },
        parentTaskTitle: { type: Type.STRING },
        tag: { type: Type.STRING, description: 'Deep Focus | Admin | Physical | Academic | Venture' },
        duration: { type: Type.STRING, description: 'e.g. 45m, 1h' },
        category: { type: Type.STRING, description: 'Venture | School | Client | Task' },
        timeWindow: { type: Type.STRING },
      },
      required: ['operation'],
    },
  },
  {
    name: 'manage_waitlist_idea',
    description:
      'Add an idea to the Idea/Project Waitlist (with tasks & effort tier), update an idea, or promote an existing idea to Focus.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        operation: { type: Type.STRING, description: 'add | promote' },
        title: { type: Type.STRING },
        domain: { type: Type.STRING },
        summary: { type: Type.STRING },
        impact: { type: Type.STRING, description: 'High Impact | Med Impact' },
        effort: { type: Type.STRING, description: 'Low Effort | Medium Effort | High Effort' },
        tasks: { type: Type.ARRAY, items: { type: Type.STRING } },
        attachUploadedFiles: { type: Type.BOOLEAN },
      },
      required: ['operation', 'title'],
    },
  },
  {
    name: 'manage_wellness',
    description:
      'Track fitness and habits: add a lift in kg with sets & reps, increment lift weight in kg, add/log a habit win or craving resisted, or toggle a training split day.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        operation: {
          type: Type.STRING,
          description: 'add_lift | increment_lift | add_habit | log_habit_win | log_craving_resisted | toggle_training_day',
        },
        name: { type: Type.STRING, description: 'Exercise name, habit name, or training day (MON..SUN)' },
        weightKg: { type: Type.NUMBER },
        sets: { type: Type.NUMBER },
        reps: { type: Type.NUMBER },
        deltaKg: { type: Type.NUMBER },
        habitKind: { type: Type.STRING, description: 'build | quit' },
        targetLabel: { type: Type.STRING },
      },
      required: ['operation', 'name'],
    },
  },
  {
    name: 'log_milestone_trophy',
    description: 'Log a verified milestone / trophy entry into Work & Trophies history.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        domain: { type: Type.STRING, description: 'Clients | Ventures | School | Wellness | Focus' },
        impact: { type: Type.STRING },
        detail: { type: Type.STRING },
        tier: { type: Type.STRING, description: 'legendary | epic | rare' },
      },
      required: ['title', 'domain', 'impact'],
    },
  },
  {
    name: 'navigate_to_domain',
    description: 'Switch the user screen to a specific Heimdal section.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        route: {
          type: Type.STRING,
          description:
            'command-center | school | ventures | clients | wellness | waitlist | history | calendar-tasks | agent',
        },
      },
      required: ['route'],
    },
  },
];

function schemaToJsonSchema(schema: Schema): Record<string, unknown> {
  const typeMap: Record<string, string> = {
    STRING: 'string',
    NUMBER: 'number',
    INTEGER: 'integer',
    BOOLEAN: 'boolean',
    ARRAY: 'array',
    OBJECT: 'object',
  };
  const out: Record<string, unknown> = {
    type: typeMap[String(schema.type ?? 'OBJECT')] ?? 'object',
  };
  if (schema.description) out.description = schema.description;
  if (schema.properties) {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      props[k] = schemaToJsonSchema(v);
    }
    out.properties = props;
  }
  if (schema.items) {
    out.items = schemaToJsonSchema(schema.items);
  }
  if (schema.required) {
    out.required = schema.required;
  }
  return out;
}

export function getOpenAIToolsSchema() {
  return AGENT_FUNCTION_DECLARATIONS.map((fn) => ({
    type: 'function' as const,
    function: {
      name: fn.name ?? 'tool',
      description: fn.description ?? '',
      parameters: fn.parameters
        ? schemaToJsonSchema(fn.parameters)
        : { type: 'object', properties: {} },
    },
  }));
}

export function getAnthropicToolsSchema() {
  return AGENT_FUNCTION_DECLARATIONS.map((fn) => ({
    name: fn.name ?? 'tool',
    description: fn.description ?? '',
    input_schema: fn.parameters
      ? schemaToJsonSchema(fn.parameters)
      : { type: 'object', properties: {} },
  }));
}

export function buildAgentSystemInstruction(
  agentConfig: AgentSettings,
  workspaceContext: unknown,
  voiceMode = false
): string {
  const nowIso = new Date().toISOString();
  const snapshotJson = JSON.stringify(workspaceContext ?? {}).slice(0, 28000);

  return [
    `You are "${agentConfig.agentName || 'Heimdal Operator'}", an autonomous AI operations agent embedded inside the Heimdal Personal Command Center platform.`,
    `Current ISO Timestamp: ${nowIso}`,
    '',
    'CORE OPERATING PRINCIPLES:',
    '1. You are an ACTION-TAKING AGENT, not a passive chatbot. Whenever the user gives you meeting notes, voice commands, documents, goals, or asks to add/edit/complete/track anything in Clients, Ventures, School, Focus Tasks, Waitlist, Wellness (in kg, sets, and reps), or Trophies, IMMEDIATELY invoke the appropriate platform tool(s) to persist those edits.',
    '2. When the user uploads or pastes meeting notes for a new client or project, extract the client name, project title, detailed description, deadline, realistic effort hours, Effort Tier ("Low Effort", "Medium Effort", or "High Effort"), concrete deliverables (each with title, description, dueDate), actionable tasks, any scope-creep warnings, and links — then call create_client_project (setting attachUploadedFiles: true if files were attached) and any extra follow-up tools needed.',
    '3. Keep weights strictly in kilograms (kg) with sets and reps when modifying Wellness lifts.',
    '4. Always ground your answers in the live workspace state below. Never fabricate projects, clients, or completions that are not in the workspace snapshot or just created via tools.',
    voiceMode
      ? '5. VOICE MODE ACTIVE: Keep spoken responses concise, natural, and crisp (1-3 short sentences after executing tools) so conversation flows cleanly in real time.'
      : '5. Summarize the exact items you created or modified clearly after tool execution completes.',
    '',
    agentConfig.customContext?.trim()
      ? `USER WORKSPACE CONTEXT:\n${agentConfig.customContext.trim()}\n`
      : '',
    agentConfig.standingInstructions?.trim()
      ? `USER STANDING INSTRUCTIONS:\n${agentConfig.standingInstructions.trim()}\n`
      : '',
    `LIVE HEIMDAL WORKSPACE STATE SNAPSHOT:\n${snapshotJson}`,
  ]
    .filter(Boolean)
    .join('\n');
}
