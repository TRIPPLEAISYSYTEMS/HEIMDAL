import React, { useState } from 'react';
import {
  Award,
  Check,
  Clock,
  ExternalLink,
  Minus,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  OnlineCourseCategory,
  OnlineCoursePlatform,
  OnlineCourseRecord,
  OnlineCourseStatus,
} from '../../types/neuralTrack';
import { safeHttpsUrl } from '../../lib/workspaceSync';
import { computeCourseProgressPct } from './StudyHubHeroBanner';

export const ONLINE_COURSE_PLATFORMS: OnlineCoursePlatform[] = [
  'Coursera',
  'Udemy',
  'edX',
  'YouTube',
  'freeCodeCamp',
  'MIT OCW',
  'DeepLearning.AI',
  'Frontend Masters',
  'Pluralsight',
  'Book / Docs',
  'Bootcamp',
  'Other',
];

export const ONLINE_COURSE_CATEGORIES: OnlineCourseCategory[] = [
  'Online Course',
  'Certification',
  'Bootcamp',
  'Self-Study / Book',
  'Workshop',
];

interface OnlineCourseCardProps {
  course: OnlineCourseRecord;
  hasLinkedSkill?: boolean;
  onUpdate: (id: string, patch: Partial<OnlineCourseRecord>) => void;
  onDelete: (id: string) => void;
  onIncrementLesson: (id: string, delta: number) => void;
  onLogTime: (id: string, minutes: number) => void;
  onAddModule: (courseId: string, title: string, durationMins?: number) => void;
  onToggleModule: (courseId: string, moduleId: string) => void;
  onDeleteModule: (courseId: string, moduleId: string) => void;
  onQueueStudyBlock: (course: OnlineCourseRecord) => void;
  onSyncSkill?: (course: OnlineCourseRecord) => void;
}

const STATUS_META: Record<
  OnlineCourseStatus,
  { label: string; badgeClass: string; tintClass: string }
> = {
  in_progress: {
    label: 'In Progress',
    badgeClass: 'bg-primary-container text-on-primary-container border-primary/30',
    tintClass: 'glass-tint-cyan',
  },
  completed: {
    label: 'Completed',
    badgeClass: 'bg-success-container text-on-success-container border-success/30',
    tintClass: 'glass-tint-emerald',
  },
  paused: {
    label: 'Paused',
    badgeClass: 'bg-warning-container text-on-warning-container border-warning/30',
    tintClass: 'glass-tint-amber',
  },
  not_started: {
    label: 'Not Started',
    badgeClass: 'bg-surface-container-highest text-on-surface-variant border-outline-variant',
    tintClass: 'glass-tint-slate',
  },
};

