import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-surface-container-highest font-mono text-[11px] text-primary"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-on-surface">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MarkdownRenderer: React.FC<{ content: string; className?: string }> = ({
  content,
  className = '',
}) => {
  const blocks = content.split(/```([\s\S]*?)```/g);

  return (
    <div className={`flex flex-col gap-2 text-body-md leading-relaxed ${className}`}>
      {blocks.map((segment, blockIdx) => {
        if (blockIdx % 2 === 1) {
          const lines = segment.split('\n');
          const lang = lines[0]?.trim() || 'code';
          const codeBody = lines.length > 1 ? lines.slice(1).join('\n') : segment;
          return (
            <div
              key={blockIdx}
              className="rounded-lg border border-outline-variant bg-surface-container-highest/60 overflow-hidden"
            >
              <div className="px-3 py-1 border-b border-outline-variant font-mono text-[10px] uppercase text-on-surface-variant">
                {lang}
              </div>
              <pre className="p-3 overflow-x-auto font-mono text-[12px] text-on-surface">
                <code>{codeBody}</code>
              </pre>
            </div>
          );
        }

        const lines = segment.split('\n');
        return (
          <React.Fragment key={blockIdx}>
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={lineIdx} className="h-1" />;
              }
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lineIdx} className="font-headline text-title-sm text-on-surface mt-1">
                    {renderInline(trimmed.slice(4))}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={lineIdx} className="font-headline text-headline-md text-on-surface mt-1.5">
                    {renderInline(trimmed.slice(3))}
                  </h3>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h2 key={lineIdx} className="font-headline text-headline-lg text-on-surface mt-1.5">
                    {renderInline(trimmed.slice(2))}
                  </h2>
                );
              }
              if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2 pl-1">
                    <span className="text-primary mt-0.5">•</span>
                    <span className="flex-1 min-w-0">{renderInline(trimmed.slice(2))}</span>
                  </div>
                );
              }
              return (
                <p key={lineIdx} className="text-on-surface">
                  {renderInline(line)}
                </p>
              );
            })}
          </React.Fragment>
        );
      })}
    </div>
  );
};
