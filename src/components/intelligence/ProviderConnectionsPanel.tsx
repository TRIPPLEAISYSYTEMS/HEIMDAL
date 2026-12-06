import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  HardDrive,
  KeyRound,
  Power,
  RefreshCw,
  Server,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import type { AgentProviderId } from '../../lib/agentProviders';
import type {
  CredentialStatus,
  FreeTierStatus,
  ProviderCatalogEntry,
} from '../../lib/ai/aiTypes';
import { ExternalAIShortcuts } from './ExternalAIShortcuts';

interface ProviderConnectionsPanelProps {
  providers: ProviderCatalogEntry[];
  loading?: boolean;
  onTestProvider: (providerId: AgentProviderId, modelId?: string) => Promise<void>;
  onToggleProvider: (providerId: AgentProviderId, enabled: boolean) => Promise<void>;
  onRefreshCatalog: (providerId?: AgentProviderId) => Promise<void>;
  onConfigureOllama: (baseUrl: string) => Promise<void>;
  testingProviderId: AgentProviderId | null;
  refreshingProviderId: AgentProviderId | 'all' | null;
}

const PRIORITY_PROVIDER_IDS = new Set<AgentProviderId>([
  'gemini',
  'openrouter',
  'groq',
  'cloudflare',
  'cerebras',
  'huggingface',
  'ollama',
]);

const STATUS_META: Record<CredentialStatus, { label: string; cls: string }> = {
  test_passed: { label: 'Verified Ready', cls: 'text-success' },
  configured: { label: 'Configured', cls: 'text-primary' },
  not_configured: { label: 'Not Configured', cls: 'text-on-surface-variant' },
  rate_limited: { label: 'Cooldown / Limited', cls: 'text-warning' },
  invalid_credentials: { label: 'Invalid Credentials', cls: 'text-danger' },
  unavailable: { label: 'Unavailable', cls: 'text-danger' },
  disabled: { label: 'Disabled', cls: 'text-on-surface-variant' },
};

const FREE_META: Record<FreeTierStatus, { label: string; cls: string }> = {
  verified_free: { label: 'Verified Free Tier', cls: 'text-success' },
  free_limited: { label: 'Free Tier / Credits', cls: 'text-warning' },
  paid: { label: 'Paid API', cls: 'text-danger' },
  unknown: { label: 'Pricing Unknown', cls: 'text-on-surface-variant' },
};

