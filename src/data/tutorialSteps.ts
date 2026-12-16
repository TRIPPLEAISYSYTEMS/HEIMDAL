import type { V2ModuleRoute } from '../types/neuralTrack';

export type TutorialCategory = 'Core' | 'AI & Capture' | 'Business' | 'Growth & Systems';

export type TutorialActionType =
  | 'open-command-palette'
  | 'open-quick-capture'
  | 'open-tunnel-vision'
  | 'open-weekly-review'
  | 'toggle-context-drawer'
  | 'cycle-theme';

export interface TutorialStep {
  id: string;
  title: string;
  subtitle: string;
  category: TutorialCategory;
  route: V2ModuleRoute;
  summary: string;
  howToUse: {
    heading: string;
    detail: string;
  }[];
  proTip: string;
  shortcut?: string;
  spotlightSelector?: string;
  spotlightLabel?: string;
  interactiveAction?: {
    type: TutorialActionType;
    label: string;
  };
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'workspace-overview',
    title: 'Workspace Navigation & Themes',
    subtitle: 'Your 12-module personal execution OS',
    category: 'Core',
    route: 'command-center',
    summary:
      'Heimdal brings your daily focus, AI agents, calendar, ventures, clients, finances, study units, wellness, and knowledge graph into one synchronized workspace.',
    howToUse: [
      {
        heading: 'Navigate with the Sidebar (or Bottom Bar on mobile)',
        detail:
          'Modules are grouped into Core, Business, and Growth & Systems. Click the panel icon next to the brand name to collapse or expand the sidebar.',
      },
      {
        heading: 'Switch between Light, Dark, and God Mode',
        detail:
          'Use the Sun, Moon, and Sparkles buttons in the top-right bar to switch instantly between daylight clarity, low-glare dark mode, and interactive cosmic God Mode.',
      },
      {
        heading: 'Work offline or sync to the cloud',
        detail:
          'Edits save locally in your browser immediately. Sign in with Email or Google anytime to sync everything continuously across devices.',
      },
    ],
    proTip: 'Watch the live badge counts in the sidebar—they show pending schedule proposals, unprocessed captures, due flashcards, and active automations at a glance.',
    spotlightSelector: '[data-tour="sidebar-nav"]',
    spotlightLabel: 'Module Navigation',
    interactiveAction: {
      type: 'cycle-theme',
      label: 'Try Switching Theme',
    },
  },
  {
    id: 'focus-lock-tunnel',
    title: 'Focus Lock, Priority Queue & Tunnel Vision',
    subtitle: 'Commit to one high-leverage objective at a time',
    category: 'Core',
    route: 'command-center',
    summary:
      'Focus Lock prevents scattered multitasking by binding your Command Center to one active Venture, School unit, Client project, or Priority Task.',
    howToUse: [
      {
        heading: 'Lock your Primary Focus',
        detail:
          'Click "Select Focus" inside the Focus Lock hero card (or toggle the Focus Lock switch in the sidebar), pick a category, choose an entity, and optionally set a daily time window.',
      },
      {
        heading: 'Manage tasks in the Context Drawer',
        detail:
          'Click any task in your Priority Queue to open the right-side Context Drawer—add subtasks, cycle reminder states, attach files or links, and write scratchpad notes.',
      },
      {
        heading: 'Enter Tunnel Vision Mode',
        detail:
          'Click "Tunnel Vision Mode" to launch a distraction-free Pomodoro or Deep Work timer with live checklist controls, distraction logging, and AI session summaries.',
      },
    ],
    proTip: 'Completing all checklist items on a locked focus unlocks a celebratory completion state that archives straight into your Achievements & Work History Vault.',
    spotlightSelector: '[data-tour="focus-hero"]',
    spotlightLabel: 'Focus Lock Hero',
    interactiveAction: {
      type: 'open-tunnel-vision',
      label: 'Try Tunnel Vision Timer',
    },
  },
  {
    id: 'briefings-recommendations',
    title: 'Daily Briefings & Proactive Recommendations',
    subtitle: 'Automated morning/evening synthesis & smart alerts',
    category: 'Core',
    route: 'command-center',
    summary:
      'Every day, Heimdal compiles your live tasks, overdue items, calendar events, and client follow-ups into an actionable briefing alongside explainable recommendations.',
    howToUse: [
      {
        heading: 'Generate Morning or Evening Briefings',
        detail:
          'In the Daily Intelligence Briefing panel on the Command Center, switch between Morning and Evening and click "Generate" to refresh from live workspace data.',
      },
      {
        heading: 'Export PDF or Discuss with AI',
        detail:
          'Click "PDF" for a clean print/export view, or click "Discuss" to send the entire briefing directly to the Executive Orchestrator AI agent.',
      },
      {
        heading: 'Act on Proactive Recommendations',
        detail:
          'Each recommendation card explains why it triggered (e.g., stale leads or overdue tasks). Click a card title to jump straight to that module, or defer/dismiss it.',
      },
    ],
    proTip: 'Click "Weekly Review" in the Focus Lock hero card or Top Bar at the end of each week to review completed milestones, domain streaks, and next-week targets.',
    interactiveAction: {
      type: 'open-weekly-review',
      label: 'Open Weekly Review',
    },
  },
  {
    id: 'command-palette-capture',
    title: 'Global Search (Ctrl+K) & Quick Capture',
    subtitle: 'Find anything or capture thoughts in under two seconds',
    category: 'AI & Capture',
    route: 'command-center',
    summary:
      'Never lose momentum hunting through menus. Use Command Palette to jump or query across all modules, and Quick Capture to record ideas, tasks, links, or voice notes.',
    howToUse: [
      {
        heading: 'Open Command Palette with Ctrl+K (or Cmd+K)',
        detail:
          'Type any keyword, module name, task, or natural-language query like "overdue tasks" or "crm prospect" to jump directly or trigger workspace actions.',
      },
      {
        heading: 'Launch Quick Capture with Ctrl+Shift+C (or "+ Capture")',
        detail:
          'Capture plain text, dictate with your microphone, paste URLs/code, or drop PDFs and images. Heimdal auto-classifies the category and tags in real time.',
      },
      {
        heading: 'Route captures directly where they belong',
        detail:
          'Choose a destination right inside Quick Capture—Inbox, Priority Task, Note, Idea Waitlist, or CRM Lead—so nothing gets lost in a generic pile.',
      },
    ],
    shortcut: 'Ctrl+K · Ctrl+Shift+C',
    proTip: 'You can keep Quick Capture open while browsing any module. Unrouted items land safely in Knowledge & Capture -> Inbox for later triage.',
    spotlightSelector: '[data-tour="topbar-capture"]',
    spotlightLabel: 'Quick Capture & Search',
    interactiveAction: {
      type: 'open-quick-capture',
      label: 'Try Quick Capture',
    },
  },
  {
    id: 'ai-intelligence',
    title: 'AI Intelligence & Multi-Model Routing',
    subtitle: '7 domain specialists with free-tier & custom routing',
    category: 'AI & Capture',
    route: 'intelligence',
    summary:
      'Chat with seven specialized AI agents grounded in your live workspace context, compare models side by side, use Live Voice mode, and manage persistent AI memory.',
    howToUse: [
      {
        heading: 'Choose a specialist agent & routing mode',
        detail:
          'Select an agent (Executive, Business Intelligence, Research, Academic, Finance, Wellness, or CRM) and pick Auto Free, Manual, or Auto Best model routing.',
      },
      {
        heading: 'Attach live context, files, or speak live',
        detail:
          'Use the context picker to include or exclude workspace data, attach documents/images, or start a real-time Gemini Live voice session using the mic button.',
      },
      {
        heading: 'Compare, configure providers & curate Memory',
        detail:
          'Switch tabs to run side-by-side prompts in Compare, browse the Model Library, test providers in Connections (Gemini, OpenRouter, Groq, Ollama), or save facts in Memory.',
      },
    ],
    proTip: 'Your AI Permission Level (1–4 in Settings) controls whether agents only read/advise or execute workspace actions after your confirmation.',
  },
  {
    id: 'agent-studio',
    title: 'Agent Studio & Custom Modules',
    subtitle: 'Extend Heimdal with custom tables, tools, and protocols',
    category: 'AI & Capture',
    route: 'agent-studio',
    summary:
      'Build extensible custom modules, dashboard widgets, and agent tools tailored to your workflow—or connect external autonomous agents via MCP, A2A, and scoped API keys.',
    howToUse: [
      {
        heading: 'Scaffold a Custom Module from a prompt or blueprint',
        detail:
          'In the Modules tab, click a Starter Blueprint (like Agent Task Queue or Deal Flow Matrix) or describe a new system in plain English to generate Kanban, Table, or Metrics views.',
      },
      {
        heading: 'Pin widgets & modules to your Command Center',
        detail:
          'Toggle "Pin to Command Center" on any custom module or create KPI widgets in Tools & Widgets so your custom metrics appear on your home screen.',
      },
      {
        heading: 'Connect via MCP, A2A, or API Keys',
        detail:
          'Open the Protocols tab to copy endpoints, invoke MCP JSON-RPC tools directly, or test Agent-to-Agent (A2A) task dispatches.',
      },
    ],
    proTip: 'Custom Modules support dynamic field schemas (text, number, currency, date, select) and store records cleanly alongside your built-in modules.',
  },
  {
    id: 'productivity-calendar',
    title: 'Productivity, Calendar & Google Sync',
    subtitle: 'Time-blocking, drag-and-drop rescheduling & alarms',
    category: 'Core',
    route: 'productivity',
    summary:
      'Plan your days across Week, Day, Month, and Agenda calendar views with conflict detection, AI-proposed focus blocks, platform alarms, and Google Workspace sync.',
    howToUse: [
      {
        heading: 'Create events & drag-and-drop to reschedule',
        detail:
          'Fill out the Quick Schedule bar with start time, duration, and recurrence. Drag any event card onto another day column to move it—Heimdal checks for overlaps automatically.',
      },
      {
        heading: 'Generate AI Time-Blocking Proposals',
        detail:
          'Click "Propose AI Schedule" to turn your top open Priority Tasks into scheduled Focus Blocks inside your configured working hours, then Approve or Dismiss each block.',
      },
      {
        heading: 'Connect Google Calendar & Tasks',
        detail:
          'Switch to the Tasks or Google Sync tabs to manage your priority list alongside two-way Google Calendar events, Google Tasks, and browser alarms.',
      },
    ],
    proTip: 'Set your working hours in Settings -> General so AI schedule proposals always land inside your actual focus windows.',
  },
  {
    id: 'ventures-opportunities',
    title: 'Ventures, Releases & Opportunity Incubator',
    subtitle: 'Ship active ventures while parking shiny-object ideas',
    category: 'Business',
    route: 'ventures',
    summary:
      'Track solo venture milestones, shipped releases, and unit financials in Portfolio—and capture, score, and validate new ideas in Opportunities & Waitlist without losing focus.',
    howToUse: [
      {
        heading: 'Manage active Ventures & Shipped Releases',
        detail:
          'Add ventures with vision, timeline, effort tier, and checklist tasks. Click "Promote to Focus" on any venture to lock it onto your Command Center, and log every shipped release.',
      },
      {
        heading: 'Open Extended Venture Profiles',
        detail:
          'Click "Extended Profile" on a venture card to track monthly revenue, expenses, leads, team members, risks, and strategic notes.',
      },
      {
        heading: 'Score & promote ideas in Opportunities & Waitlist',
        detail:
          'Park tempting new ideas in the Waitlist Matrix or Opportunity Intelligence tab. Score them across 9 weighted criteria (Market Demand, Feasibility, Risk, etc.) before promoting winners.',
      },
    ],
    proTip: 'Adjust the 9 Opportunity evaluation weights in Settings -> Scoring Weights to match your personal strategy (e.g., prioritizing fast launch vs. high margin).',
  },
  {
    id: 'clients-crm',
    title: 'Clients, 11-Stage CRM & Scope Control',
    subtitle: 'Track deals, deliverables & prevent unbilled scope creep',
    category: 'Business',
    route: 'clients',
    summary:
      'Run your entire client pipeline from first prospect to delivery—complete with an 11-stage Kanban/Table CRM, deliverable tracking, Scope Creep Guard, and AI Client Copilot.',
    howToUse: [
      {
        heading: 'Move leads through the 11-stage CRM',
        detail:
          'Switch between Kanban and Table views in the CRM tab. Drag contacts across stages (New prospect -> Proposal sent -> Won), set follow-up dates, and log calls or emails.',
      },
      {
        heading: 'Track Projects & resolve Scope Creep',
        detail:
          'Open Projects & Scope to manage client deliverables and log out-of-scope requests. Mark extras as "Add-on Scoped" (billable) or "Deferred" so unbilled hours never silently pile up.',
      },
      {
        heading: 'Draft outreach with the AI Copilot',
        detail:
          'Select any contact and open the AI Copilot tab to generate tailored follow-up emails or proposal outlines grounded in their notes and activity log.',
      },
    ],
    proTip: 'Pending Scope Creep alerts automatically surface in your Top Bar notification bell and Command Center recommendations.',
  },
  {
    id: 'finance-ledger',
    title: 'Personal Finance & Multi-Currency Ledger',
    subtitle: 'KES-normalized accounts, budgets, goals & CSV import',
    category: 'Business',
    route: 'finance',
    summary:
      'Monitor M-Pesa, bank, savings, and investment balances in one place with automatic KES conversion, venture P&L tagging, monthly budgets, and smart CSV import.',
    howToUse: [
      {
        heading: 'Log Income, Expenses & Transfers',
        detail:
          'Use the quick transaction form in Overview or Ledger. Pick an account, currency (KES, USD, EUR, GBP, UGX, TZS), category, and optionally link a Venture.',
      },
      {
        heading: 'Set Monthly Budgets & Savings Goals',
        detail:
          'Define category spending limits with alert thresholds (e.g., 80% warning) and track progress toward emergency fund or investment targets.',
      },
      {
        heading: 'Import bank or M-Pesa CSV statements',
        detail:
          'Upload a CSV in the Ledger tab—Heimdal previews parsed rows and flags potential duplicate transactions before you confirm the import.',
      },
    ],
    proTip: 'Tagging client or venture transactions directly links your financial cashflow charts to your Ventures portfolio telemetry.',
  },
  {
    id: 'study-hub',
    title: 'Study Hub, Online Courses & Flashcards',
    subtitle: 'Degree units, self-paced courses & SM-2 spaced repetition',
    category: 'Growth & Systems',
    route: 'learning',
    summary:
      'Combine formal academic units and deadlines with online courses, extracted study notes, SM-2 spaced-repetition flashcards, and self-graded quizzes.',
    howToUse: [
      {
        heading: 'Track Courses, Units & Study Blocks',
        detail:
          'Filter between Online Courses and School Units. Check off course modules or assignments, log study minutes, and track CATs/reports in Deliverables.',
      },
      {
        heading: 'Master concepts with SM-2 Flashcards',
        detail:
          'Open the Flashcards tab to save study resources, create front/back cards, and rate recall difficulty (0–5) so Heimdal schedules your next optimal review date.',
      },
      {
        heading: 'Test yourself with Quizzes',
        detail:
          'Create quick review quizzes in the Quizzes tab and record attempts to surface weak topics that need another pass.',
      },
    ],
    proTip: 'The sidebar badge on Study Hub automatically highlights how many flashcards are currently due for review.',
  },
  {
    id: 'wellness-training',
    title: 'Wellness, Habits, Lifts & Hydration',
    subtitle: 'Daily streaks, progressive overload & recovery metrics',
    category: 'Growth & Systems',
    route: 'wellness',
    summary:
      'Build positive habits, break bad ones with trigger replacements, track your weekly training split, log barbell progression in kg, time runs/laps, and monitor hydration & sleep.',
    howToUse: [
      {
        heading: 'Log Habit Wins & Trigger Replacements',
        detail:
          'In the Habits tab, check off Build or Quit habits to extend streaks, and pair temptation triggers with concrete replacement actions.',
      },
      {
        heading: 'Track Workouts, Lifts (kg) & Lap Timer',
        detail:
          'Increment lift weights in the Lift Tracker (automatically flagging new PRs and awarding Achievement Points), log full multi-set sessions, or run the split-lap stopwatch.',
      },
      {
        heading: 'Log Nutrition, Hydration & Sleep',
        detail:
          'Switch to Nutrition & Sleep to track daily water intake against your target, log meals/macros, record body weight trends, and score sleep quality.',
      },
    ],
    proTip: 'Configure your daily water target and hydration reminder interval right inside the Hydration strip.',
  },
  {
    id: 'knowledge-automations',
    title: 'Knowledge Graph, Capture Inbox & Automations',
    subtitle: 'Connect ideas visually and automate recurring workflows',
    category: 'Growth & Systems',
    route: 'knowledge',
    summary:
      'Turn raw captures into structured Markdown notes, explore relationships across ventures/clients/tasks in an interactive Knowledge Graph, and build event-driven automations.',
    howToUse: [
      {
        heading: 'Triage Inbox & write linked Notes',
        detail:
          'In Knowledge & Capture, approve Quick Capture items into Tasks, Notes, or Ideas, and write tagged Markdown notes that automatically join your graph.',
      },
      {
        heading: 'Explore & link the Knowledge Graph',
        detail:
          'Switch to the Graph tab to pan, zoom, filter by entity type, and create custom relationships (e.g., "depends_on" or "funds") between any two nodes.',
      },
      {
        heading: 'Automate triggers & n8n webhooks',
        detail:
          'Open Automations in the sidebar to create rules (e.g., when a CRM lead is created -> notify or dispatch an n8n webhook) and check backend integration health.',
      },
    ],
    proTip: 'Every automated rule execution is deduplicated with an idempotency key and recorded in your execution history.',
  },
  {
    id: 'analytics-vault-settings',
    title: 'Analytics, Achievement Vault & Governance',
    subtitle: 'Track goals, celebrate milestones & own your data',
    category: 'Growth & Systems',
    route: 'analytics',
    summary:
      'Inspect cross-domain telemetry, manage long-term Goals and Skills, browse your Achievement & Work History Vault, and control AI permissions and full JSON backups in Settings.',
    howToUse: [
      {
        heading: 'Review Analytics, Goals & Periodic Reviews',
        detail:
          'In Analytics & Vault, monitor focus hours, CRM pipeline value, and cashflow charts, add milestone-tracked Goals, and log Weekly/Monthly/Quarterly reviews.',
      },
      {
        heading: 'Revisit completed work in the Vault',
        detail:
          'Switch to the Vault tab to inspect every completed Focus Lock project, shipped release, and earned Achievement Points—or spin up a v2 iteration from any past trophy.',
      },
      {
        heading: 'Configure AI Governance & Backups in Settings',
        detail:
          'Open Settings to tune Priority & Idea weights, set AI Permission Levels (Observer to Restricted Autonomy), inspect Audit Logs, or export/restore a full JSON backup.',
      },
    ],
    proTip: 'You can replay this interactive feature guide anytime from the Guide button in the Top Bar or under Settings -> General.',
  },
];
