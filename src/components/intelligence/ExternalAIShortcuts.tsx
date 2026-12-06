import React from 'react';
import { ExternalLink, Globe } from 'lucide-react';
import { EXTERNAL_AI_SHORTCUTS } from '../../lib/agentProviders';

export const ExternalAIShortcuts: React.FC = () => {
  return (
    <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-primary shrink-0" />
          <h3 className="font-title text-title-sm text-on-surface">
            External Account Access
          </h3>
        </div>
        <span className="font-mono text-[11px] text-on-surface-variant">
          Consumer Web Shortcuts · No API Connection
        </span>
      </div>

      <p className="text-xs text-on-surface-variant leading-relaxed">
        These links open the official consumer web apps in a new tab so you can use your personal ChatGPT, Gemini, or Claude web accounts directly. They do not authenticate or route traffic through HEIMDAL&apos;s API engine.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {EXTERNAL_AI_SHORTCUTS.map((shortcut) => (
          <a
            key={shortcut.id}
            href={shortcut.url}
            target="_blank"
            rel="noopener noreferrer"
            className="glass-tint-slate rounded-xl p-3 flex flex-col gap-1.5 hover:border-primary/50 border border-outline-variant transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-title text-title-sm text-on-surface">{shortcut.name}</span>
              <ExternalLink className="w-3.5 h-3.5 text-primary shrink-0" />
            </div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-primary">
              {shortcut.categoryLabel}
            </span>
            <p className="text-[11px] text-on-surface-variant leading-relaxed">
              {shortcut.description}
            </p>
          </a>
        ))}
      </div>
    </section>
  );
};
