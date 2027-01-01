import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Search,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type { AgentProviderId } from '../../lib/agentProviders';
import type { FreeTierStatus } from '../../lib/ai/aiTypes';
import {
  DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN,
  DEFAULT_OMNIROUTE_COMBO,
  type KeyProbeResult,
  type RoutingKeyBundle,
} from '../../lib/ai/routingKeyBundle';
import {
  filterCatalogModels,
  validateProviderKeyInput,
  type HubProviderEntry,
  type ProviderKeyConfig,
} from '../../lib/ai/intelligenceHubLogic';

interface HubModelLibraryProps {
  providers: HubProviderEntry[];
  activeProviderId: AgentProviderId;
  activeModelId: string;
  initialConfigureProviderId?: AgentProviderId | null;
  onClearInitialConfigure?: () => void;
  onSelectModel: (providerId: AgentProviderId, modelId: string) => void;
  onSaveProviderKey: (
    providerId: AgentProviderId,
    input: { apiKey?: string; secondaryKey?: string; baseUrl?: string }
  ) => Promise<{ syncedToCloud?: boolean; notice?: string; syncWarning?: string } | void>;
  onClearProviderKey: (providerId: AgentProviderId) => Promise<void>;
  onTestProviderKey: (providerId: AgentProviderId, modelId?: string) => Promise<void>;
  onDetectModels?: (providerId: AgentProviderId) => Promise<void>;
  detectingProviderId?: AgentProviderId | null;
  discoveryStatusByProvider?: Partial<
    Record<AgentProviderId, { ok: boolean; count?: number; message: string }>
  >;
  onRefreshCatalog: () => Promise<void>;
  refreshingCatalog: boolean;
  testingProviderId: AgentProviderId | null;
  canRefreshCatalog: boolean;
  routingBundle?: RoutingKeyBundle;
  onSaveOmniRoute?: (input: {
    omniRouteUrl?: string;
    omniRouteApiKey?: string;
    omniRouteModel?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  probeResults?: KeyProbeResult[];
  onlinePairedDeviceCount?: number;
  wsConnected?: boolean;
  onSyncKeysToDevices?: () => void;
  onPullKeysFromDevices?: () => void;
}

const FREE_TIER_LABELS: Record<FreeTierStatus, { label: string; cls: string }> = {
  verified_free: { label: 'Verified Free', cls: 'text-success' },
  free_limited: { label: 'Free Credits', cls: 'text-warning' },
  paid: { label: 'Paid API', cls: 'text-danger' },
  unknown: { label: 'Custom / Unknown', cls: 'text-on-surface-variant' },
};

export const HubModelLibrary: React.FC<HubModelLibraryProps> = ({
  providers,
  activeProviderId,
  activeModelId,
  initialConfigureProviderId,
  onClearInitialConfigure,
  onSelectModel,
  onSaveProviderKey,
  onClearProviderKey,
  onTestProviderKey,
  onDetectModels,
  detectingProviderId,
  discoveryStatusByProvider,
  onRefreshCatalog,
  refreshingCatalog,
  testingProviderId,
  canRefreshCatalog,
  routingBundle,
  onSaveOmniRoute,
  probeResults = [],
  onlinePairedDeviceCount = 0,
  wsConnected = false,
  onSyncKeysToDevices,
  onPullKeysFromDevices,
}) => {
  const [omniUrlDraft, setOmniUrlDraft] = useState(routingBundle?.omniRouteUrl ?? '');
  const [omniKeyDraft, setOmniKeyDraft] = useState('');
  const [omniModelDraft, setOmniModelDraft] = useState(
    routingBundle?.omniRouteModel ?? DEFAULT_OMNIROUTE_COMBO
  );
  const [omniSaving, setOmniSaving] = useState(false);
  const [omniNotice, setOmniNotice] = useState<{ ok: boolean; text: string } | null>(null);

  React.useEffect(() => {
    if (routingBundle?.omniRouteUrl !== undefined) {
      setOmniUrlDraft(routingBundle.omniRouteUrl ?? '');
    }
    if (routingBundle?.omniRouteModel) {
      setOmniModelDraft(routingBundle.omniRouteModel);
    }
  }, [routingBundle?.omniRouteUrl, routingBundle?.omniRouteModel]);

  const [editingProviderId, setEditingProviderId] = useState<AgentProviderId | null>(
    initialConfigureProviderId ?? null
  );
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [secondaryKeyDraft, setSecondaryKeyDraft] = useState('');
  const [baseUrlDraft, setBaseUrlDraft] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formWarning, setFormWarning] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState(false);
  const [providerFilterKeys, setProviderFilterKeys] = useState<'all' | 'configured'>('all');

  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [tierFilter, setTierFilter] = useState<FreeTierStatus | 'all'>('all');
  const [readyOnly, setReadyOnly] = useState(false);

  const effectiveEditingProvider = useMemo(
    () => providers.find((p) => p.id === (editingProviderId ?? initialConfigureProviderId)) ?? null,
    [providers, editingProviderId, initialConfigureProviderId]
  );

  const openProviderEditor = (provider: HubProviderEntry) => {
    setEditingProviderId(provider.id);
    setApiKeyDraft('');
    setSecondaryKeyDraft('');
    setBaseUrlDraft(provider.baseUrl || (provider.id === 'ollama' ? 'http://127.0.0.1:11434' : ''));
    setShowSecret(false);
    setFormError(null);
    setFormSuccess(null);
    setFormWarning(null);
    onClearInitialConfigure?.();
  };

  const closeProviderEditor = () => {
    setEditingProviderId(null);
    setApiKeyDraft('');
    setSecondaryKeyDraft('');
    setBaseUrlDraft('');
    setFormError(null);
    setFormSuccess(null);
    setFormWarning(null);
    onClearInitialConfigure?.();
  };

  const handleSaveKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveEditingProvider) return;
    const payload: ProviderKeyConfig = {
      apiKey: apiKeyDraft.trim(),
      secondaryKey: secondaryKeyDraft.trim(),
      baseUrl: baseUrlDraft.trim(),
    };
    const check = validateProviderKeyInput(effectiveEditingProvider.id, payload);
    if (!check.ok) {
      setFormError(check.error);
      return;
    }
    setFormError(null);
    setFormSuccess(null);
    setFormWarning(null);
    setSavingKey(true);
    try {
      const outcome = await onSaveProviderKey(effectiveEditingProvider.id, payload);
      setApiKeyDraft('');
      setSecondaryKeyDraft('');
      if (outcome && outcome.syncWarning) {
        setFormSuccess(outcome.notice || 'Key saved on this device and ready to use.');
        setFormWarning(outcome.syncWarning);
      } else if (outcome && outcome.notice) {
        setFormSuccess(outcome.notice);
      } else {
        setFormSuccess(
          outcome?.syncedToCloud
            ? 'Key saved on this device and synced to your account.'
            : 'Key saved on this device and ready to use.'
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save provider credentials.');
    } finally {
      setSavingKey(false);
    }
  };

  const visibleProviders = useMemo(() => {
    if (providerFilterKeys === 'configured') {
      return providers.filter((p) => p.configured);
    }
    return providers;
  }, [providers, providerFilterKeys]);

  const modelRows = useMemo(
    () =>
      filterCatalogModels(providers, {
        query,
        providerId: providerFilter,
        tier: tierFilter,
        readyOnly,
      }),
    [providers, query, providerFilter, tierFilter, readyOnly]
  );

  const configuredCount = useMemo(
    () => providers.filter((p) => p.configured).length,
    [providers]
  );

  const handleSaveOmniRouteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveOmniRoute) return;
    setOmniSaving(true);
    setOmniNotice(null);
    try {
      const outcome = await onSaveOmniRoute({
        omniRouteUrl: omniUrlDraft.trim() || undefined,
        omniRouteApiKey: omniKeyDraft.trim() || undefined,
        omniRouteModel: omniModelDraft.trim() || DEFAULT_OMNIROUTE_COMBO,
      });
      setOmniKeyDraft('');
      setOmniNotice({ ok: outcome.ok, text: outcome.message });
    } catch (err) {
      setOmniNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to save OmniRoute config.',
      });
    } finally {
      setOmniSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* OpenUltron-Style Fast Combo Router & Optional OmniRoute Gateway */}
      <section className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant pb-3">
          <div className="min-w-0">
            <h2 className="font-title text-title-sm text-on-surface">
              Fast Combo Router · {routingBundle?.omniRouteModel || DEFAULT_OMNIROUTE_COMBO}
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Single-pass failover with isolated 12s first-token timers: optional OmniRoute gateway, then healthy NVIDIA NIM keys, then fast fallback models.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onPullKeysFromDevices && (
              <button
                type="button"
                onClick={onPullKeysFromDevices}
                className="px-2.5 py-1.5 rounded-lg glass-btn text-xs font-label cursor-pointer whitespace-nowrap"
              >
                Pull Keys
              </button>
            )}
            {onSyncKeysToDevices && (
              <button
                type="button"
                onClick={onSyncKeysToDevices}
                className="px-2.5 py-1.5 rounded-lg glass-btn-cyan text-xs font-label cursor-pointer whitespace-nowrap"
              >
                Sync to Devices{wsConnected ? ` (${onlinePairedDeviceCount})` : ''}
              </button>
            )}
          </div>
        </div>

        {/* Failover Order Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
          <span className="font-label text-on-surface">Failover Order:</span>
          {routingBundle?.omniRouteUrl && (
            <span className="font-mono text-primary">
              1. OmniRoute ({routingBundle.omniRouteModel || DEFAULT_OMNIROUTE_COMBO}) →
            </span>
          )}
          <span className="font-mono text-on-surface">
            {routingBundle?.omniRouteUrl ? '2.' : '1.'} NVIDIA Key Pool (
            {routingBundle?.nvidiaApiKeys.length ?? 0} local key
            {(routingBundle?.nvidiaApiKeys.length ?? 0) === 1 ? '' : 's'}) →
          </span>
          <span className="font-mono">
            {DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN[0].split('/').pop()} →{' '}
            {DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN[1].split('/').pop()} →{' '}
            {DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN[2].split('/').pop()}
          </span>
        </div>

        {/* Parallel Probe Results */}
        {probeResults.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {probeResults.map((res) => (
              <div
                key={`${res.kind}:${res.label}`}
                className={`rounded-lg px-3 py-2 border text-xs flex items-center justify-between gap-2 ${
                  res.ok
                    ? 'border-success/30 bg-success/10 text-success'
                    : 'border-warning/30 bg-warning/10 text-warning'
                }`}
              >
                <span className="truncate font-medium">{res.label}</span>
                <span className="font-mono shrink-0">{res.ok ? `${res.latencyMs}ms` : res.errorCode || 'fail'}</span>
              </div>
            ))}
          </div>
        )}

        {/* Optional OmniRoute Gateway Form */}
        {onSaveOmniRoute && (
          <form
            onSubmit={(e) => void handleSaveOmniRouteSubmit(e)}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end pt-1"
          >
            <label className="md:col-span-5 flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant font-label">Optional OmniRoute Gateway URL</span>
              <input
                type="url"
                value={omniUrlDraft}
                onChange={(e) => setOmniUrlDraft(e.target.value)}
                placeholder="https://... or http://127.0.0.1:20128/v1"
                className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface font-mono"
              />
            </label>
            <label className="md:col-span-3 flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant font-label">Combo / Model Alias</span>
              <input
                type="text"
                value={omniModelDraft}
                onChange={(e) => setOmniModelDraft(e.target.value)}
                placeholder="heimdal-free"
                className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface font-mono"
              />
            </label>
            <label className="md:col-span-2 flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant font-label">Key (Optional)</span>
              <input
                type="password"
                value={omniKeyDraft}
                onChange={(e) => setOmniKeyDraft(e.target.value)}
                placeholder={routingBundle?.omniRouteApiKey ? 'Saved ••••' : 'Optional'}
                className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface font-mono"
              />
            </label>
            <div className="md:col-span-2 flex items-center gap-2">
              <button
                type="submit"
                disabled={omniSaving}
                className="w-full px-3 py-2 rounded-lg glass-btn-cyan text-xs font-label cursor-pointer disabled:opacity-50"
              >
                {omniSaving ? 'Saving...' : 'Save Route'}
              </button>
            </div>
          </form>
        )}

        {omniNotice && (
          <p className={`text-xs ${omniNotice.ok ? 'text-success' : 'text-warning'}`}>
            {omniNotice.text}
          </p>
        )}
      </section>

      {/* Provider API Key Plug-In Section */}
      <section className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
          <div>
            <h2 className="font-title text-title-sm text-on-surface">
              Provider API Keys ({configuredCount} of {providers.length} connected)
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              NVIDIA NIM is currently active. Other AI providers are listed in Settings → AI &amp; Providers under Coming Soon.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-surface-container p-0.5 border border-outline-variant">
              <button
                type="button"
                onClick={() => setProviderFilterKeys('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-label cursor-pointer whitespace-nowrap shrink-0 ${
                  providerFilterKeys === 'all' ? 'glass-btn-cyan text-primary' : 'text-on-surface-variant'
                }`}
              >
                All Providers ({providers.length})
              </button>
              <button
                type="button"
                onClick={() => setProviderFilterKeys('configured')}
                className={`px-2.5 py-1 rounded-md text-xs font-label cursor-pointer whitespace-nowrap shrink-0 ${
                  providerFilterKeys === 'configured'
                    ? 'glass-btn-cyan text-primary'
                    : 'text-on-surface-variant'
                }`}
              >
                Connected ({configuredCount})
              </button>
            </div>

            {canRefreshCatalog && (
              <button
                type="button"
                disabled={refreshingCatalog}
                onClick={() => void onRefreshCatalog()}
                className="px-3 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingCatalog ? 'animate-spin' : ''}`} />
                <span>{refreshingCatalog ? 'Syncing...' : 'Sync Live Models'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Key Configuration Form when a Provider is Selected */}
        {effectiveEditingProvider && (
          <form
            onSubmit={(e) => void handleSaveKeySubmit(e)}
            className="glass-tint-cyan rounded-xl p-4 border border-primary/30 flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <KeyRound className="w-4 h-4 text-primary shrink-0" />
                <h3 className="font-title text-title-sm text-on-surface truncate">
                  Plug In Credentials · {effectiveEditingProvider.name}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={effectiveEditingProvider.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-mono text-primary hover:underline inline-flex items-center gap-1"
                >
                  <span>Get Key</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={closeProviderEditor}
                  aria-label="Close credential form"
                  className="p-1 rounded-md text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(effectiveEditingProvider.id === 'ollama' || effectiveEditingProvider.id === 'custom') && (
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-label text-on-surface-variant">
                    {effectiveEditingProvider.id === 'ollama'
                      ? 'Ollama Base URL'
                      : 'Custom OpenAI-Compatible Endpoint URL'}
                  </span>
                  <input
                    type="url"
                    value={baseUrlDraft}
                    onChange={(e) => setBaseUrlDraft(e.target.value)}
                    placeholder={
                      effectiveEditingProvider.id === 'ollama'
                        ? 'http://127.0.0.1:11434'
                        : 'https://api.example.com/v1'
                    }
                    className="glass-input rounded-lg px-3 py-2 font-mono text-xs text-on-surface"
                  />
                </label>
              )}

              {effectiveEditingProvider.id !== 'ollama' && (
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-label text-on-surface-variant">
                    {effectiveEditingProvider.envVar}
                    {effectiveEditingProvider.id === 'custom' ? ' (Optional)' : ''}
                  </span>
                  <div className="relative flex items-center">
                    <input
                      type={showSecret ? 'text' : 'password'}
                      value={apiKeyDraft}
                      onChange={(e) => setApiKeyDraft(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={
                        effectiveEditingProvider.keyPreview
                          ? `Current: ${effectiveEditingProvider.keyPreview}`
                          : `Paste ${effectiveEditingProvider.envVar}...`
                      }
                      className="w-full glass-input rounded-lg pl-3 pr-9 py-2 font-mono text-xs text-on-surface"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((prev) => !prev)}
                      aria-label={showSecret ? 'Hide API key' : 'Reveal API key'}
                      className="absolute right-2.5 text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </label>
              )}

              {effectiveEditingProvider.id === 'cloudflare' && (
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-label text-on-surface-variant">
                    {effectiveEditingProvider.secondaryEnvVar || 'CLOUDFLARE_ACCOUNT_ID'}
                  </span>
                  <input
                    type="text"
                    value={secondaryKeyDraft}
                    onChange={(e) => setSecondaryKeyDraft(e.target.value)}
                    autoComplete="off"
                    placeholder="Enter Cloudflare Account ID..."
                    className="glass-input rounded-lg px-3 py-2 font-mono text-xs text-on-surface"
                  />
                </label>
              )}
            </div>

            {formError && (
              <p className="text-xs text-danger font-medium">{formError}</p>
            )}
            {formSuccess && !formError && (
              <p className="text-xs text-success font-medium">{formSuccess}</p>
            )}
            {formWarning && !formError && (
              <p className="text-xs text-warning font-medium">{formWarning}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-on-surface-variant">
                Keys stay saved on this device (and sync to your account when signed in) and are masked immediately after saving.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {effectiveEditingProvider.hasClientKey || effectiveEditingProvider.hasServerKey ? (
                  <>
                    {onDetectModels && (
                      <button
                        type="button"
                        disabled={detectingProviderId === effectiveEditingProvider.id}
                        onClick={() => void onDetectModels(effectiveEditingProvider.id)}
                        className="px-3 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-primary ${
                            detectingProviderId === effectiveEditingProvider.id ? 'animate-spin' : ''
                          }`}
                        />
                        <span>
                          {detectingProviderId === effectiveEditingProvider.id
                            ? 'Detecting...'
                            : 'Detect Models'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={testingProviderId === effectiveEditingProvider.id}
                      onClick={() => {
                        setFormError(null);
                        const preferredModel =
                          activeProviderId === effectiveEditingProvider.id
                            ? activeModelId
                            : effectiveEditingProvider.models[0]?.modelId;
                        void onTestProviderKey(effectiveEditingProvider.id, preferredModel);
                      }}
                      className="px-3 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Wifi className="w-3.5 h-3.5 text-primary" />
                      <span>
                        {testingProviderId === effectiveEditingProvider.id
                          ? 'Testing...'
                          : 'Test Connection'}
                      </span>
                    </button>
                  </>
                ) : null}

                {effectiveEditingProvider.hasClientKey && (
                  <button
                    type="button"
                    onClick={() => void onClearProviderKey(effectiveEditingProvider.id)}
                    className="px-3 py-1.5 rounded-lg glass-btn-rose text-xs font-label text-danger inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Key</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={savingKey}
                  className="px-3.5 py-1.5 rounded-lg glass-btn-cyan text-xs font-label text-primary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingKey ? 'Saving...' : 'Save Key'}</span>
                </button>
              </div>
            </div>

            {/* Inline Auto-Detected Model Picker for the Active Key */}
            {effectiveEditingProvider.configured && (
              <div className="border-t border-outline-variant/60 pt-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-label text-on-surface">
                    {effectiveEditingProvider.modelsSource === 'live_key'
                      ? `Detected models for your key (${effectiveEditingProvider.models.length})`
                      : `Available models (${effectiveEditingProvider.models.length})`}
                  </span>
                  {discoveryStatusByProvider?.[effectiveEditingProvider.id]?.message && (
                    <span
                      className={`text-[11px] font-medium ${
                        discoveryStatusByProvider[effectiveEditingProvider.id]?.ok
                          ? 'text-success'
                          : 'text-warning'
                      }`}
                    >
                      {discoveryStatusByProvider[effectiveEditingProvider.id]?.message}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {effectiveEditingProvider.models.map((m) => {
                    const isSelected =
                      activeProviderId === effectiveEditingProvider.id && activeModelId === m.modelId;
                    return (
                      <button
                        key={m.modelId}
                        type="button"
                        onClick={() => onSelectModel(effectiveEditingProvider.id, m.modelId)}
                        className={`text-left px-2.5 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          isSelected
                            ? 'border-primary bg-primary/10 text-on-surface'
                            : 'border-outline-variant/70 hover:border-primary/50 text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{m.displayName}</p>
                          <p className="font-mono text-[10px] opacity-80 truncate">{m.modelId}</p>
                        </div>
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
        )}

        {/* Provider Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {visibleProviders.map((provider) => {
            const freeMeta = FREE_TIER_LABELS[provider.freeTierSummary];
            const isTesting = testingProviderId === provider.id;
            const isEditing = effectiveEditingProvider?.id === provider.id;

            return (
              <div
                key={provider.id}
                className={`rounded-xl p-3.5 border flex flex-col gap-2.5 transition-colors ${
                  isEditing
                    ? 'border-primary bg-primary/5'
                    : 'border-outline-variant glass-tint-slate'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-title text-sm font-semibold text-on-surface truncate">
                      {provider.name}
                    </h3>
                    <p className="font-mono text-[11px] text-on-surface-variant truncate">
                      <span className={freeMeta.cls}>{freeMeta.label}</span> · {provider.models.length}{' '}
                      {provider.models.length === 1 ? 'model' : 'models'}
                      {provider.modelsSource === 'live_key' ? ' · Live' : ''}
                    </p>
                  </div>

                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      provider.credentialStatus === 'test_passed'
                        ? 'text-success'
                        : provider.configured
                        ? 'text-primary'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    {provider.credentialStatus === 'test_passed'
                      ? 'Verified'
                      : provider.configured
                      ? 'Connected'
                      : 'No Key'}
                  </span>
                </div>

                <div className="font-mono text-[11px] text-on-surface-variant flex items-center justify-between gap-2 border-t border-outline-variant/50 pt-2">
                  <span className="truncate">
                    {provider.keyPreview
                      ? `Key: ${provider.keyPreview}`
                      : `Env: ${provider.envVar}`}
                  </span>
                  {typeof provider.lastLatencyMs === 'number' && (
                    <span className="tabular-nums shrink-0">{provider.lastLatencyMs}ms</span>
                  )}
                </div>

                {provider.lastTestMessage && (
                  <p
                    className={`text-[11px] leading-snug ${
                      provider.credentialStatus === 'test_passed'
                        ? 'text-success'
                        : provider.credentialStatus === 'invalid_credentials' ||
                          provider.credentialStatus === 'rate_limited' ||
                          provider.credentialStatus === 'unavailable'
                        ? 'text-danger'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    {provider.lastTestMessage}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 mt-auto pt-1">
                  <button
                    type="button"
                    onClick={() => openProviderEditor(provider)}
                    className="px-2.5 py-1 rounded-lg glass-btn text-xs font-label text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-3 h-3 text-primary" />
                    <span>{provider.configured ? 'Update Key' : 'Plug In Key'}</span>
                  </button>

                  {provider.configured && (
                    <div className="flex items-center gap-1.5">
                      {onDetectModels && (
                        <button
                          type="button"
                          disabled={detectingProviderId === provider.id}
                          onClick={() => void onDetectModels(provider.id)}
                          className="px-2.5 py-1 rounded-lg glass-btn text-xs font-label text-on-surface inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 text-primary ${
                              detectingProviderId === provider.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span>
                            {detectingProviderId === provider.id ? 'Detecting...' : 'Models'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => {
                          const preferredModel =
                            activeProviderId === provider.id
                              ? activeModelId
                              : provider.models[0]?.modelId;
                          void onTestProviderKey(provider.id, preferredModel);
                        }}
                        className="px-2.5 py-1 rounded-lg glass-btn-cyan text-xs font-label text-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <Wifi className="w-3 h-3" />
                        <span>{isTesting ? 'Testing...' : 'Test'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Searchable Model Selection Directory */}
      <section className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
          <div>
            <h2 className="font-title text-title-sm text-on-surface">
              Model Library ({modelRows.length})
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Choose the active model for AI Chat. Active selection:{' '}
              <span className="font-mono text-on-surface">
                {activeProviderId} / {activeModelId}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search model names, IDs, or providers..."
              className="w-full glass-input rounded-lg pl-8 pr-3 py-1.5 text-xs text-on-surface"
            />
          </div>

          {providers.length > 1 && (
            <select
              aria-label="Filter models by provider"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
            >
              <option value="all">All Providers</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter models by pricing tier"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as FreeTierStatus | 'all')}
            className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
          >
            <option value="all">All Tiers</option>
            <option value="verified_free">Verified Free</option>
            <option value="free_limited">Free Credits</option>
            <option value="paid">Paid API</option>
            <option value="unknown">Custom / Unknown</option>
          </select>

          <button
            type="button"
            onClick={() => setReadyOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-label cursor-pointer whitespace-nowrap shrink-0 ${
              readyOnly ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Connected Only
          </button>
        </div>

        {modelRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-on-surface-variant border border-dashed border-outline-variant rounded-xl">
            No models match your active filters. Try clearing filters or plugging in a provider API key above.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {modelRows.map(({ provider, model, ready }) => {
              const isSelected =
                activeProviderId === provider.id && activeModelId === model.modelId;
              const tierMeta = FREE_TIER_LABELS[model.freeTierStatus];
              const caps = [
                model.supportsStreaming ? 'Stream' : null,
                model.supportsVision ? 'Vision' : null,
                model.supportsTools ? 'Tools' : null,
                model.contextWindow ? `${Math.round(model.contextWindow / 1000)}k ctx` : null,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <article
                  key={`${provider.id}:${model.modelId}`}
                  className={`rounded-xl p-3.5 border flex flex-col gap-2.5 ${
                    isSelected
                      ? 'border-primary bg-primary/5'
                      : 'border-outline-variant glass-tint-slate'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-title text-sm font-semibold text-on-surface truncate">
                        {model.displayName}
                      </h3>
                      <p className="font-mono text-[11px] text-on-surface-variant truncate">
                        {model.modelId}
                      </p>
                    </div>
                    <span className={`font-mono text-[11px] shrink-0 ${tierMeta.cls}`}>
                      {tierMeta.label}
                    </span>
                  </div>

                  <p className="font-mono text-[11px] text-on-surface-variant truncate">
                    {provider.name} ·{' '}
                    <span className={ready ? 'text-success' : 'text-warning'}>
                      {ready ? 'Key Ready' : 'Needs API Key'}
                    </span>
                  </p>

                  {caps && (
                    <p className="text-[11px] text-on-surface-variant truncate">{caps}</p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/50 mt-auto">
                    {!provider.configured ? (
                      <button
                        type="button"
                        onClick={() => openProviderEditor(provider)}
                        className="text-xs font-label text-primary hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Plug in key
                      </button>
                    ) : (
                      <span className="text-[11px] font-mono text-on-surface-variant truncate">
                        {provider.keyPreview || 'Server Key'}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectModel(provider.id, model.modelId)}
                      className={`px-3 py-1 rounded-lg text-xs font-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'glass-btn-emerald text-success'
                          : 'glass-btn-cyan text-primary'
                      }`}
                    >
                      {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{isSelected ? 'Active Model' : 'Select for Chat'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
