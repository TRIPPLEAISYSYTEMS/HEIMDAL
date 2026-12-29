import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  Rocket,
  Lightbulb,
  ArrowRightCircle,
  SlidersHorizontal,
  Briefcase,
  Building2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useSectionNav } from '../context/SectionNavContext';
import {
  CurrencyCode,
  IdeaEvaluationScores,
  OpportunityLifecycleStage,
  OpportunityRecord,
  ShippedRelease,
  VentureExtendedProfile,
} from '../types/neuralTrack';
import { computeVentureDaysActive } from '../lib/ventures';
import { compareByEffortUrgency } from '../lib/effortUrgency';
import { AddVentureForm } from '../components/ventures/AddVentureForm';
import { VentureCard } from '../components/ventures/VentureCard';
import { WaitlistIncubatorView } from './WaitlistIncubatorView';
import { BarChart } from '../components/ui/SimpleCharts';
import {
  computeWeightedIdeaScore,
  convertToKes,
  formatMoney,
} from '../lib/heimdalV2Helpers';
import { createId } from '../lib/id';

const OPPORTUNITY_STAGES: OpportunityLifecycleStage[] = [
  'Captured',
  'Researching',
  'Evaluating',
  'Shortlisted',
  'Validating',
  'Planning',
  'In execution',
  'Launched',
  'Rejected',
  'Archived',
];

const DEFAULT_SCORES: IdeaEvaluationScores = {
  marketDemand: 7,
  revenuePotential: 7,
  startupCost: 7,
  competition: 6,
  technicalFeasibility: 8,
  operationalComplexity: 7,
  timeToLaunch: 7,
  strategicRelevance: 8,
  risk: 6,
};

const SCORE_FIELDS: { key: keyof IdeaEvaluationScores; label: string; hint: string }[] = [
  { key: 'marketDemand', label: 'Market Demand', hint: '10 = urgent validated demand' },
  { key: 'revenuePotential', label: 'Revenue Potential', hint: '10 = high margin & scale' },
  { key: 'startupCost', label: 'Startup Cost Efficiency', hint: '10 = very low capital needed' },
  { key: 'competition', label: 'Competitive Edge', hint: '10 = uncrowded / clear moat' },
  { key: 'technicalFeasibility', label: 'Technical Feasibility', hint: '10 = buildable with current stack' },
  { key: 'operationalComplexity', label: 'Operational Simplicity', hint: '10 = low ongoing overhead' },
  { key: 'timeToLaunch', label: 'Time to Launch', hint: '10 = ships within weeks' },
  { key: 'strategicRelevance', label: 'Strategic Relevance', hint: '10 = aligns with core ventures' },
  { key: 'risk', label: 'Risk Resilience', hint: '10 = low regulatory/execution risk' },
];

