import React, { useState } from 'react';
import { CheckCircle2, Clock, FileText, ShieldCheck } from 'lucide-react';
import { FIVE_DOCUMENTS_SUMMARY, type GovernanceDocSummary } from '../data/releaseNotes';

interface SecurityDocsPanelProps {
  compact?: boolean;
}

export const SecurityDocsPanel: React.FC<SecurityDocsPanelProps> = ({ compact = false }) => {
  const [selectedId, setSelectedId] = useState<GovernanceDocSummary['id']>('security');

  const selected =
    FIVE_DOCUMENTS_SUMMARY.find((doc) => doc.id === selectedId) ?? FIVE_DOCUMENTS_SUMMARY[0];

  return (
    <section
      aria-label="Five Pre-Launch Security and Governance Documents"
      className={compact ? 'flex flex-col gap-4' : 'glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-4'}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-title text-title-sm text-on-surface flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>Five Pre-Launch Documents (Security, Login, Data, Threat Map &amp; Launch)</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-1">
            Written answers grounded in the current build. Complete any Pre-Launch Action items before onboarding external paying clients.
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Five documents selector"
        className="flex items-center gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant overflow-x-auto max-w-full"
      >
        {FIVE_DOCUMENTS_SUMMARY.map((doc) => {
          const isSelected = doc.id === selected.id;
          return (
            <button
              key={doc.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedId(doc.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                isSelected
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="font-mono tabular-nums mr-1">{doc.number}</span>
              {doc.title}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-headline text-base font-semibold text-on-surface">
              {selected.number} · {selected.title}
            </h3>
            <p className="text-xs text-on-surface-variant mt-0.5">{selected.summary}</p>
          </div>
          <p className="text-xs font-mono text-on-surface-variant inline-flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{selected.docPath}</span>
          </p>
        </div>

        <div className="divide-y divide-outline-variant">
          {selected.checks.map((item) => {
            const isAction = item.status === 'Pre-Launch Action';
            return (
              <div key={item.label} className="py-3 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {isAction ? (
                    <Clock className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-on-surface">{item.label}</p>
                    <p className="text-xs text-on-surface-variant mt-0.5">{item.note}</p>
                  </div>
                </div>
                <span
                  className={`text-xs font-mono whitespace-nowrap shrink-0 ${
                    isAction
                      ? 'text-warning'
                      : item.status === 'Env-Configured'
                      ? 'text-primary'
                      : 'text-success'
                  }`}
                >
                  {item.status}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
