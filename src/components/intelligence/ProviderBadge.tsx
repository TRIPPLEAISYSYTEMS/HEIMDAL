import React from 'react';
import { AlertTriangle, Cpu, HardDrive, Globe } from 'lucide-react';
import type { FreeTierStatus } from '../../lib/ai/aiTypes';

interface ProviderBadgeProps {
  providerLabel?: string;
  modelLabel?: string;
  freeTierStatus?: FreeTierStatus;
  isLocal?: boolean;
  fallbackFrom?: string;
  routingReason?: string;
}

const FREE_STATUS_TEXT: Record<FreeTierStatus, string> = {
  verified_free: 'Verified Free',
  free_limited: 'Free Limited',
  paid: 'Paid API',
  unknown: 'Pricing Unknown',
};

const FREE_STATUS_TONE: Record<FreeTierStatus, string> = {
  verified_free: 'text-success',
  free_limited: 'text-warning',
  paid: 'text-danger',
  unknown: 'text-on-surface-variant',
};

export const ProviderBadge: React.FC<ProviderBadgeProps> = ({
  providerLabel,
  modelLabel,
  freeTierStatus,
  isLocal,
  fallbackFrom,
  routingReason,
}) => {
  if (!providerLabel && !modelLabel) return null;

  return (
    <div className="flex flex-col gap-1">
      <div className="inline-flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-on-surface-variant">
        {isLocal ? (
          <HardDrive className="w-3 h-3 text-success shrink-0" />
        ) : (
          <Globe className="w-3 h-3 text-primary shrink-0" />
        )}
        <span className="text-on-surface font-medium">{providerLabel}</span>
        {modelLabel && (
          <>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Cpu className="w-3 h-3 shrink-0 opacity-75" />
              {modelLabel}
            </span>
          </>
        )}
        {freeTierStatus && (
          <>
            <span>·</span>
            <span className={FREE_STATUS_TONE[freeTierStatus]}>
              {FREE_STATUS_TEXT[freeTierStatus]}
            </span>
          </>
        )}
        <span>·</span>
        <span>{isLocal ? 'Local' : 'Cloud'}</span>
      </div>

      {fallbackFrom && (
        <div
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded glass-tint-amber text-[11px] text-warning font-mono"
          title={routingReason}
        >
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>Switched from {fallbackFrom} due to upstream limit/error</span>
        </div>
      )}
    </div>
  );
};
