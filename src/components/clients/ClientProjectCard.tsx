import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  Focus,
  PackageCheck,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClientDeliverable,
  ClientProject,
  EffortTier,
  PipelineStage,
} from '../../types/neuralTrack';
import {
  EFFORT_TIERS,
  getEffortUrgencyMeta,
  normalizeEffortTier,
} from '../../lib/effortUrgency';
import { computeClientProjectStats, getDeadlineBadgeInfo } from '../../lib/clients';
import { ResourceAttachments } from '../attachments/ResourceAttachments';

interface ClientProjectCardProps {
  project: ClientProject;
  isFocused: boolean;
  onPromoteToFocus: (project: ClientProject) => void;
  onUpdate: (projectId: string, partial: Partial<ClientProject>) => void;
  onDelete: (projectId: string) => void;
  onAdvanceStage: (projectId: string) => void;
  onAddDeliverable: (projectId: string, deliverable: Omit<ClientDeliverable, 'id'>) => void;
  onToggleDeliverable: (projectId: string, deliverableId: string) => void;
  onDeleteDeliverable: (projectId: string, deliverableId: string) => void;
  onAddTask: (projectId: string, title: string) => void;
  onToggleTask: (projectId: string, taskId: string) => void;
  onDeleteTask: (projectId: string, taskId: string) => void;
}

const STAGE_STYLE: Record<PipelineStage, string> = {
  Discovery: 'bg-surface-container-highest text-on-surface-variant border-outline-variant',
  'In Progress': 'bg-primary-container text-on-primary-container border-primary/40',
  Review: 'bg-warning-container text-on-warning-container border-warning/40',
  Delivered: 'bg-success-container text-on-success-container border-success/40',
};

