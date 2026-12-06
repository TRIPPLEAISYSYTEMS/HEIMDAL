import React from 'react';
import { ShieldCheck, Sparkles, SlidersHorizontal, DollarSign } from 'lucide-react';
import type {
  RouteSelectionExplanation,
  RoutingMode,
  TaskProfile,
} from '../../lib/ai/aiTypes';

interface RoutingModeSelectorProps {
  routingMode: RoutingMode;
  taskProfile: TaskProfile;
  allowPaidFallback: boolean;
  onChangeMode: (mode: RoutingMode) => void;
  onChangeProfile: (profile: TaskProfile) => void;
  onTogglePaidFallback: (allow: boolean) => void;
  preview?: {
    ok: boolean;
    message?: string;
    explanation?: RouteSelectionExplanation;
  } | null;
}

const MODE_OPTIONS: { id: RoutingMode; label: string; hint: string }[] = [
  { id: 'auto_free', label: 'Auto Free', hint: 'Verified free models only, safe fallback' },
  { id: 'manual', label: 'Manual', hint: 'Exact selected model, zero silent switches' },
  { id: 'auto_best', label: 'Auto Best', hint: 'Capability-ranked ($0 cap by default)' },
];

const TASK_PROFILES: { id: TaskProfile; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'reasoning', label: 'Reasoning' },
  { id: 'coding', label: 'Coding' },
  { id: 'vision', label: 'Vision' },
  { id: 'long_context', label: 'Long Context' },
  { id: 'fast', label: 'Fast' },
];

export const RoutingModeSelector: React.FC<RoutingModeSelectorProps> = ({
  routingMode,
  taskProfile,
  allowPaidFallback,
  onChangeMode,
  onChangeProfile,
  onTogglePaidFallback,
  preview,
}) => {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex items-center rounded-lg bg-surface-container p-0.5 border border-outline-variant"
          role="group"
          aria-label="AI Routing Mode"
        >
          {MODE_OPTIONS.map((opt) => {
            const active = routingMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.hint}
                onClick={() => onChangeMode(opt.id)}
                className={`px-2.5 py-1 rounded-md font-label text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'glass-btn-cyan text-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <label className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant">
          <SlidersHorizontal className="w-3.5 h-3.5 text-primary shrink-0" />
          <select
            aria-label="Task Profile"
            value={taskProfile}
            onChange={(e) => onChangeProfile(e.target.value as TaskProfile)}
            className="glass-input rounded-lg px-2 py-1 text-xs text-on-surface whitespace-nowrap"
          >
            {TASK_PROFILES.map((tp) => (
              <option key={tp.id} value={tp.id}>
                Profile: {tp.label}
              </option>
            ))}
          </select>
        </label>

        {routingMode === 'auto_best' && (
          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg glass-tint-slate text-xs text-on-surface cursor-pointer whitespace-nowrap">
            <DollarSign className="w-3.5 h-3.5 text-warning shrink-0" />
            <input
              type="checkbox"
              checked={allowPaidFallback}
              onChange={(e) => onTogglePaidFallback(e.target.checked)}
              className="accent-primary"
            />
            <span>Allow paid models (otherwise $0 cap)</span>
          </label>
        )}
      </div>

      {preview && (
        <div
          className={`text-[11px] font-mono px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 ${
            preview.ok ? 'glass-tint-slate text-on-surface-variant' : 'glass-tint-amber text-warning'
          }`}
        >
          {routingMode === 'auto_free' ? (
            <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
          )}
          <span className="truncate">
            {preview.ok
              ? preview.explanation?.reason
              : preview.message || 'No eligible model matches the current routing rule.'}
          </span>
        </div>
      )}
    </div>
  );
};