export const OnlineCourseCard: React.FC<OnlineCourseCardProps> = ({
  course,
  hasLinkedSkill = false,
  onUpdate,
  onDelete,
  onIncrementLesson,
  onLogTime,
  onAddModule,
  onToggleModule,
  onDeleteModule,
  onQueueStudyBlock,
  onSyncSkill,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [newModuleTitle, setNewModuleTitle] = useState('');
  const [editForm, setEditForm] = useState<Partial<OnlineCourseRecord>>({});

  const progressPct = computeCourseProgressPct(course);
  const doneModules = course.modules.filter((m) => m.completed).length;
  const meta = STATUS_META[course.status] ?? STATUS_META.not_started;
  const validCourseUrl = safeHttpsUrl(course.courseUrl);
  const validCertUrl = safeHttpsUrl(course.certificateUrl);

  const openEditor = () => {
    setEditForm({
      title: course.title,
      platform: course.platform,
      category: course.category,
      instructorOrOrg: course.instructorOrOrg ?? '',
      courseUrl: course.courseUrl ?? '',
      status: course.status,
      completedLessons: course.completedLessons,
      totalLessons: course.totalLessons,
      hoursSpent: course.hoursSpent,
      targetHours: course.targetHours ?? 0,
      targetDate: course.targetDate ?? '',
      certificateEarned: Boolean(course.certificateEarned),
      certificateUrl: course.certificateUrl ?? '',
      skillTag: course.skillTag ?? '',
      notes: course.notes ?? '',
    });
    setIsEditing(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = (editForm.title ?? course.title).trim();
    if (!title) return;
    const totalLessons = Math.max(0, Number(editForm.totalLessons ?? course.totalLessons) || 0);
    const rawCompleted = Math.max(
      0,
      Number(editForm.completedLessons ?? course.completedLessons) || 0
    );
    const completedLessons = totalLessons > 0 ? Math.min(totalLessons, rawCompleted) : rawCompleted;
    const targetHoursVal = Number(editForm.targetHours);

    onUpdate(course.id, {
      title,
      platform: editForm.platform ?? course.platform,
      category: editForm.category ?? course.category,
      instructorOrOrg: editForm.instructorOrOrg?.trim() || undefined,
      courseUrl: editForm.courseUrl?.trim() || undefined,
      status: editForm.status ?? course.status,
      totalLessons,
      completedLessons,
      hoursSpent: Math.max(0, Number(editForm.hoursSpent ?? course.hoursSpent) || 0),
      targetHours: targetHoursVal > 0 ? targetHoursVal : undefined,
      targetDate: editForm.targetDate?.trim() || undefined,
      certificateEarned: Boolean(editForm.certificateEarned),
      certificateUrl: editForm.certificateUrl?.trim() || undefined,
      skillTag: editForm.skillTag?.trim() || undefined,
      notes: editForm.notes?.trim() || undefined,
    });
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <article className={`h-full ${meta.tintClass} rounded-md p-gutter-lg`}>
        <form onSubmit={handleSaveEdit} className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-primary uppercase">
              Edit Course / Track
            </span>
            <button
              type="button"
              onClick={() => onDelete(course.id)}
              className="inline-flex items-center gap-1 text-[11px] font-mono text-warning hover:underline cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Delete
            </button>
          </div>

          <input
            type="text"
            required
            value={editForm.title ?? ''}
            onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Course title"
            className="glass-input w-full rounded px-2.5 py-1.5 text-body-sm text-on-surface"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={editForm.platform ?? course.platform}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, platform: e.target.value as OnlineCoursePlatform }))
              }
              className="glass-input rounded px-2 py-1 text-body-sm text-on-surface"
            >
              {ONLINE_COURSE_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              value={editForm.category ?? course.category}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, category: e.target.value as OnlineCourseCategory }))
              }
              className="glass-input rounded px-2 py-1 text-body-sm text-on-surface"
            >
              {ONLINE_COURSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={editForm.status ?? course.status}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, status: e.target.value as OnlineCourseStatus }))
              }
              className="glass-input rounded px-2 py-1 text-body-sm text-on-surface"
            >
              <option value="not_started">Not Started</option>
              <option value="in_progress">In Progress</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </select>
            <input
              type="text"
              value={editForm.instructorOrOrg ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, instructorOrOrg: e.target.value }))}
              placeholder="Instructor / Org"
              className="glass-input rounded px-2.5 py-1 text-body-sm text-on-surface"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="flex flex-col gap-0.5 text-[11px] font-mono text-on-surface-variant">
              Done Lessons
              <input
                type="number"
                min={0}
                value={editForm.completedLessons ?? 0}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, completedLessons: Number(e.target.value) }))
                }
                className="glass-input rounded px-2 py-1 text-body-sm text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] font-mono text-on-surface-variant">
              Total Lessons
              <input
                type="number"
                min={0}
                value={editForm.totalLessons ?? 0}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, totalLessons: Number(e.target.value) }))
                }
                className="glass-input rounded px-2 py-1 text-body-sm text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] font-mono text-on-surface-variant">
              Hours Spent
              <input
                type="number"
                min={0}
                step={0.25}
                value={editForm.hoursSpent ?? 0}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, hoursSpent: Number(e.target.value) }))
                }
                className="glass-input rounded px-2 py-1 text-body-sm text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] font-mono text-on-surface-variant">
              Target Hours
              <input
                type="number"
                min={0}
                step={0.5}
                value={editForm.targetHours ?? 0}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, targetHours: Number(e.target.value) }))
                }
                className="glass-input rounded px-2 py-1 text-body-sm text-on-surface"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="url"
              value={editForm.courseUrl ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, courseUrl: e.target.value }))}
              placeholder="Course URL (https://...)"
              className="glass-input rounded px-2.5 py-1 text-body-sm text-on-surface"
            />
            <input
              type="date"
              value={editForm.targetDate ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, targetDate: e.target.value }))}
              aria-label="Target completion date"
              className="glass-input rounded px-2.5 py-1 font-mono text-body-sm text-on-surface"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
            <input
              type="text"
              value={editForm.skillTag ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, skillTag: e.target.value }))}
              placeholder="Skill tag (e.g. Cloud Architecture)"
              className="glass-input rounded px-2.5 py-1 text-body-sm text-on-surface"
            />
            <label className="inline-flex items-center gap-2 text-body-sm text-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editForm.certificateEarned)}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, certificateEarned: e.target.checked }))
                }
                className="w-3.5 h-3.5 accent-success cursor-pointer"
              />
              <span>Certificate earned</span>
            </label>
          </div>

          {editForm.certificateEarned && (
            <input
              type="url"
              value={editForm.certificateUrl ?? ''}
              onChange={(e) => setEditForm((f) => ({ ...f, certificateUrl: e.target.value }))}
              placeholder="Certificate URL (https://...)"
              className="glass-input rounded px-2.5 py-1 text-body-sm text-on-surface"
            />
          )}

          <textarea
            rows={2}
            value={editForm.notes ?? ''}
            onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder="Course notes or takeaways..."
            className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
          />

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="glass-btn-primary flex-1 py-1.5 rounded font-label text-label-sm cursor-pointer"
            >
              Save Changes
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
      </article>
    );
  }

  return (
    <article
      className={`h-full ${meta.tintClass} rounded-md p-gutter-lg flex flex-col justify-between gap-3.5`}
    >
      <div className="flex flex-col gap-3">
        {/* Header pills */}
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="px-2 py-0.5 rounded-sm bg-surface-container-highest font-mono text-[11px] text-primary">
              {course.platform}
            </span>
            <span className="px-2 py-0.5 rounded-sm bg-surface-container border border-outline-variant font-label text-[11px] text-on-surface-variant">
              {course.category}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`px-2 py-0.5 rounded-sm border font-mono text-[11px] whitespace-nowrap ${meta.badgeClass}`}
            >
              {meta.label} · {progressPct}%
            </span>
            <button
              type="button"
              onClick={openEditor}
              aria-label={`Edit ${course.title}`}
              className="p-1 rounded text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Title & Subtitle */}
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-title text-title-sm text-on-surface leading-snug">
              {course.title}
            </h3>
            {validCourseUrl && (
              <a
                href={validCourseUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${course.title} externally`}
                title="Open course link"
                className="p-1 rounded text-primary hover:bg-primary/15 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
          {(course.instructorOrOrg || course.skillTag || course.targetDate) && (
            <p className="text-[12px] text-on-surface-variant truncate">
              {[
                course.instructorOrOrg,
                course.skillTag ? `Skill: ${course.skillTag}` : null,
                course.targetDate ? `Target: ${course.targetDate}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>

        {/* Progress Bar & Numeric Readout */}
        <div className="flex flex-col gap-1.5">
          <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                course.status === 'completed' ? 'bg-success' : 'bg-primary'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono text-on-surface-variant tabular-nums">
            <span>
              {course.totalLessons > 0
                ? `${course.completedLessons}/${course.totalLessons} lessons`
                : course.modules.length > 0
                ? `${doneModules}/${course.modules.length} modules`
                : 'Self-paced'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {course.hoursSpent}h{course.targetHours ? ` / ${course.targetHours}h` : ' spent'}
            </span>
          </div>
        </div>

        {/* Interactive Progress & Time Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded glass-panel overflow-hidden">
            <button
              type="button"
              onClick={() => onIncrementLesson(course.id, -1)}
              aria-label={`Decrease completed lessons for ${course.title}`}
              className="px-2 py-1 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-highest cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="px-2 py-1 font-mono text-[11px] text-on-surface">Lesson</span>
            <button
              type="button"
              onClick={() => onIncrementLesson(course.id, 1)}
              aria-label={`Complete next lesson for ${course.title}`}
              className="px-2 py-1 text-primary hover:bg-primary/15 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onLogTime(course.id, 30)}
            className="glass-btn px-2 py-1 rounded font-mono text-[11px] cursor-pointer"
            title="Log 30 minutes of study"
          >
            +30m
          </button>
          <button
            type="button"
            onClick={() => onLogTime(course.id, 60)}
            className="glass-btn px-2 py-1 rounded font-mono text-[11px] cursor-pointer"
            title="Log 1 hour of study"
          >
            +1h
          </button>

          <button
            type="button"
            onClick={() => onQueueStudyBlock(course)}
            className="glass-btn-cyan px-2 py-1 rounded font-label text-[11px] inline-flex items-center gap-1 cursor-pointer ml-auto"
            title="Queue a 25m study block for this course"
          >
            <Play className="w-3 h-3" />
            <span>Study 25m</span>
          </button>
        </div>

        {/* Certificate & Skill Badge Row */}
        {(course.certificateEarned || course.status === 'completed') && (
          <div className="glass-tint-slate rounded p-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdate(course.id, { certificateEarned: !course.certificateEarned })
              }
              className={`inline-flex items-center gap-1.5 text-[12px] font-label cursor-pointer ${
                course.certificateEarned ? 'text-success' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>
                {course.certificateEarned ? 'Certificate Earned ✓' : 'Mark Certificate Earned'}
              </span>
            </button>

            <div className="flex items-center gap-2">
              {validCertUrl && (
                <a
                  href={validCertUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-mono text-primary hover:underline inline-flex items-center gap-1"
                >
                  Credential
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {onSyncSkill && !hasLinkedSkill && (
                <button
                  type="button"
                  onClick={() => onSyncSkill(course)}
                  className="glass-btn-emerald px-2 py-0.5 rounded font-label text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  Save Skill
                </button>
              )}
              {hasLinkedSkill && (
                <span className="text-[11px] font-mono text-success">Skill Saved ✓</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modules / Syllabus Checklist */}
      <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
        {course.modules.length > 0 && (
          <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto pr-0.5">
            {course.modules.map((mod) => (
              <div key={mod.id} className="group flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={mod.completed}
                    onChange={() => onToggleModule(course.id, mod.id)}
                    className="w-3.5 h-3.5 rounded-sm bg-surface-container-low border-outline text-primary accent-primary cursor-pointer shrink-0"
                  />
                  <span
                    className={`text-body-sm truncate ${
                      mod.completed ? 'text-on-surface-variant line-through' : 'text-on-surface'
                    }`}
                  >
                    {mod.title}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => onDeleteModule(course.id, mod.id)}
                  aria-label={`Remove module ${mod.title}`}
                  className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-warning p-0.5 cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newModuleTitle.trim()) return;
            onAddModule(course.id, newModuleTitle);
            setNewModuleTitle('');
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={newModuleTitle}
            onChange={(e) => setNewModuleTitle(e.target.value)}
            placeholder="+ Add module / chapter..."
            className="glass-input flex-1 min-w-0 rounded px-2 py-1 text-[12px] text-on-surface placeholder:text-on-surface-variant"
          />
          {newModuleTitle.trim() && (
            <button
              type="submit"
              aria-label="Add course module"
              className="glass-btn-cyan px-2 py-1 rounded font-label text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3 h-3" />
              Add
            </button>
          )}
        </form>
      </div>
    </article>
  );
};
