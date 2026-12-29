import React, { useEffect, useState } from 'react';
import {
  Workflow,
  PlugZap,
  Play,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Power,
  Send,
} from 'lucide-react';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useSectionNav } from '../context/SectionNavContext';
import { AutomationWorkflow } from '../types/neuralTrack';
import { authorizedAgentFetch } from '../lib/ai/aiApiClient';

interface ServerIntegrationInfo {
  id: string;
  name: string;
  category: string;
  status: 'configured' | 'oauth_client_ready' | 'awaiting_credentials';
  envVars: string[];
  description: string;
}

const TRIGGER_EVENTS: { id: AutomationWorkflow['triggerEvent']; label: string }[] = [
  { id: 'task.completed', label: 'Task Completed' },
  { id: 'lead.created', label: 'New CRM Lead Created' },
  { id: 'briefing.generated', label: 'Daily Briefing Generated' },
  { id: 'opportunity.shortlisted', label: 'Opportunity Shortlisted' },
  { id: 'client.followup_due', label: 'Client Follow-Up Due' },
  { id: 'capture.approved', label: 'Universal Capture Approved' },
];

export const AutomationsView: React.FC = () => {
  const { pushToast } = useWorkspace();
  const { googleUser, needsGoogleAuth: googleNeedsAuth } = useGoogleWorkspace();
  const googleConnected = Boolean(googleUser);
  const {
    data,
    addAutomationWorkflow,
    updateAutomationWorkflow,
    deleteAutomationWorkflow,
    triggerAutomationEvent,
  } = useHeimdalV2();

  const { subTabs, setSubTab } = useSectionNav();
  const tab = subTabs.automations;
  const setTab = (next: 'workflows' | 'integrations') => setSubTab('automations', next);
  const [serverIntegrations, setServerIntegrations] = useState<ServerIntegrationInfo[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>({});

  // Workflow creator
  const [wfName, setWfName] = useState('');
  const [wfTrigger, setWfTrigger] =
    useState<AutomationWorkflow['triggerEvent']>('lead.created');
  const [wfCondField, setWfCondField] = useState('');
  const [wfCondVal, setWfCondVal] = useState('');
  const [wfAction, setWfAction] =
    useState<AutomationWorkflow['actionType']>('create_notification');
  const [wfN8nUrl, setWfN8nUrl] = useState('');
  const [wfMessage, setWfMessage] = useState('');

  // Quick n8n Webhook Dispatcher
  const [n8nPath, setN8nPath] = useState('');
  const [n8nPayload, setN8nPayload] = useState('{"event":"manual_dispatch","source":"heimdal"}');
  const [n8nSending, setN8nSending] = useState(false);

  const loadIntegrationStatus = async () => {
    setLoadingStatus(true);
    try {
      const resp = await authorizedAgentFetch('/api/integrations/status', { method: 'GET' });
      if (resp.ok) {
        const json = await resp.json();
        setServerIntegrations(Array.isArray(json.integrations) ? json.integrations : []);
      }
    } catch {
      // Backend offline or static GitHub Pages build — fail gracefully
      setServerIntegrations([]);
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadIntegrationStatus();
  }, []);

  const handleTestIntegration = async (id: string) => {
    try {
      const resp = await authorizedAgentFetch('/api/integrations/test', {
        method: 'POST',
        body: JSON.stringify({ integrationId: id }),
      });
      const json = await resp.json();
      setTestResults((prev) => ({
        ...prev,
        [id]: { ok: Boolean(json.ok), message: json.message || json.error || 'Tested' },
      }));
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [id]: { ok: false, message: 'Server API unavailable in static mode.' },
      }));
    }
  };

  const handleCreateWorkflow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfName.trim()) return;
    addAutomationWorkflow({
      name: wfName.trim(),
      triggerEvent: wfTrigger,
      conditionField: wfCondField.trim() || undefined,
      conditionEquals: wfCondVal.trim() || undefined,
      actionType: wfAction,
      actionConfig: {
        message: wfMessage.trim() || `Triggered ${wfTrigger}`,
      },
      n8nWebhookUrl: wfAction === 'trigger_n8n' ? wfN8nUrl.trim() || undefined : undefined,
      enabled: true,
    });
    setWfName('');
    setWfMessage('');
    setWfN8nUrl('');
    pushToast('Automation rule saved.', 'success');
  };

  const handleDispatchN8n = async (e: React.FormEvent) => {
    e.preventDefault();
    setN8nSending(true);
    try {
      let parsedPayload: unknown = {};
      try {
        parsedPayload = JSON.parse(n8nPayload || '{}');
      } catch {
        parsedPayload = { text: n8nPayload };
      }
      const resp = await authorizedAgentFetch('/api/integrations/n8n/trigger', {
        method: 'POST',
        body: JSON.stringify({
          webhookPath: n8nPath.trim(),
          payload: parsedPayload,
        }),
      });
      const json = await resp.json();
      if (json.ok) {
        pushToast(json.message || 'n8n workflow dispatched.', 'success');
      } else {
        pushToast(json.error || json.message || 'n8n dispatch rejected.', 'warning');
      }
    } catch {
      pushToast('Unable to reach server n8n dispatcher.', 'warning');
    } finally {
      setN8nSending(false);
    }
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Automations &amp; External Integrations
          </h1>
          <p className="text-body-md text-on-surface-variant">
            If-Trigger → Condition → Action workflows, n8n webhooks, Google Workspace OAuth, GitHub, Telegram, and AI provider checks.
          </p>
        </div>

        <div className="inline-flex lg:hidden rounded-lg glass-panel p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('workflows')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'workflows' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Workflow className="w-3.5 h-3.5" />
            Workflow Builder ({data.automationWorkflows.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('integrations')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'integrations' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <PlugZap className="w-3.5 h-3.5" />
            Integration Registry
          </button>
        </div>
      </div>

      {tab === 'workflows' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md">
          {/* Left: Rule Builder & Saved Rules */}
          <div className="xl:col-span-7 flex flex-col gap-gutter-md">
            <form
              onSubmit={handleCreateWorkflow}
              className="glass-panel rounded-md p-4 flex flex-col gap-3"
            >
              <h2 className="font-headline text-headline-md text-on-surface">
                Create Automation Rule (Idempotent &amp; Recursion-Guarded)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={wfName}
                  onChange={(e) => setWfName(e.target.value)}
                  placeholder="Rule name (e.g. Notify on New Lead)"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <select
                  value={wfTrigger}
                  onChange={(e) =>
                    setWfTrigger(e.target.value as AutomationWorkflow['triggerEvent'])
                  }
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  {TRIGGER_EVENTS.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      Trigger: {ev.label}
                    </option>
                  ))}
                </select>
                <select
                  value={wfAction}
                  onChange={(e) =>
                    setWfAction(e.target.value as AutomationWorkflow['actionType'])
                  }
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  <option value="create_notification">Action: Push System Notification</option>
                  <option value="log_memory">Action: Record AI Long-Term Memory</option>
                  <option value="trigger_n8n">Action: Fire n8n Webhook</option>
                </select>
                <input
                  type="text"
                  value={wfMessage}
                  onChange={(e) => setWfMessage(e.target.value)}
                  placeholder="Action message / label..."
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                {wfAction === 'trigger_n8n' && (
                  <input
                    type="url"
                    value={wfN8nUrl}
                    onChange={(e) => setWfN8nUrl(e.target.value)}
                    placeholder="https://your-n8n.example.com/webhook/..."
                    className="glass-input sm:col-span-2 rounded px-3 py-1.5 text-body-sm text-on-surface"
                  />
                )}
                <input
                  type="text"
                  value={wfCondField}
                  onChange={(e) => setWfCondField(e.target.value)}
                  placeholder="Optional condition text match"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={wfCondVal}
                  onChange={(e) => setWfCondVal(e.target.value)}
                  placeholder="Condition equals..."
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="glass-btn-emerald px-4 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Save Automation Rule
                </button>
              </div>
            </form>

            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                Active Workflow Rules
              </h2>
              {data.automationWorkflows.length === 0 ? (
                <div className="glass-tint-slate border-dashed rounded p-5 text-center text-body-sm text-on-surface-variant">
                  No automation rules defined yet. Create an If-Trigger rule above and test it in real time.
                </div>
              ) : (
                data.automationWorkflows.map((wf) => (
                  <div
                    key={wf.id}
                    className="glass-tint-slate rounded p-3 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-title text-title-sm text-on-surface">{wf.name}</div>
                      <div className="text-[12px] font-mono text-on-surface-variant">
                        When <strong>{wf.triggerEvent}</strong> → {wf.actionType} · Runs: {wf.runCount}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const ran = await triggerAutomationEvent(
                            wf.triggerEvent,
                            `Manual test run for ${wf.name}`
                          );
                          pushToast(`Executed ${ran} matching automation workflow(s).`, 'success');
                        }}
                        className="glass-btn-cyan px-2.5 py-1 rounded font-label text-label-sm inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Test Run
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateAutomationWorkflow(wf.id, { enabled: !wf.enabled })
                        }
                        className={`px-2.5 py-1 rounded font-label text-label-sm inline-flex items-center gap-1 cursor-pointer ${
                          wf.enabled ? 'glass-btn-emerald' : 'glass-btn'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        {wf.enabled ? 'Enabled' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteAutomationWorkflow(wf.id)}
                        aria-label={`Delete ${wf.name}`}
                        className="p-1.5 text-on-surface-variant hover:text-error cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>
          </div>

          {/* Right: Direct n8n Dispatcher + Execution History */}
          <div className="xl:col-span-5 flex flex-col gap-gutter-md">
            <form
              onSubmit={handleDispatchN8n}
              className="glass-tint-cyan rounded-md p-4 flex flex-col gap-2.5"
            >
              <h2 className="font-headline text-headline-md text-on-surface">
                Direct n8n Webhook Dispatcher
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Dispatches via SSRF-protected <code className="font-mono">/api/integrations/n8n/trigger</code> using server <code className="font-mono">N8N_WEBHOOK_BASE_URL</code>.
              </p>
              <input
                type="text"
                value={n8nPath}
                onChange={(e) => setN8nPath(e.target.value)}
                placeholder="Webhook path suffix (e.g. lead-intake)"
                className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
              />
              <textarea
                rows={3}
                value={n8nPayload}
                onChange={(e) => setN8nPayload(e.target.value)}
                className="glass-input rounded p-2.5 font-mono text-[12px] text-on-surface resize-none"
              />
              <button
                type="submit"
                disabled={n8nSending}
                className="glass-btn-primary py-2 rounded font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {n8nSending ? 'Dispatching...' : 'Send Webhook Payload'}
              </button>
            </form>

            <section className="glass-panel rounded-md p-4 flex flex-col gap-2.5">
              <h2 className="font-headline text-headline-md text-on-surface">
                Execution History ({data.automationExecutions.length})
              </h2>
              <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto">
                {data.automationExecutions.length === 0 ? (
                  <p className="text-body-sm text-on-surface-variant">
                    No automation executions yet.
                  </p>
                ) : (
                  data.automationExecutions.slice(0, 20).map((ex) => (
                    <div key={ex.id} className="glass-tint-slate rounded p-2.5 text-body-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-on-surface">{ex.workflowName}</span>
                        <span
                          className={`font-mono text-[11px] uppercase ${
                            ex.status === 'succeeded'
                              ? 'text-success'
                              : ex.status === 'failed'
                              ? 'text-error'
                              : 'text-warning'
                          }`}
                        >
                          {ex.status}
                        </span>
                      </div>
                      <p className="text-[12px] text-on-surface-variant mt-0.5">{ex.detail}</p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      ) : (
        /* Integration Registry Tab */
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body-sm text-on-surface-variant">
              Live server credential inspection — connectors requiring API keys honestly display <code className="font-mono">awaiting_credentials</code> until configured.
            </p>
            <button
              type="button"
              onClick={loadIntegrationStatus}
              disabled={loadingStatus}
              className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
              Refresh Status
            </button>
          </div>

          <div className="glass-tint-slate rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-title text-title-sm text-on-surface">
                Client-Side Google Workspace OAuth (Calendar, Tasks &amp; Gmail)
              </h3>
              <p className="text-body-sm text-on-surface-variant">
                {googleConnected && !googleNeedsAuth
                  ? 'Active authenticated Google Workspace session.'
                  : 'Connect inside Productivity → Google Workspace Sync to authorize Calendar & Tasks scopes.'}
              </p>
            </div>
            <span
              className={`font-mono text-[11px] uppercase ${
                googleConnected && !googleNeedsAuth ? 'text-success' : 'text-warning'
              }`}
            >
              {googleConnected && !googleNeedsAuth ? 'connected' : 'awaiting_oauth'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md">
            {serverIntegrations.length === 0 ? (
              <div className="md:col-span-2 xl:col-span-3 glass-tint-slate border-dashed rounded p-6 text-center text-body-sm text-on-surface-variant">
                Server integration registry unreachable (normal when viewing a static frontend preview without backend server).
              </div>
            ) : (
              serverIntegrations.map((item) => {
                const test = testResults[item.id];
                const isReady = item.status === 'configured' || item.status === 'oauth_client_ready';
                return (
                  <article
                    key={item.id}
                    className="glass-panel rounded-md p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-title text-title-sm text-on-surface">
                          {item.name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] uppercase shrink-0 ${
                            isReady ? 'text-success' : 'text-warning'
                          }`}
                        >
                          {isReady ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5" />
                          )}
                          {item.status}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-primary">{item.category}</span>
                      <p className="text-body-sm text-on-surface-variant">{item.description}</p>
                      <div className="text-[11px] font-mono text-on-surface-variant">
                        Env: {item.envVars.join(', ')}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/50">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleTestIntegration(item.id)}
                          className="glass-btn px-2.5 py-1 rounded font-label text-label-sm cursor-pointer"
                        >
                          Test Connection
                        </button>
                      </div>
                      {test && (
                        <span
                          className={`text-[12px] font-mono ${
                            test.ok ? 'text-success' : 'text-warning'
                          }`}
                        >
                          {test.message}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}
    </main>
  );
};
