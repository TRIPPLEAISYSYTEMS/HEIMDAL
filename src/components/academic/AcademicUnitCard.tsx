import React, { useState } from 'react';
import { Focus, Pencil, Trash2, X } from 'lucide-react';
import { AcademicUnit } from '../../types/neuralTrack';
import { ResourceAttachments } from '../attachments/ResourceAttachments';

interface AcademicUnitCardProps {
  unit: AcademicUnit;
  isFocused?: boolean;
  onPromoteToFocus?: (unit: AcademicUnit) => void;
  onUpdateUnit: (unitId: string, partial: Partial<AcademicUnit>) => void;
  onDeleteUnit: (unitId: string) => void;
  onToggleAssignment: (unitId: string, assignmentId: string) => void;
  onAddAssignment: (unitId: string, title: string) => void;
  onDeleteAssignment: (unitId: string, assignmentId: string) => void;
}

function badgeTone(tone: AcademicUnit['tone']): string {
  if (tone === 'warning') return 'bg-warning-container text-on-warning-container';
  if (tone === 'success') return 'bg-success-container text-on-success-container';
  return 'bg-primary-container text-on-primary-container';
}

function textTone(tone: AcademicUnit['tone']): string {
  if (tone === 'warning') return 'text-warning';
  if (tone === 'success') return 'text-success';
  return 'text-primary';
}

