import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Brain,
  Check,
  Edit3,
  FileText,
  Mic,
  MicOff,
  Paperclip,
  Play,
  Plus,
  Search,
  Send,
  Shield,
  Sparkles,
  Trash2,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  AGENT_PROVIDERS,
  DEFAULT_AGENT_SETTINGS,
  getProviderDefinition,
  resolveAgentApiUrl,
  type AgentProviderId,
  type AgentProviderStatus,
} from '../lib/agentProviders';
import {
  buildUnifiedContextSnapshot,
  executeUnifiedToolCall,
  processOrchestratedToolCalls,
  streamAgentTurn,
} from '../lib/aiOrchestratorClient';
import { GeminiLiveVoiceClient } from '../lib/liveVoiceClient';
import { executeAgentToolCalls } from '../lib/agentExecutor';
import {
  AI_PERMISSION_LEVELS,
  AIMemoryCategory,
  AgentId,
  OrchestrationStep,
  PendingToolApproval,
} from '../types/neuralTrack';
import { MarkdownRenderer } from '../components/ui/MarkdownRenderer';
import { BarChart } from '../components/ui/SimpleCharts';
import { ConfirmDialogModal, EmptyState } from '../components/ui/UiPrimitives';

const AGENT_META: { id: AgentId; label: string; specialty: string }[] = [
  { id: 'executive', label: 'Executive Orchestrator', specialty: 'Routing, planning & tasks' },
  { id: 'business-intelligence', label: 'Business Intelligence', specialty: 'Ventures, KPIs & ideas' },
  { id: 'research', label: 'Research & Synthesis', specialty: 'Notes, docs & knowledge' },
  { id: 'academic', label: 'Academic & Study', specialty: 'Units, exams & flashcards' },
  { id: 'finance', label: 'Financial Intelligence', specialty: 'Read-only KES & budgets' },
  { id: 'wellness', label: 'Wellness & Fitness', specialty: 'Workouts (kg), sleep & habits' },
  { id: 'crm-client', label: 'CRM & Client Ops', specialty: '11-stage pipeline & outreach' },
];

const MEMORY_CATEGORIES: AIMemoryCategory[] = [
  'user_preferences',
  'long_term_goals',
  'active_projects',
  'business_information',
  'important_contacts',
  'decisions',
  'ongoing_plans',
  'frequent_workflows',
  'historical_context',
];

