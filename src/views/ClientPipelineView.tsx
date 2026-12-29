import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Check,
  X,
  Users,
  Briefcase,
  Sparkles,
  LayoutGrid,
  Table as TableIcon,
  Mail,
  ExternalLink,
  CalendarClock,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useSectionNav } from '../context/SectionNavContext';
import {
  CurrencyCode,
  DEFAULT_CRM_STAGES,
  EffortTier,
  PipelineStage,
  ScopeCreepItem,
} from '../types/neuralTrack';
import {
  compareByEffortUrgency,
  EFFORT_TIERS,
  getEffortUrgencyMeta,
  normalizeEffortTier,
} from '../lib/effortUrgency';
import { createId } from '../lib/id';
import { ClientProjectCard } from '../components/clients/ClientProjectCard';
import { BarChart } from '../components/ui/SimpleCharts';
import { convertToKes, formatMoney } from '../lib/heimdalV2Helpers';
import { DEFAULT_AGENT_SETTINGS } from '../lib/agentProviders';
import { authorizedAgentFetch } from '../lib/ai/aiApiClient';

export const ClientPipelineView: React.FC = () => {
  const {
    state,
    promoteToPrimaryFocus,
    addClientProject,
    updateClientProject,
    deleteClientProject,
    advanceClientProject,
    addClientDeliverable,
    toggleClientDeliverable,
    deleteClientDeliverable,
    addClientTask,
    toggleClientTask,
    deleteClientTask,
    resolveScopeCreep,
    addScopeCreep,
    updateScopeCreep,
    deleteScopeCreep,
    pendingScopeHours,
    pushToast,
  } = useWorkspace();

  const {
    data,
    addCRMContact,
    updateCRMContact,
    deleteCRMContact,
    logCRMActivity,
    addCRMCommunication,
  } = useHeimdalV2();

  const { subTabs, setSubTab } = useSectionNav();
  const mainTab = subTabs.clients;
  const setMainTab = (next: 'crm' | 'projects' | 'copilot') => setSubTab('clients', next);
  const [crmViewMode, setCrmViewMode] = useState<'kanban' | 'table'>('kanban');
  const [crmSearch, setCrmSearch] = useState('');
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [dragContactId, setDragContactId] = useState<string | null>(null);

  // Add CRM contact form
  const [showAddContact, setShowAddContact] = useState(false);
  const [cName, setCName] = useState('');
  const [cOrg, setCOrg] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cIndustry, setCIndustry] = useState('');
  const [cSource, setCSource] = useState('Inbound / Referral');
  const [cStage, setCStage] = useState<string>(DEFAULT_CRM_STAGES[0]);
  const [cValue, setCValue] = useState('50000');
  const [cCurrency, setCCurrency] = useState<CurrencyCode>('KES');
  const [cFollowUp, setCFollowUp] = useState('');
  const [cVentureId, setCVentureId] = useState('');
  const [cNotes, setCNotes] = useState('');

  // Activity / Communication logger on selected contact
  const [activityNote, setActivityNote] = useState('');
  const [commSubject, setCommSubject] = useState('');
  const [commBody, setCommBody] = useState('');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotOutput, setCopilotOutput] = useState<string>('');

  // V1 Project Delivery & Scope Creep states (preserved 100%)
  const [stageFilter, setStageFilter] = useState<'All' | PipelineStage>('All');
  const [showAddProject, setShowAddProject] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projClient, setProjClient] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projDeadline, setProjDeadline] = useState('');
  const [projHours, setProjHours] = useState('20');
  const [projEffort, setProjEffort] = useState<EffortTier>('Medium Effort');
  const [projStage, setProjStage] = useState<PipelineStage>('Discovery');
  const [projStatus, setProjStatus] = useState('Spec shared');
  const [projStarterDeliverable, setProjStarterDeliverable] = useState('');
  const [projStarterTask, setProjStarterTask] = useState('');

  const [showAddScope, setShowAddScope] = useState(false);
  const [scopeTitle, setScopeTitle] = useState('');
  const [scopeClient, setScopeClient] = useState('');
  const [scopeHours, setScopeHours] = useState('4');
  const [editingScopeId, setEditingScopeId] = useState<string | null>(null);
  const [editScopeForm, setEditScopeForm] = useState<Partial<ScopeCreepItem>>({});

  const stages: {
    key: PipelineStage;
    labelClass: string;
    tintClass: string;
    countClass: string;
  }[] = [
    { key: 'Discovery', labelClass: 'text-on-surface-variant', tintClass: 'glass-tint-slate', countClass: 'text-on-surface' },
    { key: 'In Progress', labelClass: 'text-primary', tintClass: 'glass-tint-cyan', countClass: 'text-primary' },
    { key: 'Review', labelClass: 'text-warning', tintClass: 'glass-tint-amber', countClass: 'text-warning' },
    { key: 'Delivered', labelClass: 'text-success', tintClass: 'glass-tint-emerald', countClass: 'text-success' },
  ];

  const sortedProjects = useMemo(() => {
    const stageOrder: Record<PipelineStage, number> = {
      'In Progress': 0,
      Review: 1,
      Discovery: 2,
      Delivered: 3,
    };
    return state.clientProjects
      .filter((p) => (stageFilter === 'All' ? true : p.stage === stageFilter))
      .sort(
        (a, b) =>
          (a.stage === 'Delivered' ? 1 : 0) - (b.stage === 'Delivered' ? 1 : 0) ||
          compareByEffortUrgency(
            normalizeEffortTier(a.effort, a.effortHours),
            normalizeEffortTier(b.effort, b.effortHours)
          ) ||
          stageOrder[a.stage] - stageOrder[b.stage]
      );
  }, [state.clientProjects, stageFilter]);

  const filteredContacts = useMemo(() => {
    const q = crmSearch.trim().toLowerCase();
    if (!q) return data.crmContacts;
    return data.crmContacts.filter((c) =>
      [c.name, c.organization, c.email, c.industry, c.stage, c.notes]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [data.crmContacts, crmSearch]);

  const staleContacts = useMemo(() => {
    const now = Date.now();
    return data.crmContacts.filter((c) => {
      if (c.stage === 'Won' || c.stage === 'Lost') return false;
      const lastMs = new Date(c.lastContactedAt || c.updatedAt || c.createdAt).getTime();
      return Number.isFinite(lastMs) && now - lastMs > 14 * 86_400_000;
    });
  }, [data.crmContacts]);

  const pipelineByStageChart = useMemo(() => {
    return data.crmStages.map((st) => {
      const valKes = data.crmContacts
        .filter((c) => c.stage === st)
        .reduce((sum, c) => sum + convertToKes(c.opportunityValue, c.currency), 0);
      return { label: st.slice(0, 9), value: valKes };
    });
  }, [data.crmStages, data.crmContacts]);

  const totalOpenPipelineKes = useMemo(
    () =>
      data.crmContacts
        .filter((c) => c.stage !== 'Lost')
        .reduce((sum, c) => sum + convertToKes(c.opportunityValue, c.currency), 0),
    [data.crmContacts]
  );

  const selectedContact = useMemo(
    () => data.crmContacts.find((c) => c.id === selectedContactId) ?? null,
    [data.crmContacts, selectedContactId]
  );

  const handleAddContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    const created = addCRMContact({
      name: cName.trim(),
      organization: cOrg.trim() || 'Independent',
      jobTitle: cTitle.trim(),
      email: cEmail.trim(),
      phone: cPhone.trim(),
      website: '',
      location: '',
      industry: cIndustry.trim(),
      leadSource: cSource.trim(),
      notes: cNotes.trim(),
      tags: [],
      assignedVentureId: cVentureId || undefined,
      relationshipOwner: 'Owner',
      stage: cStage,
      opportunityValue: Math.max(0, Number(cValue) || 0),
      currency: cCurrency,
      nextFollowUpDate: cFollowUp || undefined,
    });
    setSelectedContactId(created.id);
    setCName('');
    setCOrg('');
    setCTitle('');
    setCEmail('');
    setCPhone('');
    setCIndustry('');
    setCNotes('');
    setShowAddContact(false);
    pushToast(`CRM contact "${created.name}" added to ${created.stage}.`, 'success');
  };

  const handleAddProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim()) return;
    addClientProject({
      title: projTitle.trim(),
      client: projClient.trim() || 'New Client',
      description: projDesc.trim() || undefined,
      deadline: projDeadline.trim() || undefined,
      effortHours: Math.max(1, Number(projHours) || 16),
      effort: projEffort,
      stage: projStage,
      statusLabel: projStatus.trim() || 'Active',
      signedOff: projStage === 'Delivered',
      progress: projStage === 'In Progress' ? 25 : undefined,
      deliverables: projStarterDeliverable.trim()
        ? [
            {
              id: createId('cdel'),
              title: projStarterDeliverable.trim(),
              dueDate: projDeadline.trim() || undefined,
              completed: false,
            },
          ]
        : [],
      tasks: projStarterTask.trim()
        ? [
            {
              id: createId('ct'),
              title: projStarterTask.trim(),
              completed: false,
            },
          ]
        : [],
    });
    setProjTitle('');
    setProjClient('');
    setProjDesc('');
    setProjDeadline('');
    setProjHours('20');
    setProjEffort('Medium Effort');
    setProjStarterDeliverable('');
    setProjStarterTask('');
    setShowAddProject(false);
  };

  const handleAddScopeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopeTitle.trim()) return;
    addScopeCreep(scopeTitle, scopeClient, Number(scopeHours) || 3);
    setScopeTitle('');
    setShowAddScope(false);
  };

  const runCrmCopilot = async (mode: 'summary' | 'discovery' | 'outreach') => {
    if (!selectedContact) return;
    setCopilotLoading(true);
    setCopilotOutput('');
    const promptByMode = {
      summary: `Summarize this CRM contact, risks, deal value (${formatMoney(
        selectedContact.opportunityValue,
        selectedContact.currency
      )}), current stage (${selectedContact.stage}), and recommend the top 2 concrete next actions:\n${JSON.stringify(
        selectedContact
      )}`,
      discovery: `Prepare 6 sharp discovery call questions tailored to ${selectedContact.name} (${selectedContact.jobTitle} at ${selectedContact.organization}, industry: ${selectedContact.industry}). Notes: ${selectedContact.notes}`,
      outreach: `Draft a crisp, respectful follow-up email for ${selectedContact.name} at ${selectedContact.organization} (Stage: ${selectedContact.stage}). Keep subject + body clear and concise. Do not fabricate metrics.`,
    };
    try {
      const resp = await authorizedAgentFetch('/api/agent/chat', {
        method: 'POST',
        body: JSON.stringify({
          provider: 'gemini',
          model: 'gemini-4-hydrogen',
          routingMode: 'auto_free',
          taskProfile: 'general',
          agentId: 'crm-client',
          agentConfig: { ...DEFAULT_AGENT_SETTINGS, provider: 'gemini', model: 'gemini-4-hydrogen' },
          messages: [{ id: `crm_${Date.now()}`, role: 'user', text: promptByMode[mode] }],
          workspaceContext: {
            crmSummary: `Total contacts: ${data.crmContacts.length}, Stale (>14d): ${staleContacts.length}`,
          },
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { replyText?: string };
      if (resp.ok && json.replyText) {
        setCopilotOutput(json.replyText);
      } else {
        setCopilotOutput(
          `[Offline Fallback Draft — Configure AI Provider for LLM synthesis]\n\nSubject: Next steps — ${selectedContact.organization}\n\nHi ${selectedContact.name},\n\nFollowing up on our work around ${selectedContact.organization} (Stage: ${selectedContact.stage}). Would you be open to a quick 15-minute alignment call this week?\n\nBest regards,`
        );
      }
    } catch {
      setCopilotOutput(
        `Subject: Checking in — ${selectedContact.organization}\n\nHi ${selectedContact.name},\n\nWanted to follow up on ${selectedContact.stage} and confirm your top priorities for this week.\n\nBest regards,`
      );
    } finally {
      setCopilotLoading(false);
    }
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header + 3-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Clients, CRM &amp; Delivery Pipeline
          </h1>
          <p className="text-body-md text-on-surface-variant">
            11-stage lead pipeline, active client delivery sprints, scope creep control, and AI CRM copilot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex lg:hidden rounded-lg glass-panel p-1 gap-1">
            <button
              type="button"
              onClick={() => setMainTab('crm')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                mainTab === 'crm' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              CRM ({data.crmContacts.length})
            </button>
            <button
              type="button"
              onClick={() => setMainTab('projects')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                mainTab === 'projects' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              Client Projects ({state.clientProjects.length})
            </button>
            <button
              type="button"
              onClick={() => setMainTab('copilot')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                mainTab === 'copilot' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Copilot
            </button>
          </div>

          {mainTab === 'crm' ? (
            <button
              type="button"
              onClick={() => setShowAddContact((p) => !p)}
              className="glass-btn-emerald inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-label text-label-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Lead / Contact</span>
            </button>
          ) : mainTab === 'projects' ? (
            <button
              type="button"
              onClick={() => setShowAddProject((prev) => !prev)}
              className="glass-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-label text-label-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Client Project</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* TAB 1: 11-STAGE CRM KANBAN & TABLE */}
      {mainTab === 'crm' && (
        <div className="flex flex-col gap-gutter-md">
          {/* Top KPI & Pipeline Value Chart */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md">
            <div className="xl:col-span-5 grid grid-cols-2 gap-3">
              <div className="glass-tint-cyan rounded-md p-3.5 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Open Pipeline (KES)
                </span>
                <span className="font-mono text-mono-lg text-primary tabular-nums">
                  {formatMoney(totalOpenPipelineKes, 'KES')}
                </span>
              </div>
              <div className="glass-tint-amber rounded-md p-3.5 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Stale (&gt;14 Days)
                </span>
                <span className="font-mono text-mono-lg text-warning tabular-nums">
                  {staleContacts.length} leads
                </span>
              </div>
              <div className="glass-tint-emerald rounded-md p-3.5 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Won Deals
                </span>
                <span className="font-mono text-mono-lg text-success tabular-nums">
                  {data.crmContacts.filter((c) => c.stage === 'Won').length}
                </span>
              </div>
              <div className="glass-panel rounded-md p-3.5 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Active Contacts
                </span>
                <span className="font-mono text-mono-lg text-on-surface tabular-nums">
                  {data.crmContacts.length}
                </span>
              </div>
            </div>

            <div className="xl:col-span-7 glass-panel rounded-md p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Pipeline Value Across 11 Stages (KES)
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="search"
                    value={crmSearch}
                    onChange={(e) => setCrmSearch(e.target.value)}
                    placeholder="Filter contacts..."
                    className="glass-input rounded px-2.5 py-1 text-[12px] text-on-surface w-40"
                  />
                  <button
                    type="button"
                    onClick={() => setCrmViewMode('kanban')}
                    aria-label="Kanban view"
                    className={`p-1.5 rounded cursor-pointer ${
                      crmViewMode === 'kanban' ? 'glass-btn-primary' : 'glass-btn'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCrmViewMode('table')}
                    aria-label="Table view"
                    className={`p-1.5 rounded cursor-pointer ${
                      crmViewMode === 'table' ? 'glass-btn-primary' : 'glass-btn'
                    }`}
                  >
                    <TableIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <BarChart
                data={pipelineByStageChart}
                height={130}
                valueFormatter={(v) => formatMoney(v, 'KES')}
              />
            </div>
          </div>

          {showAddContact && (
            <form
              onSubmit={handleAddContactSubmit}
              className="glass-panel rounded-md p-4 flex flex-col gap-3"
            >
              <h2 className="font-headline text-headline-md text-on-surface">
                Add CRM Contact / Lead
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Full name *"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={cOrg}
                  onChange={(e) => setCOrg(e.target.value)}
                  placeholder="Organization"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  placeholder="Job title / role"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="email"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="Email address"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="tel"
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  placeholder="Phone / WhatsApp"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={cIndustry}
                  onChange={(e) => setCIndustry(e.target.value)}
                  placeholder="Industry"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={cSource}
                  onChange={(e) => setCSource(e.target.value)}
                  placeholder="Lead source"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <select
                  value={cStage}
                  onChange={(e) => setCStage(e.target.value)}
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  {data.crmStages.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  value={cValue}
                  onChange={(e) => setCValue(e.target.value)}
                  placeholder="Deal value"
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <select
                  value={cCurrency}
                  onChange={(e) => setCCurrency(e.target.value as CurrencyCode)}
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  <option value="KES">KES</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
                <input
                  type="date"
                  value={cFollowUp}
                  onChange={(e) => setCFollowUp(e.target.value)}
                  aria-label="Next follow-up date"
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <select
                  value={cVentureId}
                  onChange={(e) => setCVentureId(e.target.value)}
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  <option value="">Assigned Venture (optional)</option>
                  {state.ventures.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="Context, discovery notes, budget details..."
                className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface resize-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddContact(false)}
                  className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="glass-btn-emerald px-4 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  Save Lead
                </button>
              </div>
            </form>
          )}

          {/* Kanban or Table View */}
          {crmViewMode === 'kanban' ? (
            <div className="overflow-x-auto pb-2">
              <div className="flex gap-3 min-w-max">
                {data.crmStages.map((stageName) => {
                  const stageContacts = filteredContacts.filter((c) => c.stage === stageName);
                  const stageKes = stageContacts.reduce(
                    (s, c) => s + convertToKes(c.opportunityValue, c.currency),
                    0
                  );
                  return (
                    <div
                      key={stageName}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragContactId) {
                          updateCRMContact(dragContactId, { stage: stageName });
                          setDragContactId(null);
                          pushToast(`Moved contact to ${stageName}.`, 'success');
                        }
                      }}
                      className="w-[248px] glass-panel rounded-md p-2.5 flex flex-col gap-2 shrink-0"
                    >
                      <div className="flex items-center justify-between gap-1 border-b border-outline-variant pb-1.5">
                        <span className="font-label text-label-sm text-on-surface truncate">
                          {stageName}
                        </span>
                        <span className="font-mono text-[11px] text-primary tabular-nums">
                          {stageContacts.length}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-on-surface-variant tabular-nums">
                        {formatMoney(stageKes, 'KES')}
                      </span>

                      <div className="flex flex-col gap-2 min-h-[80px]">
                        {stageContacts.length === 0 ? (
                          <div className="rounded border border-dashed border-outline-variant/60 p-3 text-center text-[11px] text-on-surface-variant">
                            Drop contact here
                          </div>
                        ) : (
                          stageContacts.map((contact) => {
                            const isStale = staleContacts.some((s) => s.id === contact.id);
                            return (
                              <div
                                key={contact.id}
                                draggable
                                onDragStart={() => setDragContactId(contact.id)}
                                onClick={() => setSelectedContactId(contact.id)}
                                className={`rounded p-2.5 flex flex-col gap-1 cursor-pointer transition-all ${
                                  selectedContactId === contact.id
                                    ? 'glass-tint-cyan ring-1 ring-primary/50'
                                    : 'glass-tint-slate hover:brightness-110'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-title text-title-sm text-on-surface truncate">
                                    {contact.name}
                                  </span>
                                  {isStale && (
                                    <span className="font-mono text-[10px] text-warning shrink-0">
                                      &gt;14d
                                    </span>
                                  )}
                                </div>
                                <span className="text-[12px] text-on-surface-variant truncate">
                                  {contact.organization}
                                </span>
                                <div className="flex items-center justify-between pt-1 font-mono text-[11px] text-primary tabular-nums">
                                  <span>{formatMoney(contact.opportunityValue, contact.currency)}</span>
                                  {contact.nextFollowUpDate && (
                                    <span className="text-on-surface-variant">
                                      {contact.nextFollowUpDate}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="glass-panel rounded-md p-4 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant text-label-sm text-on-surface-variant uppercase">
                    <th className="py-2 pr-3">Contact</th>
                    <th className="py-2 pr-3">Organization</th>
                    <th className="py-2 pr-3">Stage</th>
                    <th className="py-2 pr-3">Value</th>
                    <th className="py-2 pr-3">Follow-Up</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-body-sm">
                  {filteredContacts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-on-surface-variant">
                        No CRM contacts match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredContacts.map((c) => (
                      <tr
                        key={c.id}
                        tabIndex={0}
                        aria-label={`Open details for ${c.name}`}
                        className="hover:bg-surface-container-low/60 cursor-pointer"
                        onClick={() => setSelectedContactId(c.id)}
                        onKeyDown={(e) => {
                          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            setSelectedContactId(c.id);
                          }
                        }}
                      >
                        <td className="py-2.5 pr-3 text-on-surface font-medium">{c.name}</td>
                        <td className="py-2.5 pr-3 text-on-surface-variant">{c.organization}</td>
                        <td className="py-2.5 pr-3" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={c.stage}
                            onChange={(e) => updateCRMContact(c.id, { stage: e.target.value })}
                            className="glass-input rounded px-2 py-1 text-[12px] text-on-surface"
                          >
                            {data.crmStages.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-primary tabular-nums">
                          {formatMoney(c.opportunityValue, c.currency)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-on-surface-variant">
                          {c.nextFollowUpDate ?? '—'}
                        </td>
                        <td className="py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => deleteCRMContact(c.id)}
                            aria-label={`Delete ${c.name}`}
                            className="p-1 text-on-surface-variant hover:text-error cursor-pointer"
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

          {/* Selected Contact Detail Drawer + Activity & Communication Log */}
          {selectedContact && (
            <section className="glass-tint-cyan rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-headline text-headline-md text-on-surface">
                    {selectedContact.name} · {selectedContact.organization}
                  </h2>
                  <p className="text-body-sm text-on-surface-variant">
                    {[selectedContact.jobTitle, selectedContact.email, selectedContact.phone]
                      .filter(Boolean)
                      .join(' · ') || 'No contact details logged'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedContact.stage}
                    onChange={(e) =>
                      updateCRMContact(selectedContact.id, { stage: e.target.value })
                    }
                    className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  >
                    {data.crmStages.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setMainTab('copilot')}
                    className="glass-btn-primary px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Copilot
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedContactId(null)}
                    className="glass-btn p-1.5 rounded cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Activity Timeline */}
                <div className="glass-panel rounded p-3 flex flex-col gap-2.5">
                  <h3 className="font-title text-title-sm text-on-surface">Activity Timeline</h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!activityNote.trim()) return;
                      logCRMActivity({
                        contactId: selectedContact.id,
                        type: 'note',
                        summary: activityNote.trim(),
                      });
                      setActivityNote('');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={activityNote}
                      onChange={(e) => setActivityNote(e.target.value)}
                      placeholder="Log call, meeting, or next action..."
                      className="glass-input flex-1 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                    />
                    <button
                      type="submit"
                      className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                    >
                      Log
                    </button>
                  </form>
                  <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
                    {data.crmActivities
                      .filter((a) => a.contactId === selectedContact.id)
                      .map((act) => (
                        <div key={act.id} className="glass-tint-slate rounded p-2 text-body-sm">
                          <div className="flex items-center justify-between text-[11px] font-mono text-on-surface-variant">
                            <span className="uppercase">{act.type}</span>
                            <span>{new Date(act.createdAt).toLocaleString()}</span>
                          </div>
                          <p className="text-on-surface mt-0.5">{act.summary}</p>
                        </div>
                      ))}
                  </div>
                </div>

                {/* Communication Log + Email Draft */}
                <div className="glass-panel rounded p-3 flex flex-col gap-2.5">
                  <h3 className="font-title text-title-sm text-on-surface">
                    Communication Log (Confirmed Outbound)
                  </h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!commSubject.trim() && !commBody.trim()) return;
                      addCRMCommunication({
                        contactId: selectedContact.id,
                        channel: 'email',
                        direction: 'draft',
                        subject: commSubject.trim() || 'Follow-up',
                        body: commBody.trim(),
                        approved: false,
                      });
                      setCommSubject('');
                      setCommBody('');
                      pushToast('Draft saved to communication log (requires confirmation to send).', 'primary');
                    }}
                    className="flex flex-col gap-2"
                  >
                    <input
                      type="text"
                      value={commSubject}
                      onChange={(e) => setCommSubject(e.target.value)}
                      placeholder="Subject..."
                      className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                    />
                    <textarea
                      rows={2}
                      value={commBody}
                      onChange={(e) => setCommBody(e.target.value)}
                      placeholder="Email / WhatsApp message draft..."
                      className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface resize-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      {selectedContact.email && (
                        <a
                          href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
                            selectedContact.email
                          )}&su=${encodeURIComponent(commSubject)}&body=${encodeURIComponent(commBody)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="glass-btn-emerald px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open Gmail Compose
                        </a>
                      )}
                      <button
                        type="submit"
                        className="glass-btn-primary px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                      >
                        Save Draft
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: PRESERVED V1 CLIENT DELIVERY PROJECTS & SCOPE CREEP */}
      {mainTab === 'projects' && (
        <>
          {showAddProject && (
            <form
              onSubmit={handleAddProjectSubmit}
              className="glass-panel rounded-md p-4 flex flex-col gap-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  required
                  value={projTitle}
                  onChange={(e) => setProjTitle(e.target.value)}
                  placeholder="Client project title..."
                  className="glass-input w-full min-w-0 sm:col-span-2 lg:col-span-4 rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={projClient}
                  onChange={(e) => setProjClient(e.target.value)}
                  placeholder="Client / organization..."
                  className="glass-input w-full min-w-0 lg:col-span-3 rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <select
                  value={projEffort}
                  onChange={(e) => setProjEffort(e.target.value as EffortTier)}
                  aria-label="Client project effort tier"
                  className="glass-input w-full min-w-0 lg:col-span-3 rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  {EFFORT_TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {tier} ({getEffortUrgencyMeta(tier).urgencyShort})
                    </option>
                  ))}
                </select>
                <select
                  value={projStage}
                  onChange={(e) => setProjStage(e.target.value as PipelineStage)}
                  aria-label="Client project stage"
                  className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  <option value="Discovery">Discovery</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Review">Review</option>
                  <option value="Delivered">Delivered</option>
                </select>
              </div>

              <textarea
                rows={2}
                value={projDesc}
                onChange={(e) => setProjDesc(e.target.value)}
                placeholder="Project description, deliverables overview, and client expectations..."
                className="glass-input w-full min-w-0 rounded px-3 py-1.5 text-body-sm text-on-surface resize-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <label className="flex flex-col gap-1 lg:col-span-3 min-w-0">
                  <span className="text-[11px] font-mono text-on-surface-variant">Deadline</span>
                  <input
                    type="date"
                    value={projDeadline}
                    onChange={(e) => setProjDeadline(e.target.value)}
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1 lg:col-span-2 min-w-0">
                  <span className="text-[11px] font-mono text-on-surface-variant">Scope Hours</span>
                  <input
                    type="number"
                    min={1}
                    value={projHours}
                    onChange={(e) => setProjHours(e.target.value)}
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1 lg:col-span-3 min-w-0">
                  <span className="text-[11px] font-mono text-on-surface-variant">
                    First Deliverable (Optional)
                  </span>
                  <input
                    type="text"
                    value={projStarterDeliverable}
                    onChange={(e) => setProjStarterDeliverable(e.target.value)}
                    placeholder="e.g. Architecture spec & UI kit"
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1 lg:col-span-2 min-w-0">
                  <span className="text-[11px] font-mono text-on-surface-variant">
                    First Task (Optional)
                  </span>
                  <input
                    type="text"
                    value={projStarterTask}
                    onChange={(e) => setProjStarterTask(e.target.value)}
                    placeholder="e.g. Kickoff call"
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1 lg:col-span-2 min-w-0">
                  <span className="text-[11px] font-mono text-on-surface-variant">Status Note</span>
                  <input
                    type="text"
                    value={projStatus}
                    onChange={(e) => setProjStatus(e.target.value)}
                    placeholder="Status note"
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowAddProject(false)}
                  className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="glass-btn-primary px-4 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Create Client Project
                </button>
              </div>
            </form>
          )}

          {/* Stage Filter Strip */}
          <section aria-label="Client Stage Overview" className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
            <button
              type="button"
              onClick={() => setStageFilter('All')}
              className={`rounded-md p-3 text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                stageFilter === 'All'
                  ? 'glass-tint-cyan ring-1 ring-primary/50 text-on-surface'
                  : 'glass-panel text-on-surface-variant hover:brightness-110'
              }`}
            >
              <span className="font-label text-label-sm uppercase whitespace-nowrap">All Projects</span>
              <span className="font-mono text-mono-md text-primary tabular-nums">
                {state.clientProjects.length}
              </span>
            </button>

            {stages.map((stage) => {
              const count = state.clientProjects.filter((p) => p.stage === stage.key).length;
              const active = stageFilter === stage.key;
              return (
                <button
                  key={stage.key}
                  type="button"
                  onClick={() => setStageFilter(active ? 'All' : stage.key)}
                  className={`rounded-md p-3 text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                    active
                      ? 'glass-tint-cyan ring-1 ring-primary/50'
                      : `${stage.tintClass} hover:brightness-110`
                  }`}
                >
                  <span className={`font-label text-label-sm uppercase whitespace-nowrap ${stage.labelClass}`}>
                    {stage.key}
                  </span>
                  <span className={`font-mono text-mono-md tabular-nums ${stage.countClass}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </section>

          {/* Rich Client Project Sections */}
          <section
            aria-label="Client Project Details"
            className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md items-start"
          >
            {sortedProjects.length === 0 ? (
              <div className="xl:col-span-2 glass-tint-slate border-dashed rounded-md p-6 text-center flex flex-col items-center gap-2.5">
                <span className="text-body-md text-on-surface-variant">
                  {stageFilter === 'All'
                    ? 'No client projects yet. Create one to track deliverables, tasks, deadlines, effort tiers, and attachments.'
                    : `No client projects in ${stageFilter} stage.`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (stageFilter !== 'All') setStageFilter('All');
                    else setShowAddProject(true);
                  }}
                  className="glass-btn-cyan px-3.5 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  {stageFilter !== 'All' ? 'Show All Stages' : 'Add First Client Project'}
                </button>
              </div>
            ) : (
              sortedProjects.map((proj) => (
                <ClientProjectCard
                  key={proj.id}
                  project={proj}
                  isFocused={
                    state.settings.primaryFocusCategory === 'Client' &&
                    state.settings.primaryFocusEntityId === proj.id
                  }
                  onPromoteToFocus={(p) =>
                    promoteToPrimaryFocus({
                      category: 'Client',
                      entityId: p.id,
                      title: `${p.title} (${p.client})`,
                    })
                  }
                  onUpdate={updateClientProject}
                  onDelete={deleteClientProject}
                  onAdvanceStage={advanceClientProject}
                  onAddDeliverable={addClientDeliverable}
                  onToggleDeliverable={toggleClientDeliverable}
                  onDeleteDeliverable={deleteClientDeliverable}
                  onAddTask={addClientTask}
                  onToggleTask={toggleClientTask}
                  onDeleteTask={deleteClientTask}
                />
              ))
            )}
          </section>

          {/* Scope Creep Radar */}
          <section className="glass-tint-amber rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-warning shrink-0" />
                <div>
                  <h2 className="font-headline text-headline-md text-on-surface">Scope Creep Radar</h2>
                  <p className="text-body-sm text-on-surface-variant">
                    Out-of-scope requests flagged for formal add-on scoping before implementation
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-sm bg-warning-container text-on-warning-container font-mono text-mono-sm tabular-nums whitespace-nowrap">
                  +{pendingScopeHours}h Out-of-Scope
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddScope((prev) => !prev)}
                  className="glass-btn-amber inline-flex items-center gap-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Flag Scope
                </button>
              </div>
            </header>

            {showAddScope && (
              <form
                onSubmit={handleAddScopeSubmit}
                className="glass-panel rounded p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
              >
                <input
                  type="text"
                  value={scopeTitle}
                  onChange={(e) => setScopeTitle(e.target.value)}
                  placeholder="Out-of-scope request..."
                  className="glass-input w-full min-w-0 sm:col-span-2 lg:col-span-5 rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant"
                />
                <input
                  type="text"
                  value={scopeClient}
                  onChange={(e) => setScopeClient(e.target.value)}
                  placeholder="Client name"
                  className="glass-input w-full min-w-0 lg:col-span-3 rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant"
                />
                <input
                  type="number"
                  min={1}
                  value={scopeHours}
                  onChange={(e) => setScopeHours(e.target.value)}
                  placeholder="Hrs"
                  className="glass-input w-full min-w-0 lg:col-span-2 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <button
                  type="submit"
                  className="glass-btn-amber sm:col-span-2 lg:col-span-2 w-full px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Add Scope
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {state.scopeCreepItems.length === 0 ? (
                <div className="lg:col-span-2 glass-tint-slate border-dashed rounded p-4 text-center">
                  <span className="text-body-sm text-on-surface-variant">
                    No out-of-scope requests flagged. Use &ldquo;Flag Scope&rdquo; above if new unbudgeted work appears.
                  </span>
                </div>
              ) : null}
              {state.scopeCreepItems.map((item) => {
                const isEditingScope = editingScopeId === item.id;
                if (isEditingScope) {
                  return (
                    <form
                      key={item.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        updateScopeCreep(item.id, editScopeForm);
                        setEditingScopeId(null);
                      }}
                      className="glass-panel rounded p-3 flex flex-col gap-2"
                    >
                      <input
                        type="text"
                        value={editScopeForm.title ?? ''}
                        onChange={(e) =>
                          setEditScopeForm((f) => ({ ...f, title: e.target.value }))
                        }
                        placeholder="Request title"
                        className="glass-input w-full min-w-0 rounded px-2.5 py-1 text-body-sm text-on-surface"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editScopeForm.client ?? ''}
                          onChange={(e) =>
                            setEditScopeForm((f) => ({ ...f, client: e.target.value }))
                          }
                          placeholder="Client"
                          className="glass-input w-full min-w-0 rounded px-2.5 py-1 text-body-sm text-on-surface"
                        />
                        <input
                          type="number"
                          min={1}
                          value={editScopeForm.hours ?? 1}
                          onChange={(e) => {
                            const hrs = Math.max(1, Number(e.target.value) || 1);
                            setEditScopeForm((f) => ({ ...f, hours: hrs }));
                          }}
                          placeholder="Hours"
                          className="glass-input w-full min-w-0 rounded px-2.5 py-1 font-mono text-body-sm text-on-surface"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="submit"
                          className="glass-btn-amber inline-flex items-center gap-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingScopeId(null)}
                          className="glass-btn inline-flex items-center gap-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={item.id}
                    className="group glass-tint-slate rounded p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <span className="font-title text-title-sm text-on-surface truncate">
                        {item.title}
                      </span>
                      <span className="text-body-sm text-on-surface-variant">
                        {item.client} · Est. +{item.hours}h
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {item.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => resolveScopeCreep(item.id, 'add-on-scoped')}
                            className="glass-btn-amber px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                          >
                            Log Formal Add-On
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveScopeCreep(item.id, 'deferred')}
                            className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                          >
                            Defer to Phase 3
                          </button>
                        </>
                      ) : (
                        <>
                          <span
                            className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm whitespace-nowrap ${
                              item.status === 'add-on-scoped'
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-surface-container-highest text-on-surface-variant'
                            }`}
                          >
                            {item.status === 'add-on-scoped'
                              ? 'Add-On Scoped'
                              : 'Deferred · Phase 3'}
                          </span>
                          <button
                            type="button"
                            onClick={() => resolveScopeCreep(item.id, 'pending')}
                            title="Reopen scope item"
                            aria-label={`Reopen ${item.title}`}
                            className="p-1 text-on-surface-variant hover:text-warning cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingScopeId(item.id);
                          setEditScopeForm({
                            title: item.title,
                            client: item.client,
                            hours: item.hours,
                          });
                        }}
                        aria-label={`Edit ${item.title}`}
                        className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 text-on-surface-variant hover:text-primary transition-opacity cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteScopeCreep(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 text-on-surface-variant hover:text-warning transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* TAB 3: AI CRM COPILOT */}
      {mainTab === 'copilot' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
          <div className="lg:col-span-5 glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">
              Follow-Up Radar &amp; Contact Selector
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              Select a CRM contact to generate summaries, discovery questions, or outreach drafts (all outbound messages require explicit approval).
            </p>
            <div className="flex flex-col gap-2 max-h-96 overflow-y-auto">
              {data.crmContacts.length === 0 ? (
                <div className="glass-tint-slate border-dashed rounded p-4 text-center text-body-sm text-on-surface-variant">
                  Add a CRM contact first to activate AI CRM Copilot.
                </div>
              ) : (
                data.crmContacts.map((c) => {
                  const isStale = staleContacts.some((s) => s.id === c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedContactId(c.id)}
                      className={`text-left rounded p-3 flex items-center justify-between gap-2 cursor-pointer ${
                        selectedContactId === c.id
                          ? 'glass-tint-cyan ring-1 ring-primary/50'
                          : 'glass-tint-slate hover:brightness-110'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-title text-title-sm text-on-surface truncate">
                          {c.name}
                        </div>
                        <div className="text-[12px] text-on-surface-variant truncate">
                          {c.organization} · {c.stage}
                        </div>
                      </div>
                      {isStale && (
                        <span className="font-mono text-[10px] text-warning shrink-0 inline-flex items-center gap-1">
                          <CalendarClock className="w-3 h-3" />
                          &gt;14d stale
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-7 glass-panel rounded-md p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline text-headline-md text-on-surface">
                {selectedContact
                  ? `Copilot — ${selectedContact.name} (${selectedContact.organization})`
                  : 'Select a contact'}
              </h2>
              {selectedContact && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={copilotLoading}
                    onClick={() => runCrmCopilot('summary')}
                    className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                  >
                    Summarize &amp; Next Actions
                  </button>
                  <button
                    type="button"
                    disabled={copilotLoading}
                    onClick={() => runCrmCopilot('discovery')}
                    className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                  >
                    Discovery Prep
                  </button>
                  <button
                    type="button"
                    disabled={copilotLoading}
                    onClick={() => runCrmCopilot('outreach')}
                    className="glass-btn-emerald px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Draft Outreach
                  </button>
                </div>
              )}
            </div>

            <textarea
              rows={10}
              value={copilotLoading ? 'Generating CRM recommendation...' : copilotOutput}
              onChange={(e) => setCopilotOutput(e.target.value)}
              placeholder="Choose an AI Copilot action above to draft discovery questions, follow-ups, or contact intelligence..."
              className="glass-input rounded p-3 text-body-sm text-on-surface font-sans"
            />

            {selectedContact && copilotOutput && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    addCRMCommunication({
                      contactId: selectedContact.id,
                      channel: 'email',
                      direction: 'outbound',
                      subject: `Follow-up — ${selectedContact.organization}`,
                      body: copilotOutput,
                      approved: true,
                      sentAt: new Date().toISOString(),
                    });
                    pushToast('Approved & logged in CRM communications.', 'success');
                  }}
                  className="glass-btn-primary px-3.5 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  Approve &amp; Log to Contact
                </button>
                {selectedContact.email && (
                  <a
                    href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
                      selectedContact.email
                    )}&su=${encodeURIComponent(
                      `Next Steps — ${selectedContact.organization}`
                    )}&body=${encodeURIComponent(copilotOutput)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="glass-btn-emerald px-3.5 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Send in Gmail
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
};
