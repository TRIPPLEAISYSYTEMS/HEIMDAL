import React from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  HardDrive,
  KeyRound,
  Power,
  RefreshCw,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import {
  getActiveAgentProviders,
  getComingSoonAgentProviders,
  isProviderActive,
  type AgentProviderId,
} from '../../lib/agentProviders';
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
  testingProviderId,
  refreshingProviderId,
}) => {
  const activeProviders = providers.filter((p) => isProviderActive(p.id));
  const activeFallbackDefs = activeProviders.length === 0 ? getActiveAgentProviders() : [];
  const comingSoonProviders = getComingSoonAgentProviders();

  return (
    <div className="flex flex-col gap-4">
      <section className="glass-panel rounded-xl p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
          <div>
            <h2 className="font-title text-title-sm text-on-surface">
              Active AI Provider · NVIDIA NIM
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              NVIDIA NIM is currently enabled for chat, routing, and live model discovery. Server secrets are read strictly from environment variables or host secrets.
            </p>
          </div>

          {activeProviders.length > 0 && (
            <button
              type="button"
              disabled={Boolean(refreshingProviderId) || loading}
              onClick={() => void onRefreshCatalog()}
              className="px-3 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingProviderId === 'all' ? 'animate-spin' : ''}`}
              />
              <span>Refresh Catalogue</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3">
          {activeProviders.map((provider) => {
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
                    <Globe className="w-4 h-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <h3 className="font-title text-title-sm text-on-surface truncate">
                        {provider.name}
                      </h3>
                      <p className="font-mono text-[11px] text-on-surface-variant">
                        Cloud API · <span className={freeInfo.cls}>{freeInfo.label}</span>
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
                    </span>
                  </span>

                  <span className="text-on-surface-variant tabular-nums">
                    {provider.models.length} {provider.models.length === 1 ? 'model' : 'models'}
                    {typeof provider.lastLatencyMs === 'number' && ` · ${provider.lastLatencyMs}ms`}
                  </span>
                </div>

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

          {activeFallbackDefs.map((def) => {
            const freeInfo = FREE_META[def.freeTierSummary];
            return (
              <article
                key={def.id}
                className="glass-tint-slate rounded-xl p-3.5 border border-outline-variant flex flex-col gap-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Globe className="w-4 h-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <h3 className="font-title text-title-sm text-on-surface truncate">
                        {def.name}
                      </h3>
                      <p className="font-mono text-[11px] text-on-surface-variant">
                        Cloud API · <span className={freeInfo.cls}>{freeInfo.label}</span>
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-primary">Active Provider</span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  {def.description}
                </p>
                <div className="rounded-lg bg-surface-container/70 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1.5 text-on-surface">
                    <KeyRound className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>
                      Env: <code className="text-primary">{def.envVar}</code>
                    </span>
                  </span>
                  <span className="text-on-surface-variant">
                    Configure in Intelligence → Models &amp; Keys or server environment
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Coming Soon AI Providers Section */}
      <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-primary shrink-0" />
            <div>
              <h2 className="font-title text-title-sm text-on-surface">
                Coming Soon AI Providers ({comingSoonProviders.length})
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                These models are paused while Heimdal runs exclusively on NVIDIA NIM. They will return in a future release.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {comingSoonProviders.map((provider) => {
            const freeInfo = FREE_META[provider.freeTierSummary];
            return (
              <article
                key={provider.id}
                className="rounded-xl p-3.5 border border-outline-variant/60 bg-surface-container/40 flex flex-col gap-2 opacity-80"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {provider.isLocal ? (
                      <HardDrive className="w-4 h-4 text-on-surface-variant shrink-0" />
                    ) : (
                      <Globe className="w-4 h-4 text-on-surface-variant shrink-0" />
                    )}
                    <div className="min-w-0">
                      <h3 className="font-title text-sm font-medium text-on-surface truncate">
                        {provider.name}
                      </h3>
                      <p className="font-mono text-[11px] text-on-surface-variant">
                        <span className={freeInfo.cls}>{freeInfo.label}</span> · {provider.models.length}{' '}
                        {provider.models.length === 1 ? 'model' : 'models'}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-warning whitespace-nowrap shrink-0">
                    Coming Soon
                  </span>
                </div>

                <p className="text-[11px] text-on-surface-variant leading-relaxed line-clamp-2">
                  {provider.description}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <ExternalAIShortcuts />
    </div>
  );
};
