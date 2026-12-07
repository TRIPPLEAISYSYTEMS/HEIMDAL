import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  Dumbbell,
  GraduationCap,
  Rocket,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useHeimdalV2 } from '../../context/HeimdalV2Context';
import { computeSemesterPct } from '../../lib/dashboardMetrics';
import { computeVentureDaysActive, computeVentureTaskStats } from '../../lib/ventures';
import { computeCourseProgressPct } from '../academic/StudyHubHeroBanner';

export const DomainSnapshotGrid: React.FC = () => {
  const {
    state,
    setActiveRoute,
    toggleAssignment,
    toggleAcademicDeliverable,
    lockedProjectProgress,
    pendingScopeCount,
    longestVentureDaysActive,
  } = useWorkspace();
  const { data } = useHeimdalV2();

  const semesterPct = computeSemesterPct(
    state.settings.degreeCreditsDone,
    state.settings.degreeCreditsTotal
  );
  const leadUnit = state.academicUnits[0];
  const leadCourse =
    data.onlineCourses.find((c) => c.status === 'in_progress') ?? data.onlineCourses[0];
  const avgOnlineCoursePct =
    data.onlineCourses.length > 0
      ? Math.round(
          data.onlineCourses.reduce((sum, c) => sum + computeCourseProgressPct(c), 0) /
            data.onlineCourses.length
        )
      : 0;
  const pendingDeliverables = state.academicDeliverables.filter((d) => !d.completed).slice(0, 2);
  const schoolAssignments = state.academicUnits
    .flatMap((u) => u.assignments.map((a) => ({ unitId: u.id, ...a })))
    .slice(0, 2);

  const discoveryCount = state.clientProjects.filter((p) => p.stage === 'Discovery').length;
  const activeCount = state.clientProjects.filter((p) => p.stage === 'In Progress').length;
  const reviewCount = state.clientProjects.filter((p) => p.stage === 'Review').length;
  const deliveredCount = state.clientProjects.filter((p) => p.stage === 'Delivered').length;
  const nextActiveClient = state.clientProjects.find((p) => p.stage !== 'Delivered');

  const leadVenture = state.ventures[0];
  const leadVentureStats = leadVenture ? computeVentureTaskStats(leadVenture) : null;
  const leadVentureDays = leadVenture ? computeVentureDaysActive(leadVenture.startedAt) : 0;

  const previewLifts = state.lifts.slice(0, 2);
  const todayTraining = state.trainingDays.find((d) => d.isToday) ?? state.trainingDays[0];
  const weeklyVolumeKg = state.trainingDays.reduce((sum, d) => sum + (d.volumeKg ?? 0), 0);
  const maxDayLoad = Math.max(
    1,
    ...state.trainingDays.map((d) =>
      d.volumeKg && d.volumeKg > 0 ? d.volumeKg : (d.distanceKm ?? 0) * 350
    )
  );

  return (
    <section
      aria-label="Domain Snapshots"
      className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-gutter-md items-stretch"
    >
      {/* Card 1: Study Hub */}
      <article className="h-full glass-tint-cyan rounded-2xl p-gutter-lg flex flex-col justify-between gap-4">
        <div className="flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveRoute('learning')}
              className="flex items-center gap-2 hover:text-primary transition-colors cursor-pointer group"
            >
              <GraduationCap className="w-[18px] h-[18px] text-primary" />
              <h2 className="font-title text-title-sm text-on-surface group-hover:text-primary">
                Study Hub
              </h2>
              <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
            <span className="px-2 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-mono text-mono-sm tabular-nums">
              {data.onlineCourses.length} online · {state.academicUnits.length} school
            </span>
          </header>

          {leadCourse ? (
            <div className="bg-surface-container-low border border-outline-variant rounded p-2.5 flex items-center justify-between gap-2">
              <span className="text-body-sm text-on-surface-variant truncate">
                {leadCourse.title}
              </span>
              <span className="font-mono text-mono-sm text-primary tabular-nums shrink-0">
                {computeCourseProgressPct(leadCourse)}%
              </span>
            </div>
          ) : leadUnit ? (
            <div className="bg-surface-container-low border border-outline-variant rounded p-2.5 flex items-center justify-between gap-2">
              <span className="text-body-sm text-on-surface-variant truncate">
                {leadUnit.nextMilestone}
              </span>
              <span className="font-mono text-mono-sm text-warning tabular-nums shrink-0">
                {leadUnit.dueLabel}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setActiveRoute('learning')}
              className="bg-surface-container-low border border-dashed border-outline-variant rounded p-2.5 flex items-center justify-between text-left hover:border-primary/40 transition-colors cursor-pointer"
            >
              <span className="text-body-sm text-on-surface-variant">
                Add online courses or school units
              </span>
              <span className="font-mono text-mono-sm text-primary">Add →</span>
            </button>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-on-surface-variant">
                {data.onlineCourses.length > 0 ? 'Online Courses Avg' : 'Degree Progress'}
              </span>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                {data.onlineCourses.length > 0 ? avgOnlineCoursePct : semesterPct}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-primary rounded-full"
                style={{
                  width: `${data.onlineCourses.length > 0 ? avgOnlineCoursePct : semesterPct}%`,
                }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
          <span className="font-label text-label-sm text-on-surface-variant">
            {data.onlineCourses.length > 0 && pendingDeliverables.length === 0
              ? 'Active Course Tracks'
              : 'CATs, Reports & Assignments'}
          </span>
          {pendingDeliverables.length === 0 && schoolAssignments.length === 0 ? (
            leadCourse ? (
              <span className="text-body-sm text-on-surface-variant truncate">
                {leadCourse.platform} · {leadCourse.completedLessons}/{leadCourse.totalLessons} lessons · {leadCourse.hoursSpent}h
              </span>
            ) : (
              <span className="text-body-sm text-on-surface-variant">No deliverables tracked yet</span>
            )
          ) : (
            <>
              {pendingDeliverables.map((item) => (
                <label key={item.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => toggleAcademicDeliverable(item.id)}
                    className="w-3.5 h-3.5 rounded-sm bg-surface-container-low border-outline text-success accent-success cursor-pointer"
                  />
                  <span
                    className={`text-body-sm truncate ${
                      item.completed ? 'text-on-surface-variant line-through' : 'text-on-surface'
                    }`}
                  >
                    {item.type.toUpperCase()}: {item.title}
                  </span>
                </label>
              ))}
              {pendingDeliverables.length < 2 &&
                schoolAssignments
                  .slice(0, 2 - pendingDeliverables.length)
                  .map((item) => (
                    <label key={item.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => toggleAssignment(item.unitId, item.id)}
                        className="w-3.5 h-3.5 rounded-sm bg-surface-container-low border-outline text-success accent-success cursor-pointer"
                      />
                      <span
                        className={`text-body-sm truncate ${
                          item.completed
                            ? 'text-on-surface-variant line-through'
                            : 'text-on-surface'
                        }`}
                      >
                        {item.title}
                      </span>
                    </label>
                  ))}
            </>
          )}
        </div>
      </article>

      {/* Card 2: Ventures */}
      <article className="h-full glass-tint-emerald rounded-2xl p-gutter-lg flex flex-col justify-between gap-4">
        <div className="flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveRoute('ventures')}
              className="flex items-center gap-2 hover:text-success transition-colors cursor-pointer group"
            >
              <Rocket className="w-[18px] h-[18px] text-success" />
              <h2 className="font-title text-title-sm text-on-surface group-hover:text-success">
                Ventures
              </h2>
              <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
            <span className="font-mono text-mono-sm text-success tabular-nums">
              {state.ventures.length} {state.ventures.length === 1 ? 'Venture' : 'Ventures'}
            </span>
          </header>

          {leadVenture ? (
            <div className="bg-surface-container-low border border-outline-variant rounded p-2.5 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-title text-title-sm text-on-surface truncate">
                  {leadVenture.name}
                </span>
                <span className="font-mono text-mono-sm text-success tabular-nums shrink-0">
                  {leadVentureDays}d active
                </span>
              </div>
              <span className="text-body-sm text-on-surface-variant line-clamp-2">
                {leadVenture.shortDescription || leadVenture.vision || leadVenture.estimatedTimeline || 'Active undertaking'}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setActiveRoute('ventures')}
              className="bg-surface-container-low border border-dashed border-outline-variant rounded p-2.5 flex items-center justify-between text-left hover:border-success/40 transition-colors cursor-pointer"
            >
              <span className="text-body-sm text-on-surface-variant">No ventures yet</span>
              <span className="font-mono text-mono-sm text-success">Add →</span>
            </button>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-body-sm text-on-surface-variant truncate">
                {leadVentureStats
                  ? `${leadVentureStats.done}/${leadVentureStats.total} checklist tasks`
                  : 'Checklist Progress'}
              </span>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums shrink-0">
                {leadVentureStats ? `${leadVentureStats.pct}%` : '0%'}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-success rounded-full transition-all duration-300"
                style={{ width: `${leadVentureStats ? leadVentureStats.pct : 0}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-outline-variant">
          <span className="text-body-sm text-on-surface-variant">Days Venture Active</span>
          <span className="font-mono text-mono-md text-on-surface tabular-nums">
            {longestVentureDaysActive}d
          </span>
        </div>
      </article>

      {/* Card 3: Client Work */}
      <article className="h-full glass-tint-violet rounded-2xl p-gutter-lg flex flex-col justify-between gap-4">
        <div className="flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveRoute('clients')}
              className="flex items-center gap-2 hover:text-primary transition-colors cursor-pointer group"
            >
              <Briefcase className="w-[18px] h-[18px] text-primary" />
              <h2 className="font-title text-title-sm text-on-surface group-hover:text-primary">
                Client Work
              </h2>
              <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
            {pendingScopeCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveRoute('clients')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-warning-container text-on-warning-container border border-warning/30 font-label text-label-sm whitespace-nowrap cursor-pointer"
              >
                <AlertTriangle className="w-3 h-3" />
                <span>Scope Creep</span>
              </button>
            )}
          </header>

          <div className="grid grid-cols-4 gap-1 text-center">
            <div className="bg-surface-container-low border border-outline-variant rounded-sm py-1.5 px-1">
              <span className="block font-mono text-mono-md text-on-surface tabular-nums">
                {discoveryCount}
              </span>
              <span className="block text-[10px] text-on-surface-variant">Discovery</span>
            </div>
            <div className="bg-primary-container/50 border border-primary/40 rounded-sm py-1.5 px-1">
              <span className="block font-mono text-mono-md text-primary tabular-nums">
                {activeCount}
              </span>
              <span className="block text-[10px] text-on-primary-container">Active</span>
            </div>
            <div className="bg-surface-container-low border border-outline-variant rounded-sm py-1.5 px-1">
              <span className="block font-mono text-mono-md text-on-surface tabular-nums">
                {reviewCount}
              </span>
              <span className="block text-[10px] text-on-surface-variant">Review</span>
            </div>
            <div className="bg-surface-container-low border border-outline-variant rounded-sm py-1.5 px-1">
              <span className="block font-mono text-mono-md text-success tabular-nums">
                {deliveredCount}
              </span>
              <span className="block text-[10px] text-on-surface-variant">Delivered</span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-on-surface-variant truncate">
                {state.settings.lockedProjectTitle}
              </span>
              <span className="font-mono text-mono-sm text-primary tabular-nums">
                {lockedProjectProgress}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-300"
                style={{ width: `${lockedProjectProgress}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-outline-variant">
          <span className={`text-body-sm ${pendingScopeCount > 0 ? 'text-warning' : 'text-success'}`}>
            {pendingScopeCount > 0
              ? `+${pendingScopeCount} scope request${pendingScopeCount === 1 ? '' : 's'}`
              : 'Scope aligned'}
          </span>
          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums truncate max-w-[130px]">
            {nextActiveClient ? nextActiveClient.statusLabel : 'No active sprints'}
          </span>
        </div>
      </article>

      {/* Card 4: Personal Wellness */}
      <article className="h-full glass-tint-amber rounded-2xl p-gutter-lg flex flex-col justify-between gap-4">
        <div className="flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveRoute('wellness')}
              className="flex items-center gap-2 hover:text-success transition-colors cursor-pointer group"
            >
              <Dumbbell className="w-[18px] h-[18px] text-success" />
              <h2 className="font-title text-title-sm text-on-surface group-hover:text-success">
                Personal Wellness
              </h2>
              <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
            <span className="px-2 py-0.5 rounded-sm bg-success-container text-on-success-container font-label text-label-sm whitespace-nowrap truncate max-w-[110px]">
              {todayTraining?.title ?? 'Split'}
            </span>
          </header>

          <div className="bg-surface-container-low border border-outline-variant rounded p-2.5 flex flex-col gap-1.5">
            {previewLifts.length === 0 ? (
              <button
                type="button"
                onClick={() => setActiveRoute('wellness')}
                className="text-left text-body-sm text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
              >
                No lifts tracked yet — log lifts in Wellness →
              </button>
            ) : (
              previewLifts.map((lift) => (
                <div key={lift.id} className="flex items-center justify-between text-body-sm gap-2">
                  <span className="text-on-surface truncate">{lift.name}</span>
                  <span
                    className={`font-mono text-mono-sm tabular-nums shrink-0 ${
                      lift.deltaKg > 0 ? 'text-success' : 'text-on-surface-variant'
                    }`}
                  >
                    {lift.weightKg} kg · {lift.sets}×{lift.reps}
                    {lift.deltaKg > 0 ? ` (+${lift.deltaKg} kg)` : ''}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant">
          <div className="flex items-center justify-between">
            <span className="text-body-sm text-on-surface-variant">Weekly Volume</span>
            <span className="font-mono text-mono-sm text-on-surface tabular-nums">
              {weeklyVolumeKg.toLocaleString()} kg
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1.5 items-end h-9 pt-1">
            {state.trainingDays.map((day) => {
              const load =
                day.volumeKg && day.volumeKg > 0 ? day.volumeKg : (day.distanceKm ?? 0) * 350;
              const heightPx =
                day.completed || load > 0
                  ? Math.max(8, Math.round((load / maxDayLoad) * 32))
                  : 6;
              return (
                <div
                  key={day.id}
                  className={`rounded-sm transition-all ${
                    day.completed
                      ? 'bg-success/80'
                      : day.isToday
                      ? 'bg-primary'
                      : 'bg-surface-container-highest'
                  }`}
                  style={{ height: `${heightPx}px` }}
                  title={`${day.day}: ${day.title}`}
                />
              );
            })}
          </div>
        </div>
      </article>
    </section>
  );
};
