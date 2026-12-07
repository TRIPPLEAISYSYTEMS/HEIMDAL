import React from 'react';
import { Award, BookOpenCheck, Clock, GraduationCap, Layers, Pencil, Plus } from 'lucide-react';
import { OnlineCourseRecord, WorkspaceSettings } from '../../types/neuralTrack';

interface StudyHubHeroBannerProps {
  onlineCourses: OnlineCourseRecord[];
  academicUnitsCount: number;
  settings: WorkspaceSettings;
  finishLinePct: number;
  completedStudyMinutes: number;
  academicsStreakDays: number;
  onAddOnlineCourse: () => void;
  onAddSchoolUnit: () => void;
  onEditTargets: () => void;
}

export function computeCourseProgressPct(course: OnlineCourseRecord): number {
  if (course.totalLessons > 0) {
    return Math.min(100, Math.round((course.completedLessons / course.totalLessons) * 100));
  }
  if (course.modules.length > 0) {
    const done = course.modules.filter((m) => m.completed).length;
    return Math.min(100, Math.round((done / course.modules.length) * 100));
  }
  return course.status === 'completed' ? 100 : 0;
}

export const StudyHubHeroBanner: React.FC<StudyHubHeroBannerProps> = ({
  onlineCourses,
  academicUnitsCount,
  settings,
  finishLinePct,
  completedStudyMinutes,
  academicsStreakDays,
  onAddOnlineCourse,
  onAddSchoolUnit,
  onEditTargets,
}) => {
  const activeCourses = onlineCourses.filter((c) => c.status === 'in_progress').length;
  const completedCourses = onlineCourses.filter((c) => c.status === 'completed').length;
  const certsEarned = onlineCourses.filter((c) => c.certificateEarned).length;
  const totalHoursSpent =
    Math.round(onlineCourses.reduce((sum, c) => sum + (c.hoursSpent || 0), 0) * 10) / 10;

  const avgOnlinePct =
    onlineCourses.length > 0
      ? Math.round(
          onlineCourses.reduce((sum, c) => sum + computeCourseProgressPct(c), 0) /
            onlineCourses.length
        )
      : 0;

  const studyFloorPct = Math.min(
    100,
    Math.round((completedStudyMinutes / Math.max(1, settings.dailyStudyFloorMins)) * 100)
  );

  return (
    <section aria-label="Study Hub Overview">
      <article className="glass-tint-cyan rounded-md p-4 sm:p-gutter-lg focus-card-glow flex flex-col gap-4">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container border border-primary/30 font-label text-label-sm whitespace-nowrap">
                <Layers className="w-3.5 h-3.5" />
                MULTI-TRACK STUDY HUB
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-success-container text-on-success-container border border-success/30 font-label text-label-sm whitespace-nowrap">
                {academicsStreakDays}d Study Streak · {settings.dailyStudyFloorMins}m/day floor
              </span>
              {certsEarned > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container border border-warning/30 font-label text-label-sm whitespace-nowrap">
                  <Award className="w-3.5 h-3.5" />
                  {certsEarned} Cert{certsEarned === 1 ? '' : 's'} Earned
                </span>
              )}
            </div>
            <h2 className="font-display text-display-sm text-on-surface">
              Courses, Certifications &amp; School Mastery
            </h2>
            <p className="text-body-md text-on-surface-variant">
              Track self-paced online courses, certifications, bootcamps, and university degree units in one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onAddOnlineCourse}
              className="glass-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Online Course</span>
            </button>
            <button
              type="button"
              onClick={onAddSchoolUnit}
              className="glass-btn-cyan inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add School Unit</span>
            </button>
            <button
              type="button"
              onClick={onEditTargets}
              aria-label="Edit study and degree targets"
              title="Edit degree credits and daily study floor in Workspace Settings"
              className="glass-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Targets</span>
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Online Courses Progress */}
          <div className="glass-panel rounded-md p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-primary">
                <BookOpenCheck className="w-3.5 h-3.5" />
                Online Courses &amp; Certs
              </span>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                {avgOnlinePct}% avg
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-300"
                style={{ width: `${avgOnlinePct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[12px] font-mono text-on-surface-variant tabular-nums">
              <span>
                {activeCourses} active · {completedCourses}/{onlineCourses.length} done
              </span>
              <span>{totalHoursSpent}h logged</span>
            </div>
          </div>

          {/* School / Degree Progress */}
          <div className="glass-panel rounded-md p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-success">
                <GraduationCap className="w-3.5 h-3.5" />
                School &amp; Degree
              </span>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                {finishLinePct}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-success rounded-full transition-all duration-300"
                style={{ width: `${finishLinePct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[12px] font-mono text-on-surface-variant tabular-nums">
              <span>
                {academicUnitsCount} unit{academicUnitsCount === 1 ? '' : 's'}
              </span>
              <span>
                {settings.degreeCreditsDone}/{settings.degreeCreditsTotal} credits
              </span>
            </div>
          </div>

          {/* Daily Study Floor */}
          <div className="glass-panel rounded-md p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-warning">
                <Clock className="w-3.5 h-3.5" />
                Today&apos;s Study Floor
              </span>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                {completedStudyMinutes}m / {settings.dailyStudyFloorMins}m
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-warning rounded-full transition-all duration-300"
                style={{ width: `${studyFloorPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[12px] font-mono text-on-surface-variant tabular-nums">
              <span>{studyFloorPct}% of daily floor</span>
              <span>{settings.daysRemaining > 0 ? `${settings.daysRemaining}d sprint` : 'Flexible pace'}</span>
            </div>
          </div>
        </div>
      </article>
    </section>
  );
};