export const ClientProjectCard: React.FC<ClientProjectCardProps> = ({
  project,
  isFocused,
  onPromoteToFocus,
  onUpdate,
  onDelete,
  onAdvanceStage,
  onAddDeliverable,
  onToggleDeliverable,
  onDeleteDeliverable,
  onAddTask,
  onToggleTask,
  onDeleteTask,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<ClientProject>>({});

  const [showAddDeliverable, setShowAddDeliverable] = useState(false);
  const [delivTitle, setDelivTitle] = useState('');
  const [delivDesc, setDelivDesc] = useState('');
  const [delivDueDate, setDelivDueDate] = useState('');

  const [newTaskTitle, setNewTaskTitle] = useState('');

  const resolvedEffort = normalizeEffortTier(project.effort, project.effortHours);
  const urgencyMeta = getEffortUrgencyMeta(resolvedEffort);
  const stats = computeClientProjectStats(project);
  const deadlineInfo = getDeadlineBadgeInfo(
    project.deadline,
    project.stage === 'Delivered'
  );
  const deliverables = project.deliverables ?? [];
  const tasks = project.tasks ?? [];

  if (isEditing) {
    return (
      <article className="bg-surface-container border border-primary/45 rounded-md p-4 sm:p-gutter-lg flex flex-col gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editForm.title?.trim()) return;
            onUpdate(project.id, {
              ...editForm,
              title: editForm.title.trim(),
              client: editForm.client?.trim() || project.client,
              description: editForm.description?.trim() ?? '',
              deadline: editForm.deadline?.trim() ?? '',
              statusLabel: editForm.statusLabel?.trim() || project.statusLabel,
            });
            setIsEditing(false);
          }}
          className="flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-primary uppercase tracking-wider">
              Edit Client Project
            </span>
            <button
              type="button"
              onClick={() => {
                onDelete(project.id);
                setIsEditing(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-mono text-warning hover:underline cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete Project</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={editForm.title ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Client project title..."
              className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <input
              type="text"
              value={editForm.client ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, client: e.target.value }))}
              placeholder="Client name..."
              className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
          </div>

          <textarea
            rows={2}
            value={editForm.description ?? ''}
            onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Project description, scope summary, and client goals..."
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none resize-none"
          />

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">Deadline</span>
              <input
                type="date"
                value={editForm.deadline ?? ''}
                onChange={(e) => setEditForm((f) => ({ ...f, deadline: e.target.value }))}
                aria-label="Edit project deadline"
                className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">Scope Hours</span>
              <input
                type="number"
                min={1}
                value={editForm.effortHours ?? 16}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, effortHours: Math.max(1, Number(e.target.value) || 1) }))
                }
                className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">Effort Tier</span>
              <select
                value={editForm.effort ?? resolvedEffort}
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
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono text-on-surface-variant">Stage</span>
              <select
                value={editForm.stage ?? project.stage}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, stage: e.target.value as PipelineStage }))
                }
                className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="Discovery">Discovery</option>
                <option value="In Progress">In Progress</option>
                <option value="Review">Review</option>
                <option value="Delivered">Delivered</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
            <input
              type="text"
              value={editForm.statusLabel ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, statusLabel: e.target.value }))}
              placeholder="Status note (e.g. Awaiting sign-off)"
              className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <label className="flex items-center gap-2 text-body-sm text-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editForm.signedOff)}
                onChange={(e) => setEditForm((f) => ({ ...f, signedOff: e.target.checked }))}
                className="w-4 h-4 accent-success cursor-pointer"
              />
              <span>Client Signed Off</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              Save Changes
            </button>
          </div>
        </form>
      </article>
    );
  }

  return (
    <article
      className={`bg-surface-container rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4 border ${
        isFocused ? 'border-primary/50 focus-card-glow' : 'border-outline-variant'
      }`}
    >
      {/* Header: Effort / Urgency / Stage / Deadline + Title + Actions */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-sm border font-label text-[11px] whitespace-nowrap ${STAGE_STYLE[project.stage]}`}
            >
              {project.stage}
            </span>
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
            {deadlineInfo && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm font-mono text-[11px] whitespace-nowrap ${
                  deadlineInfo.tone === 'warning'
                    ? 'bg-warning-container text-on-warning-container border border-warning/40'
                    : deadlineInfo.tone === 'success'
                    ? 'bg-success-container text-on-success-container border border-success/40'
                    : 'bg-primary-container text-on-primary-container border border-primary/30'
                }`}
              >
                <CalendarClock className="w-3 h-3 shrink-0" />
                <span>{deadlineInfo.label}</span>
              </span>
            )}
          </div>

          <div className="min-w-0">
            <h3 className="font-headline text-headline-md text-on-surface truncate">
              {project.title}
            </h3>
            <p className="text-body-sm text-on-surface-variant">
              {project.client} · {project.effortHours}h scope · {project.signedOff ? 'Signed off' : project.statusLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {project.stage !== 'Delivered' && (
            <>
              <button
                type="button"
                onClick={() => onPromoteToFocus(project)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                  isFocused
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary/50 hover:text-primary'
                }`}
              >
                <Focus className="w-3.5 h-3.5 shrink-0" />
                <span>{isFocused ? 'In Focus ✓' : 'Promote to Focus'}</span>
              </button>
              <button
                type="button"
                onClick={() => onAdvanceStage(project.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-surface-container-low border border-outline-variant text-primary hover:border-primary/50 font-mono text-[11px] cursor-pointer whitespace-nowrap"
              >
                <span>Advance</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setIsEditing(true);
              setEditForm({
                title: project.title,
                client: project.client,
                description: project.description ?? '',
                deadline: project.deadline ?? '',
                effortHours: project.effortHours,
                effort: resolvedEffort,
                stage: project.stage,
                statusLabel: project.statusLabel,
                signedOff: project.signedOff,
              });
            }}
            aria-label={`Edit ${project.title}`}
            className="p-1.5 rounded text-on-surface-variant hover:text-primary hover:bg-surface-container-high transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Project Description */}
      <div className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-1">
        <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-primary uppercase tracking-wider">
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>Project Description</span>
        </span>
        <p className="text-body-sm text-on-surface">
          {project.description?.trim()
            ? project.description
            : 'No project brief added yet — click the pencil icon to add goals, scope notes, and client requirements.'}
        </p>
      </div>

      {/* Progress Tracker */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
            Project Progress Tracker
          </span>
          <span className="font-mono text-mono-sm text-primary tabular-nums">
            {stats.pct}% · {stats.deliverablesDone}/{stats.deliverablesTotal} deliverables ·{' '}
            {stats.tasksDone}/{stats.tasksTotal} tasks
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              stats.pct === 100 ? 'bg-success' : 'bg-primary'
            }`}
            style={{ width: `${stats.pct}%` }}
          />
        </div>
      </div>

      {/* Deliverables Section (with Deliverable Description + Deadline + Toggle) */}
      <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
            <PackageCheck className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Deliverables ({stats.deliverablesDone}/{stats.deliverablesTotal})</span>
          </span>
          <button
            type="button"
            onClick={() => setShowAddDeliverable((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant text-[11px] font-label text-primary hover:border-primary/50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {showAddDeliverable ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            <span>{showAddDeliverable ? 'Cancel' : 'Add Deliverable'}</span>
          </button>
        </div>

        {showAddDeliverable && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!delivTitle.trim()) return;
              onAddDeliverable(project.id, {
                title: delivTitle.trim(),
                description: delivDesc.trim() || undefined,
                dueDate: delivDueDate.trim() || undefined,
                completed: false,
              });
              setDelivTitle('');
              setDelivDesc('');
              setDelivDueDate('');
              setShowAddDeliverable(false);
            }}
            className="bg-surface-container-low border border-primary/40 rounded p-2.5 flex flex-col gap-2"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={delivTitle}
                onChange={(e) => setDelivTitle(e.target.value)}
                placeholder="Deliverable name (e.g. Figma Prototype v1)..."
                className="w-full min-w-0 sm:col-span-2 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
              />
              <input
                type="date"
                value={delivDueDate}
                onChange={(e) => setDelivDueDate(e.target.value)}
                aria-label="Deliverable due date"
                className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={delivDesc}
                onChange={(e) => setDelivDesc(e.target.value)}
                placeholder="Deliverable description / acceptance criteria..."
                className="flex-1 min-w-[160px] bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                Save Deliverable
              </button>
            </div>
          </form>
        )}

        {deliverables.length === 0 ? (
          <span className="text-body-sm text-on-surface-variant py-0.5">
            No deliverables defined yet. Add client milestones or handoff items above.
          </span>
        ) : (
          <div className="flex flex-col gap-1.5">
            {deliverables.map((deliv) => (
              <div
                key={deliv.id}
                className="group bg-surface-container-low border border-outline-variant rounded px-2.5 py-2 flex items-start justify-between gap-2"
              >
                <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={deliv.completed}
                    onChange={() => onToggleDeliverable(project.id, deliv.id)}
                    className="mt-0.5 w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-body-sm font-title ${
                          deliv.completed
                            ? 'line-through text-on-surface-variant'
                            : 'text-on-surface'
                        }`}
                      >
                        {deliv.title}
                      </span>
                      {deliv.dueDate && (
                        <span className="font-mono text-[10px] text-warning tabular-nums">
                          Due {deliv.dueDate}
                        </span>
                      )}
                    </div>
                    {deliv.description && (
                      <p className="text-[12px] text-on-surface-variant leading-snug">
                        {deliv.description}
                      </p>
                    )}
                  </div>
                </label>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`font-mono text-[10px] ${
                      deliv.completed ? 'text-success' : 'text-on-surface-variant'
                    }`}
                  >
                    {deliv.completed ? '+1 ✓' : '+1 pt'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteDeliverable(project.id, deliv.id)}
                    aria-label={`Remove deliverable ${deliv.title}`}
                    className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-warning p-1 cursor-pointer transition-opacity"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tasks Specifically For This Project */}
      <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
            <ClipboardList className="w-3.5 h-3.5 text-success shrink-0" />
            <span>Project Tasks ({stats.tasksDone}/{stats.tasksTotal})</span>
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-variant">
            <CheckCircle2 className="w-3 h-3 text-success" />
            <span>+1 pt / task</span>
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          {tasks.length === 0 ? (
            <span className="text-body-sm text-on-surface-variant py-0.5">
              No execution tasks yet — break this client project into actionable steps below.
            </span>
          ) : (
            tasks.map((task) => (
              <div key={task.id} className="group flex items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0 py-0.5">
                  <input
                    type="checkbox"
                    checked={task.completed}
                    onChange={() => onToggleTask(project.id, task.id)}
                    className="w-4 h-4 rounded-sm accent-success cursor-pointer shrink-0"
                  />
                  <span
                    className={`text-body-sm truncate ${
                      task.completed
                        ? 'line-through text-on-surface-variant'
                        : 'text-on-surface'
                    }`}
                  >
                    {task.title}
                  </span>
                </label>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`font-mono text-[10px] ${
                      task.completed ? 'text-success' : 'text-on-surface-variant'
                    }`}
                  >
                    {task.completed ? '+1 ✓' : '+1 pt'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteTask(project.id, task.id)}
                    aria-label={`Remove task ${task.title}`}
                    className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-warning p-1 cursor-pointer transition-opacity shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newTaskTitle.trim()) return;
            onAddTask(project.id, newTaskTitle);
            setNewTaskTitle('');
          }}
          className="flex items-center gap-2 mt-0.5"
        >
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder={`+ Add task for ${project.title}...`}
            className="flex-1 min-w-0 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary/50 hover:text-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </form>
      </div>

      {/* Supporting Documents, Media & Links */}
      <ResourceAttachments
        domain="client"
        entityId={project.id}
        attachments={project.attachments}
      />
    </article>
  );
};
