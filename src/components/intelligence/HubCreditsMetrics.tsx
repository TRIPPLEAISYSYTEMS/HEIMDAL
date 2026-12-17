import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { AIUsageSummaryResponse } from '../../lib/ai/aiTypes';
import {
  CREDITS_PER_USD,
  computeCreditsUsageMetrics,
} from '../../lib/ai/intelligenceHubLogic';
import type { AIUsageRecord } from '../../types/neuralTrack';
import { BarChart } from '../ui/SimpleCharts';

interface HubCreditsMetricsProps {
  usageRecords: AIUsageRecord[];
  serverSummary: AIUsageSummaryResponse | null;
  monthlyBudgetUsd: number;
  onUpdateMonthlyBudgetUsd: (budgetUsd: number) => void;
  onRefreshServerSummary?: () => Promise<void>;
  refreshing?: boolean;
}

export const HubCreditsMetrics: React.FC<HubCreditsMetricsProps> = ({
  usageRecords,
  serverSummary,
  monthlyBudgetUsd,
  onUpdateMonthlyBudgetUsd,
  onRefreshServerSummary,
  refreshing,
}) => {
  const [budgetDraft, setBudgetDraft] = useState(String(monthlyBudgetUsd));

  const localSummary = useMemo(
    () => computeCreditsUsageMetrics(usageRecords, monthlyBudgetUsd),
    [usageRecords, monthlyBudgetUsd]
  );

  // Merge server totals when authenticated and higher than local session count
  const totalRequests = Math.max(
    localSummary.totalRequests,
    serverSummary?.monthRequests ?? 0
  );
  const todayRequests = Math.max(
    localSummary.todayRequests,
    serverSummary?.todayRequests ?? 0
  );
  const totalInputTokens = Math.max(
    localSummary.totalInputTokens,
    serverSummary?.totalInputTokens ?? 0
  );
  const totalOutputTokens = Math.max(
    localSummary.totalOutputTokens,
    serverSummary?.totalOutputTokens ?? 0
  );
  const totalTokens = totalInputTokens + totalOutputTokens;
  const estimatedCostUsd = Math.max(
    localSummary.estimatedCostUsd,
    serverSummary?.estimatedCostUsd ?? 0
  );
  const creditsUsed = Number((estimatedCostUsd * CREDITS_PER_USD).toFixed(2));
  const monthlyBudgetCredits = Number((monthlyBudgetUsd * CREDITS_PER_USD).toFixed(0));
  const remainingCredits = Math.max(0, Number((monthlyBudgetCredits - creditsUsed).toFixed(2)));
  const utilizationPct = Math.min(
    100,
    monthlyBudgetCredits > 0 ? Math.round((creditsUsed / monthlyBudgetCredits) * 100) : 0
  );

  const chartData = useMemo(() => {
    return localSummary.byProvider.map((row) => ({
      label: row.providerName.split(' ')[0],
      value: row.totalTokens,
      color: 'var(--color-primary)',
    }));
  }, [localSummary.byProvider]);

  const handleBudgetApply = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(budgetDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    onUpdateMonthlyBudgetUsd(Number(parsed.toFixed(2)));
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 4-Metric KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Requests (Today / Total)</p>
          <p className="font-mono text-2xl font-semibold text-on-surface tabular-nums mt-1">
            {todayRequests} / {totalRequests}
          </p>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Tokens Processed</p>
          <p className="font-mono text-2xl font-semibold text-on-surface tabular-nums mt-1">
            {totalTokens.toLocaleString()}
          </p>
          <p className="font-mono text-[11px] text-on-surface-variant tabular-nums mt-0.5">
            {totalInputTokens.toLocaleString()} in · {totalOutputTokens.toLocaleString()} out
          </p>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">AI Credits Used</p>
          <p className="font-mono text-2xl font-semibold text-on-surface tabular-nums mt-1">
            {creditsUsed.toLocaleString()} cr
          </p>
          <p className="font-mono text-[11px] text-on-surface-variant tabular-nums mt-0.5">
            ${estimatedCostUsd.toFixed(4)} USD est.
          </p>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Remaining Budget</p>
          <p className="font-mono text-2xl font-semibold text-on-surface tabular-nums mt-1">
            {remainingCredits.toLocaleString()} cr
          </p>
          <p className="font-mono text-[11px] text-on-surface-variant tabular-nums mt-0.5">
            {utilizationPct}% of {monthlyBudgetCredits.toLocaleString()} cr limit
          </p>
        </div>
      </div>

      {/* Credit Budget Bar + Controls */}
      <section className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-title text-title-sm text-on-surface">
              Monthly AI Credit Allocation
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              1 USD equals {CREDITS_PER_USD.toLocaleString()} AI Credits. Free-tier model calls log 0 credits while tracking token throughput.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleBudgetApply} className="flex items-center gap-2">
              <label className="text-xs font-label text-on-surface-variant whitespace-nowrap">
                Limit ($ USD):
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                className="w-20 glass-input rounded-lg px-2.5 py-1 font-mono text-xs text-on-surface tabular-nums"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-lg glass-btn-cyan text-xs font-label text-primary cursor-pointer whitespace-nowrap"
              >
                Update
              </button>
            </form>

            {onRefreshServerSummary && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void onRefreshServerSummary()}
                className="px-2.5 py-1 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>
        </div>

        <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden border border-outline-variant/60">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${utilizationPct}%` }}
          />
        </div>
      </section>

      {/* Token Volume & Provider Usage Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-3">
          <h2 className="font-title text-title-sm text-on-surface">
            Token Volume by Provider
          </h2>
          <BarChart
            data={chartData}
            emptyLabel="No AI requests recorded yet. Send a message in AI Chat to track token usage."
          />
        </section>

        <section className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-3">
          <h2 className="font-title text-title-sm text-on-surface">
            Credits &amp; Latency by Provider
          </h2>
          {localSummary.byProvider.length === 0 ? (
            <div className="h-[140px] flex items-center justify-center rounded-lg border border-dashed border-outline-variant text-xs text-on-surface-variant">
              Provider usage breakdown appears after your first chat turn.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-outline-variant text-on-surface-variant">
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Reqs</th>
                    <th className="py-2 pr-3">Tokens</th>
                    <th className="py-2 pr-3">Credits</th>
                    <th className="py-2 pr-3">Avg Latency</th>
                    <th className="py-2">Errors</th>
                  </tr>
                </thead>
                <tbody>
                  {localSummary.byProvider.map((row) => (
                    <tr key={row.providerId} className="border-b border-outline-variant/40 font-mono">
                      <td className="py-2 pr-3 text-on-surface">{row.providerName}</td>
                      <td className="py-2 pr-3 tabular-nums">{row.requests}</td>
                      <td className="py-2 pr-3 tabular-nums">{row.totalTokens.toLocaleString()}</td>
                      <td className="py-2 pr-3 tabular-nums">{row.creditsUsed} cr</td>
                      <td className="py-2 pr-3 tabular-nums">{row.avgLatencyMs}ms</td>
                      <td className="py-2 tabular-nums">{row.errorCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Recent Request Ledger */}
      <section className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-3">
        <h2 className="font-title text-title-sm text-on-surface">
          Recent Request &amp; Credit Ledger ({usageRecords.length})
        </h2>
        {usageRecords.length === 0 ? (
          <p className="text-xs text-on-surface-variant">
            No AI requests logged yet.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3">In / Out Tokens</th>
                  <th className="py-2 pr-3">Credits</th>
                  <th className="py-2 pr-3">Latency</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {usageRecords.slice(0, 30).map((u) => (
                  <tr key={u.id} className="border-b border-outline-variant/40 font-mono">
                    <td className="py-2 pr-3 tabular-nums text-on-surface-variant">
                      {new Date(u.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2 pr-3 text-on-surface">{u.providerId}</td>
                    <td className="py-2 pr-3 truncate max-w-[180px]">{u.modelId}</td>
                    <td className="py-2 pr-3 tabular-nums">
                      {u.inputTokens.toLocaleString()} / {u.outputTokens.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">
                      {(u.estimatedCostUsd * CREDITS_PER_USD).toFixed(2)} cr
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{u.latencyMs}ms</td>
                    <td className={`py-2 ${u.status === 'ok' ? 'text-success' : 'text-danger'}`}>
                      {u.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