export const VenturesMetricsView: React.FC = () => {
  const {
    state,
    longestVentureDaysActive,
    totalVentureTasksDone,
    totalVentureTasksCount,
    promoteToPrimaryFocus,
    addVenture,
    updateVenture,
    deleteVenture,
    addVentureTask,
    toggleVentureTask,
    deleteVentureTask,
    logRelease,
    updateRelease,
    deleteRelease,
    addClientProject,
    pushToast,
  } = useWorkspace();

  const {
    data,
    upsertVentureProfile,
    addOpportunity,
    updateOpportunity,
    deleteOpportunity,
    addNote,
  } = useHeimdalV2();

  const { subTabs, setSubTab } = useSectionNav();
  const activeTab = subTabs.ventures;
  const setActiveTab = (next: 'portfolio' | 'opportunities') => setSubTab('ventures', next);
  const [showAddVenture, setShowAddVenture] = useState(false);

  // Add / Edit Release state (V1 preserved)
  const [showAddRelease, setShowAddRelease] = useState(false);
  const [releaseTitle, setReleaseTitle] = useState('');
  const [releaseVenture, setReleaseVenture] = useState('');
  const [releaseImpact, setReleaseImpact] = useState('');
  const [editingReleaseId, setEditingReleaseId] = useState<string | null>(null);
  const [editReleaseForm, setEditReleaseForm] = useState<Partial<ShippedRelease>>({});

  // Extended Venture Profile Drawer
  const [selectedProfileVentureId, setSelectedProfileVentureId] = useState<string | null>(null);
  const [newFinLabel, setNewFinLabel] = useState('This Month');
  const [newFinRev, setNewFinRev] = useState('');
  const [newFinExp, setNewFinExp] = useState('');
  const [newFinLeads, setNewFinLeads] = useState('');

  // Opportunity Intelligence form
  const [showAddOpp, setShowAddOpp] = useState(false);
  const [oppName, setOppName] = useState('');
  const [oppDesc, setOppDesc] = useState('');
  const [oppProblem, setOppProblem] = useState('');
  const [oppSolution, setOppSolution] = useState('');
  const [oppMarket, setOppMarket] = useState('');
  const [oppRevenueModel, setOppRevenueModel] = useState('');
  const [oppCapitalKes, setOppCapitalKes] = useState('50000');
  const [oppScores, setOppScores] = useState<IdeaEvaluationScores>({ ...DEFAULT_SCORES });
  const [oppStageFilter, setOppStageFilter] = useState<'ALL' | OpportunityLifecycleStage>('ALL');
  const [selectedOppId, setSelectedOppId] = useState<string | null>(null);
  const [researchTitle, setResearchTitle] = useState('');
  const [researchUrl, setResearchUrl] = useState('');
  const [researchFindings, setResearchFindings] = useState('');

  const sortedVentures = useMemo(
    () => [...state.ventures].sort((a, b) => compareByEffortUrgency(a.effort, b.effort)),
    [state.ventures]
  );

  const totalDaysActive = state.ventures.reduce(
    (sum, v) => sum + computeVentureDaysActive(v.startedAt),
    0
  );

  const checklistPct =
    totalVentureTasksCount > 0
      ? Math.round((totalVentureTasksDone / totalVentureTasksCount) * 100)
      : 0;

  // Strictly attributed financial summaries per venture (converted to KES)
  const ventureFinancialSummary = useMemo(() => {
    return state.ventures.map((v) => {
      const profile: VentureExtendedProfile | undefined = data.ventureProfiles[v.id];
      const currency: CurrencyCode = profile?.currency ?? 'KES';
      const periodRevKes = (profile?.financialPeriods ?? []).reduce(
        (s, p) => s + convertToKes(p.revenue, currency),
        0
      );
      const periodExpKes = (profile?.financialPeriods ?? []).reduce(
        (s, p) => s + convertToKes(p.expenses, currency),
        0
      );
      const txRevKes = data.transactions
        .filter((t) => t.ventureId === v.id && (t.type === 'income' || t.type === 'refund'))
        .reduce((s, t) => s + t.amountKes, 0);
      const txExpKes = data.transactions
        .filter((t) => t.ventureId === v.id && t.type === 'expense')
        .reduce((s, t) => s + t.amountKes, 0);

      const revenueKes = txRevKes > 0 ? txRevKes : periodRevKes;
      const expensesKes = txExpKes > 0 ? txExpKes : periodExpKes;
      const crmLeadsCount = data.crmContacts.filter((c) => c.assignedVentureId === v.id).length;

      return {
        ventureId: v.id,
        name: v.name,
        stage: profile?.stage ?? 'Active',
        revenueKes,
        expensesKes,
        netKes: revenueKes - expensesKes,
        crmLeadsCount,
      };
    });
  }, [state.ventures, data.ventureProfiles, data.transactions, data.crmContacts]);

  const portfolioTotals = useMemo(
    () =>
      ventureFinancialSummary.reduce(
        (acc, row) => ({
          revenueKes: acc.revenueKes + row.revenueKes,
          expensesKes: acc.expensesKes + row.expensesKes,
          netKes: acc.netKes + row.netKes,
        }),
        { revenueKes: 0, expensesKes: 0, netKes: 0 }
      ),
    [ventureFinancialSummary]
  );

  const selectedVenture = useMemo(
    () => state.ventures.find((v) => v.id === selectedProfileVentureId) ?? null,
    [state.ventures, selectedProfileVentureId]
  );

  const selectedVentureProfile: VentureExtendedProfile | null = useMemo(() => {
    if (!selectedVenture) return null;
    return (
      data.ventureProfiles[selectedVenture.id] ?? {
        ventureId: selectedVenture.id,
        industry: '',
        stage: 'Building',
        website: '',
        location: 'Nairobi, Kenya',
        currency: 'KES',
        targetMarket: '',
        productsServices: selectedVenture.vision,
        status: 'active',
        financialPeriods: [],
        teamMembers: [],
        risks: [],
        goals: [],
        meetings: [],
        strategicNotes: '',
      }
    );
  }, [selectedVenture, data.ventureProfiles]);

  const rankedOpportunities = useMemo(() => {
    return data.opportunities
      .filter((o) => (oppStageFilter === 'ALL' ? true : o.lifecycleStage === oppStageFilter))
      .map((o) => ({
        opp: o,
        weightedScore: computeWeightedIdeaScore(
          o.scores,
          data.preferences.ideaEvaluationWeights
        ),
      }))
      .sort((a, b) => b.weightedScore - a.weightedScore);
  }, [data.opportunities, data.preferences.ideaEvaluationWeights, oppStageFilter]);

  const selectedOpp = useMemo(
    () => data.opportunities.find((o) => o.id === selectedOppId) ?? null,
    [data.opportunities, selectedOppId]
  );

  const handleReleaseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseTitle.trim()) return;
    logRelease(
      releaseTitle,
      releaseVenture || state.ventures[0]?.name || 'General Venture',
      releaseImpact || '+1 milestone'
    );
    setReleaseTitle('');
    setReleaseImpact('');
    setShowAddRelease(false);
  };

  const handleAddOpportunity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!oppName.trim()) return;
    const created = addOpportunity({
      name: oppName.trim(),
      description: oppDesc.trim(),
      problem: oppProblem.trim(),
      solution: oppSolution.trim(),
      targetMarket: oppMarket.trim(),
      revenueModel: oppRevenueModel.trim(),
      estimatedCapitalKes: Math.max(0, Number(oppCapitalKes) || 0),
      requiredResources: '',
      skillsRequired: '',
      competition: '',
      risks: '',
      lifecycleStage: 'Evaluating',
      researchNotes: [],
      nextActions: [],
      scores: { ...oppScores },
      isAiScored: false,
    });
    setSelectedOppId(created.id);
    setOppName('');
    setOppDesc('');
    setOppProblem('');
    setOppSolution('');
    setOppMarket('');
    setOppRevenueModel('');
    setShowAddOpp(false);
    pushToast(`Opportunity "${created.name}" evaluated and added.`, 'success');
  };

  const handleConvertOpportunityToVenture = (opp: OpportunityRecord) => {
    if (opp.relatedVentureId) {
      pushToast('This opportunity is already linked to a Venture.', 'primary');
      return;
    }
    const ventureId = addVenture({
      name: opp.name,
      shortDescription: opp.description || opp.problem || 'Validated opportunity venture',
      vision: opp.solution || opp.description || opp.problem || 'Validated business venture',
      estimatedTimeline: '90 days MVP',
      successCriteria: opp.revenueModel || 'First paying customers & validated unit economics',
      effort: 'Medium Effort',
      startedAt: new Date().toISOString().slice(0, 10),
      tasks: opp.nextActions.map((t) => ({ id: createId('vt'), title: t, completed: false })),
      tone: 'success',
      attachments: [],
    });
    const researchText = opp.researchNotes
      .map((n) => `• ${n.title}${n.sourceUrl ? ` (${n.sourceUrl})` : ''}: ${n.findings}`)
      .join('\n');
    upsertVentureProfile(ventureId, {
      targetMarket: opp.targetMarket,
      productsServices: opp.solution || opp.description,
      currency: 'KES',
      stage: 'Launched from Opportunity',
      strategicNotes: [opp.problem ? `Problem: ${opp.problem}` : '', researchText]
        .filter(Boolean)
        .join('\n\n'),
    });
    if (opp.researchNotes.length > 0) {
      addNote({
        title: `${opp.name} — Opportunity Research Brief`,
        content: researchText,
        category: 'Idea',
        tags: ['venture', 'research'],
        pinned: false,
        linkedEntityType: 'venture',
        linkedEntityId: ventureId,
      });
    }
    updateOpportunity(opp.id, {
      lifecycleStage: 'In execution',
      relatedVentureId: ventureId,
    });
    pushToast(`Converted "${opp.name}" into an active Venture.`, 'success');
  };

  const handleConvertOpportunityToProject = (opp: OpportunityRecord) => {
    if (opp.convertedProjectId) {
      pushToast('This opportunity is already converted into a Client Project.', 'primary');
      return;
    }
    const projectId = addClientProject({
      title: opp.name,
      client: opp.targetMarket || 'Internal Initiative',
      description: [opp.description, opp.solution].filter(Boolean).join('\n'),
      effortHours: 24,
      effort: 'Medium Effort',
      stage: 'Discovery',
      statusLabel: 'Converted from Opportunity',
      signedOff: false,
      deliverables: [
        {
          id: createId('cdel'),
          title: 'Validation & Scope Brief',
          completed: false,
        },
      ],
      tasks: opp.nextActions.map((t) => ({ id: createId('ct'), title: t, completed: false })),
    });
    updateOpportunity(opp.id, {
      lifecycleStage: 'Planning',
      convertedProjectId: projectId,
    });
    pushToast(`Converted "${opp.name}" into a Client Project.`, 'success');
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header + Sub-module Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Ventures &amp; Opportunity Intelligence
          </h1>
          <p className="text-body-md text-on-surface-variant">
            Manage active businesses, extended financial periods (KES), and 9-factor weighted idea scoring.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex lg:hidden rounded-lg glass-panel p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('portfolio')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'portfolio' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              Portfolio ({state.ventures.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('opportunities')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'opportunities' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              Opportunities &amp; Incubator ({data.opportunities.length + state.waitlistIdeas.length})
            </button>
          </div>
          {activeTab === 'portfolio' ? (
            <button
              type="button"
              onClick={() => setShowAddVenture((prev) => !prev)}
              className="glass-btn-emerald inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Venture</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddOpp((prev) => !prev)}
              className="glass-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Evaluate Opportunity</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'portfolio' ? (
        <>
          {showAddVenture && (
            <AddVentureForm onAdd={addVenture} onCancel={() => setShowAddVenture(false)} />
          )}

          {/* Consolidated Portfolio KPI Strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-gutter-md">
            <article className="glass-tint-emerald rounded-md p-4 sm:p-gutter-lg flex flex-col gap-2">
              <span className="font-label text-label-sm text-on-surface-variant uppercase">
                Active Ventures
              </span>
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-mono-lg text-success tabular-nums">
                  {state.ventures.length}
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant">
                  {longestVentureDaysActive}d longest · {totalDaysActive}d total
                </span>
              </div>
            </article>

            <article className="glass-tint-cyan rounded-md p-4 sm:p-gutter-lg flex flex-col gap-2">
              <span className="font-label text-label-sm text-on-surface-variant uppercase">
                Attributed Revenue (KES)
              </span>
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-mono-lg text-primary tabular-nums">
                  {formatMoney(portfolioTotals.revenueKes, 'KES')}
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant">
                  Exp: {formatMoney(portfolioTotals.expensesKes, 'KES')}
                </span>
              </div>
            </article>

            <article className="glass-panel rounded-md p-4 sm:p-gutter-lg flex flex-col gap-2">
              <span className="font-label text-label-sm text-on-surface-variant uppercase">
                Checklist Tasks Done
              </span>
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-mono-lg text-on-surface tabular-nums">
                  {totalVentureTasksDone} / {totalVentureTasksCount}
                </span>
                <span className="font-mono text-mono-sm text-success">{checklistPct}%</span>
              </div>
            </article>

            <article className="glass-tint-violet rounded-md p-4 sm:p-gutter-lg flex flex-col gap-2">
              <span className="font-label text-label-sm text-on-surface-variant uppercase">
                Net Portfolio Flow
              </span>
              <div className="flex items-baseline justify-between">
                <span
                  className={`font-mono text-mono-lg tabular-nums ${
                    portfolioTotals.netKes >= 0 ? 'text-success' : 'text-error'
                  }`}
                >
                  {formatMoney(portfolioTotals.netKes, 'KES')}
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant">
                  {state.shippedReleases.length} releases
                </span>
              </div>
            </article>
          </section>

          {/* Consolidated Revenue vs Expenses & Venture Profile Launcher */}
          {state.ventures.length > 0 && (
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md">
              <div className="xl:col-span-7 glass-panel rounded-md p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline text-headline-md text-on-surface">
                      Venture Revenue vs Expenses (KES)
                    </h2>
                    <p className="text-body-sm text-on-surface-variant">
                      Strictly attributed per venture from Finance transactions or extended venture periods.
                    </p>
                  </div>
                </div>
                <BarChart
                  data={ventureFinancialSummary.map((row) => ({
                    label: row.name.slice(0, 12),
                    value: row.revenueKes,
                    secondaryValue: row.expensesKes,
                  }))}
                  valueFormatter={(v) => formatMoney(v, 'KES')}
                  primaryColor="var(--heimdal-success)"
                  secondaryColor="var(--heimdal-warning)"
                  emptyLabel="Log venture financial periods or tag transactions to a venture to compare performance."
                />
              </div>

              <div className="xl:col-span-5 glass-panel rounded-md p-4 flex flex-col gap-3">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Extended Business Profiles
                </h2>
                <p className="text-body-sm text-on-surface-variant">
                  Select a venture to update industry, stage, target market, revenue periods, or risks.
                </p>
                <div className="flex flex-col gap-2">
                  {ventureFinancialSummary.map((row) => (
                    <div
                      key={row.ventureId}
                      className="glass-tint-slate rounded p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-title text-title-sm text-on-surface truncate">
                          {row.name}
                        </div>
                        <div className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                          {row.stage} · {row.crmLeadsCount} CRM leads · Net {formatMoney(row.netKes, 'KES')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedProfileVentureId(
                            selectedProfileVentureId === row.ventureId ? null : row.ventureId
                          )
                        }
                        className="glass-btn-cyan px-2.5 py-1 rounded font-label text-label-sm cursor-pointer shrink-0 inline-flex items-center gap-1"
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>{selectedProfileVentureId === row.ventureId ? 'Close' : 'Profile'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Extended Venture Profile Drawer */}
          {selectedVenture && selectedVentureProfile && (
            <section className="glass-tint-cyan rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-headline-md text-on-surface">
                    {selectedVenture.name} — Extended Workspace Profile
                  </h2>
                  <p className="text-body-sm text-on-surface-variant">
                    Synced offline-first and reflected in executive briefings &amp; portfolio rollups.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProfileVentureId(null)}
                  className="glass-btn p-1.5 rounded cursor-pointer"
                  aria-label="Close extended profile"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">Industry</span>
                  <input
                    type="text"
                    value={selectedVentureProfile.industry}
                    onChange={(e) =>
                      upsertVentureProfile(selectedVenture.id, { industry: e.target.value })
                    }
                    placeholder="e.g. AI Automation SaaS"
                    className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">Stage</span>
                  <input
                    type="text"
                    value={selectedVentureProfile.stage}
                    onChange={(e) =>
                      upsertVentureProfile(selectedVenture.id, { stage: e.target.value })
                    }
                    placeholder="e.g. Early Revenue"
                    className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">Website</span>
                  <input
                    type="url"
                    value={selectedVentureProfile.website}
                    onChange={(e) =>
                      upsertVentureProfile(selectedVenture.id, { website: e.target.value })
                    }
                    placeholder="https://..."
                    className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">Base Currency</span>
                  <select
                    value={selectedVentureProfile.currency}
                    onChange={(e) =>
                      upsertVentureProfile(selectedVenture.id, {
                        currency: e.target.value as CurrencyCode,
                      })
                    }
                    className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                  >
                    <option value="KES">KES</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">Target Market</span>
                  <input
                    type="text"
                    value={selectedVentureProfile.targetMarket}
                    onChange={(e) =>
                      upsertVentureProfile(selectedVenture.id, { targetMarket: e.target.value })
                    }
                    placeholder="Ideal customer profile & segment..."
                    className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">Strategic Notes</span>
                  <input
                    type="text"
                    value={selectedVentureProfile.strategicNotes}
                    onChange={(e) =>
                      upsertVentureProfile(selectedVenture.id, { strategicNotes: e.target.value })
                    }
                    placeholder="Key strategic decisions & moat notes..."
                    className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                  />
                </label>
              </div>

              {/* Log Financial Period for Venture */}
              <div className="glass-panel rounded p-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-on-surface uppercase">
                    Venture Financial Periods ({selectedVentureProfile.currency})
                  </span>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const rev = Math.max(0, Number(newFinRev) || 0);
                    const exp = Math.max(0, Number(newFinExp) || 0);
                    const leads = Math.max(0, Number(newFinLeads) || 0);
                    upsertVentureProfile(selectedVenture.id, {
                      financialPeriods: [
                        ...selectedVentureProfile.financialPeriods,
                        {
                          id: createId('vp'),
                          periodLabel: newFinLabel.trim() || 'Period',
                          revenue: rev,
                          expenses: exp,
                          outstandingPayments: 0,
                          leadsCount: leads,
                          customersCount: 0,
                        },
                      ],
                    });
                    setNewFinRev('');
                    setNewFinExp('');
                    setNewFinLeads('');
                    pushToast('Financial period logged for venture.', 'success');
                  }}
                  className="grid grid-cols-1 sm:grid-cols-5 gap-2"
                >
                  <input
                    type="text"
                    value={newFinLabel}
                    onChange={(e) => setNewFinLabel(e.target.value)}
                    placeholder="Period (e.g. Dec 2026)"
                    className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newFinRev}
                    onChange={(e) => setNewFinRev(e.target.value)}
                    placeholder="Revenue"
                    className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newFinExp}
                    onChange={(e) => setNewFinExp(e.target.value)}
                    placeholder="Expenses"
                    className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newFinLeads}
                    onChange={(e) => setNewFinLeads(e.target.value)}
                    placeholder="Leads count"
                    className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                  <button
                    type="submit"
                    className="glass-btn-emerald rounded px-3 py-1.5 font-label text-label-sm cursor-pointer"
                  >
                    + Add Period
                  </button>
                </form>

                {selectedVentureProfile.financialPeriods.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {selectedVentureProfile.financialPeriods.map((fp) => (
                      <div
                        key={fp.id}
                        className="glass-tint-slate rounded px-2.5 py-1.5 text-[12px] font-mono flex items-center gap-2"
                      >
                        <span className="text-on-surface font-semibold">{fp.periodLabel}:</span>
                        <span className="text-success">
                          +{formatMoney(fp.revenue, selectedVentureProfile.currency)}
                        </span>
                        <span className="text-warning">
                          -{formatMoney(fp.expenses, selectedVentureProfile.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* V1 Ventures Grid */}
          <section aria-label="Active Business Ventures">
            {state.ventures.length === 0 ? (
              <div className="glass-tint-slate border-dashed rounded-md p-8 text-center flex flex-col items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-success-container border border-success/40 flex items-center justify-center text-success">
                  <Rocket className="w-5 h-5" />
                </div>
                <span className="font-title text-title-sm text-on-surface">
                  No business ventures tracked yet
                </span>
                <p className="text-body-sm text-on-surface-variant max-w-md">
                  Add a venture or convert an evaluated Opportunity into a full business undertaking.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddVenture(true)}
                  className="glass-btn-emerald inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add First Venture</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md items-stretch">
                {sortedVentures.map((venture) => (
                  <VentureCard
                    key={venture.id}
                    venture={venture}
                    isFocused={
                      state.settings.primaryFocusCategory === 'Venture' &&
                      state.settings.primaryFocusEntityId === venture.id
                    }
                    onPromoteToFocus={(v) =>
                      promoteToPrimaryFocus({
                        category: 'Venture',
                        entityId: v.id,
                        title: v.name,
                      })
                    }
                    onUpdate={updateVenture}
                    onDelete={deleteVenture}
                    onAddTask={addVentureTask}
                    onToggleTask={toggleVentureTask}
                    onDeleteTask={deleteVentureTask}
                  />
                ))}
              </div>
            )}
          </section>

          {/* V1 Milestone / Releases Log */}
          <section className="glass-panel rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Recent Shipped Releases &amp; Milestones
                </h2>
                <span className="font-mono text-mono-sm text-on-surface-variant">Venture log</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddRelease((prev) => !prev)}
                className="glass-btn-cyan inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Milestone
              </button>
            </header>

            {showAddRelease && (
              <form
                onSubmit={handleReleaseSubmit}
                className="glass-tint-emerald rounded p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
              >
                <input
                  type="text"
                  value={releaseTitle}
                  onChange={(e) => setReleaseTitle(e.target.value)}
                  placeholder="Milestone or shipment title..."
                  className="glass-input w-full min-w-0 sm:col-span-2 lg:col-span-5 rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant"
                />
                <select
                  value={releaseVenture || (state.ventures[0]?.name ?? 'General Venture')}
                  onChange={(e) => setReleaseVenture(e.target.value)}
                  className="glass-input w-full min-w-0 lg:col-span-3 rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  {state.ventures.length === 0 ? (
                    <option value="General Venture">General Venture</option>
                  ) : (
                    state.ventures.map((v) => (
                      <option key={v.id} value={v.name}>
                        {v.name}
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="text"
                  value={releaseImpact}
                  onChange={(e) => setReleaseImpact(e.target.value)}
                  placeholder="Outcome / impact..."
                  className="glass-input w-full min-w-0 lg:col-span-2 rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant"
                />
                <button
                  type="submit"
                  className="glass-btn-primary lg:col-span-2 w-full px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Save Milestone
                </button>
              </form>
            )}

            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full min-w-[540px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant text-label-sm text-on-surface-variant uppercase">
                    <th className="py-2 pr-4">Milestone</th>
                    <th className="py-2 pr-4">Venture</th>
                    <th className="py-2 pr-4">Outcome</th>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-body-sm">
                  {state.shippedReleases.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-body-sm text-on-surface-variant">
                        No milestones logged yet. Click &ldquo;Log Milestone&rdquo; above to record progress.
                      </td>
                    </tr>
                  ) : (
                    state.shippedReleases.map((rel) => {
                      const isEditingRel = editingReleaseId === rel.id;
                      if (isEditingRel) {
                        return (
                          <tr key={rel.id} className="bg-surface-container-low/60">
                            <td className="py-2 pr-2">
                              <input
                                type="text"
                                value={editReleaseForm.release ?? ''}
                                onChange={(e) =>
                                  setEditReleaseForm((f) => ({ ...f, release: e.target.value }))
                                }
                                className="glass-input w-full rounded px-2 py-1 text-body-sm text-on-surface"
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <input
                                type="text"
                                value={editReleaseForm.venture ?? ''}
                                onChange={(e) =>
                                  setEditReleaseForm((f) => ({ ...f, venture: e.target.value }))
                                }
                                className="glass-input w-full rounded px-2 py-1 text-body-sm text-on-surface"
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <input
                                type="text"
                                value={editReleaseForm.impact ?? ''}
                                onChange={(e) =>
                                  setEditReleaseForm((f) => ({ ...f, impact: e.target.value }))
                                }
                                className="glass-input w-full rounded px-2 py-1 font-mono text-body-sm text-on-surface"
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <input
                                type="text"
                                value={editReleaseForm.date ?? ''}
                                onChange={(e) =>
                                  setEditReleaseForm((f) => ({ ...f, date: e.target.value }))
                                }
                                className="glass-input w-24 rounded px-2 py-1 font-mono text-body-sm text-on-surface"
                              />
                            </td>
                            <td className="py-2 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="submit"
                                  onClick={() => {
                                    updateRelease(rel.id, editReleaseForm);
                                    setEditingReleaseId(null);
                                  }}
                                  aria-label="Save release edit"
                                  className="glass-btn-primary p-1 rounded cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingReleaseId(null)}
                                  aria-label="Cancel release edit"
                                  className="glass-btn p-1 rounded cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr
                          key={rel.id}
                          className="group hover:bg-surface-container-low/60 transition-colors"
                        >
                          <td className="py-2.5 pr-4 text-on-surface">{rel.release}</td>
                          <td className="py-2.5 pr-4 text-on-surface-variant">{rel.venture}</td>
                          <td
                            className={`py-2.5 pr-4 font-mono ${
                              rel.tone === 'success' ? 'text-success' : 'text-primary'
                            }`}
                          >
                            {rel.impact}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-on-surface-variant tabular-nums">
                            {rel.date}
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="inline-flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReleaseId(rel.id);
                                  setEditReleaseForm({
                                    release: rel.release,
                                    venture: rel.venture,
                                    impact: rel.impact,
                                    date: rel.date,
                                  });
                                }}
                                aria-label={`Edit milestone ${rel.release}`}
                                className="p-1 text-on-surface-variant hover:text-primary cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteRelease(rel.id)}
                                aria-label={`Delete milestone ${rel.release}`}
                                className="p-1 text-on-surface-variant hover:text-warning cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        /* Opportunity Intelligence & Incubator Tab */
        <div className="flex flex-col gap-gutter-lg">
          <div className="glass-tint-amber rounded-md px-4 py-2.5 text-body-sm text-on-surface">
            <strong>Scoring Transparency:</strong> 9-factor scores reflect your weighted decision matrix (adjustable in Settings) and separate subjective assumptions from verified research notes.
          </div>

          {showAddOpp && (
            <form
              onSubmit={handleAddOpportunity}
              className="glass-panel rounded-md p-4 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-on-surface">
                  New Opportunity Evaluation
                </h2>
                <span className="font-mono text-mono-md text-primary tabular-nums">
                  Weighted Score:{' '}
                  {computeWeightedIdeaScore(
                    oppScores,
                    data.preferences.ideaEvaluationWeights
                  ).toFixed(1)}
                  /10
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={oppName}
                  onChange={(e) => setOppName(e.target.value)}
                  placeholder="Opportunity name..."
                  className="glass-input rounded px-3 py-2 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={oppMarket}
                  onChange={(e) => setOppMarket(e.target.value)}
                  placeholder="Target market / ICP..."
                  className="glass-input rounded px-3 py-2 text-body-sm text-on-surface"
                />
                <input
                  type="number"
                  min={0}
                  value={oppCapitalKes}
                  onChange={(e) => setOppCapitalKes(e.target.value)}
                  placeholder="Est. Capital (KES)"
                  className="glass-input rounded px-3 py-2 font-mono text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={oppProblem}
                  onChange={(e) => setOppProblem(e.target.value)}
                  placeholder="Problem solved..."
                  className="glass-input rounded px-3 py-2 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={oppSolution}
                  onChange={(e) => setOppSolution(e.target.value)}
                  placeholder="Proposed solution..."
                  className="glass-input rounded px-3 py-2 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={oppRevenueModel}
                  onChange={(e) => setOppRevenueModel(e.target.value)}
                  placeholder="Revenue model..."
                  className="glass-input rounded px-3 py-2 text-body-sm text-on-surface"
                />
              </div>

              <textarea
                rows={2}
                value={oppDesc}
                onChange={(e) => setOppDesc(e.target.value)}
                placeholder="Executive summary & initial assumptions..."
                className="glass-input rounded px-3 py-2 text-body-sm text-on-surface resize-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {SCORE_FIELDS.map((field) => (
                  <label key={field.key} className="glass-tint-slate rounded p-2.5 flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-label text-on-surface">{field.label}</span>
                      <span className="font-mono text-primary tabular-nums">
                        {oppScores[field.key]}/10
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={oppScores[field.key]}
                      onChange={(e) =>
                        setOppScores((prev) => ({
                          ...prev,
                          [field.key]: Number(e.target.value),
                        }))
                      }
                      className="accent-primary cursor-pointer"
                    />
                    <span className="text-[11px] text-on-surface-variant">{field.hint}</span>
                  </label>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddOpp(false)}
                  className="glass-btn px-3.5 py-2 rounded font-label text-label-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="glass-btn-primary px-4 py-2 rounded font-label text-label-sm cursor-pointer"
                >
                  Save Opportunity
                </button>
              </div>
            </form>
          )}

          {/* Lifecycle Filter + Opportunity Ranking List */}
          <section className="glass-panel rounded-md p-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-primary" />
                <h2 className="font-headline text-headline-md text-on-surface">
                  Scored Opportunity Pipeline
                </h2>
              </div>
              <select
                value={oppStageFilter}
                onChange={(e) =>
                  setOppStageFilter(e.target.value as 'ALL' | OpportunityLifecycleStage)
                }
                aria-label="Filter opportunities by lifecycle stage"
                className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
              >
                <option value="ALL">All Lifecycle Stages ({data.opportunities.length})</option>
                {OPPORTUNITY_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            {rankedOpportunities.length === 0 ? (
              <div className="glass-tint-slate border-dashed rounded p-6 text-center text-body-sm text-on-surface-variant">
                No structured opportunities evaluated yet. Click &ldquo;Evaluate Opportunity&rdquo; above to score a venture idea across 9 factors.
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {rankedOpportunities.map(({ opp, weightedScore }) => (
                  <article
                    key={opp.id}
                    className={`rounded-md p-4 flex flex-col gap-3 transition-all ${
                      selectedOppId === opp.id
                        ? 'glass-tint-cyan ring-1 ring-primary/50'
                        : 'glass-tint-slate'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-title text-title-sm text-on-surface truncate">
                          {opp.name}
                        </h3>
                        <p className="text-body-sm text-on-surface-variant line-clamp-2">
                          {opp.description || opp.problem || 'No description yet'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-mono-md text-success tabular-nums">
                          {weightedScore.toFixed(1)}/10
                        </span>
                        <select
                          value={opp.lifecycleStage}
                          onChange={(e) =>
                            updateOpportunity(opp.id, {
                              lifecycleStage: e.target.value as OpportunityLifecycleStage,
                            })
                          }
                          aria-label={`Stage for ${opp.name}`}
                          className="glass-input rounded px-2 py-1 text-[12px] text-on-surface"
                        >
                          {OPPORTUNITY_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[12px] font-mono text-on-surface-variant">
                      <span>Est. Capital: {formatMoney(opp.estimatedCapitalKes, 'KES')}</span>
                      <span>Market: {opp.targetMarket || 'Unspecified'}</span>
                      <span>Research Notes: {opp.researchNotes.length}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-outline-variant/60">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedOppId(selectedOppId === opp.id ? null : opp.id)
                          }
                          className="glass-btn px-2.5 py-1 rounded font-label text-label-sm cursor-pointer"
                        >
                          {selectedOppId === opp.id ? 'Hide Research' : 'Research & Re-score'}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(opp.relatedVentureId)}
                          onClick={() => handleConvertOpportunityToVenture(opp)}
                          className="glass-btn-emerald px-2.5 py-1 rounded font-label text-label-sm inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <ArrowRightCircle className="w-3.5 h-3.5" />
                          <span>{opp.relatedVentureId ? 'Venture Created' : 'Convert → Venture'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(opp.convertedProjectId)}
                          onClick={() => handleConvertOpportunityToProject(opp)}
                          className="glass-btn-cyan px-2.5 py-1 rounded font-label text-label-sm inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <span>{opp.convertedProjectId ? 'Project Created' : 'Convert → Client Project'}</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteOpportunity(opp.id)}
                        aria-label={`Delete ${opp.name}`}
                        className="p-1.5 text-on-surface-variant hover:text-error cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* Selected Opportunity Research & Live Re-score Drawer */}
            {selectedOpp && (
              <div className="glass-tint-violet rounded-md p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-headline-md text-on-surface">
                    {selectedOpp.name} — Research Evidence &amp; Live Re-Score
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSelectedOppId(null)}
                    className="glass-btn p-1 rounded cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {SCORE_FIELDS.map((f) => (
                    <label key={f.key} className="glass-panel rounded p-2 flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-on-surface">{f.label}</span>
                        <span className="font-mono text-primary">{selectedOpp.scores[f.key]}/10</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        value={selectedOpp.scores[f.key]}
                        onChange={(e) =>
                          updateOpportunity(selectedOpp.id, {
                            scores: {
                              ...selectedOpp.scores,
                              [f.key]: Number(e.target.value),
                            },
                          })
                        }
                        className="accent-primary cursor-pointer"
                      />
                    </label>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!researchTitle.trim() || !researchFindings.trim()) return;
                    updateOpportunity(selectedOpp.id, {
                      researchNotes: [
                        ...selectedOpp.researchNotes,
                        {
                          id: createId('res'),
                          title: researchTitle.trim(),
                          sourceUrl: researchUrl.trim() || undefined,
                          findings: researchFindings.trim(),
                          createdAt: new Date().toISOString(),
                        },
                      ],
                    });
                    setResearchTitle('');
                    setResearchUrl('');
                    setResearchFindings('');
                    pushToast('Research evidence logged.', 'success');
                  }}
                  className="glass-panel rounded p-3 grid grid-cols-1 sm:grid-cols-12 gap-2"
                >
                  <input
                    type="text"
                    value={researchTitle}
                    onChange={(e) => setResearchTitle(e.target.value)}
                    placeholder="Finding title..."
                    className="glass-input sm:col-span-3 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                  <input
                    type="url"
                    value={researchUrl}
                    onChange={(e) => setResearchUrl(e.target.value)}
                    placeholder="Source URL (optional)"
                    className="glass-input sm:col-span-3 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                  <input
                    type="text"
                    value={researchFindings}
                    onChange={(e) => setResearchFindings(e.target.value)}
                    placeholder="Verified market / customer finding..."
                    className="glass-input sm:col-span-4 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                  <button
                    type="submit"
                    className="glass-btn-primary sm:col-span-2 rounded px-3 py-1.5 font-label text-label-sm cursor-pointer"
                  >
                    + Add Evidence
                  </button>
                </form>

                {selectedOpp.researchNotes.length > 0 && (
                  <div className="flex flex-col gap-2">
                    {selectedOpp.researchNotes.map((rn) => (
                      <div key={rn.id} className="glass-panel rounded p-2.5 text-body-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-title text-on-surface">{rn.title}</span>
                          <span className="font-mono text-[11px] text-on-surface-variant">
                            {new Date(rn.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-on-surface-variant mt-0.5">{rn.findings}</p>
                        {rn.sourceUrl && (
                          <a
                            href={rn.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary text-[12px] underline mt-0.5 inline-block"
                          >
                            {rn.sourceUrl}
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Preserve V1 Quick Waitlist & Incubator 2x2 Matrix cleanly below */}
          <div className="-mx-4 sm:-mx-5 lg:-mx-gutter-xl">
            <WaitlistIncubatorView />
          </div>
        </div>
      )}
    </main>
  );
};
