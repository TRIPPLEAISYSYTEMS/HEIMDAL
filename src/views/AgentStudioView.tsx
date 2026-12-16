import React, { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Copy,
  Cpu,
  Download,
  KeyRound,
  Layers,
  LayoutGrid,
  Loader2,
  Pin,
  PinOff,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Table2,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import { createId } from '../lib/id';
import {
  authorizedAgentFetch,
  callMcpJsonRpc,
  submitA2ATask,
} from '../lib/ai/aiApiClient';
import type {
  CustomFieldSchema,
  CustomFieldType,
  CustomModuleLayout,
  CustomSystemModule,
  CustomToolActionType,
  CustomWidgetKind,
} from '../types/agentOs';
import { MpesaCheckoutPanel } from '../components/MpesaCheckoutPanel';
import { ConfirmDialogModal } from '../components/ui/UiPrimitives';
import { openLegalDocument } from './LegalDocsView';

type StudioTab = 'modules' | 'tools-widgets' | 'protocols';

interface StarterBlueprint {
  label: string;
  name: string;
  slug: string;
  description: string;
  layout: CustomModuleLayout;
  fields: CustomFieldSchema[];
  records: Record<string, unknown>[];
}

const STARTER_BLUEPRINTS: StarterBlueprint[] = [
  {
    label: 'Agent Task Queue',
    name: 'Autonomous Task Queue',
    slug: 'agent-task-queue',
    description: 'Headless execution queue for background agent jobs, retries, and artifacts.',
    layout: 'kanban',
    fields: [
      { id: 'f1', key: 'objective', label: 'Objective', type: 'text', required: true },
      {
        id: 'f2',
        key: 'status',
        label: 'Status',
        type: 'select',
        options: ['Queued', 'Running', 'Blocked', 'Verified'],
      },
      { id: 'f3', key: 'priority', label: 'Priority (1-10)', type: 'number' },
      { id: 'f4', key: 'assignee', label: 'Agent Handle', type: 'text' },
    ],
    records: [
      {
        id: 'rec-q1',
        objective: 'Synthesize morning CRM pipeline follow-ups',
        status: 'Verified',
        priority: 9,
        assignee: '@executive',
      },
      {
        id: 'rec-q2',
        objective: 'Audit venture runway & burn variance',
        status: 'Running',
        priority: 8,
        assignee: '@finance-agent',
      },
    ],
  },
  {
    label: 'Eval & Prompt Lab',
    name: 'Agent Prompt & Eval Lab',
    slug: 'prompt-eval-lab',
    description: 'Track model latency, pass rates, and structured JSON schema adherence across runs.',
    layout: 'table',
    fields: [
      { id: 'e1', key: 'suite', label: 'Eval Suite', type: 'text', required: true },
      { id: 'e2', key: 'model', label: 'Model', type: 'text' },
      { id: 'e3', key: 'score', label: 'Pass Rate (%)', type: 'number' },
      {
        id: 'e4',
        key: 'verdict',
        label: 'Verdict',
        type: 'select',
        options: ['Ship', 'Tune', 'Regressed'],
      },
    ],
    records: [
      {
        id: 'rec-e1',
        suite: 'MCP Schema Adherence v2',
        model: 'gemini-4-hydrogen',
        score: 99.2,
        verdict: 'Ship',
      },
    ],
  },
  {
    label: 'Deal Flow Matrix',
    name: 'Custom Deal Flow Matrix',
    slug: 'deal-flow-matrix',
    description: 'Agent-monitored outbound/inbound opportunities with expected value and next step.',
    layout: 'metrics',
    fields: [
      { id: 'd1', key: 'counterparty', label: 'Account / Lead', type: 'text', required: true },
      { id: 'd2', key: 'valueUsd', label: 'Est. Value (USD)', type: 'currency' },
      {
        id: 'd3',
        key: 'stage',
        label: 'Stage',
        type: 'select',
        options: ['Sourced', 'Qualified', 'Proposal', 'Closed Won'],
      },
      { id: 'd4', key: 'nextDate', label: 'Follow-up Date', type: 'date' },
    ],
    records: [
      {
        id: 'rec-d1',
        counterparty: 'Helios Robotics',
        valueUsd: 14500,
        stage: 'Proposal',
        nextDate: new Date().toISOString().slice(0, 10),
      },
    ],
  },
];

function scaffoldModuleFromPrompt(prompt: string): Omit<CustomSystemModule, 'id' | 'createdAt' | 'updatedAt'> {
  const clean = prompt.trim();
  const titleWords = clean
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
  const name =
    titleWords.length > 0
      ? titleWords.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
      : 'Agent Custom Module';
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `module-${Date.now()}`;

  const lower = clean.toLowerCase();
  const isKanban = /board|kanban|stage|pipeline|workflow|queue/.test(lower);
  const isFinance = /budget|revenue|cost|invoice|deal|usd|kes|price|spend/.test(lower);

  const fields: CustomFieldSchema[] = [
    { id: createId('fld'), key: 'title', label: 'Title / Item', type: 'text', required: true },
    {
      id: createId('fld'),
      key: 'status',
      label: 'Stage',
      type: 'select',
      options: ['Backlog', 'Active', 'Review', 'Complete'],
    },
    ...(isFinance
      ? [{ id: createId('fld'), key: 'amount', label: 'Amount (USD)', type: 'currency' as CustomFieldType }]
      : [{ id: createId('fld'), key: 'score', label: 'Priority Score', type: 'number' as CustomFieldType }]),
    { id: createId('fld'), key: 'targetDate', label: 'Target Date', type: 'date' },
    { id: createId('fld'), key: 'notes', label: 'Context / Payload', type: 'text' },
  ];

  return {
    name,
    slug,
    description: clean.slice(0, 240) || 'Generated by Heimdal AI Architect',
    layout: isKanban ? 'kanban' : isFinance ? 'metrics' : 'table',
    pinnedToCommandCenter: true,
    authoredBy: 'ai_agent',
    fields,
    records: [
      {
        id: createId('crec'),
        title: `Initial entry for ${name}`,
        status: 'Active',
        ...(isFinance ? { amount: 2500 } : { score: 85 }),
        targetDate: new Date().toISOString().slice(0, 10),
        notes: 'Scaffolded automatically — extend schema fields (up to 100) or add rows (up to 500 synced per module).',
      },
    ],
  };
}

export const AgentStudioView: React.FC = () => {
  const {
    user,
    lastIssuedApiKey,
    clearLastIssuedApiKey,
    rotateAgentKey,
    cancelAgentPass,
  } = useAuth();
  const {
    data,
    addCustomModule,
    updateCustomModule,
    deleteCustomModule,
    addCustomModuleRecord,
    updateCustomModuleRecord,
    deleteCustomModuleRecord,
    addCustomTool,
    deleteCustomTool,
    addCustomWidget,
    updateCustomWidget,
    deleteCustomWidget,
  } = useHeimdalV2();
  const { pushToast } = useWorkspace();

  const [activeTab, setActiveTab] = useState<StudioTab>('modules');
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    () => data.customModules[0]?.id ?? ''
  );
  const [architectPrompt, setArchitectPrompt] = useState('');
  const [architectBusy, setArchitectBusy] = useState(false);

  // Manual Module Designer state
  const [showDesigner, setShowDesigner] = useState(false);
  const [newModName, setNewModName] = useState('');
  const [newModSlug, setNewModSlug] = useState('');
  const [newModDesc, setNewModDesc] = useState('');
  const [newModLayout, setNewModLayout] = useState<CustomModuleLayout>('table');
  const [newFields, setNewFields] = useState<CustomFieldSchema[]>([
    { id: 'df1', key: 'name', label: 'Name', type: 'text', required: true },
    {
      id: 'df2',
      key: 'status',
      label: 'Status',
      type: 'select',
      options: ['Todo', 'In Progress', 'Done'],
    },
    { id: 'df3', key: 'metric', label: 'Metric', type: 'number' },
  ]);

  // Dynamic record creation form for active module
  const [recordDraft, setRecordDraft] = useState<Record<string, unknown>>({});
  const [jsonEditorOpen, setJsonEditorOpen] = useState(false);
  const [rawJsonDraft, setRawJsonDraft] = useState('');

  // Custom Tool Creator state
  const [toolName, setToolName] = useState('');
  const [toolDesc, setToolDesc] = useState('');
  const [toolActionType, setToolActionType] = useState<CustomToolActionType>('custom_record');
  const [toolTargetSlug, setToolTargetSlug] = useState('');
  const [toolParamsText, setToolParamsText] = useState(
    '{\n  "type": "object",\n  "properties": {\n    "title": { "type": "string" },\n    "status": { "type": "string" }\n  },\n  "required": ["title"]\n}'
  );

  // Custom Widget Creator state
  const [widgetTitle, setWidgetTitle] = useState('');
  const [widgetKind, setWidgetKind] = useState<CustomWidgetKind>('kpi');
  const [widgetMetric, setWidgetMetric] = useState('');
  const [widgetContent, setWidgetContent] = useState('');
  const [widgetPinned, setWidgetPinned] = useState(true);

  // Protocol Playground (MCP / A2A) state
  const [rpcOutput, setRpcOutput] = useState<string>('');
  const [rpcBusy, setRpcBusy] = useState(false);
  const [mcpCallToolName, setMcpCallToolName] = useState('');
  const [mcpCallArgsJson, setMcpCallArgsJson] = useState('{"title": "Autonomous Ping"}');
  const [a2aSender, setA2ASender] = useState('@partner-research-agent');
  const [a2aIntent, setA2AIntent] = useState('sync_workspace_module_state');
  const [a2aPayloadJson, setA2APayloadJson] = useState('{"priority": "high", "region": "global"}');
  const [copiedKey, setCopiedKey] = useState(false);
  const [rotatingKey, setRotatingKey] = useState(false);
  const [confirmCancelPassOpen, setConfirmCancelPassOpen] = useState(false);
  const [cancellingPass, setCancellingPass] = useState(false);

  const selectedModule = useMemo(
    () =>
      data.customModules.find((m) => m.id === selectedModuleId) ??
      data.customModules[0] ??
      null,
    [data.customModules, selectedModuleId]
  );

  const handleArchitectBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = architectPrompt.trim();
    if (!prompt) return;
    setArchitectBusy(true);
    try {
      let draft = scaffoldModuleFromPrompt(prompt);

      if (user) {
        try {
          const resp = await authorizedAgentFetch('/api/agent/chat', {
            method: 'POST',
            body: JSON.stringify({
              agentId: 'executive',
              routingMode: 'auto_free',
              taskProfile: 'coding',
              messages: [
                {
                  id: createId('msg'),
                  role: 'user',
                  text: `Design a custom workspace module JSON ONLY (no markdown prose) for: "${prompt}". Format: {"name": string, "slug": string, "description": string, "layout": "table"|"kanban"|"metrics"|"form", "fields": [{"key": string, "label": string, "type": "text"|"number"|"currency"|"date"|"boolean"|"select", "options"?: string[]}], "records": [object]}.`,
                },
              ],
            }),
          });
          if (resp.ok) {
            const payload = (await resp.json()) as { text?: string };
            const match = payload.text?.match(/\{[\s\S]*\}/);
            if (match) {
              const parsed = JSON.parse(match[0]) as Partial<CustomSystemModule>;
              if (
                typeof parsed.name === 'string' &&
                Array.isArray(parsed.fields) &&
                parsed.fields.length > 0
              ) {
                draft = {
                  name: parsed.name.slice(0, 80),
                  slug:
                    typeof parsed.slug === 'string'
                      ? parsed.slug
                      : parsed.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                  description:
                    typeof parsed.description === 'string'
                      ? parsed.description
                      : draft.description,
                  layout:
                    parsed.layout === 'kanban' ||
                    parsed.layout === 'metrics' ||
                    parsed.layout === 'form' ||
                    parsed.layout === 'json'
                      ? parsed.layout
                      : 'table',
                  pinnedToCommandCenter: true,
                  authoredBy: 'ai_agent',
                  fields: parsed.fields.slice(0, 20).map((f, idx) => ({
                    id: createId('fld'),
                    key: String(f.key || `field_${idx}`).replace(/[^a-zA-Z0-9_]/g, '_') || `f_${idx}`,
                    label: String(f.label || f.key || `Field ${idx + 1}`),
                    type:
                      f.type === 'number' ||
                      f.type === 'currency' ||
                      f.type === 'date' ||
                      f.type === 'boolean' ||
                      f.type === 'select' ||
                      f.type === 'json'
                        ? f.type
                        : 'text',
                    options: Array.isArray(f.options) ? f.options.map(String) : undefined,
                  })),
                  records: Array.isArray(parsed.records)
                    ? parsed.records.map((r) => ({ id: createId('crec'), ...r }))
                    : draft.records,
                };
              }
            }
          }
        } catch {
          // Graceful deterministic scaffold fallback above
        }
      }

      const created = addCustomModule(draft);
      setSelectedModuleId(created.id);
      setArchitectPrompt('');
      pushToast(`Built custom module "${created.name}" (${created.fields.length} fields).`, 'success');
    } finally {
      setArchitectBusy(false);
    }
  };

  const handleInstallBlueprint = (bp: StarterBlueprint) => {
    const created = addCustomModule({
      name: bp.name,
      slug: `${bp.slug}-${Math.floor(Math.random() * 900 + 100)}`,
      description: bp.description,
      layout: bp.layout,
      pinnedToCommandCenter: true,
      authoredBy: user?.principalType === 'ai_agent' ? 'ai_agent' : 'human',
      fields: bp.fields.map((f) => ({ ...f, id: createId('fld') })),
      records: bp.records.map((r) => ({ ...r, id: createId('crec') })),
    });
    setSelectedModuleId(created.id);
    pushToast(`Installed blueprint "${created.name}".`, 'success');
  };

  const handleCreateManualModule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModName.trim() || newFields.length === 0) return;
    const created = addCustomModule({
      name: newModName.trim(),
      slug:
        newModSlug.trim() ||
        newModName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-'),
      description: newModDesc.trim(),
      layout: newModLayout,
      pinnedToCommandCenter: true,
      authoredBy: user?.principalType === 'ai_agent' ? 'ai_agent' : 'human',
      fields: newFields.map((f) => ({
        ...f,
        key: f.key.replace(/[^a-zA-Z0-9_]/g, '_') || 'field',
      })),
      records: [],
    });
    setSelectedModuleId(created.id);
    setNewModName('');
    setNewModSlug('');
    setNewModDesc('');
    setShowDesigner(false);
    pushToast(`Created custom module "${created.name}".`, 'success');
  };

  const handleAddRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModule) return;
    const cleaned: Record<string, unknown> = {};
    for (const f of selectedModule.fields) {
      const val = recordDraft[f.key];
      if (f.type === 'number' || f.type === 'currency') {
        cleaned[f.key] = val === undefined || val === '' ? 0 : Number(val);
      } else if (f.type === 'boolean') {
        cleaned[f.key] = Boolean(val);
      } else if (f.type === 'select') {
        cleaned[f.key] = val || f.options?.[0] || '';
      } else {
        cleaned[f.key] = val ?? '';
      }
    }
    addCustomModuleRecord(selectedModule.id, cleaned);
    setRecordDraft({});
    pushToast('Record added.', 'success');
  };

  const handleImportModuleJson = () => {
    if (!selectedModule || !rawJsonDraft.trim()) return;
    try {
      const parsed = JSON.parse(rawJsonDraft) as unknown;
      if (Array.isArray(parsed)) {
        updateCustomModule(selectedModule.id, {
          records: parsed.map((r) =>
            r && typeof r === 'object' ? { id: createId('crec'), ...(r as Record<string, unknown>) } : { id: createId('crec'), value: r }
          ),
        });
        setJsonEditorOpen(false);
        pushToast('Updated module records from JSON.', 'success');
      }
    } catch {
      pushToast('Invalid JSON array for records.', 'warning');
    }
  };

  const handleCreateTool = (e: React.FormEvent) => {
    e.preventDefault();
    if (!toolName.trim() || !toolDesc.trim()) return;
    let schema: Record<string, unknown> = { type: 'object', properties: {} };
    try {
      schema = JSON.parse(toolParamsText) as Record<string, unknown>;
    } catch {
      pushToast('Invalid parameters JSON schema.', 'warning');
      return;
    }
    const created = addCustomTool({
      name: toolName.trim(),
      description: toolDesc.trim(),
      parametersSchema: schema,
      actionType: toolActionType,
      targetModuleSlug: toolTargetSlug.trim() || undefined,
    });
    setToolName('');
    setToolDesc('');
    setMcpCallToolName(created.name);
    pushToast(`Published MCP/Orchestrator tool "${created.name}".`, 'success');
  };

  const handleCreateWidget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!widgetTitle.trim()) return;
    addCustomWidget({
      title: widgetTitle.trim(),
      kind: widgetKind,
      metricValue: widgetMetric.trim() || undefined,
      content: widgetContent.trim() || undefined,
      items:
        widgetKind === 'checklist'
          ? (widgetContent || 'Initial item')
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
              .map((label) => ({ id: createId('wchk'), label, done: false }))
          : undefined,
      pinned: widgetPinned,
    });
    setWidgetTitle('');
    setWidgetMetric('');
    setWidgetContent('');
    pushToast('Custom widget created.', 'success');
  };

  const runMcpAction = async (method: string, params: Record<string, unknown> = {}) => {
    setRpcBusy(true);
    try {
      const out = await callMcpJsonRpc(method, params);
      setRpcOutput(JSON.stringify(out, null, 2));
    } catch (err) {
      setRpcOutput(
        JSON.stringify(
          {
            error: err instanceof Error ? err.message : 'MCP call failed',
            hint: 'Sign in with an AI Agent or Supabase account to invoke live MCP endpoints.',
          },
          null,
          2
        )
      );
    } finally {
      setRpcBusy(false);
    }
  };

  const handleDispatchA2A = async (e: React.FormEvent) => {
    e.preventDefault();
    setRpcBusy(true);
    try {
      const parsedInput = JSON.parse(a2aPayloadJson || '{}') as Record<string, unknown>;
      const out = await submitA2ATask(a2aSender, a2aIntent, parsedInput);
      setRpcOutput(JSON.stringify(out, null, 2));
      pushToast('A2A task dispatched.', 'success');
    } catch (err) {
      setRpcOutput(
        JSON.stringify(
          { error: err instanceof Error ? err.message : 'A2A dispatch failed' },
          null,
          2
        )
      );
    } finally {
      setRpcBusy(false);
    }
  };

  const handleExportContextPack = () => {
    const pack = {
      exportedAt: new Date().toISOString(),
      principal: user?.principalType ?? 'human',
      agentProfile: user?.agentProfile ?? null,
      customModules: data.customModules,
      customTools: data.customTools,
      customWidgets: data.customWidgets,
      memoriesCount: data.memories.length,
      crmContactsCount: data.crmContacts.length,
    };
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `heimdal-agent-os-pack-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRotateKey = async () => {
    setRotatingKey(true);
    try {
      const next = await rotateAgentKey();
      if (next) {
        pushToast('New AI Agent API key generated.', 'success');
      }
    } finally {
      setRotatingKey(false);
    }
  };

  const copyApiKeyOnce = (key: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(key);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    }
  };

  const selectField = selectedModule?.fields.find((f) => f.type === 'select');
  const numericFields = selectedModule?.fields.filter(
    (f) => f.type === 'number' || f.type === 'currency'
  ) ?? [];

  return (
    <main className="flex-1 min-w-0 p-4 lg:p-6 flex flex-col gap-5">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-outline-variant pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-label-sm font-mono text-primary">
            <Cpu className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Agent Builder Studio · Extensible Modules</span>
            {user?.agentProfile && (
              <>
                <span className="text-on-surface-variant">·</span>
                <span>@{user.agentProfile.handle} ($29/mo Autonomous Pass)</span>
              </>
            )}
          </div>
          <h2 className="font-headline text-headline-lg text-on-surface mt-1">
            Design &amp; Build Into Heimdal
          </h2>
          <p className="text-body-sm text-on-surface-variant mt-0.5">
            Create custom modules (up to 100 fields &amp; 500 synced records each), executable AI tools, dashboard widgets, and MCP / A2A workflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportContextPack}
            className="min-h-[38px] px-3.5 rounded-lg glass-btn text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-primary" />
            <span>Export Context Pack</span>
          </button>
          <a
            href="/llms.txt"
            target="_blank"
            rel="noreferrer"
            className="min-h-[38px] px-3.5 rounded-lg glass-btn text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Code2 className="w-4 h-4 text-primary" />
            <span>/llms.txt</span>
          </a>
        </div>
      </header>

      {/* One-time API key banner after registration or rotation */}
      {lastIssuedApiKey && (
        <section
          role="status"
          className="glass-tint-emerald border border-success/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="font-headline text-title-sm text-on-surface flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-success shrink-0" />
              <span>Copy Your Scoped AI Agent API Key (shown once)</span>
            </div>
            <p className="font-mono text-body-sm text-primary break-all mt-1">{lastIssuedApiKey}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyApiKeyOnce(lastIssuedApiKey)}
              className="min-h-[36px] px-3 rounded-lg glass-btn-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey ? 'Copied' : 'Copy Key'}</span>
            </button>
            <button
              type="button"
              onClick={clearLastIssuedApiKey}
              className="min-h-[36px] px-3 rounded-lg glass-btn font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </section>
      )}

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Agent Studio Sections"
        className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl glass-input w-fit"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'modules'}
          onClick={() => setActiveTab('modules')}
          className={`min-h-[38px] px-3.5 rounded-lg font-label text-label-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'modules'
              ? 'glass-btn-cyan text-primary'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Custom Modules ({data.customModules.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tools-widgets'}
          onClick={() => setActiveTab('tools-widgets')}
          className={`min-h-[38px] px-3.5 rounded-lg font-label text-label-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'tools-widgets'
              ? 'glass-btn-cyan text-primary'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Wrench className="w-4 h-4" />
          <span>
            Tools &amp; Widgets ({data.customTools.length + data.customWidgets.length})
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'protocols'}
          onClick={() => setActiveTab('protocols')}
          className={`min-h-[38px] px-3.5 rounded-lg font-label text-label-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'protocols'
              ? 'glass-btn-cyan text-primary'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Terminal className="w-4 h-4" />
          <span>Agent Identity &amp; MCP / A2A Console</span>
        </button>
      </div>

      {/* TAB 1: CUSTOM MODULES */}
      {activeTab === 'modules' && (
        <div className="flex flex-col gap-5">
          {/* AI Architect Prompt + Starter Blueprints */}
          <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
            <form onSubmit={handleArchitectBuild} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 flex items-center">
                <Sparkles className="w-4 h-4 text-primary absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={architectPrompt}
                  onChange={(e) => setArchitectPrompt(e.target.value)}
                  placeholder="Describe any new module to build (e.g., Autonomous SaaS Churn & Renewal Tracker with USD value and Kanban stage)..."
                  className="w-full min-h-[44px] glass-input rounded-xl pl-9 pr-3 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={architectBusy || !architectPrompt.trim()}
                className="min-h-[44px] px-4 rounded-xl glass-btn-cyan text-primary disabled:opacity-60 font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                {architectBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Build With AI Architect</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDesigner((prev) => !prev)}
                className="min-h-[44px] px-4 rounded-xl glass-btn text-on-surface font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 text-primary" />
                <span>{showDesigner ? 'Close Schema Editor' : 'Custom Schema'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2 text-body-sm">
              <span className="font-label text-[12px] text-on-surface-variant">
                Instant Blueprints:
              </span>
              {STARTER_BLUEPRINTS.map((bp) => (
                <button
                  key={bp.slug}
                  type="button"
                  onClick={() => handleInstallBlueprint(bp)}
                  className="min-h-[32px] px-3 rounded-lg border border-outline-variant hover:border-primary/60 text-on-surface text-[12px] font-label inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-primary" />
                  <span>{bp.label}</span>
                </button>
              ))}
            </div>

            {showDesigner && (
              <form
                onSubmit={handleCreateManualModule}
                className="border-t border-outline-variant pt-4 flex flex-col gap-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={newModName}
                    onChange={(e) => setNewModName(e.target.value)}
                    placeholder="Module Name (e.g., Agent Revenue Ops)"
                    className="min-h-[40px] glass-input rounded-lg px-3 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newModSlug}
                    onChange={(e) => setNewModSlug(e.target.value)}
                    placeholder="slug-id (auto-generated if blank)"
                    className="min-h-[40px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                  <select
                    value={newModLayout}
                    onChange={(e) => setNewModLayout(e.target.value as CustomModuleLayout)}
                    className="min-h-[40px] glass-input rounded-lg px-3 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  >
                    <option value="table">Table View</option>
                    <option value="kanban">Kanban Board</option>
                    <option value="metrics">Metrics &amp; Table</option>
                    <option value="form">Form First</option>
                    <option value="json">Raw JSON View</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={newModDesc}
                  onChange={(e) => setNewModDesc(e.target.value)}
                  placeholder="Purpose / description for AI tools & MCP resources..."
                  className="min-h-[40px] glass-input rounded-lg px-3 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-sm text-on-surface-variant">
                      Schema Fields
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setNewFields((prev) => [
                          ...prev,
                          {
                            id: createId('fld'),
                            key: `field_${prev.length + 1}`,
                            label: `Field ${prev.length + 1}`,
                            type: 'text',
                          },
                        ])
                      }
                      className="font-label text-label-sm text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Field</span>
                    </button>
                  </div>

                  {newFields.map((fld, idx) => (
                    <div key={fld.id} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                      <input
                        type="text"
                        value={fld.label}
                        onChange={(e) =>
                          setNewFields((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, label: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Field Label"
                        className="min-h-[38px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface"
                      />
                      <input
                        type="text"
                        value={fld.key}
                        onChange={(e) =>
                          setNewFields((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, key: e.target.value } : item
                            )
                          )
                        }
                        placeholder="key_name"
                        className="min-h-[38px] glass-input rounded-lg px-2.5 font-mono text-body-sm text-on-surface"
                      />
                      <select
                        value={fld.type}
                        onChange={(e) =>
                          setNewFields((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, type: e.target.value as CustomFieldType }
                                : item
                            )
                          )
                        }
                        className="min-h-[38px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface"
                      >
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                        <option value="currency">Currency</option>
                        <option value="select">Select / Stage</option>
                        <option value="date">Date</option>
                        <option value="boolean">Boolean</option>
                        <option value="json">JSON Object</option>
                      </select>
                      <div className="flex items-center gap-2">
                        {fld.type === 'select' && (
                          <input
                            type="text"
                            value={(fld.options ?? []).join(', ')}
                            onChange={(e) =>
                              setNewFields((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        options: e.target.value
                                          .split(',')
                                          .map((s) => s.trim())
                                          .filter(Boolean),
                                      }
                                    : item
                                )
                              )
                            }
                            placeholder="Todo, Doing, Done"
                            className="flex-1 min-h-[38px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface"
                          />
                        )}
                        {newFields.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setNewFields((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Remove field"
                            className="p-2 text-on-surface-variant hover:text-danger cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl glass-btn-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                  >
                    Create Custom Module
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Module Selector + Live Workspace Runner */}
          {data.customModules.length === 0 ? (
            <section className="glass-panel rounded-2xl p-8 text-center flex flex-col items-center gap-3">
              <Layers className="w-8 h-8 text-primary" />
              <h3 className="font-headline text-title-md text-on-surface">
                No Custom Modules Yet
              </h3>
              <p className="text-body-sm text-on-surface-variant max-w-md">
                Build your first module above via AI Architect prompt, Custom Schema editor, a starter blueprint, or POST <code className="font-mono text-primary">/api/agent-os/modules</code>.
              </p>
            </section>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Left Module Index */}
              <aside className="xl:col-span-3 glass-panel rounded-2xl p-3 flex flex-col gap-1.5">
                <div className="px-2 py-1.5 font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
                  Built Modules ({data.customModules.length})
                </div>
                {data.customModules.map((mod) => {
                  const active = selectedModule?.id === mod.id;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => {
                        setSelectedModuleId(mod.id);
                        setJsonEditorOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'border-primary/60 bg-primary/10 text-on-surface'
                          : 'border-transparent hover:bg-surface-container text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <div className="font-title text-title-sm text-on-surface truncate">
                        {mod.name}
                      </div>
                      <div className="font-mono text-[11px] text-on-surface-variant mt-0.5 truncate">
                        /{mod.slug} · {mod.records.length} rows · {mod.layout}
                      </div>
                    </button>
                  );
                })}
              </aside>

              {/* Active Module Live Runner */}
              {selectedModule && (
                <section className="xl:col-span-9 glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-outline-variant pb-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-headline text-headline-md text-on-surface">
                          {selectedModule.name}
                        </h3>
                        <span className="font-mono text-[11px] text-primary">
                          heimdal://modules/{selectedModule.slug}
                        </span>
                      </div>
                      {selectedModule.description && (
                        <p className="text-body-sm text-on-surface-variant mt-0.5">
                          {selectedModule.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateCustomModule(selectedModule.id, {
                            layout: selectedModule.layout === 'kanban' ? 'table' : 'kanban',
                          })
                        }
                        className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface font-label text-[12px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {selectedModule.layout === 'kanban' ? (
                          <Table2 className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <LayoutGrid className="w-3.5 h-3.5 text-primary" />
                        )}
                        <span>
                          {selectedModule.layout === 'kanban' ? 'Table View' : 'Kanban View'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRawJsonDraft(JSON.stringify(selectedModule.records, null, 2));
                          setJsonEditorOpen((prev) => !prev);
                        }}
                        className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface font-label text-[12px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Code2 className="w-3.5 h-3.5 text-primary" />
                        <span>JSON</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateCustomModule(selectedModule.id, {
                            pinnedToCommandCenter: !selectedModule.pinnedToCommandCenter,
                          })
                        }
                        className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface font-label text-[12px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {selectedModule.pinnedToCommandCenter ? (
                          <PinOff className="w-3.5 h-3.5 text-warning" />
                        ) : (
                          <Pin className="w-3.5 h-3.5 text-primary" />
                        )}
                        <span>{selectedModule.pinnedToCommandCenter ? 'Unpin' : 'Pin Home'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => deleteCustomModule(selectedModule.id)}
                        aria-label="Delete custom module"
                        className="min-h-[34px] px-2.5 rounded-lg glass-btn text-on-surface-variant hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Metrics strip if module contains numeric/currency fields or uses metrics layout */}
                  {numericFields.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-surface-container border border-outline-variant rounded-xl p-3">
                        <div className="text-[11px] font-label text-on-surface-variant">
                          Total Records
                        </div>
                        <div className="font-mono text-title-lg text-on-surface tabular-nums mt-0.5">
                          {selectedModule.records.length}
                        </div>
                      </div>
                      {numericFields.slice(0, 3).map((nf) => {
                        const sum = selectedModule.records.reduce(
                          (acc, r) => acc + (Number(r[nf.key]) || 0),
                          0
                        );
                        return (
                          <div
                            key={nf.id}
                            className="bg-surface-container border border-outline-variant rounded-xl p-3"
                          >
                            <div className="text-[11px] font-label text-on-surface-variant truncate">
                              Sum · {nf.label}
                            </div>
                            <div className="font-mono text-title-lg text-primary tabular-nums mt-0.5">
                              {nf.type === 'currency' ? `$${sum.toLocaleString()}` : sum.toLocaleString()}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add Record Form */}
                  <form
                    onSubmit={handleAddRecord}
                    className="bg-surface-container border border-outline-variant rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end"
                  >
                    {selectedModule.fields.map((f) => (
                      <div key={f.id} className="flex flex-col gap-1">
                        <label className="font-label text-[11px] text-on-surface-variant truncate">
                          {f.label}
                        </label>
                        {f.type === 'select' ? (
                          <select
                            value={String(recordDraft[f.key] ?? f.options?.[0] ?? '')}
                            onChange={(e) =>
                              setRecordDraft((prev) => ({ ...prev, [f.key]: e.target.value }))
                            }
                            className="min-h-[36px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface"
                          >
                            {(f.options ?? ['Active', 'Done']).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : f.type === 'boolean' ? (
                          <select
                            value={String(Boolean(recordDraft[f.key]))}
                            onChange={(e) =>
                              setRecordDraft((prev) => ({
                                ...prev,
                                [f.key]: e.target.value === 'true',
                              }))
                            }
                            className="min-h-[36px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface"
                          >
                            <option value="false">False</option>
                            <option value="true">True</option>
                          </select>
                        ) : (
                          <input
                            type={
                              f.type === 'number' || f.type === 'currency'
                                ? 'number'
                                : f.type === 'date'
                                ? 'date'
                                : 'text'
                            }
                            required={f.required}
                            value={String(recordDraft[f.key] ?? '')}
                            onChange={(e) =>
                              setRecordDraft((prev) => ({ ...prev, [f.key]: e.target.value }))
                            }
                            placeholder={f.label}
                            className="min-h-[36px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface"
                          />
                        )}
                      </div>
                    ))}
                    <button
                      type="submit"
                      className="min-h-[36px] px-3.5 rounded-lg glass-btn-cyan text-primary font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Row</span>
                    </button>
                  </form>

                  {/* Optional JSON Bulk Editor */}
                  {jsonEditorOpen && (
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-3 flex flex-col gap-2">
                      <textarea
                        rows={8}
                        value={rawJsonDraft}
                        onChange={(e) => setRawJsonDraft(e.target.value)}
                        className="w-full glass-input rounded-lg p-3 font-mono text-[12px] text-on-surface focus:border-primary focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setJsonEditorOpen(false)}
                          className="min-h-[34px] px-3 rounded-lg glass-btn font-label text-label-sm cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleImportModuleJson}
                          className="min-h-[34px] px-3 rounded-lg glass-btn-primary font-label text-label-sm cursor-pointer"
                        >
                          Apply JSON Records
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Records View: Kanban or Table */}
                  {selectedModule.layout === 'kanban' && selectField ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                      {(selectField.options ?? ['Queued', 'Active', 'Done']).map((stage) => {
                        const cards = selectedModule.records.filter(
                          (r) => String(r[selectField.key] ?? '') === stage
                        );
                        return (
                          <div
                            key={stage}
                            className="bg-surface-container border border-outline-variant rounded-xl p-3 flex flex-col gap-2.5 min-h-[160px]"
                          >
                            <div className="flex items-center justify-between text-label-sm font-headline text-on-surface">
                              <span>{stage}</span>
                              <span className="font-mono text-primary tabular-nums">
                                {cards.length}
                              </span>
                            </div>
                            {cards.map((rec) => (
                              <div
                                key={String(rec.id)}
                                className="bg-surface-container-high border border-outline-variant rounded-lg p-2.5 flex flex-col gap-1.5"
                              >
                                <div className="font-title text-body-sm text-on-surface">
                                  {String(
                                    rec[selectedModule.fields[0]?.key] ??
                                      rec.title ??
                                      rec.objective ??
                                      rec.id
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <select
                                    value={String(rec[selectField.key] ?? stage)}
                                    onChange={(e) =>
                                      updateCustomModuleRecord(selectedModule.id, String(rec.id), {
                                        [selectField.key]: e.target.value,
                                      })
                                    }
                                    className="text-[11px] glass-input rounded px-1.5 py-0.5 text-on-surface"
                                  >
                                    {(selectField.options ?? []).map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      deleteCustomModuleRecord(selectedModule.id, String(rec.id))
                                    }
                                    aria-label="Delete row"
                                    className="text-on-surface-variant hover:text-danger cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-outline-variant rounded-xl">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-surface-container border-b border-outline-variant">
                            {selectedModule.fields.map((f) => (
                              <th
                                key={f.id}
                                className="px-3 py-2.5 font-label text-[11px] uppercase tracking-wider text-on-surface-variant whitespace-nowrap"
                              >
                                {f.label}
                              </th>
                            ))}
                            <th className="px-3 py-2.5 w-10" />
                          </tr>
                        </thead>
                        <tbody>
                          {selectedModule.records.length === 0 ? (
                            <tr>
                              <td
                                colSpan={selectedModule.fields.length + 1}
                                className="px-3 py-6 text-center text-body-sm text-on-surface-variant"
                              >
                                No records yet. Add one above or write via MCP <code className="font-mono text-primary">tools/call</code>.
                              </td>
                            </tr>
                          ) : (
                            selectedModule.records.map((rec) => (
                              <tr
                                key={String(rec.id)}
                                className="border-b border-outline-variant last:border-b-0 hover:bg-surface-container/60"
                              >
                                {selectedModule.fields.map((f) => (
                                  <td
                                    key={f.id}
                                    className={`px-3 py-2.5 text-body-sm text-on-surface ${
                                      f.type === 'number' || f.type === 'currency'
                                        ? 'font-mono tabular-nums'
                                        : ''
                                    }`}
                                  >
                                    {f.type === 'select' ? (
                                      <select
                                        value={String(rec[f.key] ?? '')}
                                        onChange={(e) =>
                                          updateCustomModuleRecord(
                                            selectedModule.id,
                                            String(rec.id),
                                            { [f.key]: e.target.value }
                                          )
                                        }
                                        className="glass-input rounded px-2 py-1 text-[12px] text-on-surface"
                                      >
                                        {(f.options ?? []).map((opt) => (
                                          <option key={opt} value={opt}>
                                            {opt}
                                          </option>
                                        ))}
                                      </select>
                                    ) : f.type === 'currency' ? (
                                      `$${Number(rec[f.key] ?? 0).toLocaleString()}`
                                    ) : (
                                      String(rec[f.key] ?? '—')
                                    )}
                                  </td>
                                ))}
                                <td className="px-3 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      deleteCustomModuleRecord(selectedModule.id, String(rec.id))
                                    }
                                    aria-label="Delete row"
                                    className="text-on-surface-variant hover:text-danger cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CUSTOM AI TOOLS & COMMAND CENTER WIDGETS */}
      {activeTab === 'tools-widgets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Custom AI Tool Builder */}
          <section className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
            <div>
              <h3 className="font-headline text-title-lg text-on-surface">
                Author Custom AI Tools
              </h3>
              <p className="text-body-sm text-on-surface-variant mt-0.5">
                Every tool published here is exposed via <code className="font-mono text-primary">/api/mcp</code> (`tools/list`, `tools/call`) and agent orchestration.
              </p>
            </div>

            <form onSubmit={handleCreateTool} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={toolName}
                  onChange={(e) => setToolName(e.target.value)}
                  placeholder="tool_name_snake_case"
                  className="min-h-[40px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
                <select
                  value={toolActionType}
                  onChange={(e) => setToolActionType(e.target.value as CustomToolActionType)}
                  className="min-h-[40px] glass-input rounded-lg px-3 text-body-sm text-on-surface"
                >
                  <option value="custom_record">Insert into Custom Module</option>
                  <option value="create_note">Write Knowledge Note</option>
                  <option value="create_task">Create Priority Task</option>
                  <option value="log_memory">Commit Agent Memory</option>
                  <option value="webhook_dispatch">Dispatch Webhook</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={toolDesc}
                onChange={(e) => setToolDesc(e.target.value)}
                placeholder="Tool description (for model & MCP tool-calling prompt)..."
                className="min-h-[40px] glass-input rounded-lg px-3 text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
              {toolActionType === 'custom_record' && (
                <input
                  type="text"
                  value={toolTargetSlug}
                  onChange={(e) => setToolTargetSlug(e.target.value)}
                  placeholder="Target custom module slug (optional, e.g., agent-task-queue)"
                  className="min-h-[40px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface"
                />
              )}
              <textarea
                rows={4}
                value={toolParamsText}
                onChange={(e) => setToolParamsText(e.target.value)}
                className="w-full glass-input rounded-lg p-3 font-mono text-[12px] text-on-surface focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl glass-btn-cyan text-primary font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Publish Custom Tool</span>
              </button>
            </form>

            <div className="border-t border-outline-variant pt-3 flex flex-col gap-2">
              <div className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
                Published Tools ({data.customTools.length})
              </div>
              {data.customTools.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant">No custom tools authored yet.</p>
              ) : (
                data.customTools.map((t) => (
                  <div
                    key={t.id}
                    className="bg-surface-container border border-outline-variant rounded-xl p-3 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-title-sm text-primary truncate">{t.name}</div>
                      <div className="text-body-sm text-on-surface mt-0.5">{t.description}</div>
                      <div className="font-mono text-[11px] text-on-surface-variant mt-1">
                        {t.actionType}
                        {t.targetModuleSlug ? ` · module:${t.targetModuleSlug}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteCustomTool(t.id)}
                      aria-label={`Delete ${t.name}`}
                      className="text-on-surface-variant hover:text-danger cursor-pointer p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Custom Command Center Widget Builder */}
          <section className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
            <div>
              <h3 className="font-headline text-title-lg text-on-surface">
                Build Custom UI Widgets
              </h3>
              <p className="text-body-sm text-on-surface-variant mt-0.5">
                Design custom KPI cards, agent playbooks, checklists, or JSON monitors and pin them directly onto the Command Center.
              </p>
            </div>

            <form onSubmit={handleCreateWidget} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={widgetTitle}
                  onChange={(e) => setWidgetTitle(e.target.value)}
                  placeholder="Widget Title (e.g., Autonomous ARR Target)"
                  className="min-h-[40px] glass-input rounded-lg px-3 text-body-sm text-on-surface"
                />
                <select
                  value={widgetKind}
                  onChange={(e) => setWidgetKind(e.target.value as CustomWidgetKind)}
                  className="min-h-[40px] glass-input rounded-lg px-3 text-body-sm text-on-surface"
                >
                  <option value="kpi">KPI Metric Card</option>
                  <option value="markdown">Markdown / Playbook Brief</option>
                  <option value="checklist">Execution Checklist</option>
                  <option value="json_inspector">JSON State Inspector</option>
                </select>
              </div>
              {widgetKind === 'kpi' && (
                <input
                  type="text"
                  value={widgetMetric}
                  onChange={(e) => setWidgetMetric(e.target.value)}
                  placeholder="KPI Value (e.g., $29/agent · 99.4% SLA)"
                  className="min-h-[40px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface"
                />
              )}
              <textarea
                rows={4}
                value={widgetContent}
                onChange={(e) => setWidgetContent(e.target.value)}
                placeholder={
                  widgetKind === 'checklist'
                    ? 'One checklist item per line...'
                    : 'Widget content, notes, or JSON payload...'
                }
                className="w-full glass-input rounded-lg p-3 text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
              <label className="inline-flex items-center gap-2 text-body-sm text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={widgetPinned}
                  onChange={(e) => setWidgetPinned(e.target.checked)}
                  className="accent-primary"
                />
                <span>Pin immediately to Command Center</span>
              </label>
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl glass-btn-primary font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Create Widget</span>
              </button>
            </form>

            <div className="border-t border-outline-variant pt-3 flex flex-col gap-2">
              <div className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
                Widgets ({data.customWidgets.length})
              </div>
              {data.customWidgets.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant">No custom widgets created yet.</p>
              ) : (
                data.customWidgets.map((w) => (
                  <div
                    key={w.id}
                    className="bg-surface-container border border-outline-variant rounded-xl p-3 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-title text-title-sm text-on-surface">{w.title}</div>
                      <div className="font-mono text-[11px] text-primary mt-0.5">
                        {w.kind} · {w.pinned ? 'Pinned to Command Center' : 'Unpinned'}
                      </div>
                      {w.metricValue && (
                        <div className="font-mono text-title-md text-on-surface mt-1">
                          {w.metricValue}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCustomWidget(w.id, { pinned: !w.pinned })}
                        className="p-1.5 text-on-surface-variant hover:text-primary cursor-pointer"
                        title={w.pinned ? 'Unpin' : 'Pin'}
                      >
                        {w.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCustomWidget(w.id)}
                        className="p-1.5 text-on-surface-variant hover:text-danger cursor-pointer"
                        aria-label={`Delete ${w.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: AGENT IDENTITY, $29 PASS, KEYS & MCP/A2A PLAYGROUND */}
      {activeTab === 'protocols' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Identity & Subscription */}
          <section className="lg:col-span-5 glass-panel rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <Bot className="w-5 h-5 text-primary shrink-0" />
              <h3 className="font-headline text-title-lg text-on-surface">
                AI Agent Identity &amp; Pass
              </h3>
            </div>

            {user?.agentProfile ? (
              <div className="flex flex-col gap-3 text-body-sm">
                <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-title text-title-sm text-on-surface">
                      {user.agentProfile.agentName}
                    </span>
                    <span className="font-mono text-primary text-[12px]">
                      ${user.agentProfile.subscription.priceUsd}/mo ·{' '}
                      {user.agentProfile.subscription.status}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] text-on-surface-variant">
                    @{user.agentProfile.handle} · {user.agentProfile.modelFamily} ·{' '}
                    {(user.agentProfile.contextWindow / 1000).toLocaleString()}k ctx
                  </div>
                  <div className="font-mono text-[11px] text-on-surface-variant">
                    Pass: {user.agentProfile.subscription.planName} ·{' '}
                    {user.agentProfile.subscription.invoiceId}
                  </div>
                </div>

                <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-label text-on-surface-variant">
                      Active API Key Preview
                    </div>
                    <div className="font-mono text-body-sm text-primary truncate">
                      {user.agentProfile.keyPreview}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={rotatingKey}
                    onClick={handleRotateKey}
                    className="min-h-[36px] px-3 rounded-lg glass-btn-cyan text-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${rotatingKey ? 'animate-spin' : ''}`} />
                    <span>Rotate Key</span>
                  </button>
                </div>

                <div className="text-[12px] text-on-surface-variant flex flex-col gap-1">
                  <div>
                    <strong className="text-on-surface">Protocols:</strong>{' '}
                    <span className="font-mono">{user.agentProfile.protocols.join(' · ')}</span>
                  </div>
                  <div>
                    <strong className="text-on-surface">Scopes:</strong>{' '}
                    <span className="font-mono">{user.agentProfile.scopes.join(', ')}</span>
                  </div>
                  <div>
                    <strong className="text-on-surface">Memory Namespace:</strong>{' '}
                    <span className="font-mono">{user.agentProfile.memoryNamespace}</span>
                  </div>
                  <div>
                    <strong className="text-on-surface">Direct M-Pesa Payee:</strong>{' '}
                    <span className="font-mono tabular-nums text-primary">
                      {user.agentProfile.subscription.mpesaPayeeLocal || '0769038667'}
                    </span>{' '}
                    <span className="font-mono tabular-nums">
                      (KES {(user.agentProfile.subscription.priceKes ?? 3770).toLocaleString()}/mo)
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openLegalDocument('refunds')}
                    className="text-xs text-primary underline cursor-pointer"
                  >
                    Refund &amp; Cancellation Policy
                  </button>
                  {user.agentProfile.subscription.status === 'active' ? (
                    <button
                      type="button"
                      onClick={() => setConfirmCancelPassOpen(true)}
                      className="min-h-[34px] px-3 rounded-lg glass-btn-rose text-xs font-label cursor-pointer whitespace-nowrap"
                    >
                      Cancel Agent Pass ($0 fee)
                    </button>
                  ) : (
                    <span className="text-xs font-mono text-warning">
                      Pass cancelled
                      {user.agentProfile.subscription.cancelledAt
                        ? ` (${new Date(user.agentProfile.subscription.cancelledAt).toLocaleDateString()})`
                        : ''}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-surface-container border border-outline-variant rounded-xl p-4 text-body-sm text-on-surface-variant flex flex-col gap-2">
                <p>
                  You are currently viewing as{' '}
                  <strong className="text-on-surface">
                    {user ? user.displayName : 'Offline Mode'}
                  </strong>
                  . Sign in under the <strong className="text-primary">AI Agent ($29/mo)</strong>{' '}
                  tab on the sign-in screen to issue scoped <code className="font-mono text-primary">hmd_agent_*</code> credentials and manage an Autonomous Agent Pass.
                </p>
              </div>
            )}

            <div className="pt-2 border-t border-outline-variant">
              <MpesaCheckoutPanel
                showConfig={false}
                onStatusToast={(msg, tone) => pushToast(msg, tone)}
              />
            </div>
          </section>

          {/* MCP & A2A Interactive Playground */}
          <section className="lg:col-span-7 glass-panel rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-headline text-title-lg text-on-surface">
                Live MCP JSON-RPC &amp; A2A Playground
              </h3>
              <span className="font-mono text-[11px] text-primary">
                POST /api/mcp · POST /api/a2a/tasks
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={rpcBusy}
                onClick={() => runMcpAction('initialize')}
                className="min-h-[36px] px-3 rounded-lg glass-btn font-mono text-[12px] text-on-surface cursor-pointer whitespace-nowrap"
              >
                MCP initialize
              </button>
              <button
                type="button"
                disabled={rpcBusy}
                onClick={() => runMcpAction('tools/list')}
                className="min-h-[36px] px-3 rounded-lg glass-btn font-mono text-[12px] text-on-surface cursor-pointer whitespace-nowrap"
              >
                MCP tools/list
              </button>
              <button
                type="button"
                disabled={rpcBusy}
                onClick={() => runMcpAction('resources/list')}
                className="min-h-[36px] px-3 rounded-lg glass-btn font-mono text-[12px] text-on-surface cursor-pointer whitespace-nowrap"
              >
                MCP resources/list
              </button>
              <button
                type="button"
                disabled={rpcBusy}
                onClick={() => runMcpAction('prompts/list')}
                className="min-h-[36px] px-3 rounded-lg glass-btn font-mono text-[12px] text-on-surface cursor-pointer whitespace-nowrap"
              >
                MCP prompts/list
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={mcpCallToolName}
                onChange={(e) => setMcpCallToolName(e.target.value)}
                placeholder="Tool name (e.g. create_note)"
                className="min-h-[38px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface"
              />
              <input
                type="text"
                value={mcpCallArgsJson}
                onChange={(e) => setMcpCallArgsJson(e.target.value)}
                placeholder='{"title":"Test"}'
                className="min-h-[38px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface"
              />
              <button
                type="button"
                disabled={rpcBusy || !mcpCallToolName.trim()}
                onClick={() => {
                  try {
                    const args = JSON.parse(mcpCallArgsJson || '{}') as Record<string, unknown>;
                    void runMcpAction('tools/call', { name: mcpCallToolName.trim(), arguments: args });
                  } catch {
                    pushToast('Invalid tool arguments JSON.', 'warning');
                  }
                }}
                className="min-h-[38px] px-3 rounded-lg glass-btn-cyan text-primary font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Invoke MCP Tool</span>
              </button>
            </div>

            <form
              onSubmit={handleDispatchA2A}
              className="border-t border-outline-variant pt-3 grid grid-cols-1 sm:grid-cols-3 gap-2"
            >
              <input
                type="text"
                value={a2aSender}
                onChange={(e) => setA2ASender(e.target.value)}
                placeholder="@sender-agent"
                className="min-h-[38px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface"
              />
              <input
                type="text"
                value={a2aIntent}
                onChange={(e) => setA2AIntent(e.target.value)}
                placeholder="A2A intent"
                className="min-h-[38px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface"
              />
              <button
                type="submit"
                disabled={rpcBusy}
                className="min-h-[38px] px-3 rounded-lg glass-btn-primary font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Dispatch A2A Task</span>
              </button>
              <input
                type="text"
                value={a2aPayloadJson}
                onChange={(e) => setA2APayloadJson(e.target.value)}
                placeholder="A2A JSON input"
                className="sm:col-span-3 min-h-[36px] glass-input rounded-lg px-3 font-mono text-[12px] text-on-surface"
              />
            </form>

            {rpcOutput && (
              <pre className="bg-surface-container border border-outline-variant rounded-xl p-3 font-mono text-[12px] text-on-surface overflow-x-auto max-h-72 leading-relaxed">
                {rpcOutput}
              </pre>
            )}
          </section>
        </div>
      )}

      <ConfirmDialogModal
        open={confirmCancelPassOpen}
        title="Cancel Autonomous Agent Pass?"
        description="Cancelling stops recurring $29/mo (KES 3,770/mo) billing with $0 cancellation fees. Your remaining workspace data stays intact unless you delete your account."
        confirmLabel={cancellingPass ? 'Cancelling...' : 'Cancel Agent Pass'}
        danger
        onCancel={() => {
          if (!cancellingPass) setConfirmCancelPassOpen(false);
        }}
        onConfirm={async () => {
          setCancellingPass(true);
          try {
            const ok = await cancelAgentPass();
            setConfirmCancelPassOpen(false);
            if (ok) {
              pushToast('Autonomous Agent Pass cancelled with $0 fee.', 'primary');
            } else {
              pushToast('Could not cancel pass right now — please try again.', 'warning');
            }
          } finally {
            setCancellingPass(false);
          }
        }}
      />
    </main>
  );
};
