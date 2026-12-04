import React, { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Compass,
  Focus,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { EffortTier, VentureProduct } from '../../types/neuralTrack';
import { computeVentureDaysActive, computeVentureTaskStats } from '../../lib/ventures';
import { EFFORT_TIERS, getEffortUrgencyMeta } from '../../lib/effortUrgency';
import { ResourceAttachments } from '../attachments/ResourceAttachments';

interface VentureCardProps {
  venture: VentureProduct;
  isFocused?: boolean;
  onPromoteToFocus?: (venture: VentureProduct) => void;
  onUpdate: (ventureId: string, partial: Partial<VentureProduct>) => void;
  onDelete: (ventureId: string) => void;
  onAddTask: (ventureId: string, title: string) => void;
  onToggleTask: (ventureId: string, taskId: string) => void;
  onDeleteTask: (ventureId: string, taskId: string) => void;
}

export const VentureCard: React.FC<VentureCardProps> = ({
  venture,
  isFocused = false,
  onPromoteToFocus,
  onUpdate,
  onDelete,
  onAddTask,
  onToggleTask,
  onDeleteTask,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<VentureProduct>>({});
  const [newTaskTitle, setNewTaskTitle] = useState('');

  const daysActive = computeVentureDaysActive(venture.startedAt);
  const { done, total, pct } = computeVentureTaskStats(venture);
  const isSuccess = venture.tone === 'success';
  const urgencyMeta = getEffortUrgencyMeta(venture.effort);

  if (isEditing) {
    return (
      <article className="bg-surface-container border border-primary/45 rounded-md p-4 sm:p-gutter-lg flex flex-col gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editForm.name?.trim()) return;
            onUpdate(venture.id, {
              ...editForm,
              name: editForm.name.trim(),
            });
            setIsEditing(false);
          }}
          className="flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-primary uppercase tracking-wider">
              Edit Venture
            </span>
            <button
              type="button"
              onClick={() => {
                onDelete(venture.id);
                setIsEditing(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-mono text-warning hover:underline cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete Venture</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={editForm.name ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Venture title"
              className="w-full min-w-0 sm:col-span-2 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <input
              type="date"
              value={editForm.startedAt ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, startedAt: e.target.value }))}
              aria-label="Venture start date"
              className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
          </div>

          <input
            type="text"
            value={editForm.shortDescription ?? ''}
            onChange={(e) => setEditForm((f) => ({ ...f, shortDescription: e.target.value }))}
            placeholder="Short description..."
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
          />

          <textarea
            rows={2}
            value={editForm.vision ?? ''}
            onChange={(e) => setEditForm((f) => ({ ...f, vision: e.target.value }))}
            placeholder="Vision for venture..."
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none resize-none"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={editForm.estimatedTimeline ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, estimatedTimeline: e.target.value }))}
              placeholder="Estimated timeline of completion..."
              className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <select
              value={editForm.effort ?? urgencyMeta.effort}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, effort: e.target.value as EffortTier }))
              }
              className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              {EFFORT_TIERS.map((tier) => (
                <option key={tier} value={tier}>
                  {tier} ({getEffortUrgencyMeta(tier).urgencyShort})
                </option>
              ))}
            </select>
            <select
              value={editForm.tone ?? 'primary'}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, tone: e.target.value as VentureProduct['tone'] }))
              }
              className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="success">Growth (Emerald)</option>
              <option value="primary">Focus (Cyan)</option>
            </select>
          </div>

          <textarea
            rows={2}
            value={editForm.successCriteria ?? ''}
            onChange={(e) => setEditForm((f) => ({ ...f, successCriteria: e.target.value }))}
            placeholder="Criteria for success..."
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none resize-none"
          />

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </article>
    );
  }

  return (
    <article className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col justify-between gap-4">
      <div className="flex flex-col gap-3.5">
        {/* Header: Title + Effort/Urgency + Promote to Focus + Days Active + Edit */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`px-2 py-0.5 rounded-sm font-label text-[11px] whitespace-nowrap ${urgencyMeta.effortBadgeClass}`}
              >
                {urgencyMeta.effort}
              </span>
              <span
                className={`px-2 py-0.5 rounded-sm font-mono text-[11px] whitespace-nowrap ${urgencyMeta.urgencyBadgeClass}`}
              >
                {urgencyMeta.urgencyLabel}
              </span>
            </div>
            <h3 className="font-headline text-headline-md text-on-surface truncate">
              {venture.name}
            </h3>
            <p className="text-body-sm text-on-surface-variant">
              {venture.shortDescription || 'No short description added yet.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onPromoteToFocus && (
              <button
                type="button"
                onClick={() => onPromoteToFocus(venture)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                  isFocused
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary/50 hover:text-primary'
                }`}
              >
                <Focus className="w-3.5 h-3.5 shrink-0" />
                <span>{isFocused ? 'In Focus ✓' : 'Promote to Focus'}</span>
              </button>
            )}
            <span
              className={`px-2.5 py-0.5 rounded-sm font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                isSuccess
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-primary-container text-on-primary-container'
              }`}
              title={`Active since ${venture.startedAt}`}
            >
              {daysActive} {daysActive === 1 ? 'day' : 'days'} active
            </span>
            <button
              type="button"
              onClick={() => {
                setIsEditing(true);
                setEditForm({
                  name: venture.name,
                  shortDescription: venture.shortDescription,
                  vision: venture.vision,
                  estimatedTimeline: venture.estimatedTimeline,
                  successCriteria: venture.successCriteria,
                  startedAt: venture.startedAt,
                  effort: urgencyMeta.effort,
                  tone: venture.tone,
                });
              }}
              aria-label={`Edit ${venture.name}`}
              className="p-1.5 rounded text-on-surface-variant hover:text-primary hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Vision Slot */}
        <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-1">
          <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-primary uppercase tracking-wider">
            <Compass className="w-3.5 h-3.5" />
            Vision
          </span>
          <p className="text-body-sm text-on-surface">
            {venture.vision || 'Define the long-term vision for this undertaking.'}
          </p>
        </div>

        {/* Estimated Timeline + Criteria for Success */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-1">
            <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-on-surface-variant uppercase tracking-wider">
              <Calendar className="w-3.5 h-3.5 text-warning" />
              Est. Timeline
            </span>
            <p className="text-body-sm text-on-surface">
              {venture.estimatedTimeline || 'Timeline not set'}
            </p>
          </div>

          <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-1">
            <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-on-surface-variant uppercase tracking-wider">
              <Target className="w-3.5 h-3.5 text-success" />
              Criteria for Success
            </span>
            <p className="text-body-sm text-on-surface">
              {venture.successCriteria || 'No success criteria set yet'}
            </p>
          </div>
        </div>

        {/* Tasks Checklist */}
        <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              Tasks Checklist
            </span>
            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
              {done}/{total} done ({pct}%)
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isSuccess ? 'bg-success' : 'bg-primary'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="flex flex-col gap-1.5 mt-1">
            {venture.tasks.length === 0 ? (
              <span className="text-body-sm text-on-surface-variant py-1">
                No tasks yet — add action items below to check off as you execute.
              </span>
            ) : (
              venture.tasks.map((task) => (
                <div key={task.id} className="group flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0 py-0.5">
                    <input
                      type="checkbox"
                      checked={task.completed}
                      onChange={() => onToggleTask(venture.id, task.id)}
                      className="w-4 h-4 rounded-sm bg-surface-container-low border-outline accent-success cursor-pointer shrink-0"
                    />
                    <span
                      className={`text-body-sm transition-colors ${
                        task.completed
                          ? 'line-through text-on-surface-variant'
                          : 'text-on-surface'
                      }`}
                    >
                      {task.title}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => onDeleteTask(venture.id, task.id)}
                    aria-label={`Remove task ${task.title}`}
                    className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-warning p-1 cursor-pointer transition-opacity shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTaskTitle.trim()) return;
              onAddTask(venture.id, newTaskTitle);
              setNewTaskTitle('');
            }}
            className="flex items-center gap-2 mt-1"
          >
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="+ Add checklist task..."
              className="flex-1 min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              aria-label={`Add task to ${venture.name}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary/50 hover:text-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>
        </div>

        <ResourceAttachments
          domain="venture"
          entityId={venture.id}
          attachments={venture.attachments}
        />
      </div>
    </article>
  );
};