export const IntelligenceView: React.FC = () => {
  const workspace = useWorkspace();
  const v2 = useHeimdalV2();
  const { data } = v2;
  const agentConfig = workspace.state.settings.agent ?? DEFAULT_AGENT_SETTINGS;

  const [subTab, setSubTab] = useState<'chat' | 'memory' | 'usage'>('chat');
  const [threadSearch, setThreadSearch] = useState('');
  const [promptInput, setPromptInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamDraft, setStreamDraft] = useState('');
  const [liveSteps, setLiveSteps] = useState<OrchestrationStep[]>([]);
  const [providerStatuses, setProviderStatuses] = useState<AgentProviderStatus[]>([]);
  const [connTestResult, setConnTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingConn, setTestingConn] = useState(false);

  // Voice & attachments
  const [attachedFiles, setAttachedFiles] = useState<
    { name: string; mimeType: string; sizeBytes: number; excerpt?: string; file: File }[]
  >([]);
  const [liveVoiceStatus, setLiveVoiceStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [contextPickerOpen, setContextPickerOpen] = useState(false);

  // Thread edit/delete state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [deleteConvId, setDeleteConvId] = useState<string | null>(null);

  // Memory form
  const [memTitle, setMemTitle] = useState('');
  const [memCategory, setMemCategory] = useState<AIMemoryCategory>('active_projects');
  const [memContent, setMemContent] = useState('');
  const [memSource, setMemSource] = useState('User-provided fact');

  const liveClientRef = useRef<GeminiLiveVoiceClient | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeConv =
    data.conversations.find((c) => c.id === data.activeConversationId) ?? data.conversations[0];

  const activeProvider: AgentProviderId = (activeConv?.providerId as AgentProviderId) || agentConfig.provider;
  const providerDef = getProviderDefinition(activeProvider);
  const activeModel = activeConv?.modelId || agentConfig.model || providerDef.models[0].id;
  const activeAgent: AgentId = activeConv?.agentId || data.preferences.defaultAgentId || 'executive';

  useEffect(() => {
    fetch(resolveAgentApiUrl('/api/agent/providers', agentConfig.apiBaseUrl))
      .then((r) => (r.ok ? r.json() : null))
      .then((res: { providers?: AgentProviderStatus[] } | null) => {
        if (res?.providers) setProviderStatuses(res.providers);
      })
      .catch(() => {});
  }, [agentConfig.apiBaseUrl]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.messages.length, streamDraft]);

  useEffect(() => {
    return () => {
      liveClientRef.current?.disconnect();
    };
  }, []);

  const filteredConversations = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    return data.conversations.filter(
      (c) => !q || c.title.toLowerCase().includes(q)
    );
  }, [data.conversations, threadSearch]);

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnTestResult(null);
    try {
      const res = await fetch(
        resolveAgentApiUrl('/api/agent/test-connection', agentConfig.apiBaseUrl),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: activeProvider, model: activeModel }),
        }
      );
      const json = (await res.json()) as { ok: boolean; message: string };
      setConnTestResult(json);
    } catch (err) {
      setConnTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Network error testing connection.',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    const next: typeof attachedFiles = [];
    for (const f of list.slice(0, 4)) {
      let excerpt: string | undefined;
      if (f.type.startsWith('text/') || /\.(md|txt|csv|json|ts|py)$/i.test(f.name)) {
        excerpt = (await f.text()).slice(0, 12000);
      }
      next.push({ name: f.name, mimeType: f.type || 'application/octet-stream', sizeBytes: f.size, excerpt, file: f });
    }
    setAttachedFiles((prev) => [...prev, ...next].slice(0, 6));
    e.target.value = '';
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = promptInput.trim();
    if ((!text && attachedFiles.length === 0) || !activeConv || streaming) return;

    setPromptInput('');
    const currentFiles = [...attachedFiles];
    setAttachedFiles([]);

    v2.appendMessageToConversation(activeConv.id, {
      role: 'user',
      agentId: activeAgent,
      content: text || `Attached ${currentFiles.map((f) => f.name).join(', ')}`,
      attachments: currentFiles.map((f) => ({
        name: f.name,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        excerpt: f.excerpt,
      })),
    });

    setStreaming(true);
    setStreamDraft('');
    setLiveSteps([
      {
        id: 'step-init',
        agentId: activeAgent,
        agentName: AGENT_META.find((a) => a.id === activeAgent)?.label ?? 'Orchestrator',
        action: 'Assembling grounded workspace context',
        status: 'completed',
        timestamp: new Date().toISOString(),
      },
    ]);

    try {
      const snapshot = buildUnifiedContextSnapshot(
        workspace,
        v2,
        activeConv.excludedContextIds
      );

      // Attach explicitly selected context items
      const extraContext = activeConv.attachedContext.map((c) => `${c.type}: ${c.label}`).join('; ');

      const historyMsgs = [
        ...activeConv.messages.slice(-14).map((m) => ({
          id: m.id,
          role: (m.role === 'system' ? 'assistant' : m.role) as 'user' | 'assistant',
          text: m.content,
        })),
        {
          id: `u_${Date.now()}`,
          role: 'user' as const,
          text: extraContext ? `[Pinned Context: ${extraContext}]\n\n${text}` : text,
          attachments: currentFiles.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            textContent: f.excerpt,
          })),
        },
      ];

      const result = await streamAgentTurn(
        {
          provider: activeProvider,
          model: activeModel,
          agentId: activeAgent,
          agentConfig: { ...agentConfig, provider: activeProvider, model: activeModel },
          workspaceContext: snapshot,
          messages: historyMsgs,
        },
        (chunk) => setStreamDraft((prev) => prev + chunk),
        (step) =>
          setLiveSteps((prev) => [
            ...prev,
            {
              id: `step-${prev.length + 1}`,
              agentId: step.agentId,
              agentName: AGENT_META.find((a) => a.id === step.agentId)?.label ?? step.agentId,
              action: step.action,
              status: step.status === 'running' ? 'running' : 'completed',
              timestamp: new Date().toISOString(),
            },
          ])
      );

      let executedSummary: { name: string; ok: boolean; summary: string }[] = [];
      let pendingApprovals: PendingToolApproval[] = [];
      if (result.toolCalls && result.toolCalls.length > 0) {
        const outcome = await processOrchestratedToolCalls(
          result.toolCalls,
          workspace,
          v2,
          currentFiles.map((f) => f.file)
        );
        executedSummary = outcome.executed.map((ex) => ({
          name: ex.name,
          ok: ex.ok,
          summary: ex.summary,
        }));
        pendingApprovals = outcome.pendingApprovals;
      }

      const sources = [
        ...(activeConv.attachedContext.map((c) => ({
          id: c.id,
          title: c.label,
          module: c.type,
        }))),
      ];

      v2.appendMessageToConversation(activeConv.id, {
        role: 'assistant',
        agentId: result.agentUsed,
        content:
          result.replyText ||
          (executedSummary.length > 0
            ? executedSummary.map((s) => `- ${s.summary}`).join('\n')
            : 'Completed.'),
        providerLabel: providerDef.name,
        modelLabel: result.modelUsed,
        sources,
        steps: [
          ...liveSteps.map((s) => ({ ...s, status: 'completed' as const })),
          ...(result.handoffReason
            ? [
                {
                  id: `handoff-${Date.now()}`,
                  agentId: result.agentUsed,
                  agentName: AGENT_META.find((a) => a.id === result.agentUsed)?.label ?? result.agentUsed,
                  action: result.handoffReason,
                  status: 'completed' as const,
                  timestamp: new Date().toISOString(),
                },
              ]
            : []),
        ],
        toolResults: executedSummary,
        pendingApprovals,
        tokenEstimate: result.usage.inputTokens + result.usage.outputTokens,
      });

      v2.logAIUsage({
        providerId: result.providerUsed,
        modelId: result.modelUsed,
        agentId: result.agentUsed,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        estimatedCostUsd: result.usage.estimatedCostUsd,
        latencyMs: result.usage.latencyMs,
        status: 'ok',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI provider.';
      v2.appendMessageToConversation(activeConv.id, {
        role: 'assistant',
        agentId: activeAgent,
        content: `Provider response unavailable: ${msg}`,
        providerLabel: providerDef.name,
        modelLabel: activeModel,
      });
      v2.logAIUsage({
        providerId: activeProvider,
        modelId: activeModel,
        agentId: activeAgent,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: 0,
        status: 'error',
      });
    } finally {
      setStreaming(false);
      setStreamDraft('');
    }
  };

  const handleApprovalDecision = async (
    msgId: string,
    approval: PendingToolApproval,
    decision: 'approved' | 'rejected'
  ) => {
    if (!activeConv) return;
    const msg = activeConv.messages.find((m) => m.id === msgId);
    if (!msg) return;

    const updatedApprovals = (msg.pendingApprovals ?? []).map((p) =>
      p.id === approval.id ? { ...p, status: decision } : p
    );

    if (decision === 'approved') {
      const exec = await executeUnifiedToolCall(
        { id: approval.id, name: approval.toolName, args: approval.args },
        workspace,
        v2
      );
      v2.recordAuditLog({
        actor: 'user',
        action: approval.toolName,
        resourceType: 'ai_tool',
        permissionLevel: data.preferences.aiPermissionLevel,
        status: exec.ok ? 'success' : 'failed',
        detail: exec.summary,
      });
      v2.updateMessageInConversation(activeConv.id, msgId, {
        pendingApprovals: updatedApprovals,
        toolResults: [
          ...(msg.toolResults ?? []),
          { name: exec.name, ok: exec.ok, summary: exec.summary },
        ],
      });
      workspace.pushToast(exec.summary, exec.ok ? 'success' : 'warning');
    } else {
      v2.recordAuditLog({
        actor: 'user',
        action: approval.toolName,
        resourceType: 'ai_tool',
        permissionLevel: data.preferences.aiPermissionLevel,
        status: 'denied',
        detail: JSON.stringify(approval.args).slice(0, 120),
      });
      v2.updateMessageInConversation(activeConv.id, msgId, {
        pendingApprovals: updatedApprovals,
      });
    }
  };

  const toggleLiveVoice = async () => {
    if (liveVoiceStatus === 'connected' || liveVoiceStatus === 'connecting') {
      liveClientRef.current?.disconnect();
      setLiveVoiceStatus('idle');
      return;
    }

    const client = new GeminiLiveVoiceClient({
      apiBaseUrl: agentConfig.apiBaseUrl,
      onStatusChange: (status: string) => {
        setLiveVoiceStatus(status === 'error' ? 'error' : status === 'connected' ? 'connected' : status === 'connecting' ? 'connecting' : 'idle');
      },
      onTranscript: (_role: string, text: string) => {
        setLiveTranscript(text);
      },
      onError: (message: string) => {
        workspace.pushToast(message, 'warning');
      },
      onToolCalls: async (calls: { id: string; name: string; args: Record<string, unknown> }[]) => {
        const res = await executeAgentToolCalls(calls, workspace);
        res.forEach((r) => workspace.pushToast(r.summary, r.ok ? 'success' : 'warning'));
        return res.map((r) => ({ id: r.id, name: r.name, result: r.result }));
      },
    });
    liveClientRef.current = client;
    await client.connect(
      { ...agentConfig, voiceName: agentConfig.voiceName },
      buildUnifiedContextSnapshot(workspace, v2)
    );
  };

  const speakMessage = async (text: string) => {
    try {
      const res = await fetch(resolveAgentApiUrl('/api/ai/tts', agentConfig.apiBaseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 1000), voiceName: agentConfig.voiceName }),
      });
      if (res.ok) {
        const dataJson = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (dataJson.audioBase64) {
          const audio = new Audio(`data:${dataJson.mimeType};base64,${dataJson.audioBase64}`);
          void audio.play();
          return;
        }
      }
    } catch {
      // Fallback to browser Web Speech synthesis
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.slice(0, 800));
      window.speechSynthesis.speak(utter);
    }
  };

  // Usage metrics aggregation
  const usageByProvider = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of data.usageRecords) {
      map.set(u.providerId, (map.get(u.providerId) ?? 0) + u.inputTokens + u.outputTokens);
    }
    return Array.from(map.entries()).map(([label, value]) => ({
      label,
      value,
      color: 'var(--color-primary)',
    }));
  }, [data.usageRecords]);

  const totalCostUsd = data.usageRecords.reduce((s, r) => s + r.estimatedCostUsd, 0);

  return (
    <main className="flex-1 min-w-0 p-4 lg:p-gutter-xl flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">
            AI Intelligence &amp; Multi-Agent Orchestrator
          </h1>
          <p className="text-body-sm text-on-surface-variant">
            7 specialized domain agents, multi-provider routing, persistent memory, tool approvals, and voice mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => workspace.setActiveRoute('settings')}
            className="px-3 py-1.5 rounded-lg glass-tint-cyan text-xs font-mono text-primary inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>{AI_PERMISSION_LEVELS[data.preferences.aiPermissionLevel].label}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              subTab === 'chat' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Conversations
          </button>
          <button
            type="button"
            onClick={() => setSubTab('memory')}
            className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              subTab === 'memory' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            AI Memory ({data.memories.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('usage')}
            className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              subTab === 'usage' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Usage &amp; Cost
          </button>
        </div>
      </header>

      {subTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[600px]">
          {/* Left Thread Sidebar */}
          <aside className="lg:col-span-3 glass-panel rounded-xl p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-title text-title-sm text-on-surface">Threads</span>
              <button
                type="button"
                onClick={() => v2.createConversation(activeAgent)}
                className="px-2.5 py-1 rounded-lg glass-btn-primary text-on-primary text-xs font-label inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Filter threads..."
                className="w-full glass-input rounded-lg pl-8 pr-3 py-1.5 text-xs text-on-surface"
              />
            </div>

            <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[480px]">
              {filteredConversations.map((c) => {
                const isSelected = c.id === activeConv?.id;
                return (
                  <div
                    key={c.id}
                    className={`rounded-lg p-2.5 flex items-start justify-between gap-2 transition-colors ${
                      isSelected ? 'glass-tint-cyan border border-primary/40' : 'hover:bg-surface-container'
                    }`}
                  >
                    {renamingId === c.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (renameText.trim()) v2.renameConversation(c.id, renameText);
                          setRenamingId(null);
                        }}
                        className="flex-1 flex gap-1"
                      >
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          autoFocus
                          className="flex-1 glass-input rounded px-2 py-0.5 text-xs"
                        />
                        <button type="submit" className="text-primary cursor-pointer">
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => v2.setActiveConversation(c.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="font-label text-xs text-on-surface truncate">{c.title}</p>
                        <p className="font-mono text-[10px] text-on-surface-variant mt-0.5">
                          {c.agentId} · {c.messages.length} msgs
                        </p>
                      </button>
                    )}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(c.id);
                          setRenameText(c.title);
                        }}
                        title="Rename conversation"
                        className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      {data.conversations.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setDeleteConvId(c.id)}
                          title="Delete conversation"
                          className="p-1 text-on-surface-variant hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Center Intelligence Workspace */}
          <section className="lg:col-span-9 glass-panel rounded-xl p-4 flex flex-col gap-3 min-w-0">
            {/* Orchestrator & Provider Control Bar */}
            <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-outline-variant">
              <select
                aria-label="Active Specialized Agent"
                value={activeAgent}
                onChange={(e) =>
                  activeConv && v2.updateConversationMeta(activeConv.id, { agentId: e.target.value as AgentId })
                }
                className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
              >
                {AGENT_META.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.specialty})
                  </option>
                ))}
              </select>

              <select
                aria-label="Active Provider"
                value={activeProvider}
                onChange={(e) => {
                  const nextProv = e.target.value as AgentProviderId;
                  const def = getProviderDefinition(nextProv);
                  if (activeConv) {
                    v2.updateConversationMeta(activeConv.id, {
                      providerId: nextProv,
                      modelId: def.models[0]?.id ?? '',
                    });
                  }
                }}
                className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
              >
                {AGENT_PROVIDERS.map((p) => {
                  const st = providerStatuses.find((s) => s.id === p.id);
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} {st ? (st.configured ? '[Ready]' : '[No Key]') : ''}
                    </option>
                  );
                })}
              </select>

              <select
                aria-label="Active Model"
                value={activeModel}
                onChange={(e) =>
                  activeConv && v2.updateConversationMeta(activeConv.id, { modelId: e.target.value })
                }
                className="glass-input rounded-lg px-2.5 py-1.5 font-mono text-xs text-on-surface"
              >
                {providerDef.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={testingConn}
                onClick={handleTestConnection}
                className="px-2.5 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer"
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>{testingConn ? 'Testing...' : 'Test Connection'}</span>
              </button>

              <button
                type="button"
                onClick={() => setContextPickerOpen((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Context ({activeConv?.attachedContext.length ?? 0})</span>
              </button>

              <button
                type="button"
                onClick={toggleLiveVoice}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-label inline-flex items-center gap-1 cursor-pointer ml-auto ${
                  liveVoiceStatus === 'connected'
                    ? 'glass-btn-rose text-danger animate-pulse'
                    : 'glass-btn-cyan text-primary'
                }`}
              >
                {liveVoiceStatus === 'connected' ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>
                  {liveVoiceStatus === 'connected'
                    ? 'Stop Live Voice'
                    : liveVoiceStatus === 'connecting'
                    ? 'Connecting...'
                    : 'Live Voice'}
                </span>
              </button>
            </div>

            {connTestResult && (
              <div
                className={`px-3 py-2 rounded-lg text-xs flex items-center justify-between ${
                  connTestResult.ok ? 'glass-tint-emerald' : 'glass-tint-amber'
                }`}
              >
                <span>{connTestResult.message}</span>
                <button type="button" onClick={() => setConnTestResult(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {liveTranscript && (
              <div className="glass-tint-cyan rounded-lg px-3 py-1.5 text-xs font-mono">
                Voice transcript: {liveTranscript}
              </div>
            )}

            {/* Context Attachment Picker */}
            {contextPickerOpen && activeConv && (
              <div className="glass-tint-slate rounded-lg p-3 flex flex-col gap-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-title text-on-surface">
                    Pin Specific Context Entities for This Thread
                  </span>
                  <button type="button" onClick={() => setContextPickerOpen(false)} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ...workspace.state.ventures.map((v) => ({ id: v.id, type: 'Venture', label: v.name })),
                    ...data.crmContacts.slice(0, 6).map((c) => ({ id: c.id, type: 'CRM', label: c.name })),
                    ...data.notes.slice(0, 6).map((n) => ({ id: n.id, type: 'Note', label: n.title })),
                  ].map((item) => {
                    const attached = activeConv.attachedContext.some((a) => a.id === item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          const next = attached
                            ? activeConv.attachedContext.filter((a) => a.id !== item.id)
                            : [...activeConv.attachedContext, item];
                          v2.updateConversationMeta(activeConv.id, { attachedContext: next });
                        }}
                        className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${
                          attached
                            ? 'glass-btn-cyan border-primary text-primary'
                            : 'glass-btn border-outline-variant text-on-surface-variant'
                        }`}
                      >
                        {item.type}: {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Messages Timeline */}
            <div className="flex-1 overflow-y-auto flex flex-col gap-3 min-h-[340px] max-h-[52vh] pr-1">
              {(!activeConv || activeConv.messages.length === 0) && !streaming && (
                <EmptyState
                  title="Ready for Multi-Agent Operations"
                  description="Ask about daily priorities, analyze KES cash flow, inspect CRM deals, summarize uploaded docs, or issue structured workspace commands."
                />
              )}

              {activeConv?.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl p-3.5 flex flex-col gap-2 ${
                    msg.role === 'user'
                      ? 'bg-primary-container/40 border border-primary/30 ml-auto max-w-[88%]'
                      : 'glass-panel border border-outline-variant mr-auto max-w-[95%]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-on-surface-variant">
                    <span>
                      {msg.role === 'user'
                        ? 'You'
                        : `${AGENT_META.find((a) => a.id === msg.agentId)?.label ?? msg.agentId} · ${msg.modelLabel ?? ''}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => speakMessage(msg.content)}
                          title="Read response aloud"
                          className="text-on-surface-variant hover:text-primary cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  </div>

                  {/* Orchestration Steps */}
                  {msg.steps && msg.steps.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {msg.steps.map((s) => (
                        <span
                          key={s.id}
                          className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono"
                        >
                          {s.agentName}: {s.action}
                        </span>
                      ))}
                    </div>
                  )}

                  <MarkdownRenderer content={msg.content} />

                  {/* Executed Tools */}
                  {msg.toolResults && msg.toolResults.length > 0 && (
                    <div className="flex flex-col gap-1 pt-2 border-t border-outline-variant">
                      {msg.toolResults.map((tr, i) => (
                        <div
                          key={i}
                          className={`text-xs px-2.5 py-1.5 rounded font-mono ${
                            tr.ok ? 'glass-tint-emerald' : 'glass-tint-amber'
                          }`}
                        >
                          [{tr.name}] {tr.summary}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Interactive Approval Requests */}
                  {msg.pendingApprovals && msg.pendingApprovals.length > 0 && (
                    <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
                      {msg.pendingApprovals.map((app) => (
                        <div key={app.id} className="glass-tint-amber rounded-lg p-3 flex flex-col gap-2">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="font-semibold">Approval Required: {app.toolName}</span>
                            <span className="uppercase">{app.status}</span>
                          </div>
                          <p className="text-xs text-on-surface-variant">{app.reason}</p>
                          <pre className="text-[11px] font-mono bg-surface-container p-2 rounded overflow-x-auto">
                            {JSON.stringify(app.args, null, 2)}
                          </pre>
                          {app.status === 'pending' && (
                            <div className="flex gap-2 justify-end">
                              <button
                                type="button"
                                onClick={() => handleApprovalDecision(msg.id, app, 'rejected')}
                                className="px-3 py-1 rounded glass-btn text-xs cursor-pointer"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApprovalDecision(msg.id, app, 'approved')}
                                className="px-3 py-1 rounded glass-btn-primary text-on-primary text-xs inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                <span>Approve &amp; Execute</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="text-[11px] text-on-surface-variant pt-1">
                      Sources: {msg.sources.map((s) => `${s.module}: ${s.title}`).join(' · ')}
                    </div>
                  )}
                </div>
              ))}

              {streaming && (
                <div className="glass-panel rounded-xl p-3.5 border border-primary/40 flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-xs font-mono text-primary">
                    <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                    <span>Streaming orchestrated response...</span>
                  </div>
                  {liveSteps.map((s) => (
                    <span key={s.id} className="text-[11px] font-mono text-on-surface-variant">
                      • {s.agentName}: {s.action}
                    </span>
                  ))}
                  {streamDraft && <MarkdownRenderer content={streamDraft} />}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
              {attachedFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {attachedFiles.map((f, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-surface-container text-xs font-mono"
                    >
                      <span>{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachedFiles((p) => p.filter((_, i) => i !== idx))}
                        className="cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach document or text file"
                  className="h-10 w-10 rounded-lg glass-btn inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".txt,.md,.csv,.json,.pdf,.ts,.py"
                  onChange={handleAttachFiles}
                  className="hidden"
                />
                <textarea
                  rows={2}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={`Ask ${AGENT_META.find((a) => a.id === activeAgent)?.label}... (Enter to send)`}
                  className="flex-1 glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface resize-none focus:border-primary focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={streaming}
                  className="h-10 px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {subTab === 'memory' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!memTitle.trim() || !memContent.trim()) return;
              v2.addMemoryItem({
                category: memCategory,
                title: memTitle.trim(),
                content: memContent.trim(),
                sourceRef: memSource.trim() || 'Manual entry',
                confidence: 1,
                relevance: 1,
              });
              setMemTitle('');
              setMemContent('');
              workspace.pushToast('Added AI persistent memory.', 'success');
            }}
            className="glass-panel rounded-xl p-4 flex flex-col gap-3 h-fit"
          >
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">Store Persistent Memory</h2>
            </div>
            <select
              value={memCategory}
              onChange={(e) => setMemCategory(e.target.value as AIMemoryCategory)}
              className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
            >
              {MEMORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={memTitle}
              onChange={(e) => setMemTitle(e.target.value)}
              placeholder="Memory title (e.g. Q4 Revenue Goal)"
              className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
            />
            <textarea
              rows={3}
              required
              value={memContent}
              onChange={(e) => setMemContent(e.target.value)}
              placeholder="Exact fact, preference, or constraint to retain..."
              className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
            />
            <input
              type="text"
              value={memSource}
              onChange={(e) => setMemSource(e.target.value)}
              placeholder="Source reference"
              className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface"
            />
            <button
              type="submit"
              className="py-2 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer"
            >
              Save Memory
            </button>
          </form>

          <section className="lg:col-span-2 glass-panel rounded-xl p-4 flex flex-col gap-3">
            <h2 className="font-title text-title-sm text-on-surface">
              Categorized AI Memories ({data.memories.length})
            </h2>
            {data.memories.length === 0 ? (
              <EmptyState
                title="No Stored Memories Yet"
                description="Store standing preferences, key decisions, and strategic context so all 7 agents remain grounded across conversations."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.memories.map((m) => (
                  <div key={m.id} className="glass-tint-slate rounded-lg p-3 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase text-primary">
                        {m.category.replace(/_/g, ' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => v2.deleteMemoryItem(m.id)}
                        className="text-on-surface-variant hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <h3 className="font-title text-title-sm text-on-surface">{m.title}</h3>
                    <p className="text-body-sm text-on-surface-variant">{m.content}</p>
                    <p className="font-mono text-[10px] text-on-surface-variant mt-auto pt-1">
                      Source: {m.sourceRef} · Conf {Math.round(m.confidence * 100)}%
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'usage' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-primary" />
                <h2 className="font-title text-title-sm text-on-surface">
                  Token Usage by Provider
                </h2>
              </div>
              <span className="font-mono text-sm text-on-surface tabular-nums">
                Est. Total: ${totalCostUsd.toFixed(4)}
              </span>
            </div>
            <BarChart data={usageByProvider} />
          </section>

          <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
            <h2 className="font-title text-title-sm text-on-surface">
              Recent Execution &amp; Latency Log ({data.usageRecords.length})
            </h2>
            {data.usageRecords.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">
                No AI inference calls logged in this session yet.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-64">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant text-on-surface-variant">
                      <th className="py-1.5 pr-2">Agent</th>
                      <th className="py-1.5 pr-2">Model</th>
                      <th className="py-1.5 pr-2">Tokens</th>
                      <th className="py-1.5 pr-2">Latency</th>
                      <th className="py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.usageRecords.slice(0, 20).map((u) => (
                      <tr key={u.id} className="border-b border-outline-variant/40 font-mono">
                        <td className="py-1.5 pr-2">{u.agentId}</td>
                        <td className="py-1.5 pr-2 truncate max-w-[140px]">{u.modelId}</td>
                        <td className="py-1.5 pr-2 tabular-nums">{u.inputTokens + u.outputTokens}</td>
                        <td className="py-1.5 pr-2 tabular-nums">{u.latencyMs}ms</td>
                        <td className="py-1.5">{u.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialogModal
        open={Boolean(deleteConvId)}
        title="Delete Conversation?"
        description="This removes all messages and approval history inside this conversation thread."
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteConvId(null)}
        onConfirm={() => {
          if (deleteConvId) v2.deleteConversation(deleteConvId);
          setDeleteConvId(null);
        }}
      />
    </main>
  );
};
