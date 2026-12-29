import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Target,
  Award,
  CalendarRange,
  Download,
  Printer,
  Plus,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useSectionNav } from '../context/SectionNavContext';
import { GoalRecord, PeriodicReviewRecord } from '../types/neuralTrack';
import { BarChart, DonutChart, LineTrendChart } from '../components/ui/SimpleCharts';
import { convertToKes, formatMoney } from '../lib/heimdalV2Helpers';
import { HistoryAchievementsView } from './HistoryAchievementsView';
import { createId } from '../lib/id';

export const AnalyticsView: React.FC = () => {
  const { state, pushToast } = useWorkspace();
  const {
    data,
    addGoal,
    updateGoal,
    deleteGoal,
    addSkill,
    updateSkill,
    addPeriodicReview,
  } = useHeimdalV2();

  const { subTabs, setSubTab } = useSectionNav();
  const tab = subTabs.analytics;
  const setTab = (next: 'analytics' | 'goals' | 'reviews' | 'vault') => setSubTab('analytics', next);
  const [domainFilter, setDomainFilter] = useState<'All' | 'Productivity' | 'Business' | 'Finance' | 'Personal'>('All');

  // Goal & Skill inputs
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDomain, setGoalDomain] = useState<GoalRecord['domain']>('Business');
  const [goalCriteria, setGoalCriteria] = useState('');
  const [goalMilestone, setGoalMilestone] = useState('');

  const [skillName, setSkillName] = useState('');
  const [skillCat, setSkillCat] = useState('AI & Engineering');
  const skillPct = '65';

  // Review inputs
  const [revType, setRevType] = useState<PeriodicReviewRecord['periodType']>('weekly');
  const [revLabel, setRevLabel] = useState(`Week of ${new Date().toISOString().slice(0, 10)}`);
  const [revSummary, setRevSummary] = useState('');
  const [revWins, setRevWins] = useState('');
  const [revGaps, setRevGaps] = useState('');
  const [revNext, setRevNext] = useState('');

  const metrics = useMemo(() => {
    const tasksDone = state.priorityTasks.filter((t) => t.completed).length;
    const tasksTotal = state.priorityTasks.length;
    const focusMinutes = data.focusSessions.reduce((s, f) => s + f.actualMinutes, 0);
    const crmValueKes = data.crmContacts
      .filter((c) => c.stage !== 'Lost')
      .reduce((s, c) => s + convertToKes(c.opportunityValue, c.currency), 0);
    const incomeKes = data.transactions
      .filter((t) => t.type === 'income' || t.type === 'refund')
      .reduce((s, t) => s + t.amountKes, 0);
    const expenseKes = data.transactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amountKes, 0);
    const studyBlocksDone = state.studyBlocks.filter((b) => b.completed).length;
    const totalHabitWins = state.habits.reduce((s, h) => s + h.winsCount, 0);

    return {
      tasksDone,
      tasksTotal,
      focusMinutes,
      crmValueKes,
      incomeKes,
      expenseKes,
      studyBlocksDone,
      totalHabitWins,
    };
  }, [state, data]);

  const moduleDistribution = useMemo(
    () => [
      { label: 'Tasks', value: state.priorityTasks.length, color: 'var(--heimdal-primary)' },
      { label: 'CRM Leads', value: data.crmContacts.length, color: 'var(--heimdal-success)' },
      { label: 'Opportunities', value: data.opportunities.length, color: 'var(--heimdal-accent)' },
      { label: 'Notes & Captures', value: data.notes.length + data.captureItems.length, color: 'var(--heimdal-warning)' },
      { label: 'Finance Tx', value: data.transactions.length, color: '#f472b6' },
    ],
    [state.priorityTasks.length, data.crmContacts.length, data.opportunities.length, data.notes.length, data.captureItems.length, data.transactions.length]
  );

  const focusHoursBar = useMemo(
    () =>
      data.focusSessions
        .slice(0, 7)
        .reverse()
        .map((s) => ({
          label: s.startedAt.slice(5, 10),
          value: s.actualMinutes,
        })),
    [data.focusSessions]
  );

  const handleExportCsvReport = () => {
    const rows = [
      ['Metric', 'Domain', 'Value'],
      ['Tasks Completed', 'Productivity', `${metrics.tasksDone}/${metrics.tasksTotal}`],
      ['Deep Focus Minutes', 'Productivity', String(metrics.focusMinutes)],
      ['Open CRM Pipeline (KES)', 'Business', formatMoney(metrics.crmValueKes, 'KES')],
      ['Finance Income (KES)', 'Finance', formatMoney(metrics.incomeKes, 'KES')],
      ['Finance Expenses (KES)', 'Finance', formatMoney(metrics.expenseKes, 'KES')],
      ['Study Blocks Completed', 'Academic', String(metrics.studyBlocksDone)],
      ['Habit Wins', 'Personal', String(metrics.totalHabitWins)],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `heimdal-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Growth, Analytics &amp; Work Vault
          </h1>
          <p className="text-body-md text-on-surface-variant">
            Cross-module telemetry, personal goals &amp; skills, periodic gap reviews, and achievements vault.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex lg:hidden rounded-lg glass-panel p-1 gap-1">
            <button
              type="button"
              onClick={() => setTab('analytics')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'analytics' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Analytics
            </button>
            <button
              type="button"
              onClick={() => setTab('goals')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'goals' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              Goals &amp; Skills ({data.goals.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('reviews')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'reviews' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" />
              Reviews ({data.periodicReviews.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('vault')}
              className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'vault' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              Achievements Vault
            </button>
          </div>
        </div>
      </div>

      {tab === 'analytics' && (
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['All', 'Productivity', 'Business', 'Finance', 'Personal'] as const).map((dom) => (
                <button
                  key={dom}
                  type="button"
                  onClick={() => setDomainFilter(dom)}
                  className={`px-3 py-1 rounded font-label text-label-sm cursor-pointer ${
                    domainFilter === dom ? 'glass-btn-cyan' : 'glass-btn'
                  }`}
                >
                  {dom}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleExportCsvReport}
                className="glass-btn px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
            </div>
          </div>

          <section className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-gutter-md">
            {(domainFilter === 'All' || domainFilter === 'Productivity') && (
              <article className="glass-tint-cyan rounded-md p-4 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Focus Time Logged
                </span>
                <span className="font-mono text-mono-lg text-primary tabular-nums">
                  {metrics.focusMinutes} mins
                </span>
                <span className="text-[12px] text-on-surface-variant">
                  {metrics.tasksDone}/{metrics.tasksTotal} priority tasks completed
                </span>
              </article>
            )}
            {(domainFilter === 'All' || domainFilter === 'Business') && (
              <article className="glass-tint-emerald rounded-md p-4 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Active CRM Pipeline
                </span>
                <span className="font-mono text-mono-lg text-success tabular-nums">
                  {formatMoney(metrics.crmValueKes, 'KES')}
                </span>
                <span className="text-[12px] text-on-surface-variant">
                  {data.crmContacts.length} contacts · {state.ventures.length} ventures
                </span>
              </article>
            )}
            {(domainFilter === 'All' || domainFilter === 'Finance') && (
              <article className="glass-tint-amber rounded-md p-4 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Cumulative Ledger Cash Flow
                </span>
                <span className="font-mono text-mono-lg text-warning tabular-nums">
                  {formatMoney(metrics.incomeKes - metrics.expenseKes, 'KES')}
                </span>
                <span className="text-[12px] text-on-surface-variant">
                  In: {formatMoney(metrics.incomeKes, 'KES')} · Out: {formatMoney(metrics.expenseKes, 'KES')}
                </span>
              </article>
            )}
            {(domainFilter === 'All' || domainFilter === 'Personal') && (
              <article className="glass-panel rounded-md p-4 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Discipline &amp; Study Output
                </span>
                <span className="font-mono text-mono-lg text-on-surface tabular-nums">
                  {metrics.totalHabitWins} wins · {metrics.studyBlocksDone} study blocks
                </span>
                <span className="text-[12px] text-on-surface-variant">
                  {data.workouts.length} workouts logged
                </span>
              </article>
            )}
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md">
            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                Focus Session Output (Minutes)
              </h2>
              <BarChart
                data={focusHoursBar}
                valueFormatter={(v) => `${v}m`}
                emptyLabel="Complete a Tunnel Vision focus session to plot productivity output."
              />
            </section>
            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                Workspace Record Distribution
              </h2>
              <DonutChart segments={moduleDistribution} centerLabel="Records" />
            </section>
            <section className="xl:col-span-2 glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                AI Token Cost Trajectory (USD)
              </h2>
              <LineTrendChart
                data={data.usageRecords.slice(0, 10).reverse().map((u) => ({
                  label: u.createdAt.slice(5, 10),
                  value: u.estimatedCostUsd,
                }))}
                valueFormatter={(v) => `$${v.toFixed(4)}`}
                emptyLabel="No AI usage telemetry recorded yet."
              />
            </section>
          </div>
        </div>
      )}

      {tab === 'goals' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md">
          {/* Goals */}
          <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">
              Personal &amp; Venture Goals
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!goalTitle.trim()) return;
                addGoal({
                  title: goalTitle.trim(),
                  description: '',
                  domain: goalDomain,
                  progressPct: 0,
                  successCriteria: goalCriteria.trim() || 'Completion of key milestones',
                  milestones: goalMilestone.trim()
                    ? [{ id: createId('gm'), title: goalMilestone.trim(), completed: false }]
                    : [],
                  status: 'active',
                });
                setGoalTitle('');
                setGoalCriteria('');
                setGoalMilestone('');
              }}
              className="flex flex-col gap-2"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Goal title..."
                  className="glass-input sm:col-span-2 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
                <select
                  value={goalDomain}
                  onChange={(e) => setGoalDomain(e.target.value as GoalRecord['domain'])}
                  className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                >
                  <option value="Business">Business</option>
                  <option value="Personal">Personal</option>
                  <option value="Academic">Academic</option>
                  <option value="Finance">Finance</option>
                  <option value="Wellness">Wellness</option>
                </select>
              </div>
              <input
                type="text"
                value={goalCriteria}
                onChange={(e) => setGoalCriteria(e.target.value)}
                placeholder="Success criteria..."
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={goalMilestone}
                  onChange={(e) => setGoalMilestone(e.target.value)}
                  placeholder="Starter milestone (optional)"
                  className="glass-input flex-1 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
                <button
                  type="submit"
                  className="glass-btn-primary px-3 py-1.5 rounded font-label text-label-sm cursor-pointer inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Goal
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2">
              {data.goals.map((g) => (
                <div key={g.id} className="glass-tint-slate rounded p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-title text-title-sm text-on-surface">{g.title}</span>
                      <span className="block text-[12px] text-on-surface-variant">
                        {g.domain} · {g.successCriteria}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-mono-sm text-primary tabular-nums">
                        {g.progressPct}%
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteGoal(g.id)}
                        className="p-1 text-on-surface-variant hover:text-error cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={g.progressPct}
                    onChange={(e) => {
                      const pct = Number(e.target.value);
                      updateGoal(g.id, {
                        progressPct: pct,
                        status: pct >= 100 ? 'achieved' : 'active',
                      });
                    }}
                    className="accent-primary cursor-pointer"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Skills */}
          <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">
              Skills &amp; Competency Inventory
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!skillName.trim()) return;
                const pct = Math.min(100, Math.max(0, Number(skillPct) || 50));
                addSkill({
                  name: skillName.trim(),
                  category: skillCat.trim() || 'Technical',
                  status: pct >= 85 ? 'acquired' : 'developing',
                  proficiencyPct: pct,
                });
                setSkillName('');
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <input
                type="text"
                required
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder="Skill (e.g. TypeScript, Sales)"
                className="glass-input sm:col-span-2 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <input
                type="text"
                value={skillCat}
                onChange={(e) => setSkillCat(e.target.value)}
                placeholder="Category"
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <button
                type="submit"
                className="glass-btn-emerald rounded px-3 py-1.5 font-label text-label-sm cursor-pointer"
              >
                + Add Skill
              </button>
            </form>

            <div className="flex flex-col gap-2">
              {data.skills.map((s) => (
                <div key={s.id} className="glass-tint-slate rounded p-3 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="font-medium text-on-surface">
                      {s.name}{' '}
                      <span className="text-[11px] font-mono text-on-surface-variant">
                        ({s.category})
                      </span>
                    </span>
                    <span className="font-mono text-primary tabular-nums">
                      {s.proficiencyPct}% · {s.status}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={s.proficiencyPct}
                    onChange={(e) => {
                      const pct = Number(e.target.value);
                      updateSkill(s.id, {
                        proficiencyPct: pct,
                        status: pct >= 85 ? 'acquired' : 'developing',
                      });
                    }}
                    className="accent-primary cursor-pointer"
                  />
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'reviews' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!revSummary.trim()) return;
              addPeriodicReview({
                periodType: revType,
                periodLabel: revLabel.trim() || 'Period Review',
                summary: revSummary.trim(),
                wins: revWins.split('\n').map((x) => x.trim()).filter(Boolean),
                gapsIdentified: revGaps.split('\n').map((x) => x.trim()).filter(Boolean),
                nextPriorities: revNext.split('\n').map((x) => x.trim()).filter(Boolean),
              });
              setRevSummary('');
              setRevWins('');
              setRevGaps('');
              setRevNext('');
              pushToast('Periodic review archived.', 'success');
            }}
            className="xl:col-span-6 glass-panel rounded-md p-4 flex flex-col gap-3"
          >
            <h2 className="font-headline text-headline-md text-on-surface">
              Periodic Reflection &amp; Gap Review
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={revType}
                onChange={(e) =>
                  setRevType(e.target.value as PeriodicReviewRecord['periodType'])
                }
                className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
              >
                <option value="weekly">Weekly Review</option>
                <option value="monthly">Monthly Review</option>
                <option value="quarterly">Quarterly Review</option>
                <option value="annual">Annual Review</option>
              </select>
              <input
                type="text"
                value={revLabel}
                onChange={(e) => setRevLabel(e.target.value)}
                placeholder="Period label"
                className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
              />
            </div>
            <textarea
              rows={2}
              required
              value={revSummary}
              onChange={(e) => setRevSummary(e.target.value)}
              placeholder="Executive summary of this period..."
              className="glass-input rounded p-2.5 text-body-sm text-on-surface resize-none"
            />
            <textarea
              rows={2}
              value={revWins}
              onChange={(e) => setRevWins(e.target.value)}
              placeholder="Key wins (one per line)..."
              className="glass-input rounded p-2.5 text-body-sm text-on-surface resize-none"
            />
            <textarea
              rows={2}
              value={revGaps}
              onChange={(e) => setRevGaps(e.target.value)}
              placeholder="Gaps / blockers identified (one per line)..."
              className="glass-input rounded p-2.5 text-body-sm text-on-surface resize-none"
            />
            <textarea
              rows={2}
              value={revNext}
              onChange={(e) => setRevNext(e.target.value)}
              placeholder="Next period priorities (one per line)..."
              className="glass-input rounded p-2.5 text-body-sm text-on-surface resize-none"
            />
            <button
              type="submit"
              className="glass-btn-primary py-2 rounded font-label text-label-sm cursor-pointer"
            >
              Save Review
            </button>
          </form>

          <section className="xl:col-span-6 glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">Archived Reviews</h2>
            {data.periodicReviews.length === 0 ? (
              <div className="glass-tint-slate border-dashed rounded p-6 text-center text-body-sm text-on-surface-variant">
                No periodic reviews saved yet. Complete your first weekly or monthly reflection on the left.
              </div>
            ) : (
              data.periodicReviews.map((r) => (
                <article key={r.id} className="glass-tint-slate rounded p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-title text-title-sm text-on-surface">
                      {r.periodLabel}
                    </span>
                    <span className="font-mono text-[11px] uppercase text-primary">
                      {r.periodType}
                    </span>
                  </div>
                  <p className="text-body-sm text-on-surface-variant">{r.summary}</p>
                  {r.wins.length > 0 && (
                    <div className="text-[12px] text-success flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Wins: {r.wins.join(' · ')}</span>
                    </div>
                  )}
                </article>
              ))
            )}
          </section>
        </div>
      )}

      {tab === 'vault' && (
        <div className="-mx-4 sm:-mx-5 lg:-mx-gutter-xl">
          <HistoryAchievementsView />
        </div>
      )}
    </main>
  );
};