export const ProviderConnectionsPanel: React.FC<ProviderConnectionsPanelProps> = ({
  providers,
  loading,
  onTestProvider,
  onToggleProvider,
  onRefreshCatalog,
  onConfigureOllama,
  testingProviderId,
  refreshingProviderId,
}) => {
  const [filter, setFilter] = useState<'priority' | 'configured' | 'all'>('priority');
  const [ollamaUrlInput, setOllamaUrlInput] = useState(
    providers.find((p) => p.id === 'ollama')?.endpointDisplay || 'http://127.0.0.1:11434'
  );
  const [savingOllama, setSavingOllama] = useState(false);

  const visibleProviders = providers.filter((p) => {
    if (filter === 'configured') return p.configured;
    if (filter === 'priority') return PRIORITY_PROVIDER_IDS.has(p.id) || p.configured;
    return true;
  });

  const handleOllamaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOllama(true);
    try {
      await onConfigureOllama(ollamaUrlInput.trim());
    } finally {
      setSavingOllama(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="glass-panel rounded-xl p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
          <div>
            <h2 className="font-title text-title-sm text-on-surface">
              Server-Managed AI Provider Connections
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              API secrets are read strictly on the backend from environment variables or host secrets and are never stored in browser storage.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-surface-container p-0.5 border border-outline-variant">
              {(
                [
                  { id: 'priority', label: 'Priority & Ready' },
                  { id: 'configured', label: 'Configured' },
                  { id: 'all', label: `All (${providers.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-label cursor-pointer whitespace-nowrap shrink-0 ${
                    filter === tab.id ? 'glass-btn-cyan text-primary' : 'text-on-surface-variant'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={Boolean(refreshingProviderId) || loading}
              onClick={() => void onRefreshCatalog()}
              className="px-3 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingProviderId === 'all' ? 'animate-spin' : ''}`}
              />
              <span>Refresh Catalogues</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {visibleProviders.map((provider) => {
            const statusInfo = STATUS_META[provider.credentialStatus] ?? STATUS_META.not_configured;
            const freeInfo = FREE_META[provider.freeTierSummary];
            const isTesting = testingProviderId === provider.id;
            const isRefreshing = refreshingProviderId === provider.id;

            return (
              <article
                key={provider.id}
                className="glass-tint-slate rounded-xl p-3.5 border border-outline-variant flex flex-col gap-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {provider.isLocal ? (
                      <HardDrive className="w-4 h-4 text-success shrink-0" />
                    ) : (
                      <Globe className="w-4 h-4 text-primary shrink-0" />
                    )}
                    <div className="min-w-0">
                      <h3 className="font-title text-title-sm text-on-surface truncate">
                        {provider.name}
                      </h3>
                      <p className="font-mono text-[11px] text-on-surface-variant">
                        {provider.isLocal ? 'Local Endpoint' : 'Cloud API'} ·{' '}
                        <span className={freeInfo.cls}>{freeInfo.label}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`font-mono text-xs font-medium ${statusInfo.cls}`}>
                      {statusInfo.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onToggleProvider(provider.id, !provider.enabled)}
                      title={provider.enabled ? 'Disable provider for routing' : 'Enable provider'}
                      className={`px-2 py-1 rounded-md text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        provider.enabled ? 'glass-btn-emerald text-success' : 'glass-btn text-on-surface-variant'
                      }`}
                    >
                      <Power className="w-3 h-3" />
                      <span>{provider.enabled ? 'Enabled' : 'Disabled'}</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs text-on-surface-variant leading-relaxed">
                  {provider.description}
                </p>

                <div className="rounded-lg bg-surface-container/70 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1.5 text-on-surface">
                    <KeyRound className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>
                      Env: <code className="text-primary">{provider.envVar}</code>
                      {provider.secondaryEnvVar && (
                        <>
                          {' '}
                          + <code className="text-primary">{provider.secondaryEnvVar}</code>
                        </>
                      )}
                    </span>
                  </span>

                  <span className="text-on-surface-variant tabular-nums">
                    {provider.models.length} {provider.models.length === 1 ? 'model' : 'models'}
                    {typeof provider.lastLatencyMs === 'number' && ` · ${provider.lastLatencyMs}ms`}
                  </span>
                </div>

                {provider.id === 'ollama' && (
                  <form
                    onSubmit={handleOllamaSubmit}
                    className="rounded-lg glass-panel p-2.5 flex flex-col gap-2 border border-outline-variant/60"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-label text-on-surface inline-flex items-center gap-1">
                        <Server className="w-3.5 h-3.5 text-success" />
                        Ollama Endpoint URL (Local or Private HTTPS Tunnel)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        value={ollamaUrlInput}
                        onChange={(e) => setOllamaUrlInput(e.target.value)}
                        placeholder="http://127.0.0.1:11434 or https://ollama-host.ts.net"
                        className="flex-1 min-w-0 glass-input rounded-lg px-2.5 py-1 font-mono text-xs text-on-surface"
                      />
                      <button
                        type="submit"
                        disabled={savingOllama}
                        className="px-2.5 py-1 rounded-lg glass-btn-cyan text-xs font-label cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {savingOllama ? 'Saving...' : 'Apply & Discover'}
                      </button>
                    </div>
                    <p className="text-[11px] text-on-surface-variant">
                      <code>127.0.0.1</code> only connects when the Node server runs on your machine. On hosted cloud servers, connect via an HTTPS tunnel (e.g. Tailscale Funnel or Cloudflare Tunnel) and set <code>ALLOW_LOCAL_AI=true</code>.
                    </p>
                  </form>
                )}

                {provider.lastError && (
                  <div className="rounded-lg glass-tint-amber px-2.5 py-1.5 text-[11px] text-warning flex items-start gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{provider.lastError}</span>
                  </div>
                )}

                {provider.credentialStatus === 'test_passed' && !provider.lastError && (
                  <div className="text-[11px] font-mono text-success inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Last verified{' '}
                      {provider.lastTestedAt
                        ? new Date(provider.lastTestedAt).toLocaleTimeString()
                        : 'recently'}
                    </span>
                  </div>
                )}

                <p className="text-[11px] text-on-surface-variant/90">
                  Data policy: {provider.dataUseNotice}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-outline-variant/60 mt-auto">
                  <div className="flex items-center gap-3 text-[11px] font-mono">
                    <a
                      href={provider.docsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline inline-flex items-center gap-1"
                    >
                      <span>Docs</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={provider.freeTierPolicyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-on-surface-variant hover:text-primary hover:underline inline-flex items-center gap-1"
                    >
                      <span>Free Tier Policy</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="flex items-center gap-2">
                    {provider.supportsModelDiscovery && (
                      <button
                        type="button"
                        disabled={isRefreshing}
                        onClick={() => void onRefreshCatalog(provider.id)}
                        className="px-2.5 py-1 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
                        <span>Discover</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => void onTestProvider(provider.id, provider.models[0]?.modelId)}
                      className="px-2.5 py-1 rounded-lg glass-btn-cyan text-xs font-label text-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <Wifi className="w-3 h-3" />
                      <span>{isTesting ? 'Testing...' : 'Test Connection'}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <ExternalAIShortcuts />
    </div>
  );
};
