import React, { useMemo, useState } from 'react';
import { Check, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import { filterAgentMemories } from '../../lib/ai/intelligenceHubLogic';
import type { AIMemoryCategory, AIMemoryItem } from '../../types/neuralTrack';

interface HubAgentMemoryProps {
  memories: AIMemoryItem[];
  onAddMemory: (item: { category: AIMemoryCategory; title: string; content: string }) => void;
  onUpdateMemory: (
    id: string,
    patch: Partial<Pick<AIMemoryItem, 'category' | 'title' | 'content'>>
  ) => void;
  onDeleteMemory: (id: string) => void;
}

const MEMORY_CATEGORY_LABELS: { id: AIMemoryCategory; label: string }[] = [
  { id: 'user_preferences', label: 'User Preferences' },
  { id: 'long_term_goals', label: 'Long-Term Goals' },
  { id: 'active_projects', label: 'Active Projects' },
  { id: 'business_information', label: 'Business Info' },
  { id: 'important_contacts', label: 'Important Contacts' },
  { id: 'decisions', label: 'Key Decisions' },
  { id: 'ongoing_plans', label: 'Ongoing Plans' },
  { id: 'frequent_workflows', label: 'Frequent Workflows' },
  { id: 'historical_context', label: 'Historical Context' },
];

export const HubAgentMemory: React.FC<HubAgentMemoryProps> = ({
  memories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
}) => {
  const [category, setCategory] = useState<AIMemoryCategory>('user_preferences');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<AIMemoryCategory | 'all'>('all');

  const visibleMemories = useMemo(
    () => filterAgentMemories(memories, searchQuery, filterCategory),
    [memories, searchQuery, filterCategory]
  );

  const resetForm = () => {
    setEditingId(null);
    setCategory('user_preferences');
    setTitle('');
    setContent('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle || !cleanContent) return;

    if (editingId) {
      onUpdateMemory(editingId, {
        category,
        title: cleanTitle,
        content: cleanContent,
      });
    } else {
      onAddMemory({
        category,
        title: cleanTitle,
        content: cleanContent,
      });
    }
    resetForm();
  };

  const beginEdit = (item: AIMemoryItem) => {
    setEditingId(item.id);
    setCategory(item.category);
    setTitle(item.title);
    setContent(item.content);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-4 items-start">
      {/* Add / Edit Memory Form */}
      <form
        onSubmit={handleSubmit}
        className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-3.5"
      >
        <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
          <h2 className="font-title text-title-sm text-on-surface">
            {editingId ? 'Edit Agent Memory' : 'Add Agent Memory'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-label text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          )}
        </div>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-label text-on-surface-variant">Category</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as AIMemoryCategory)}
            className="glass-input rounded-lg px-2.5 py-2 text-xs text-on-surface"
          >
            {MEMORY_CATEGORY_LABELS.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-label text-on-surface-variant">Memory Title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Response format preference"
            className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-label text-on-surface-variant">Memory Fact or Context</span>
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Store durable facts, workflow rules, constraints, or project details the AI should remember..."
            className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface resize-y"
          />
        </label>

        <button
          type="submit"
          disabled={!title.trim() || !content.trim()}
          className="px-3.5 py-2 rounded-lg glass-btn-cyan text-xs font-label text-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{editingId ? 'Save Changes' : 'Save to Agent Memory'}</span>
        </button>
      </form>

      {/* Memory Directory */}
      <section className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
          <div>
            <h2 className="font-title text-title-sm text-on-surface">
              Stored Memories ({memories.length})
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Active memories are automatically injected into every AI Chat turn.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memory titles or facts..."
              className="w-full glass-input rounded-lg pl-8 pr-3 py-1.5 text-xs text-on-surface"
            />
          </div>

          <select
            aria-label="Filter memories by category"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value as AIMemoryCategory | 'all')}
            className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
          >
            <option value="all">All Categories</option>
            {MEMORY_CATEGORY_LABELS.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        {visibleMemories.length === 0 ? (
          <div className="py-10 text-center text-xs text-on-surface-variant border border-dashed border-outline-variant rounded-xl">
            {memories.length === 0
              ? 'No AI Agent Memories saved yet. Add a preference, project goal, or workflow rule on the left.'
              : 'No memories match the active filter.'}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {visibleMemories.map((item) => {
              const catLabel =
                MEMORY_CATEGORY_LABELS.find((c) => c.id === item.category)?.label ?? item.category;
              const isEditing = editingId === item.id;

              return (
                <article
                  key={item.id}
                  className={`rounded-xl p-3.5 border flex flex-col gap-1.5 ${
                    isEditing
                      ? 'border-primary bg-primary/5'
                      : 'border-outline-variant glass-tint-slate'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] uppercase tracking-wide text-primary">
                        {catLabel}
                      </p>
                      <h3 className="font-title text-sm font-semibold text-on-surface mt-0.5">
                        {item.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => beginEdit(item)}
                        aria-label={`Edit memory ${item.title}`}
                        className="p-1.5 rounded-md glass-btn text-on-surface-variant hover:text-primary cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingId === item.id) resetForm();
                          onDeleteMemory(item.id);
                        }}
                        aria-label={`Delete memory ${item.title}`}
                        className="p-1.5 rounded-md glass-btn text-on-surface-variant hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-on-surface-variant leading-relaxed whitespace-pre-wrap">
                    {item.content}
                  </p>

                  <p className="font-mono text-[11px] text-on-surface-variant/80 tabular-nums pt-1">
                    Updated {new Date(item.updatedAt).toLocaleDateString()}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
