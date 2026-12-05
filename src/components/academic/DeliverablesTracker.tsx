import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  FileText,
  Focus,
  GraduationCap,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  AcademicDeliverable,
  AcademicDeliverableType,
  AcademicUnit,
} from '../../types/neuralTrack';

interface DeliverablesTrackerProps {
  deliverables: AcademicDeliverable[];
  academicUnits: AcademicUnit[];
  focusedEntityId?: string;
  onPromoteDeliverable?: (item: AcademicDeliverable) => void;
  onAddDeliverable: (item: Omit<AcademicDeliverable, 'id'>) => void;
  onToggleDeliverable: (deliverableId: string) => void;
  onUpdateDeliverable: (
    deliverableId: string,
    partial: Partial<AcademicDeliverable>
  ) => void;
  onDeleteDeliverable: (deliverableId: string) => void;
}

const DELIVERABLE_META: Record<
  AcademicDeliverableType,
  {
    label: string;
    menuLabel: string;
    badgeClass: string;
    placeholder: string;
  }
> = {
  cat: {
    label: 'CAT',
    menuLabel: 'CAT Due',
    badgeClass: 'bg-warning-container text-on-warning-container border-warning/30',
    placeholder: 'e.g. CSC 301 CAT 2 — Operating Systems',
  },
  report: {
    label: 'Report',
    menuLabel: 'Report Due',
    badgeClass: 'bg-primary-container text-on-primary-container border-primary/30',
    placeholder: 'e.g. Distributed Systems Lab Report',
  },
  assignment: {
    label: 'Assignment',
    menuLabel: 'Assignment Due',
    badgeClass: 'bg-success-container text-on-success-container border-success/30',
    placeholder: 'e.g. Problem Set 4 — Graph Algorithms',
  },
};

