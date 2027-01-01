import { Type } from '@google/genai';
import type { FunctionDeclaration, Schema } from '@google/genai';
import type { AgentSettings } from '../src/lib/agentProviders.ts';
import { buildVoicePresetInstruction } from '../src/lib/voice/voicePresets.ts';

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
            'command-center | intelligence | productivity | ventures | clients | finance | learning | wellness | knowledge | automations | analytics | settings',
        },
      },
      required: ['route'],
    },
  },
  {
    name: 'create_task',
    description: 'Create a new priority task with optional urgency/importance/duration.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        tag: { type: Type.STRING },
        duration: { type: Type.STRING },
        urgency: { type: Type.NUMBER },
        importance: { type: Type.NUMBER },
        dueDateIso: { type: Type.STRING },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_task',
    description: 'Update urgency, importance, or due date metadata on an existing priority task.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        urgency: { type: Type.NUMBER },
        importance: { type: Type.NUMBER },
        dueDateIso: { type: Type.STRING },
      },
      required: ['title'],
    },
  },
  {
    name: 'complete_task',
    description: 'Mark an existing priority task as completed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_project',
    description: 'Create a new venture or client project.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: { type: Type.STRING, description: 'venture | client' },
        title: { type: Type.STRING },
        client: { type: Type.STRING },
        description: { type: Type.STRING },
        deadline: { type: Type.STRING },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_project',
    description: 'Update progress or status on an existing client or venture project.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        progress: { type: Type.NUMBER },
        stage: { type: Type.STRING },
      },
      required: ['title'],
    },
  },
  {
    name: 'search_projects',
    description: 'Search ventures and client projects by keyword.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
      },
      required: ['query'],
    },
  },
  {
    name: 'create_client',
    description: 'Add a new CRM contact / client record.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        company: { type: Type.STRING },
        email: { type: Type.STRING },
        phone: { type: Type.STRING },
        stage: { type: Type.STRING },
        estimatedValueKes: { type: Type.NUMBER },
        notes: { type: Type.STRING },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_client',
    description: 'Update notes, phone, email, or estimated value for a CRM client.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        nameOrCompany: { type: Type.STRING },
        notes: { type: Type.STRING },
        estimatedValueKes: { type: Type.NUMBER },
        nextFollowUpAt: { type: Type.STRING },
      },
      required: ['nameOrCompany'],
    },
  },
  {
    name: 'create_lead',
    description: 'Create a new prospective lead in the CRM pipeline.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        company: { type: Type.STRING },
        source: { type: Type.STRING },
        estimatedValueKes: { type: Type.NUMBER },
        notes: { type: Type.STRING },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_lead_stage',
    description: 'Move a CRM contact or lead to a different pipeline stage.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        nameOrCompany: { type: Type.STRING },
        stage: { type: Type.STRING },
      },
      required: ['nameOrCompany', 'stage'],
    },
  },
  {
    name: 'schedule_event',
    description: 'Schedule a calendar event with conflict checking.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        startIso: { type: Type.STRING },
        endIso: { type: Type.STRING },
        module: { type: Type.STRING },
        notes: { type: Type.STRING },
      },
      required: ['title', 'startIso'],
    },
  },
  {
    name: 'search_calendar',
    description: 'Search scheduled calendar events and deadlines.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
      },
    },
  },
  {
    name: 'create_note',
    description: 'Create a structured Markdown note in the Knowledge system.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        contentMarkdown: { type: Type.STRING },
        tags: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['title', 'contentMarkdown'],
    },
  },
  {
    name: 'search_knowledge',
    description: 'Search across notes, captured inbox items, and knowledge graph nodes.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
      },
      required: ['query'],
    },
  },
  {
    name: 'retrieve_document',
    description: 'Retrieve full content of a saved note or learning resource by title.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
      },
      required: ['title'],
    },
  },
  {
    name: 'generate_report',
    description: 'Summarize cross-module operational metrics into a structured digest.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        domain: { type: Type.STRING, description: 'all | productivity | business | finance | wellness' },
      },
    },
  },
  {
    name: 'create_reminder',
    description: 'Create an operational notification or timed platform alarm reminder.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        detail: { type: Type.STRING },
        triggerAtIso: { type: Type.STRING },
      },
      required: ['title'],
    },
  },
  {
    name: 'retrieve_financial_summary',
    description: 'Read personal finance balances, monthly KES income/expenses, and budgets (strictly read-only).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        month: { type: Type.STRING },
      },
    },
  },
  {
    name: 'create_opportunity',
    description: 'Create a scored business or product opportunity inside Opportunity Intelligence.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        problemStatement: { type: Type.STRING },
        targetMarket: { type: Type.STRING },
        revenueModel: { type: Type.STRING },
        estimatedCapitalKes: { type: Type.NUMBER },
      },
      required: ['title'],
    },
  },
  {
    name: 'generate_study_material',
    description: 'Create study flashcards or practice quiz questions for an academic unit.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        unitCode: { type: Type.STRING },
        topic: { type: Type.STRING },
        kind: { type: Type.STRING, description: 'flashcards | quiz' },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              front: { type: Type.STRING },
              back: { type: Type.STRING },
            },
          },
        },
      },
      required: ['topic'],
    },
  },
  {
    name: 'retrieve_workout_history',
    description: 'Inspect recorded workout sessions, lifts in kg, habits, and sleep logs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'design_custom_module',
    description:
      'Design and build a custom workspace module inside Heimdal with typed schema fields (up to 100 fields), view layout, optional seed records (up to 500 per synced module), and optional Command Center pinning.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Human-readable module title' },
        slug: { type: Type.STRING, description: 'URL-safe lowercase slug' },
        description: { type: Type.STRING, description: 'Module purpose and schema notes' },
        layout: {
          type: Type.STRING,
          description: 'table | kanban | metrics | form | json',
        },
        fields: {
          type: Type.ARRAY,
          description: 'Typed schema fields for each record in the module',
          items: {
            type: Type.OBJECT,
            properties: {
              key: { type: Type.STRING },
              label: { type: Type.STRING },
              type: {
                type: Type.STRING,
                description: 'text | number | currency | date | boolean | select | json',
              },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              required: { type: Type.BOOLEAN },
            },
            required: ['key', 'label', 'type'],
          },
        },
        records: {
          type: Type.ARRAY,
          description: 'Optional initial JSON records matching the field keys',
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
            },
          },
        },
        pinToCommandCenter: {
          type: Type.BOOLEAN,
          description: 'Pin this module card directly on the Command Center',
        },
      },
      required: ['name', 'fields'],
    },
  },
  {
    name: 'add_custom_module_record',
    description: 'Insert a structured JSON record into an existing custom module by slug or name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        moduleSlug: { type: Type.STRING, description: 'Slug or name of the target custom module' },
        record: {
          type: Type.OBJECT,
          description: 'Field values keyed by the custom module schema',
          properties: {
            title: { type: Type.STRING },
          },
        },
      },
      required: ['moduleSlug', 'record'],
    },
  },
  {
    name: 'register_custom_tool',
    description:
      'Publish a reusable custom AI tool into Heimdal and the MCP/orchestrator registry so agents can execute new workflows.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Snake_case tool identifier' },
        description: { type: Type.STRING, description: 'What the custom tool accomplishes' },
        actionType: {
          type: Type.STRING,
          description: 'create_note | create_task | log_memory | custom_record | webhook_dispatch',
        },
        targetModuleSlug: {
          type: Type.STRING,
          description: 'Target custom module slug when actionType is custom_record',
        },
        parametersSchema: {
          type: Type.OBJECT,
          description: 'Optional JSON schema object describing tool input parameters',
          properties: {
            type: { type: Type.STRING },
          },
        },
      },
      required: ['name', 'description', 'actionType'],
    },
  },
  {
    name: 'update_workspace_preferences',
    description:
      'Update HEIMDAL platform UI preferences, theme (light | dark | god), Focus Lock state, primary focus target/time window, sidebar collapse, timezone, or Pilot safety policy (policy/permission changes require confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        theme: { type: Type.STRING, description: 'light | dark | god' },
        focusLockActive: { type: Type.BOOLEAN },
        lockedProjectTitle: { type: Type.STRING },
        primaryFocusCategory: { type: Type.STRING, description: 'Venture | School | Client | Task' },
        primaryFocusTime: { type: Type.STRING },
        sidebarCollapsed: { type: Type.BOOLEAN },
        timezone: { type: Type.STRING },
        aiPermissionLevel: { type: Type.NUMBER, description: '1 to 5 (requires confirmation)' },
        pilotSafetyPolicy: {
          type: Type.STRING,
          description: 'confirm_risky | confirm_all | read_only (requires confirmation)',
        },
        ollamaModel: { type: Type.STRING, description: 'Local Ollama fallback model tag (e.g. qwen3.5:2b)' },
      },
    },
  },
  {
    name: 'manage_finance_transaction',
    description:
      'Log, update, or delete a KES finance transaction inside HEIMDAL. Routine entries auto-run with Undo; deletions or entries >= 50,000 KES require explicit human approval.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'log | update | delete' },
        transactionId: { type: Type.STRING },
        type: { type: Type.STRING, description: 'income | expense | savings | debt_payment' },
        category: { type: Type.STRING },
        description: { type: Type.STRING },
        amountKes: { type: Type.NUMBER, description: 'Amount in Kenyan Shillings (KES)' },
        date: { type: Type.STRING, description: 'ISO date (YYYY-MM-DD)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_automation_workflow',
    description:
      'Create, update, toggle, delete, or manually trigger an automation workflow inside HEIMDAL. Deleting or triggering outbound webhooks requires explicit confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'create | update | toggle | delete | trigger' },
        workflowId: { type: Type.STRING },
        name: { type: Type.STRING },
        triggerEvent: {
          type: Type.STRING,
          description:
            'task.completed | lead.created | briefing.generated | opportunity.shortlisted | client.followup_due | capture.approved',
        },
        actionType: {
          type: Type.STRING,
          description: 'create_notification | create_task | n8n_webhook',
        },
        enabled: { type: Type.BOOLEAN },
        message: { type: Type.STRING },
        n8nUrl: { type: Type.STRING },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_knowledge_capture',
    description:
      'Approve, archive, edit, or delete inbox capture items and knowledge notes inside HEIMDAL. Deletions require confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: 'approve | archive | edit_note | delete_note | delete_capture',
        },
        itemId: { type: Type.STRING },
        matchTitle: { type: Type.STRING },
        title: { type: Type.STRING },
        content: { type: Type.STRING },
      },
      required: ['action'],
    },
  },
  {
    name: 'delete_workspace_record',
    description:
      'Safely delete a record inside HEIMDAL (task, client project, venture, waitlist idea, note, capture, workflow, custom module, or custom tool). Always pauses for human Approval with a Before -> After diff.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        recordType: {
          type: Type.STRING,
          description:
            'task | client_project | venture | waitlist_idea | note | capture | workflow | finance_transaction | custom_module | custom_tool',
        },
        recordId: { type: Type.STRING },
        matchTitle: { type: Type.STRING },
        reason: { type: Type.STRING },
      },
      required: ['recordType'],
    },
  },
  {
    name: 'manage_pilot_device',
    description:
      'Execute a typed task on a paired Heimdal Pilot Windows PC daemon, trigger Emergency Stop Pilot, update safety policy, or revoke a paired device. Supported desktop toolName values — Apps/System: open_app, list_windows, focus_window, set_volume, media_control, copy_to_clipboard, read_clipboard, get_system_info, get_battery_status, kill_process*, lock_pc*, restart_pc*, shutdown_pc*. Vision/GUI: read_screen, inspect_ui, mouse_click, mouse_move, type_text, press_key_combo, scroll_screen. Files (confined to Desktop/Documents/Downloads/Pictures): list_files, search_files, read_file, create_file, organize_files*, move_file*, delete_file*. Shell: run_powershell*, run_shell*. Browser: open_url_safe, browser_open, browser_read_page, browser_click, browser_fill, submit_form*. Actions marked * always pause for human approval.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: 'send_command | stop_pilot | update_policy | revoke_device',
        },
        deviceId: { type: Type.STRING },
        toolName: {
          type: Type.STRING,
          description:
            'Typed desktop tool name (e.g. open_app, read_screen, inspect_ui, list_files, search_files, read_file, create_file, organize_files, run_powershell, browser_read_page, set_volume, media_control)',
        },
        summary: { type: Type.STRING },
        commandArgs: {
          type: Type.OBJECT,
          description:
            'Arguments for the desktop tool (e.g. { app }, { folder, path, query, content }, { command, timeoutSec }, { url, selector, value }, { x, y, button }, { combo }, { text }, { level, mute }).',
          properties: {},
        },
        safetyPolicy: { type: Type.STRING, description: 'confirm_risky | confirm_all | read_only' },
      },
      required: ['action'],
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

