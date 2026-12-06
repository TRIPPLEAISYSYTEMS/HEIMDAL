import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Columns2,
  Copy,
  Play,
  Square,
  X,
} from 'lucide-react';
import type { AgentProviderId, AgentSettings } from '../../lib/agentProviders';
import { compareAiModels } from '../../lib/ai/aiApiClient';
import type { CompareModelResult, ProviderCatalogEntry } from '../../lib/ai/aiTypes';
import type { AgentId } from '../../types/neuralTrack';
import { MarkdownRenderer } from '../ui/MarkdownRenderer';
import { ProviderBadge } from './ProviderBadge';

interface CompareModelsPanelProps {
  providers: ProviderCatalogEntry[];
  agentId: AgentId;
  agentConfig: AgentSettings;
  workspaceContext: unknown;
  initialPrompt?: string;
}

export const CompareModelsPanel: React.FC<CompareModelsPanelProps> = ({
  providers,
  agentId,
  agentConfig,
  workspaceContext,
  initialPrompt,
}) => {
  const selectableOptions = useMemo(() => {
    const out: {
      providerId: AgentProviderId;
      providerName: string;
      modelId: string;
      displayName: string;
      configured: boolean;
    }[] = [];
    for (const p of providers) {
      if (!p.enabled) continue;
      for (const m of p.models.slice(0, 8)) {
        if (!m.isAvailable) continue;
        out.push({
          providerId: p.id,
          providerName: p.name,
          modelId: m.modelId,
          displayName: m.displayName,
          configured: p.configured,
        });
      }
    }
    return out;
  }, [providers]);

  const defaultTargets = useMemo(() => {
    const ready = selectableOptions.filter((o) => o.configured);
    const pool = ready.length >= 2 ? ready : selectableOptions;
    return pool.slice(0, 2).map((o) => ({ providerId: o.providerId, modelId: o.modelId }));
  }, [selectableOptions]);

  const [targets, setTargets] = useState<{ providerId: AgentProviderId; modelId: string }[]>(
    defaultTargets
  );
  const [pickerValue, setPickerValue] = useState('');
  const [prompt, setPrompt] = useState(initialPrompt ?? '');
  const [includeContext, setIncludeContext] = useState(true);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<CompareModelResult[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const addTarget = (encoded: string) => {
    if (!encoded || targets.length >= 4) return;
    const sep = encoded.indexOf('::');
    if (sep < 1) return;
    const providerId = encoded.slice(0, sep) as AgentProviderId;
    const modelId = encoded.slice(sep + 2);
    if (targets.some((t) => t.providerId === providerId && t.modelId === modelId)) return;
    setTargets((prev) => [...prev, { providerId, modelId }].slice(0, 4));
    setPickerValue('');
  };

  const handleRunCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || targets.length < 2 || running) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setErrorMsg(null);
    setResults([]);

    try {
      const response = await compareAiModels(
        {
          targets,
          agentId,
          agentConfig,
          workspaceContext: includeContext ? workspaceContext : {},
          messages: [
            {
              id: `cmp_${Date.now()}`,
              role: 'user',
              text: cleanPrompt,
            },
          ],
        },
        agentConfig.apiBaseUrl,
        controller.signal
      );
      setResults(response.results);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setErrorMsg('Comparison cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to run model comparison.');
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
          <div className="flex items-center gap-2">
            <Columns2 className="w-4 h-4 text-primary shrink-0" />
            <h2 className="font-title text-title-sm text-on-surface">
              Compare 2–4 Models Side-by-Side
            </h2>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant cursor-pointer">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
              className="accent-primary"
            />
            <span>Include workspace context</span>
          </label>
        </div>

        {/* Selected targets */}
        <div className="flex flex-wrap items-center gap-2">
          {targets.map((t, idx) => {
            const p = providers.find((x) => x.id === t.providerId);
            const m = p?.models.find((x) => x.modelId === t.modelId);
            return (
              <span
                key={`${t.providerId}:${t.modelId}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-tint-cyan text-xs font-mono text-on-surface"
              >
                <span>
                  {p?.name ?? t.providerId}: {m?.displayName ?? t.modelId}
                </span>
                {targets.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setTargets((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-on-surface-variant hover:text-danger cursor-pointer"
                    aria-label="Remove comparison model"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            );
          })}

          {targets.length < 4 && (
            <select
              aria-label="Add model to compare"
              value={pickerValue}
              onChange={(e) => addTarget(e.target.value)}
              className="glass-input rounded-lg px-2.5 py-1 text-xs text-on-surface max-w-[260px]"
            >
              <option value="">+ Add model (max 4)...</option>
              {selectableOptions.map((opt) => (
                <option
                  key={`${opt.providerId}::${opt.modelId}`}
                  value={`${opt.providerId}::${opt.modelId}`}
                >
                  {opt.providerName} · {opt.displayName} {opt.configured ? '' : '(Unconfigured)'}
                </option>
              ))}
            </select>
          )}
        </div>

        <form onSubmit={handleRunCompare} className="flex flex-col gap-2">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter a prompt to test across all selected models concurrently..."
            className="w-full glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface resize-y focus:border-primary focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-on-surface-variant tabular-nums">
              {targets.length} / 4 models selected · concurrent execution
            </span>

            <div className="flex items-center gap-2">
              {running && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="px-3 py-1.5 rounded-lg glass-btn-rose text-danger text-xs font-label inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>
              )}
              <button
                type="submit"
                disabled={running || targets.length < 2 || !prompt.trim()}
                className="px-4 py-1.5 rounded-lg glass-btn-primary text-on-primary text-xs font-label inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{running ? 'Running Comparison...' : 'Run Side-by-Side'}</span>
              </button>
            </div>
          </div>
        </form>

        {errorMsg && (
          <div className="rounded-lg glass-tint-amber px-3 py-2 text-xs text-warning flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {results.length > 0 && (
        <div
          className={`grid grid-cols-1 ${
            results.length === 2
              ? 'lg:grid-cols-2'
              : results.length === 3
              ? 'lg:grid-cols-3'
              : 'lg:grid-cols-2 xl:grid-cols-4'
          } gap-3`}
        >
          {results.map((item) => {
            const key = `${item.providerId}:${item.modelId}`;
            const provider = providers.find((p) => p.id === item.providerId);
            return (
              <article
                key={key}
                className={`glass-panel rounded-xl p-3.5 border flex flex-col gap-2.5 ${
                  item.ok ? 'border-outline-variant' : 'border-warning/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2 border-b border-outline-variant pb-2">
                  <ProviderBadge
                    providerLabel={provider?.name ?? item.providerId}
                    modelLabel={item.displayName || item.modelId}
                    freeTierStatus={item.freeTierStatus}
                    isLocal={item.isLocal}
                  />
                  {item.ok && item.replyText && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(key, item.replyText!)}
                      title="Copy response"
                      className="p-1 text-on-surface-variant hover:text-primary cursor-pointer shrink-0"
                    >
                      {copiedKey === key ? (
                        <Check className="w-3.5 h-3.5 text-success" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {item.usage && (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-on-surface-variant tabular-nums">
                    <span>{item.usage.latencyMs}ms</span>
                    <span>·</span>
                    <span>
                      {item.usage.inputTokens + item.usage.outputTokens} tok (
                      {item.usage.inputTokens} in / {item.usage.outputTokens} out)
                    </span>
                    <span>·</span>
                    <span>${item.usage.estimatedCostUsd.toFixed(4)}</span>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto max-h-[380px]">
                  {item.ok ? (
                    <MarkdownRenderer content={item.replyText || ''} />
                  ) : (
                    <div className="rounded-lg glass-tint-amber p-2.5 text-xs text-warning flex flex-col gap-1">
                      <span className="font-mono uppercase text-[10px]">
                        Error: {item.errorCode ?? 'unavailable'}
                      </span>
                      <span>{item.error || 'Provider did not return a response.'}</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
