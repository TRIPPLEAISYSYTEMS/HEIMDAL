import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  CheckCircle2,
  Eye,
  FolderOpen,
  Globe,
  Laptop,
  Play,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { usePilot } from '../../context/PilotContext';
import {
  PC_ACTIONS_CATALOG,
  PC_ACTION_CATEGORIES,
  type PcActionCategory,
  type PcActionDefinition,
} from '../../lib/pilot/pcActions';

const CATEGORY_ICONS: Record<PcActionCategory, React.FC<{ className?: string }>> = {
  apps: AppWindow,
  vision: Eye,
  files: FolderOpen,
  shell: Terminal,
  browser: Globe,
};

function buildInitialFieldValues(action: PcActionDefinition): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const field of action.fields) {
    if (field.defaultValue !== undefined) {
      out[field.name] = field.defaultValue;
    } else if (field.type === 'boolean') {
      out[field.name] = false;
    } else if (field.type === 'select' && field.options?.[0]) {
      out[field.name] = field.options[0].value;
    } else {
      out[field.name] = '';
    }
  }
  return out;
}

export const PilotPcTasksPanel: React.FC = () => {
  const { devices, auditLog, dispatchAction, emergencyStop } = usePilot();
  const pcDevices = useMemo(
    () => devices.filter((d) => d.platform !== 'android'),
    [devices]
  );
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const activeDevice =
    pcDevices.find((d) => d.deviceId === selectedDeviceId) ??
    pcDevices.find((d) => d.online) ??
    pcDevices[0];

  const [category, setCategory] = useState<PcActionCategory>('apps');
  const [selectedTool, setSelectedTool] = useState<string>('open_app');
  const [fieldValues, setFieldValues] = useState<Record<string, Record<string, string | number | boolean>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const categoryActions = useMemo(
    () => PC_ACTIONS_CATALOG.filter((a) => a.category === category),
    [category]
  );

  const currentAction =
    categoryActions.find((a) => a.toolName === selectedTool) ?? categoryActions[0];

  const currentValues = useMemo(() => {
    if (!currentAction) return {};
    return {
      ...buildInitialFieldValues(currentAction),
      ...(fieldValues[currentAction.toolName] ?? {}),
    };
  }, [currentAction, fieldValues]);

  const desktopHistory = useMemo(
    () => auditLog.filter((item) => item.domain === 'desktop').slice(0, 18),
    [auditLog]
  );

  const updateField = (name: string, value: string | number | boolean) => {
    if (!currentAction) return;
    setFieldValues((prev) => ({
      ...prev,
      [currentAction.toolName]: {
        ...buildInitialFieldValues(currentAction),
        ...(prev[currentAction.toolName] ?? {}),
        [name]: value,
      },
    }));
  };

  const handleRunTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentAction || submitting) return;

    const cleanArgs: Record<string, unknown> = {};
    for (const field of currentAction.fields) {
      const raw = currentValues[field.name];
      if (field.required && (raw === '' || raw === undefined || raw === null)) {
        setFeedback({ ok: false, text: `${field.label} is required.` });
        return;
      }
      if (raw === '' || raw === undefined) continue;
      cleanArgs[field.name] = field.type === 'number' ? Number(raw) : raw;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const outcome = await dispatchAction({
        domain: 'desktop',
        toolName: currentAction.toolName,
        summary: currentAction.quickSummary(cleanArgs),
        args: cleanArgs,
        deviceId: activeDevice?.deviceId,
        source: 'web',
      });
      setFeedback({ ok: outcome.ok, text: outcome.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to send task to PC.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const capBadges = activeDevice
    ? [
        { label: 'Apps', ok: activeDevice.capabilities.apps },
        { label: 'Vision', ok: activeDevice.capabilities.vision },
        { label: 'UI Tree', ok: activeDevice.capabilities.uiAutomation ?? true },
        { label: 'Files', ok: activeDevice.capabilities.files ?? true },
        { label: 'Shell', ok: activeDevice.capabilities.shell ?? true },
        { label: 'Browser', ok: activeDevice.capabilities.browser },
      ]
    : [];

  return (
    <section className="flex flex-col gap-5">
      <div className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-headline text-lg font-semibold text-on-surface flex items-center gap-2">
              <Laptop className="w-5 h-5 text-primary shrink-0" />
              <span>PC Task Runner</span>
            </h2>
            <p className="text-xs text-on-surface-variant mt-1 max-w-2xl">
              Dispatch OpenUltron-style tasks directly to your paired Windows PC. Safe actions auto-run immediately; risky actions (shell/PowerShell, file moves/deletes/organizing, form submit, power) pause for approval first.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {pcDevices.length > 0 && (
              <select
                aria-label="Target PC"
                value={activeDevice?.deviceId ?? ''}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="min-h-[38px] glass-input rounded-lg px-3 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                {pcDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.name} ({d.online ? 'Online' : 'Offline'})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => void emergencyStop()}
              className="min-h-[38px] px-3.5 rounded-lg glass-btn text-xs text-error hover:bg-error-container/30 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Emergency Stop</span>
            </button>
          </div>
        </div>

        {activeDevice ? (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant text-[11px] font-mono">
            <span
              className={`px-2 py-0.5 rounded-md border ${
                activeDevice.online
                  ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10'
                  : 'border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10'
              }`}
            >
              {activeDevice.online ? 'PC Connected' : 'PC Offline (queued / awaiting daemon)'}
            </span>
            {capBadges.map((cap) => (
              <span
                key={cap.label}
                className={`px-2 py-0.5 rounded-md border ${
                  cap.ok
                    ? 'border-outline-variant text-on-surface bg-surface-container'
                    : 'border-outline-variant/60 text-on-surface-variant opacity-60'
                }`}
              >
                {cap.label}: {cap.ok ? 'ready' : 'hook missing'}
              </span>
            ))}
          </div>
        ) : (
          <div className="glass-tint-amber rounded-xl px-4 py-3 text-xs text-on-warning-container">
            No Windows PC paired yet. You can still browse and test risk gating here — pair your PC via <strong>Pair Device (QR)</strong> and run <code className="font-mono">Start Heimdal.cmd</code> to execute tasks live.
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 glass-panel rounded-2xl p-5 flex flex-col gap-4">
          <div
            role="tablist"
            aria-label="PC task categories"
            className="flex items-center gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant overflow-x-auto"
          >
            {PC_ACTION_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.id];
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setCategory(cat.id);
                    const first = PC_ACTIONS_CATALOG.find((a) => a.category === cat.id);
                    if (first) setSelectedTool(first.toolName);
                    setFeedback(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{cat.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {categoryActions.map((act) => {
              const selected = currentAction?.toolName === act.toolName;
              return (
                <button
                  key={act.toolName}
                  type="button"
                  onClick={() => {
                    setSelectedTool(act.toolName);
                    setFeedback(null);
                  }}
                  className={`text-left rounded-xl p-3 border transition-colors cursor-pointer flex flex-col gap-1 ${
                    selected
                      ? 'border-primary bg-primary/10'
                      : 'border-outline-variant bg-surface-container/50 hover:bg-surface-container'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-on-surface truncate">
                      {act.label}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded shrink-0 ${
                        act.riskLevel === 'confirm'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {act.riskLevel === 'confirm' ? 'Approval' : 'Safe'}
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant line-clamp-2">
                    {act.description}
                  </p>
                </button>
              );
            })}
          </div>

          {currentAction && (
            <form
              onSubmit={(e) => void handleRunTask(e)}
              className="pt-4 border-t border-outline-variant flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-on-surface">
                  Configure: {currentAction.label}
                </h3>
                <code className="text-[11px] font-mono text-on-surface-variant">
                  {currentAction.toolName}
                </code>
              </div>

              {currentAction.fields.length === 0 ? (
                <p className="text-xs text-on-surface-variant">
                  No extra parameters required — ready to dispatch immediately.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {currentAction.fields.map((field) => {
                    const val = currentValues[field.name];
                    const fullSpan = field.type === 'textarea';
                    return (
                      <label
                        key={field.name}
                        className={`flex flex-col gap-1.5 ${fullSpan ? 'sm:col-span-2' : ''}`}
                      >
                        <span className="text-xs font-medium text-on-surface-variant">
                          {field.label}
                          {field.required ? ' *' : ''}
                        </span>
                        {field.type === 'textarea' ? (
                          <textarea
                            rows={3}
                            value={String(val ?? '')}
                            placeholder={field.placeholder}
                            onChange={(e) => updateField(field.name, e.target.value)}
                            className="glass-input rounded-lg px-3 py-2 text-xs font-mono text-on-surface focus:border-primary focus:outline-none"
                          />
                        ) : field.type === 'select' ? (
                          <select
                            value={String(val ?? '')}
                            onChange={(e) => updateField(field.name, e.target.value)}
                            className="min-h-[38px] glass-input rounded-lg px-3 text-xs text-on-surface focus:border-primary focus:outline-none"
                          >
                            {(field.options ?? []).map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : field.type === 'boolean' ? (
                          <span className="inline-flex items-center gap-2 min-h-[38px] text-xs text-on-surface">
                            <input
                              type="checkbox"
                              checked={Boolean(val)}
                              onChange={(e) => updateField(field.name, e.target.checked)}
                              className="w-4 h-4 accent-primary"
                            />
                            <span>Enable</span>
                          </span>
                        ) : (
                          <input
                            type={field.type === 'number' ? 'number' : 'text'}
                            step={field.type === 'number' ? 'any' : undefined}
                            value={String(val ?? '')}
                            placeholder={field.placeholder}
                            onChange={(e) =>
                              updateField(
                                field.name,
                                field.type === 'number' ? Number(e.target.value) : e.target.value
                              )
                            }
                            className="min-h-[38px] glass-input rounded-lg px-3 text-xs text-on-surface focus:border-primary focus:outline-none"
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              )}

              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs ${
                    feedback.ok
                      ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30'
                      : 'bg-error-container/30 text-error border border-error/30'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-on-surface-variant inline-flex items-center gap-1.5">
                  {currentAction.riskLevel === 'confirm' ? (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                      <span>Pauses in Approvals before executing on your PC.</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Safe action — executes automatically under default policy.</span>
                    </>
                  )}
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[38px] px-4 rounded-lg glass-btn-primary text-on-primary text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? 'Sending...'
                      : currentAction.riskLevel === 'confirm'
                      ? 'Queue for Approval'
                      : 'Run on PC'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>

        <aside className="xl:col-span-5 glass-panel rounded-2xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-headline text-base font-semibold text-on-surface">
              Live PC Task Feed
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-on-surface-variant">
              {desktopHistory.length} recent
            </span>
          </div>

          {desktopHistory.length === 0 ? (
            <p className="text-xs text-on-surface-variant py-6 text-center">
              No desktop tasks dispatched yet. Run an action on the left or ask Heimdal AI in chat or voice mode.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-[560px] overflow-y-auto pr-1">
              {desktopHistory.map((item) => (
                <article
                  key={item.actionId}
                  className="rounded-xl p-3 border border-outline-variant bg-surface-container/40 flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-on-surface truncate">
                        {item.summary}
                      </p>
                      <p className="text-[11px] font-mono text-on-surface-variant mt-0.5 tabular-nums">
                        {item.toolName} · {item.status.replace(/_/g, ' ')} ·{' '}
                        {new Date(item.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </p>
                    </div>
                    {item.status === 'executed' || item.status === 'auto_executed' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : item.status === 'pending_approval' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : null}
                  </div>

                  {item.resultMessage && (
                    <pre className="text-[11px] font-mono whitespace-pre-wrap break-words bg-surface-container rounded-lg p-2 text-on-surface max-h-40 overflow-y-auto">
                      {item.resultMessage}
                    </pre>
                  )}

                  {item.errorMessage && (
                    <p className="text-[11px] text-error bg-error-container/20 rounded-lg px-2.5 py-1.5">
                      {item.errorMessage}
                    </p>
                  )}

                  {item.screenshotThumbRef && (
                    <button
                      type="button"
                      onClick={() => setPreviewImage(item.screenshotThumbRef ?? null)}
                      className="rounded-lg overflow-hidden border border-outline-variant cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      <img
                        src={item.screenshotThumbRef}
                        alt={`Screen capture for ${item.summary}`}
                        className="w-full max-h-36 object-cover"
                      />
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </aside>
      </div>

      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="PC screenshot preview"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="glass-panel rounded-2xl p-3 max-w-4xl w-full flex flex-col gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-medium text-on-surface">Screenshot Preview</span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="min-h-[32px] px-2.5 rounded-lg glass-btn text-xs text-on-surface inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
            <img
              src={previewImage}
              alt="Full PC screen capture preview"
              className="w-full max-h-[75vh] object-contain rounded-lg"
            />
          </div>
        </div>
      )}
    </section>
  );
};