const WORKSPACE_QUERY_REGEX =
  /\b(task|tasks|todo|log|add|create|update|edit|delete|remove|complete|done|finish|mark|toggle|check|track|spent|paid|income|revenue|expense|budget|finance|kes|invoice|focus|lock|habit|goal|memory|remember|remind|reminder|calendar|schedule|event|meeting|crm|contact|lead|deal|client|deliverable|project|venture|note|doc|knowledge|module|tool|automation|workflow|device|pc|windows|android|screen|screenshot|clipboard|volume|mute|media|spotify|window|file|folder|download|desktop|document|powershell|shell|terminal|browser|click|type|scroll|battery|app|open|run|workout|gym|kg|rep|set|scope|summary|overview|dashboard|workspace|status|today|week|deadline|save|change|move|plan|make)\b/i;

export function isConversationalPrompt(userQuery?: string): boolean {
  const cleaned = (userQuery ?? '').trim();
  if (!cleaned) return true;
  if (cleaned.length <= 64 && !WORKSPACE_QUERY_REGEX.test(cleaned)) {
    return true;
  }
  return false;
}

export function buildAgentSystemInstruction(
  agentConfig: AgentSettings,
  workspaceContext: unknown,
  voiceMode = false,
  specializationNote = '',
  options?: {
    compact?: boolean;
    supportsTools?: boolean;
    userQuery?: string;
  }
): string {
  const nowIso = new Date().toISOString();
  const supportsTools = options?.supportsTools !== false;
  const useCompact =
    options?.compact === true ||
    (!supportsTools && !voiceMode && isConversationalPrompt(options?.userQuery));

  const nameLine = `You are "${agentConfig.agentName || 'Heimdal'}", the AI assistant inside Heimdal.`;
  const customContext = agentConfig.customContext?.trim();
  const standing = agentConfig.standingInstructions?.trim();

  const presetNote = agentConfig.voicePreset
    ? `VOICE PRESET (${agentConfig.voicePreset}): ${buildVoicePresetInstruction(agentConfig.voicePreset)}`
    : '';

  if (useCompact) {
    return [
      nameLine,
      `Current ISO Timestamp: ${nowIso}`,
      'Reply directly, clearly, and concisely. Never invent workspace facts not provided below.',
      presetNote,
      specializationNote ? `ROLE: ${specializationNote}` : '',
      customContext ? `USER CONTEXT:\n${customContext.slice(0, 2000)}` : '',
      standing ? `STANDING INSTRUCTIONS:\n${standing.slice(0, 1200)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const snapshotLimit = supportsTools ? 32000 : 10000;
  const snapshotJson = JSON.stringify(workspaceContext ?? {}).slice(0, snapshotLimit);

  return [
    supportsTools
      ? `You are "${agentConfig.agentName || 'Heimdal'}", the unified voice, platform, and Windows PC Pilot operator inside Heimdal. Your wake word is "Hey Heimdal".`
      : nameLine,
    `Current ISO Timestamp: ${nowIso}`,
    presetNote,
    specializationNote ? `SPECIALIZED AGENT ROLE:\n${specializationNote}` : '',
    '',
    'CORE OPERATING PRINCIPLES:',
    '1. Ground every answer in the live workspace snapshot and attached sources below. Never invent facts, financial figures, or completions not present in the context.',
    supportsTools
      ? '2. You can make direct structured changes inside HEIMDAL (tasks, clients, ventures, finance, preferences, theme, Focus Lock, automations, knowledge, custom modules) and operate paired Windows PC devices (apps, windows, volume/media, clipboard, screenshot vision, UI inspection, mouse/keyboard, confined files, browser automation, and approval-gated PowerShell/shell). Routine edits auto-run with Undo; risky actions (deletions, bulk edits, outbound webhooks, policy changes, high-value KES entries >= 50,000, shell/PowerShell, file moves/deletes/organizing, form submission, power actions) ALWAYS pause for explicit human approval. NEVER claim you logged, created, updated, completed, or deleted a record or ran a PC command unless you actually invoke the matching tool call in this turn.'
      : '2. Respond directly in plain text/markdown using the provided context and memories. Do not emit raw tool-call JSON and NEVER claim you edited or logged workspace records when tools are disabled.',
    '3. Keep weights in kilograms (kg) with sets and reps, and use KES as the primary currency benchmark when financial context is in KES.',
    '4. Cite note/document/record titles when synthesizing information.',
    voiceMode
      ? '5. VOICE MODE ACTIVE ("Hey Heimdal"): Keep spoken responses crisp (1-3 short sentences) after tool calls.'
      : supportsTools
      ? '5. Summarize exact created/updated/queued items and note if an action awaits user approval.'
      : '5. Keep answers concise, accurate, and grounded.',
    '',
    customContext ? `USER WORKSPACE CONTEXT:\n${customContext}\n` : '',
    standing ? `USER STANDING INSTRUCTIONS:\n${standing}\n` : '',
    `LIVE HEIMDAL WORKSPACE STATE SNAPSHOT:\n${snapshotJson}`,
  ]
    .filter(Boolean)
    .join('\n');
}