export const AcademicUnitCard: React.FC<AcademicUnitCardProps> = ({
  unit,
  isFocused = false,
  onPromoteToFocus,
  onUpdateUnit,
  onDeleteUnit,
  onToggleAssignment,
  onAddAssignment,
  onDeleteAssignment,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<AcademicUnit>>({});
  const [newAssignment, setNewAssignment] = useState('');

  const completedCount = unit.assignments.filter((a) => a.completed).length;
  const bonusPct = unit.assignments.length > 0 && completedCount === unit.assignments.length ? 3 : 0;
  const displayPct = Math.min(100, unit.gradePct + bonusPct);

  const cardTintClass =
    unit.tone === 'success'
      ? 'glass-tint-emerald'
      : unit.tone === 'warning'
      ? 'glass-tint-amber'
      : 'glass-tint-cyan';

  return (
    <article
      className={`h-full ${cardTintClass} ${
        isFocused ? 'focus-card-glow' : ''
      } rounded-md p-gutter-lg flex flex-col justify-between gap-4`}
    >
      {isEditing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const code = (editForm.code ?? unit.code).trim() || unit.code;
            const title = (editForm.title ?? unit.title).trim() || unit.title;
            const rawGrade = editForm.gradePct ?? unit.gradePct;
            const gradePct = Math.max(
              0,
              Math.min(100, Number.isFinite(rawGrade) ? Math.round(rawGrade) : unit.gradePct)
            );
            onUpdateUnit(unit.id, {
              ...editForm,
              code,
              title,
              gradePct,
              gradeLetter: (editForm.gradeLetter ?? unit.gradeLetter).trim() || unit.gradeLetter,
              nextMilestone: (editForm.nextMilestone ?? unit.nextMilestone).trim() || unit.nextMilestone,
              dueLabel: (editForm.dueLabel ?? unit.dueLabel).trim() || unit.dueLabel,
            });
            setIsEditing(false);
          }}
          className="flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-primary uppercase">Edit Course Unit</span>
            <button
              type="button"
              onClick={() => onDeleteUnit(unit.id)}
              className="inline-flex items-center gap-1 text-[11px] font-mono text-warning hover:underline cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Delete Unit
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={editForm.code ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, code: e.target.value }))}
              placeholder="Code"
              className="glass-input w-full min-w-0 rounded px-2.5 py-1 font-mono text-body-sm text-on-surface"
            />
            <select
              value={editForm.tone ?? 'primary'}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, tone: e.target.value as AcademicUnit['tone'] }))
              }
              className="glass-input w-full min-w-0 rounded px-2 py-1 text-body-sm text-on-surface"
            >
              <option value="primary">Primary</option>
              <option value="warning">Warning</option>
              <option value="success">Success</option>
            </select>
          </div>
          <input
            type="text"
            value={editForm.title ?? ''}
            onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Unit title"
            className="glass-input w-full min-w-0 rounded px-2.5 py-1 text-body-sm text-on-surface"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              max={100}
              value={editForm.gradePct ?? 85}
              onChange={(e) => setEditForm((f) => ({ ...f, gradePct: Number(e.target.value) }))}
              placeholder="Grade %"
              className="glass-input w-full min-w-0 rounded px-2.5 py-1 font-mono text-body-sm text-on-surface"
            />
            <input
              type="text"
              value={editForm.gradeLetter ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, gradeLetter: e.target.value }))}
              placeholder="Letter"
              className="glass-input w-full min-w-0 rounded px-2.5 py-1 font-mono text-body-sm text-on-surface"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={editForm.nextMilestone ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, nextMilestone: e.target.value }))}
              placeholder="Next milestone"
              className="glass-input w-full min-w-0 rounded px-2.5 py-1 text-body-sm text-on-surface"
            />
            <input
              type="text"
              value={editForm.dueLabel ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, dueLabel: e.target.value }))}
              placeholder="Due label"
              className="glass-input w-full min-w-0 rounded px-2.5 py-1 font-mono text-body-sm text-on-surface"
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="glass-btn-primary flex-1 py-1.5 rounded font-label text-label-sm cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`font-mono text-mono-sm min-w-0 truncate ${
                  unit.tone === 'success' ? 'text-success' : 'text-primary'
                }`}
              >
                {unit.code}
              </span>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {onPromoteToFocus && (
                  <button
                    type="button"
                    onClick={() => onPromoteToFocus(unit)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm font-label text-[11px] cursor-pointer whitespace-nowrap ${
                      isFocused ? 'glass-btn-primary' : 'glass-btn'
                    }`}
                  >
                    <Focus className="w-3 h-3 shrink-0" />
                    <span>{isFocused ? 'In Focus ✓' : 'Focus'}</span>
                  </button>
                )}
                <span
                  className={`px-2 py-0.5 rounded-sm font-mono text-mono-sm tabular-nums whitespace-nowrap ${badgeTone(
                    unit.tone
                  )}`}
                >
                  {displayPct}% ({unit.gradeLetter})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(true);
                    setEditForm({
                      code: unit.code,
                      title: unit.title,
                      gradePct: unit.gradePct,
                      gradeLetter: unit.gradeLetter,
                      nextMilestone: unit.nextMilestone,
                      dueLabel: unit.dueLabel,
                      tone: unit.tone,
                    });
                  }}
                  aria-label={`Edit ${unit.code}`}
                  className="p-1 rounded text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            </header>
            <h3 className="font-title text-title-sm text-on-surface">{unit.title}</h3>
            <div className="glass-tint-slate rounded p-2.5 flex items-center justify-between gap-2">
              <span className="text-body-sm text-on-surface-variant truncate">
                {unit.nextMilestone}
              </span>
              <span className={`font-mono text-mono-sm tabular-nums shrink-0 ${textTone(unit.tone)}`}>
                {unit.dueLabel}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  unit.tone === 'success' ? 'bg-success' : 'bg-primary'
                }`}
                style={{ width: `${displayPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
            {unit.assignments.map((assignment) => (
              <div key={assignment.id} className="group flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={assignment.completed}
                    onChange={() => onToggleAssignment(unit.id, assignment.id)}
                    className="w-3.5 h-3.5 rounded-sm bg-surface-container-low border-outline text-primary accent-primary cursor-pointer shrink-0"
                  />
                  <span
                    className={`text-body-sm truncate ${
                      assignment.completed
                        ? 'text-on-surface-variant line-through'
                        : 'text-on-surface'
                    }`}
                  >
                    {assignment.title}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => onDeleteAssignment(unit.id, assignment.id)}
                  aria-label={`Remove assignment ${assignment.title}`}
                  className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-warning p-1 lg:p-0.5 cursor-pointer transition-opacity shrink-0"
                >
                  <X className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                </button>
              </div>
            ))}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newAssignment.trim()) return;
                onAddAssignment(unit.id, newAssignment);
                setNewAssignment('');
              }}
              className="flex items-center gap-1.5 mt-1"
            >
              <input
                type="text"
                value={newAssignment}
                onChange={(e) => setNewAssignment(e.target.value)}
                placeholder="+ Add deliverable..."
                className="glass-input flex-1 min-w-0 rounded px-2 py-1 text-[12px] text-on-surface placeholder:text-on-surface-variant"
              />
              {newAssignment.trim() && (
                <button
                  type="submit"
                  className="glass-btn-cyan px-2 py-1 rounded font-label text-[11px] cursor-pointer"
                >
                  Add
                </button>
              )}
            </form>
          </div>

          <ResourceAttachments
            domain="unit"
            entityId={unit.id}
            attachments={unit.attachments}
            compact
          />
        </>
      )}
    </article>
  );
};
