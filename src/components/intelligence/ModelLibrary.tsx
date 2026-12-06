import React, { useMemo, useState } from 'react';
import {
  Cpu,
  ExternalLink,
  Eye,
  Globe,
  HardDrive,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import type { AgentProviderId } from '../../lib/agentProviders';
import type {
  FreeTierStatus,
  ModelDescriptor,
  ProviderCatalogEntry,
} from '../../lib/ai/aiTypes';

interface ModelLibraryProps {
  providers: ProviderCatalogEntry[];
  onUseModel: (providerId: AgentProviderId, modelId: string) => void;
  onRefreshCatalog: (providerId?: AgentProviderId) => Promise<void>;
  refreshing: boolean;
}

const FREE_STATUS_META: Record<FreeTierStatus, { label: string; cls: string }> = {
  verified_free: { label: 'Verified Free', cls: 'text-success' },
  free_limited: { label: 'Free Limited', cls: 'text-warning' },
  paid: { label: 'Paid', cls: 'text-danger' },
  unknown: { label: 'Unknown', cls: 'text-on-surface-variant' },
};

export const ModelLibrary: React.FC<ModelLibraryProps> = ({
  providers,
  onUseModel,
  onRefreshCatalog,
  refreshing,
}) => {
  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [freeFilter, setFreeFilter] = useState<FreeTierStatus | 'all'>('all');
  const [capVision, setCapVision] = useState(false);
  const [capTools, setCapTools] = useState(false);
  const [capReasoning, setCapReasoning] = useState(false);
  const [capCoding, setCapCoding] = useState(false);
  const [capLocalOnly, setCapLocalOnly] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: { provider: ProviderCatalogEntry; model: ModelDescriptor }[] = [];
    for (const p of providers) {
      if (providerFilter !== 'all' && p.id !== providerFilter) continue;
      if (capLocalOnly && !p.isLocal) continue;
      for (const m of p.models) {
        if (freeFilter !== 'all' && m.freeTierStatus !== freeFilter) continue;
        if (capVision && !m.supportsVision) continue;
        if (capTools && !m.supportsTools) continue;
        if (capReasoning && !m.supportsReasoning) continue;
        if (capCoding && !m.supportsCoding) continue;
        if (q) {
          const hay = `${p.name} ${p.id} ${m.displayName} ${m.modelId} ${m.tierHint ?? ''}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        list.push({ provider: p, model: m });
      }
    }
    return list;
  }, [
    providers,
    query,
    providerFilter,
    freeFilter,
    capVision,
    capTools,
    capReasoning,
    capCoding,
    capLocalOnly,
  ]);

  return (
    <section className="glass-panel rounded-xl p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
        <div>
          <h2 className="font-title text-title-sm text-on-surface">
            Unified Model Library ({rows.length})
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Models are labeled Verified Free only when backed by official free-tier docs or zero-price live discovery. Paid and Unknown models never enter Auto Free.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => void onRefreshCatalog()}
          className="px-3 py-1.5 rounded-lg glass-btn-cyan text-primary text-xs font-label inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Live Catalogues'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search models, IDs, or providers..."
            className="w-full glass-input rounded-lg pl-8 pr-3 py-1.5 text-xs text-on-surface"
          />
        </div>

        <select
          aria-label="Filter by provider"
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
        >
          <option value="all">All Providers</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.models.length})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by free tier status"
          value={freeFilter}
          onChange={(e) => setFreeFilter(e.target.value as FreeTierStatus | 'all')}
          className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
        >
          <option value="all">All Pricing Tiers</option>
          <option value="verified_free">Verified Free Only</option>
          <option value="free_limited">Free Limited / Credits</option>
          <option value="paid">Paid</option>
          <option value="unknown">Pricing Unknown</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {[
          { label: 'Vision', active: capVision, toggle: () => setCapVision((v) => !v) },
          { label: 'Tool Calling', active: capTools, toggle: () => setCapTools((v) => !v) },
          { label: 'Reasoning', active: capReasoning, toggle: () => setCapReasoning((v) => !v) },
          { label: 'Coding', active: capCoding, toggle: () => setCapCoding((v) => !v) },
          { label: 'Local Ollama', active: capLocalOnly, toggle: () => setCapLocalOnly((v) => !v) },
        ].map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={chip.toggle}
            className={`px-2.5 py-1 rounded-lg font-label text-xs cursor-pointer whitespace-nowrap shrink-0 ${
              chip.active ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Results Grid */}
      {rows.length === 0 ? (
        <p className="text-xs text-on-surface-variant py-6 text-center">
          No models match the active filters.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[620px] overflow-y-auto pr-1">
          {rows.map(({ provider, model }) => {
            const freeInfo = FREE_STATUS_META[model.freeTierStatus];
            const ready = provider.configured && provider.enabled && model.isAvailable;

            return (
              <article
                key={`${provider.id}:${model.modelId}`}
                className="glass-tint-slate rounded-xl p-3 border border-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-title text-title-sm text-on-surface truncate">
                      {model.displayName}
                    </h3>
                    <p className="font-mono text-[11px] text-on-surface-variant truncate">
                      {model.modelId}
                    </p>
                  </div>
                  <span className={`font-mono text-[11px] shrink-0 ${freeInfo.cls}`}>
                    {freeInfo.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-on-surface-variant">
                  {provider.isLocal ? (
                    <HardDrive className="w-3 h-3 text-success shrink-0" />
                  ) : (
                    <Globe className="w-3 h-3 text-primary shrink-0" />
                  )}
                  <span>{provider.name}</span>
                  <span>·</span>
                  <span className={ready ? 'text-success' : 'text-warning'}>
                    {!provider.configured
                      ? 'Missing Env'
                      : !provider.enabled
                      ? 'Disabled'
                      : !model.isAvailable
                      ? 'Unavailable'
                      : 'Ready'}
                  </span>
                  {model.contextWindow && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5 tabular-nums">
                        <Cpu className="w-3 h-3" /> {Math.round(model.contextWindow / 1000)}k ctx
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-on-surface-variant">
                  {model.supportsStreaming && (
                    <span className="inline-flex items-center gap-0.5">
                      <Zap className="w-3 h-3 text-primary" /> Stream
                    </span>
                  )}
                  {model.supportsTools && (
                    <span className="inline-flex items-center gap-0.5">
                      <Wrench className="w-3 h-3 text-primary" /> Tools
                    </span>
                  )}
                  {model.supportsVision && (
                    <span className="inline-flex items-center gap-0.5">
                      <Eye className="w-3 h-3 text-primary" /> Vision
                    </span>
                  )}
                  {model.supportsReasoning && (
                    <span className="inline-flex items-center gap-0.5">
                      <Sparkles className="w-3 h-3 text-primary" /> Reasoning
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-outline-variant/60 mt-auto text-[11px] font-mono">
                  <span className="text-on-surface-variant truncate">
                    {model.discoverySource === 'live_api'
                      ? 'Live API'
                      : model.discoverySource === 'local_ollama'
                      ? 'Local Tags'
                      : 'Verified Registry'}
                    {model.lastVerifiedAt ? ` · ${model.lastVerifiedAt.slice(0, 10)}` : ''}
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    {model.sourceUrl && (
                      <a
                        href={model.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Pricing / model source"
                        className="text-on-surface-variant hover:text-primary"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onUseModel(provider.id, model.modelId)}
                      className="px-2.5 py-1 rounded-lg glass-btn-cyan text-primary font-label cursor-pointer whitespace-nowrap"
                    >
                      Use Model
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
