import React, { useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { StudyBlock } from '../../types/neuralTrack';

interface StudyBlocksQueueProps {
  studyBlocks: StudyBlock[];
  dailyStudyFloorMins: number;
  onToggleBlock: (blockId: string) => void;
  onAddBlock: (title: string, minutes: number) => void;
  onUpdateBlock: (blockId: string, partial: Partial<StudyBlock>) => void;
  onDeleteBlock: (blockId: string) => void;
}

export const StudyBlocksQueue: React.FC<StudyBlocksQueueProps> = ({
  studyBlocks,
  dailyStudyFloorMins,
  onToggleBlock,
  onAddBlock,
  onUpdateBlock,
  onDeleteBlock,
}) => {
  const [showAddBlock, setShowAddBlock] = useState(false);
  const [blockTitle, setBlockTitle] = useState('');
  const [blockMinutes, setBlockMinutes] = useState('25');

  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editBlockTitle, setEditBlockTitle] = useState('');
  const [editBlockMinutes, setEditBlockMinutes] = useState('25');

  const completedStudyMinutes = studyBlocks
    .filter((b) => b.completed)
    .reduce((sum, b) => sum + b.minutes, 0);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockTitle.trim()) return;
    onAddBlock(blockTitle, Number(blockMinutes) || 25);
    setBlockTitle('');
    setBlockMinutes('25');
    setShowAddBlock(false);
  };

  return (
    <article className="bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">
            Low-Friction Study Queue
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            25-minute micro-blocks designed for low-energy days
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-mono-sm text-primary tabular-nums">
            {completedStudyMinutes > 0
              ? `${completedStudyMinutes}m / ${dailyStudyFloorMins}m done`
              : `${dailyStudyFloorMins}m today`}
          </span>
          <button
            type="button"
            onClick={() => setShowAddBlock((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:border-primary/50 hover:text-primary cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Block</span>
          </button>
        </div>
      </header>

      {showAddBlock && (
        <form
          onSubmit={handleAddSubmit}
          className="bg-surface-container-low border border-primary/30 rounded p-2.5 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={blockTitle}
            onChange={(e) => setBlockTitle(e.target.value)}
            placeholder="Micro-block topic..."
            className="flex-1 min-w-[160px] bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
          />
          <input
            type="number"
            min={5}
            max={120}
            value={blockMinutes}
            onChange={(e) => setBlockMinutes(e.target.value)}
            className="w-20 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
          >
            Save
          </button>
        </form>
      )}

      <div className="flex flex-col gap-2">
        {studyBlocks.length === 0 ? (
          <div className="bg-surface-container-low border border-dashed border-outline-variant rounded p-4 text-center">
            <span className="text-body-sm text-on-surface-variant">
              No study blocks queued yet. Click &ldquo;Add Block&rdquo; above or use Command Palette.
            </span>
          </div>
        ) : (
          studyBlocks.map((block) => {
            if (editingBlockId === block.id) {
              return (
                <form
                  key={block.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editBlockTitle.trim()) return;
                    onUpdateBlock(block.id, {
                      title: editBlockTitle.trim(),
                      minutes: Math.max(5, Number(editBlockMinutes) || block.minutes),
                    });
                    setEditingBlockId(null);
                  }}
                  className="bg-surface-container-low border border-primary/40 rounded p-2.5 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={editBlockTitle}
                    onChange={(e) => setEditBlockTitle(e.target.value)}
                    className="flex-1 min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={editBlockMinutes}
                    onChange={(e) => setEditBlockMinutes(e.target.value)}
                    className="w-16 bg-surface-container border border-outline-variant rounded px-2 py-1 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Save study block"
                    className="w-7 h-7 rounded bg-primary text-on-primary inline-flex items-center justify-center cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBlockId(null)}
                    aria-label="Cancel study block edit"
                    className="w-7 h-7 rounded bg-surface-container border border-outline-variant text-on-surface-variant inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={block.id}
                className={`group border rounded p-3 flex items-center justify-between gap-3 transition-colors ${
                  block.completed
                    ? 'bg-success-container/20 border-success/40'
                    : 'bg-surface-container-low border-outline-variant'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleBlock(block.id)}
                  className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${
                      block.completed
                        ? 'bg-success border-success text-on-success'
                        : 'border-outline bg-surface-container'
                    }`}
                  >
                    {block.completed && <Check className="w-3 h-3" />}
                  </span>
                  <span
                    className={`text-body-md truncate ${
                      block.completed ? 'text-on-surface-variant line-through' : 'text-on-surface'
                    }`}
                  >
                    {block.title}
                  </span>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-sm font-mono text-mono-sm ${
                      block.minutes >= 25
                        ? 'bg-primary-container text-on-primary-container'
                        : 'bg-surface-container-highest text-on-surface-variant'
                    }`}
                  >
                    {block.minutes}m
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBlockId(block.id);
                      setEditBlockTitle(block.title);
                      setEditBlockMinutes(String(block.minutes));
                    }}
                    aria-label={`Edit ${block.title}`}
                    className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 lg:p-1 text-on-surface-variant hover:text-primary transition-opacity cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBlock(block.id)}
                    aria-label={`Delete ${block.title}`}
                    className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 lg:p-1 text-on-surface-variant hover:text-warning transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </article>
  );
};
