import React, { useMemo } from 'react';
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react';
import type { AIUsageSummaryResponse } from '../../lib/ai/aiTypes';
import type { AIUsageRecord } from '../../types/neuralTrack';
import { BarChart } from '../ui/SimpleCharts';

interface QuotaStatusPanelProps {
  summary: AIUsageSummaryResponse | null;
  loading?: boolean;
  onRefresh: () => Promise<void>;
  sessionUsageRecords: AIUsageRecord[];
}

const QUOTA_SOURCE_LABEL = {
  provider_reported: 'Provider headers',
  locally_estimated: 'Local estimate',
  unknown: 'Unreported',
} as const;

export const QuotaStatusPanel: React.FC<QuotaStatusPanelProps> = ({
  summary,
  loading,
  onRefresh,
  sessionUsageRecords,
}) => {
  const chartData = useMemo(() => {
    if (summary && summary.byProvider.some((p) => p.inputTokens + p.outputTokens > 0)) {
      return summary.byProvider
        .filter((p) => p.inputTokens + p.outputTokens > 0)
        .map((p) => ({
          label: p.providerName.split(' ')[0],
          value: p.inputTokens + p.outputTokens,
          color: 'var(--color-primary)',
        }));
    }
    const map = new Map<string, number>();
    for (const u of sessionUsageRecords) {
      map.set(u.providerId, (map.get(u.providerId) ?? 0) + u.inputTokens + u.outputTokens);
    }
    return Array.from(map.entries()).map(([label, value]) => ({
      label,
      value,
      color: 'var(--color-primary)',
    }));
  }, [summary, sessionUsageRecords]);

  const totalSessionCost = sessionUsageRecords.reduce((s, r) => s + r.estimatedCostUsd, 0);
  const totalTokens = summary
    ? summary.totalInputTokens + summary.totalOutputTokens
    : sessionUsageRecords.reduce((s, r) => s + r.inputTokens + r.outputTokens, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-panel rounded-xl p-3.5">
          <p className="text-xs text-on-surface-variant">Requests Today</p>
          <p className="font-mono text-xl text-on-surface tabular-nums mt-1">
            {summary?.todayRequests ?? sessionUsageRecords.length}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-3.5">
          <p className="text-xs text-on-surface-variant">Requests (Month)</p>
          <p className="font-mono text-xl text-on-surface tabular-nums mt-1">
            {summary?.monthRequests ?? sessionUsageRecords.length}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-3.5">
          <p className="text-xs text-on-surface-variant">Total Tokens</p>
          <p className="font-mono text-xl text-on-surface tabular-nums mt-1">
            {totalTokens.toLocaleString()}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-3.5">
          <p className="text-xs text-on-surface-variant">Estimated API Cost</p>
          <p className="font-mono text-xl text-on-surface tabular-nums mt-1">
            ${(summary?.estimatedCostUsd ?? totalSessionCost).toFixed(4)}
          </p>
        </div>
      </div>

      <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-primary" />
            <h2 className="font-title text-title-sm text-on-surface">
              Provider Quota, Cooldowns &amp; Telemetry
            </h2>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh()}
            className="px-2.5 py-1 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {summary && summary.byProvider.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Quota Confidence</th>
                  <th className="py-2 pr-3">Remaining</th>
                  <th className="py-2 pr-3">Cooldown</th>
                  <th className="py-2 pr-3">Reqs</th>
                  <th className="py-2 pr-3">Avg Latency</th>
                  <th className="py-2">Errors</th>
                </tr>
              </thead>
              <tbody>
                {summary.byProvider.map((row) => (
                  <tr key={row.providerId} className="border-b border-outline-variant/40 font-mono">
                    <td className="py-1.5 pr-3 text-on-surface">{row.providerName}</td>
                    <td className="py-1.5 pr-3">{row.credentialStatus}</td>
                    <td className="py-1.5 pr-3 text-on-surface-variant">
                      {QUOTA_SOURCE_LABEL[row.quota.source]}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums">
                      {typeof row.quota.remainingRequests === 'number'
                        ? `${row.quota.remainingRequests} req`
                        : typeof row.quota.remainingTokens === 'number'
                        ? `${row.quota.remainingTokens} tok`
                        : '—'}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums">
                      {row.quota.cooldownUntil
                        ? new Date(row.quota.cooldownUntil).toLocaleTimeString()
                        : '—'}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums">{row.requestsToday}</td>
                    <td className="py-1.5 pr-3 tabular-nums">
                      {row.avgLatencyMs > 0 ? `${row.avgLatencyMs}ms` : '—'}
                    </td>
                    <td className="py-1.5 tabular-nums">{row.errorCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-on-surface-variant">
            Provider metrics appear once authenticated telemetry loads from the server.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
          <h2 className="font-title text-title-sm text-on-surface">Token Volume by Provider</h2>
          <BarChart data={chartData} />
        </section>

        <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
          <h2 className="font-title text-title-sm text-on-surface">
            Recent Provider Errors &amp; Session Log
          </h2>
          {summary && summary.recentErrors.length > 0 ? (
            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
              {summary.recentErrors.map((err) => (
                <div
                  key={err.id}
                  className="rounded-lg glass-tint-amber p-2.5 text-xs flex items-start gap-2"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] text-on-surface">
                      {err.providerId} · {err.modelId} · {err.code}
                    </p>
                    <p className="text-on-surface-variant mt-0.5">{err.message}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : sessionUsageRecords.length === 0 ? (
            <p className="text-xs text-on-surface-variant">No inference errors or calls logged yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-60">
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
                  {sessionUsageRecords.slice(0, 20).map((u) => (
                    <tr key={u.id} className="border-b border-outline-variant/40 font-mono">
                      <td className="py-1.5 pr-2">{u.agentId}</td>
                      <td className="py-1.5 pr-2 truncate max-w-[140px]">{u.modelId}</td>
                      <td className="py-1.5 pr-2 tabular-nums">
                        {u.inputTokens + u.outputTokens}
                      </td>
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
    </div>
  );
};
