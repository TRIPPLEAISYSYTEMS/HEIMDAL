import React from 'react';
import { Award, Zap } from 'lucide-react';
import { domainAccent, DomainStat } from '../../lib/achievements';

interface DomainOutputMixCardProps {
  domainStats: DomainStat[];
}

export const DomainOutputMixCard: React.FC<DomainOutputMixCardProps> = ({ domainStats }) => {
  return (
    <article className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Domain Output Mix</h2>
          <p className="text-body-sm text-on-surface-variant">
            Distribution of logged achievements &amp; completed work
          </p>
        </div>
        <Award className="w-5 h-5 text-primary" />
      </header>

      <div className="flex flex-col gap-3">
        {domainStats.map((stat) => {
          const accent = domainAccent(stat.domain);
          return (
            <div key={stat.domain} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-on-surface font-label">{stat.domain}</span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  {stat.count} wins ({stat.pct}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${accent.bar}`}
                  style={{ width: `${stat.count === 0 ? 0 : Math.max(4, stat.pct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex items-center justify-between mt-1">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-primary" />
          <span className="text-body-sm text-on-surface-variant">Auto-capture active</span>
        </div>
        <span className="font-mono text-mono-sm text-primary">All Domains</span>
      </div>
    </article>
  );
};