export const DeliverablesTracker: React.FC<DeliverablesTrackerProps> = ({
  deliverables,
  academicUnits,
  focusedEntityId,
  onPromoteDeliverable,
  onAddDeliverable,
  onToggleDeliverable,
  onUpdateDeliverable,
  onDeleteDeliverable,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [listExpanded, setListExpanded] = useState(false);
  const [addingType, setAddingType] = useState<AcademicDeliverableType | null>(null);
  const [filterType, setFilterType] = useState<'all' | AcademicDeliverableType>('all');

  const [title, setTitle] = useState('');
  const [unitCode, setUnitCode] = useState<string>(academicUnits[0]?.code ?? 'General');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editType, setEditType] = useState<AcademicDeliverableType>('cat');
  const [editTitle, setEditTitle] = useState('');
  const [editUnitCode, setEditUnitCode] = useState('General');
  const [editDueDate, setEditDueDate] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const counts = useMemo(() => {
    const pending = deliverables.filter((d) => !d.completed);
    return {
      total: deliverables.length,
      pendingTotal: pending.length,
      cat: pending.filter((d) => d.type === 'cat').length,
      report: pending.filter((d) => d.type === 'report').length,
      assignment: pending.filter((d) => d.type === 'assignment').length,
    };
  }, [deliverables]);

  const filteredDeliverables = useMemo(() => {
    const base =
      filterType === 'all'
        ? deliverables
        : deliverables.filter((d) => d.type === filterType);
    return [...base].sort((a, b) => Number(a.completed) - Number(b.completed));
  }, [deliverables, filterType]);

  const unitOptions = useMemo(() => {
    const codes = Array.from(new Set(academicUnits.map((u) => u.code)));
    if (!codes.includes('General')) codes.push('General');
    return codes;
  }, [academicUnits]);

  const startAddingType = (selectedType: AcademicDeliverableType) => {
    setMenuOpen(false);
    setAddingType(selectedType);
    setUnitCode(academicUnits[0]?.code ?? 'General');
    setTitle('');
    setDueDate('');
    setNotes('');
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingType || !title.trim()) return;
    onAddDeliverable({
      type: addingType,
      title: title.trim(),
      unitCode: unitCode.trim() || 'General',
      dueDate: dueDate.trim() || 'Upcoming',
      notes: notes.trim(),
      completed: false,
    });
    setAddingType(null);
    setTitle('');
    setDueDate('');
    setNotes('');
    setListExpanded(true);
  };

  const renderTypeIcon = (type: AcademicDeliverableType) => {
    if (type === 'cat') return <GraduationCap className="w-3.5 h-3.5 text-warning shrink-0" />;
    if (type === 'report') return <FileText className="w-3.5 h-3.5 text-primary shrink-0" />;
    return <ClipboardList className="w-3.5 h-3.5 text-success shrink-0" />;
  };

  return (
    <section
      aria-label="CATs, Reports, and Assignments"
      className="glass-tint-violet rounded-md p-gutter-md flex flex-col gap-3"
    >
      {/* Compact bar — keeps tracker out of the way until opened or adding */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h2 className="font-headline text-headline-md text-on-surface">
            CATs, Reports &amp; Assignments
          </h2>
          <span className="font-mono text-mono-sm text-on-surface-variant">
            {counts.pendingTotal === 0
              ? 'No pending deadlines'
              : `${counts.cat} CAT${counts.cat === 1 ? '' : 's'} · ${counts.report} Report${counts.report === 1 ? '' : 's'} · ${counts.assignment} Assignment${counts.assignment === 1 ? '' : 's'} due`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto shrink-0">
          <button
            type="button"
            onClick={() => setListExpanded((prev) => !prev)}
            className="glass-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
          >
            <span>
              {listExpanded
                ? 'Hide List'
                : `Track List (${counts.pendingTotal}/${counts.total})`}
            </span>
            {listExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          {/* Dropdown Trigger to pick CAT / Report / Assignment */}
          <div ref={menuContainerRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="glass-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add</span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="glass-modal absolute right-0 mt-1.5 w-48 rounded-md py-1 z-30"
              >
                {(['cat', 'report', 'assignment'] as AcademicDeliverableType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    role="menuitem"
                    onClick={() => startAddingType(type)}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-body-sm text-on-surface hover:bg-primary/15 transition-colors cursor-pointer"
                  >
                    {renderTypeIcon(type)}
                    <span>{DELIVERABLE_META[type].menuLabel}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* On-demand Add Form (only visible when user selects from the Add dropdown) */}
      {addingType && (
        <form
          onSubmit={handleAddSubmit}
          className="glass-panel rounded-md p-3.5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {renderTypeIcon(addingType)}
              <span className="font-title text-title-sm text-on-surface">
                Add {DELIVERABLE_META[addingType].menuLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAddingType(null)}
              aria-label="Close add deliverable form"
              className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={DELIVERABLE_META[addingType].placeholder}
              autoFocus
              className="glass-input w-full min-w-0 md:col-span-5 rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant"
            />
            <select
              value={unitCode}
              onChange={(e) => setUnitCode(e.target.value)}
              className="glass-input w-full min-w-0 md:col-span-3 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
            >
              {unitOptions.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              aria-label="Due date"
              className="glass-input w-full min-w-0 md:col-span-4 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional scope, chapters covered, or submission link..."
              className="glass-input flex-1 min-w-[200px] rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant"
            />
            <button
              type="button"
              onClick={() => setAddingType(null)}
              className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim()}
              className="glass-btn-primary px-3.5 py-1.5 rounded font-label text-label-sm disabled:opacity-40 cursor-pointer"
            >
              Save {DELIVERABLE_META[addingType].label}
            </button>
          </div>
        </form>
      )}

      {/* Collapsible Tracked List */}
      {listExpanded && (
        <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-variant/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${deliverables.length})` },
                  { id: 'cat', label: 'CATs' },
                  { id: 'report', label: 'Reports' },
                  { id: 'assignment', label: 'Assignments' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer ${
                    filterType === tab.id ? 'glass-btn-cyan' : 'glass-btn'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredDeliverables.length === 0 ? (
            <div className="glass-tint-slate border-dashed rounded p-4 text-center">
              <span className="text-body-sm text-on-surface-variant">
                Nothing logged here yet. Use the &ldquo;Add&rdquo; dropdown menu above to add a CAT,
                report, or assignment.
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {filteredDeliverables.map((item) => {
                if (editingId === item.id) {
                  return (
                    <form
                      key={item.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!editTitle.trim()) return;
                        onUpdateDeliverable(item.id, {
                          type: editType,
                          title: editTitle.trim(),
                          unitCode: editUnitCode.trim() || 'General',
                          dueDate: editDueDate.trim() || 'Upcoming',
                          notes: editNotes.trim(),
                        });
                        setEditingId(null);
                      }}
                      className="glass-panel rounded p-2.5 flex flex-col gap-2"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <select
                          value={editType}
                          onChange={(e) =>
                            setEditType(e.target.value as AcademicDeliverableType)
                          }
                          className="glass-input w-full min-w-0 sm:col-span-2 rounded px-2 py-1 text-body-sm text-on-surface"
                        >
                          <option value="cat">CAT</option>
                          <option value="report">Report</option>
                          <option value="assignment">Assignment</option>
                        </select>
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="glass-input w-full min-w-0 sm:col-span-5 rounded px-2 py-1 text-body-sm text-on-surface"
                        />
                        <select
                          value={editUnitCode}
                          onChange={(e) => setEditUnitCode(e.target.value)}
                          className="glass-input w-full min-w-0 sm:col-span-2 rounded px-2 py-1 text-body-sm text-on-surface"
                        >
                          {unitOptions.map((code) => (
                            <option key={code} value={code}>
                              {code}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={editDueDate}
                          onChange={(e) => setEditDueDate(e.target.value)}
                          placeholder="Due date"
                          className="glass-input w-full min-w-0 sm:col-span-3 rounded px-2 py-1 font-mono text-mono-sm text-on-surface"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Notes"
                          className="glass-input flex-1 rounded px-2 py-1 text-body-sm text-on-surface"
                        />
                        <button
                          type="submit"
                          aria-label="Save deliverable edit"
                          className="glass-btn-primary w-7 h-7 rounded inline-flex items-center justify-center cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel deliverable edit"
                          className="glass-btn w-7 h-7 rounded inline-flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </form>
                  );
                }

                const meta = DELIVERABLE_META[item.type];
                return (
                  <div
                    key={item.id}
                    className={`group rounded p-2.5 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                      item.completed ? 'glass-tint-emerald' : 'glass-tint-slate'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleDeliverable(item.id)}
                      className="flex items-start gap-2.5 text-left flex-1 min-w-[200px] cursor-pointer"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${
                          item.completed
                            ? 'bg-success border-success text-on-success'
                            : 'border-outline bg-surface-container'
                        }`}
                      >
                        {item.completed && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-body-md ${
                              item.completed
                                ? 'text-on-surface-variant line-through'
                                : 'text-on-surface'
                            }`}
                          >
                            {item.title}
                          </span>
                        </div>
                        {item.notes && (
                          <p
                            className={`text-body-sm mt-0.5 ${
                              item.completed
                                ? 'text-on-surface-variant/70 line-through'
                                : 'text-on-surface-variant'
                            }`}
                          >
                            {item.notes}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-sm border font-mono text-mono-sm ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-sm bg-surface-container-highest font-mono text-mono-sm text-on-surface-variant">
                        {item.unitCode}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant">
                        <Calendar className="w-3 h-3" />
                        <span>{item.dueDate}</span>
                      </span>
                      {onPromoteDeliverable && (
                        <button
                          type="button"
                          onClick={() => onPromoteDeliverable(item)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm font-label text-[11px] cursor-pointer whitespace-nowrap ${
                            focusedEntityId === item.id ? 'glass-btn-primary' : 'glass-btn'
                          }`}
                        >
                          <Focus className="w-3 h-3 shrink-0" />
                          <span>{focusedEntityId === item.id ? 'In Focus ✓' : 'Focus'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditType(item.type);
                          setEditTitle(item.title);
                          setEditUnitCode(item.unitCode);
                          setEditDueDate(item.dueDate);
                          setEditNotes(item.notes);
                        }}
                        aria-label={`Edit ${item.title}`}
                        className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1 text-on-surface-variant hover:text-primary transition-opacity cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDeliverable(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1 text-on-surface-variant hover:text-warning transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
