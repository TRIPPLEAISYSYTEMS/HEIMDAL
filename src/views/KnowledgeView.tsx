import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Link2,
  Network,
  Plus,
  Search,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import { useSectionNav } from '../context/SectionNavContext';
import { MarkdownRenderer } from '../components/ui/MarkdownRenderer';
import { EmptyState } from '../components/ui/UiPrimitives';

interface GraphNodeLayout {
  id: string;
  label: string;
  entityType: string;
  x: number;
  y: number;
}

const ENTITY_COLORS: Record<string, string> = {
  venture: '#10B981',
  client: '#8B5CF6',
  task: '#00E5FF',
  note: '#38BDF8',
  idea: '#F59E0B',
  contact: '#EC4899',
  concept: '#6366F1',
};

export const KnowledgeView: React.FC = () => {
  const { state, addPriorityTask, addWaitlistIdea, pushToast } = useWorkspace();
  const v2 = useHeimdalV2();
  const { data } = v2;
  const { subTabs, setSubTab } = useSectionNav();

  const tab = subTabs.knowledge;
  const setTab = (next: 'inbox' | 'notes' | 'graph') => setSubTab('knowledge', next);
  const [captureFilter, setCaptureFilter] = useState<'all' | 'unprocessed' | 'approved' | 'archived'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Note state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [activeNoteId, setActiveNoteId] = useState<string>('');

  // Knowledge Graph state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [graphTypeFilter, setGraphTypeFilter] = useState<string>('all');
  const [linkSource, setLinkSource] = useState('');
  const [linkTarget, setLinkTarget] = useState('');
  const [linkRel, setLinkRel] = useState('relates_to');

  const filteredCaptures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.captureItems.filter((c) => {
      if (captureFilter !== 'all' && c.status !== captureFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.rawContent.toLowerCase().includes(q) ||
        c.aiCategory.toLowerCase().includes(q)
      );
    });
  }, [data.captureItems, captureFilter, searchQuery]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.notes.filter(
      (n) =>
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [data.notes, searchQuery]);

  const activeNote =
    data.notes.find((n) => n.id === activeNoteId) ?? filteredNotes[0] ?? null;

  // Build unified Knowledge Graph nodes & edges from live workspace + manual knowledgeNodes
  const graphData = useMemo(() => {
    const rawNodes: { id: string; label: string; entityType: string }[] = [
      ...state.ventures.map((v) => ({ id: `v:${v.id}`, label: v.name, entityType: 'venture' })),
      ...state.clientProjects.map((c) => ({
        id: `cp:${c.id}`,
        label: `${c.client}: ${c.title}`,
        entityType: 'client',
      })),
      ...state.priorityTasks.slice(0, 8).map((t) => ({
        id: `t:${t.id}`,
        label: t.title,
        entityType: 'task',
      })),
      ...data.notes.slice(0, 12).map((n) => ({
        id: `n:${n.id}`,
        label: n.title,
        entityType: 'note',
      })),
      ...data.crmContacts.slice(0, 10).map((c) => ({
        id: `crm:${c.id}`,
        label: c.name,
        entityType: 'contact',
      })),
      ...data.opportunities.slice(0, 8).map((o) => ({
        id: `opp:${o.id}`,
        label: o.name,
        entityType: 'idea',
      })),
      ...data.knowledgeNodes.map((kn) => ({
        id: kn.id,
        label: kn.label,
        entityType: kn.entityType,
      })),
    ];

    const q = searchQuery.trim().toLowerCase();
    const visibleNodes = rawNodes.filter((n) => {
      if (graphTypeFilter !== 'all' && n.entityType !== graphTypeFilter) return false;
      if (q && !n.label.toLowerCase().includes(q)) return false;
      return true;
    });

    const layouts: GraphNodeLayout[] = visibleNodes.map((n, idx) => {
      const angle = (idx / Math.max(1, visibleNodes.length)) * Math.PI * 2;
      const radius = 140 + (idx % 3) * 58;
      return {
        ...n,
        x: 340 + Math.cos(angle) * radius,
        y: 220 + Math.sin(angle) * radius,
      };
    });

    const nodeMap = new Map(layouts.map((n) => [n.id, n]));
    const edges = data.knowledgeEdges.filter(
      (e) => nodeMap.has(e.sourceId) && nodeMap.has(e.targetId)
    );

    return { layouts, nodeMap, edges };
  }, [state, data.notes, data.crmContacts, data.opportunities, data.knowledgeNodes, data.knowledgeEdges, graphTypeFilter, searchQuery]);

  const selectedNode = graphData.nodeMap.get(selectedNodeId) ?? null;

  const routeCapture = (id: string, destination: 'task' | 'note' | 'crm' | 'idea') => {
    const item = data.captureItems.find((c) => c.id === id);
    if (!item) return;
    if (destination === 'task') {
      addPriorityTask(item.title, 'Deep Focus', '30m');
      v2.updateCaptureItem(id, { status: 'approved', routedModule: 'productivity' });
    } else if (destination === 'note') {
      v2.addNote({
        title: item.title,
        content: [item.rawContent, item.extractedText, item.sourceUrl].filter(Boolean).join('\n\n'),
        category: item.aiCategory,
        tags: [item.aiCategory.toLowerCase()],
        pinned: false,
      });
      v2.updateCaptureItem(id, { status: 'approved', routedModule: 'knowledge' });
    } else if (destination === 'crm') {
      v2.addCRMContact({
        name: item.title,
        organization: '',
        jobTitle: '',
        email: '',
        phone: '',
        website: '',
        location: '',
        industry: '',
        leadSource: 'Capture Inbox',
        notes: item.rawContent,
        tags: [],
        relationshipOwner: 'Heimdal User',
        stage: 'New prospect',
        opportunityValue: 0,
        currency: 'KES',
      });
      v2.updateCaptureItem(id, { status: 'approved', routedModule: 'clients' });
    } else if (destination === 'idea') {
      addWaitlistIdea(item.title, 'Ventures', 'High Impact', 'Low Effort', 'quick-win');
      v2.addOpportunity({
        name: item.title,
        description: item.rawContent,
        problem: item.rawContent,
        solution: '',
        targetMarket: '',
        revenueModel: '',
        estimatedCapitalKes: 0,
        requiredResources: '',
        skillsRequired: '',
        competition: '',
        risks: '',
        lifecycleStage: 'Captured',
        scores: {
          marketDemand: 5,
          revenuePotential: 5,
          startupCost: 5,
          competition: 5,
          technicalFeasibility: 5,
          operationalComplexity: 5,
          timeToLaunch: 5,
          strategicRelevance: 5,
          risk: 5,
        },
        researchNotes: [],
        nextActions: ['Evaluate viability'],
      });
      v2.updateCaptureItem(id, { status: 'approved', routedModule: 'ventures' });
    }
    pushToast(`Routed "${item.title}" → ${destination}`, 'success');
  };

  return (
    <main className="flex-1 min-w-0 p-4 lg:p-gutter-xl flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">
            Knowledge Graph, Notes &amp; Capture Inbox
          </h1>
          <p className="text-body-sm text-on-surface-variant">
            Triage universal captures, author linked Markdown notes, and explore cross-module knowledge connections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => v2.setQuickCaptureOpen(true)}
            className="px-3 py-1.5 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Capture</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`lg:hidden px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              tab === 'inbox' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Capture Inbox ({data.captureItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('notes')}
            className={`lg:hidden px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              tab === 'notes' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Notes ({data.notes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('graph')}
            className={`lg:hidden px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer ${
              tab === 'graph' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            Knowledge Graph ({graphData.layouts.length})
          </button>
        </div>
      </header>

      {/* Search & Filter Row */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search captures, notes, or graph entities..."
            className="w-full glass-input rounded-lg pl-9 pr-3 py-2 text-body-sm text-on-surface"
          />
        </div>
        {tab === 'inbox' && (
          <div className="flex gap-1.5">
            {(['all', 'unprocessed', 'approved', 'archived'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setCaptureFilter(st)}
                className={`px-2.5 py-1.5 rounded-lg font-label text-xs capitalize cursor-pointer ${
                  captureFilter === st ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'inbox' && (
        <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
          {filteredCaptures.length === 0 ? (
            <EmptyState
              title="Capture Inbox is Clear"
              description="Use the global Capture button or Ctrl+Shift+C from anywhere in Heimdal to capture text, links, voice notes, or documents."
              action={
                <button
                  type="button"
                  onClick={() => v2.setQuickCaptureOpen(true)}
                  className="px-4 py-2 rounded-lg glass-btn-primary text-on-primary text-xs font-label cursor-pointer"
                >
                  Open Quick Capture
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredCaptures.map((c) => (
                <article key={c.id} className="glass-tint-slate rounded-xl p-3.5 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] uppercase text-primary">
                        {c.inputType} · {c.aiCategory} ({Math.round(c.aiConfidence * 100)}%) · {c.status}
                      </span>
                      <h3 className="font-title text-title-sm text-on-surface truncate mt-0.5">
                        {c.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => v2.deleteCaptureItem(c.id)}
                      title="Delete capture"
                      className="text-on-surface-variant hover:text-danger cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className="text-body-sm text-on-surface-variant line-clamp-3">
                    {c.rawContent}
                  </p>
                  {c.sourceUrl && (
                    <a
                      href={c.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-mono text-primary truncate hover:underline"
                    >
                      {c.sourceUrl}
                    </a>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-2 mt-auto border-t border-outline-variant">
                    <button
                      type="button"
                      onClick={() => routeCapture(c.id, 'task')}
                      className="px-2 py-1 rounded glass-btn text-[11px] cursor-pointer"
                    >
                      → Task
                    </button>
                    <button
                      type="button"
                      onClick={() => routeCapture(c.id, 'note')}
                      className="px-2 py-1 rounded glass-btn text-[11px] cursor-pointer"
                    >
                      → Note
                    </button>
                    <button
                      type="button"
                      onClick={() => routeCapture(c.id, 'idea')}
                      className="px-2 py-1 rounded glass-btn text-[11px] cursor-pointer"
                    >
                      → Idea
                    </button>
                    <button
                      type="button"
                      onClick={() => routeCapture(c.id, 'crm')}
                      className="px-2 py-1 rounded glass-btn text-[11px] cursor-pointer"
                    >
                      → CRM
                    </button>
                    {c.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => v2.updateCaptureItem(c.id, { status: 'archived' })}
                        className="px-2 py-1 rounded glass-btn text-[11px] text-on-surface-variant ml-auto inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Archive className="w-3 h-3" />
                        <span>Archive</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!noteTitle.trim() || !noteContent.trim()) return;
              const created = v2.addNote({
                title: noteTitle.trim(),
                content: noteContent.trim(),
                category: 'Reference',
                tags: noteTags
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean),
                pinned: false,
              });
              setNoteTitle('');
              setNoteContent('');
              setNoteTags('');
              setActiveNoteId(created.id);
              pushToast(`Saved note "${created.title}".`, 'success');
            }}
            className="lg:col-span-5 glass-panel rounded-xl p-4 flex flex-col gap-3 h-fit"
          >
            <h2 className="font-title text-title-sm text-on-surface">Create Markdown Note</h2>
            <input
              type="text"
              required
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note title..."
              className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
            />
            <textarea
              rows={6}
              required
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Markdown content (# headings, lists, `code`)..."
              className="glass-input rounded-lg px-3 py-2 font-mono text-xs text-on-surface"
            />
            <input
              type="text"
              value={noteTags}
              onChange={(e) => setNoteTags(e.target.value)}
              placeholder="Comma tags (e.g. architecture, q4, client)"
              className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface"
            />
            <button
              type="submit"
              className="py-2 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Save Note</span>
            </button>
          </form>

          <section className="lg:col-span-7 glass-panel rounded-xl p-4 flex flex-col gap-3">
            {filteredNotes.length === 0 ? (
              <EmptyState
                title="No Notes Yet"
                description="Write structured Markdown notes or route captures directly into your personal knowledge base."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-5 flex flex-col gap-1.5 max-h-[420px] overflow-y-auto">
                  {filteredNotes.map((n) => (
                    <div
                      key={n.id}
                      className={`p-2.5 rounded-lg flex items-start justify-between gap-2 ${
                        activeNote?.id === n.id ? 'glass-tint-cyan border border-primary/40' : 'glass-tint-slate'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveNoteId(n.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="font-title text-xs text-on-surface truncate">{n.title}</p>
                        <p className="font-mono text-[10px] text-on-surface-variant">
                          {n.tags.join(', ') || 'untagged'} · {new Date(n.updatedAt).toLocaleDateString()}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => v2.deleteNote(n.id)}
                        className="text-on-surface-variant hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="md:col-span-7 glass-tint-slate rounded-xl p-3.5 max-h-[420px] overflow-y-auto">
                  {activeNote && (
                    <>
                      <h3 className="font-headline text-headline-md text-on-surface mb-2">
                        {activeNote.title}
                      </h3>
                      <MarkdownRenderer content={activeNote.content} />
                    </>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'graph' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-8 glass-panel rounded-xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {['all', 'venture', 'client', 'task', 'note', 'contact', 'idea'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setGraphTypeFilter(t)}
                    className={`px-2 py-1 rounded text-xs capitalize cursor-pointer ${
                      graphTypeFilter === t ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                  aria-label="Zoom out graph"
                  className="p-1.5 rounded glass-btn cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
                  aria-label="Zoom in graph"
                  className="p-1.5 rounded glass-btn cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div
              className="relative w-full h-[420px] rounded-xl bg-surface-container-low border border-outline-variant overflow-hidden cursor-grab active:cursor-grabbing"
              onMouseDown={(e) => {
                setDragging(true);
                setDragOrigin({ x: e.clientX - pan.x, y: e.clientY - pan.y });
              }}
              onMouseMove={(e) => {
                if (dragging) {
                  setPan({ x: e.clientX - dragOrigin.x, y: e.clientY - dragOrigin.y });
                }
              }}
              onMouseUp={() => setDragging(false)}
              onMouseLeave={() => setDragging(false)}
            >
              <svg viewBox="0 0 680 440" className="w-full h-full">
                <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                  {graphData.edges.map((edge) => {
                    const src = graphData.nodeMap.get(edge.sourceId);
                    const dst = graphData.nodeMap.get(edge.targetId);
                    if (!src || !dst) return null;
                    return (
                      <g key={edge.id}>
                        <line
                          x1={src.x}
                          y1={src.y}
                          x2={dst.x}
                          y2={dst.y}
                          stroke="var(--color-primary)"
                          strokeOpacity={0.45}
                          strokeWidth={1.5}
                        />
                        <text
                          x={(src.x + dst.x) / 2}
                          y={(src.y + dst.y) / 2 - 4}
                          textAnchor="middle"
                          fontSize="9"
                          fill="var(--color-on-surface-variant)"
                        >
                          {edge.relationship}
                        </text>
                      </g>
                    );
                  })}

                  {graphData.layouts.map((node) => {
                    const color = ENTITY_COLORS[node.entityType] ?? '#38BDF8';
                    const isSel = selectedNodeId === node.id;
                    return (
                      <g
                        key={node.id}
                        transform={`translate(${node.x}, ${node.y})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId(node.id);
                        }}
                        className="cursor-pointer"
                      >
                        <circle
                          r={isSel ? 13 : 9}
                          fill={color}
                          fillOpacity={0.85}
                          stroke="var(--color-on-surface)"
                          strokeWidth={isSel ? 2.5 : 1}
                        />
                        <text
                          y={20}
                          textAnchor="middle"
                          fontSize="10"
                          fill="var(--color-on-surface)"
                        >
                          {node.label.slice(0, 20)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>
          </section>

          <aside className="lg:col-span-4 glass-panel rounded-xl p-4 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">
                Inspector &amp; Link Builder
              </h2>
            </div>

            {selectedNode ? (
              <div className="glass-tint-cyan rounded-lg p-3 flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-primary">
                  {selectedNode.entityType}
                </span>
                <p className="font-title text-title-sm text-on-surface">{selectedNode.label}</p>
                <p className="text-xs text-on-surface-variant">
                  Connected links:{' '}
                  {
                    graphData.edges.filter(
                      (e) => e.sourceId === selectedNode.id || e.targetId === selectedNode.id
                    ).length
                  }
                </p>
              </div>
            ) : (
              <p className="text-xs text-on-surface-variant">
                Click any node on the canvas to inspect its connections or drag to pan.
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!linkSource || !linkTarget || linkSource === linkTarget) return;
                v2.addKnowledgeEdge(linkSource, linkTarget, linkRel.trim() || 'relates_to');
                pushToast('Linked knowledge entities.', 'success');
              }}
              className="flex flex-col gap-2.5 pt-3 border-t border-outline-variant"
            >
              <span className="font-label text-xs text-on-surface-variant uppercase flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                <span>Connect Any Two Entities</span>
              </span>
              <select
                value={linkSource}
                onChange={(e) => setLinkSource(e.target.value)}
                className="glass-input rounded px-2.5 py-1.5 text-xs text-on-surface"
              >
                <option value="">Select source entity...</option>
                {graphData.layouts.map((n) => (
                  <option key={n.id} value={n.id}>
                    [{n.entityType}] {n.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={linkRel}
                onChange={(e) => setLinkRel(e.target.value)}
                placeholder="Relationship (e.g. depends_on, powers, client_for)"
                className="glass-input rounded px-2.5 py-1.5 font-mono text-xs text-on-surface"
              />
              <select
                value={linkTarget}
                onChange={(e) => setLinkTarget(e.target.value)}
                className="glass-input rounded px-2.5 py-1.5 text-xs text-on-surface"
              >
                <option value="">Select target entity...</option>
                {graphData.layouts.map((n) => (
                  <option key={n.id} value={n.id}>
                    [{n.entityType}] {n.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="py-2 rounded-lg glass-btn-primary text-on-primary font-label text-xs cursor-pointer"
              >
                Add Knowledge Edge
              </button>
            </form>
          </aside>
        </div>
      )}
    </main>
  );
};
