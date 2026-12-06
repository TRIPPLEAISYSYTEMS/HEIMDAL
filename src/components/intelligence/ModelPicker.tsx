import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Cpu,
  Eye,
  HardDrive,
  Globe,
  Search,
  Wrench,
  Zap,
} from 'lucide-react';
import type { AgentProviderId } from '../../lib/agentProviders';
import type {
  FreeTierStatus,
  ModelDescriptor,
  ProviderCatalogEntry,
} from '../../lib/ai/aiTypes';

interface ModelPickerProps {
  providers: ProviderCatalogEntry[];
  selectedProviderId: AgentProviderId;
  selectedModelId: string;
  onSelect: (providerId: AgentProviderId, modelId: string) => void;
  disabled?: boolean;
}

const FREE_LABEL: Record<FreeTierStatus, { text: string; cls: string }> = {
  verified_free: { text: 'Verified Free', cls: 'text-success' },
  free_limited: { text: 'Free Limited', cls: 'text-warning' },
  paid: { text: 'Paid', cls: 'text-danger' },
  unknown: { text: 'Unknown', cls: 'text-on-surface-variant' },
};

export const ModelPicker: React.FC<ModelPickerProps> = ({
  providers,
  selectedProviderId,
  selectedModelId,
  onSelect,
  disabled,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [onlyConfigured, setOnlyConfigured] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const currentProvider = providers.find((p) => p.id === selectedProviderId);
  const currentModel = currentProvider?.models.find((m) => m.modelId === selectedModelId);

  const flatRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows: { provider: ProviderCatalogEntry; model: ModelDescriptor }[] = [];
    for (const p of providers) {
      if (onlyConfigured && (!p.configured || !p.enabled)) continue;
      for (const m of p.models) {
        const hay = `${p.name} ${p.id} ${m.displayName} ${m.modelId} ${m.freeTierStatus}`.toLowerCase();
        if (q && !hay.includes(q)) continue;
        rows.push({ provider: p, model: m });
      }
    }
    return rows;
  }, [providers, query, onlyConfigured]);

  const activeFreeMeta = FREE_LABEL[currentModel?.freeTierStatus ?? currentProvider?.freeTierSummary ?? 'unknown'];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface inline-flex items-center gap-2 cursor-pointer max-w-[320px] hover:border-primary/60"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {currentProvider?.isLocal ? (
          <HardDrive className="w-3.5 h-3.5 text-success shrink-0" />
        ) : (
          <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
        )}
        <span className="truncate font-medium">
          {currentProvider?.name ?? selectedProviderId} · {currentModel?.displayName ?? selectedModelId}
        </span>
        <span className={`font-mono text-[10px] shrink-0 ${activeFreeMeta.cls}`}>
          {activeFreeMeta.text}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
      </button>

      {open && (
        <div
          className="absolute left-0 top-full mt-1.5 z-40 w-[360px] sm:w-[440px] max-w-[92vw] glass-modal border border-outline-variant rounded-xl shadow-xl p-2.5 flex flex-col gap-2"
          role="listbox"
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-2" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search provider or model ID..."
                className="w-full glass-input rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-on-surface"
              />
            </div>
            <label className="inline-flex items-center gap-1 text-[11px] text-on-surface-variant whitespace-nowrap cursor-pointer">
              <input
                type="checkbox"
                checked={onlyConfigured}
                onChange={(e) => setOnlyConfigured(e.target.checked)}
                className="accent-primary"
              />
              <span>Ready only</span>
            </label>
          </div>

          <div className="max-h-72 overflow-y-auto flex flex-col gap-1 pr-0.5">
            {flatRows.length === 0 ? (
              <p className="text-xs text-on-surface-variant p-3 text-center">
                No matching models found.
              </p>
            ) : (
              flatRows.map(({ provider, model }) => {
                const isSelected =
                  provider.id === selectedProviderId && model.modelId === selectedModelId;
                const freeInfo = FREE_LABEL[model.freeTierStatus];
                const healthText = !provider.configured
                  ? 'Not configured'
                  : !provider.enabled
                  ? 'Disabled'
                  : provider.credentialStatus === 'rate_limited'
                  ? 'Cooldown'
                  : provider.credentialStatus === 'invalid_credentials'
                  ? 'Auth error'
                  : !model.isAvailable
                  ? 'Unavailable'
                  : 'Ready';

                return (
                  <button
                    key={`${provider.id}:${model.modelId}`}
                    type="button"
                    onClick={() => {
                      onSelect(provider.id, model.modelId);
                      setOpen(false);
                    }}
                    className={`w-full text-left rounded-lg px-2.5 py-2 flex flex-col gap-1 cursor-pointer transition-colors ${
                      isSelected
                        ? 'glass-tint-cyan border border-primary/40'
                        : 'hover:bg-surface-container'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-xs text-on-surface truncate">
                        {model.displayName}
                      </span>
                      <span className={`font-mono text-[10px] shrink-0 ${freeInfo.cls}`}>
                        {freeInfo.text}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-on-surface-variant">
                      <span>{provider.name}</span>
                      <span>·</span>
                      <span>{provider.isLocal ? 'Local' : 'Cloud'}</span>
                      <span>·</span>
                      <span
                        className={
                          healthText === 'Ready'
                            ? 'text-success'
                            : healthText === 'Not configured' || healthText === 'Disabled'
                            ? 'text-on-surface-variant'
                            : 'text-warning'
                        }
                      >
                        {healthText}
                      </span>
                      {model.supportsVision && (
                        <span className="inline-flex items-center gap-0.5" title="Vision supported">
                          · <Eye className="w-2.5 h-2.5" /> Vision
                        </span>
                      )}
                      {model.supportsTools && (
                        <span className="inline-flex items-center gap-0.5" title="Tool calling">
                          · <Wrench className="w-2.5 h-2.5" /> Tools
                        </span>
                      )}
                      {model.supportsStreaming && (
                        <span className="inline-flex items-center gap-0.5" title="Real-time streaming">
                          · <Zap className="w-2.5 h-2.5" /> Stream
                        </span>
                      )}
                      {model.contextWindow && (
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          · <Cpu className="w-2.5 h-2.5" />{' '}
                          {Math.round(model.contextWindow / 1000)}k
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
