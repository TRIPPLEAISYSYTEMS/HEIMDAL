import React, { useMemo, useState } from 'react';
import { BookOpenCheck, Plus, Search } from 'lucide-react';
import {
  OnlineCourseCategory,
  OnlineCoursePlatform,
  OnlineCourseRecord,
  OnlineCourseStatus,
  SkillRecord,
} from '../../types/neuralTrack';
import { createId } from '../../lib/id';
import {
  ONLINE_COURSE_CATEGORIES,
  ONLINE_COURSE_PLATFORMS,
  OnlineCourseCard,
} from './OnlineCourseCard';

interface OnlineCoursesSectionProps {
  courses: OnlineCourseRecord[];
  skills: SkillRecord[];
  showAddForm: boolean;
  onToggleAddForm: (open: boolean) => void;
  onAddCourse: (
    course: Omit<OnlineCourseRecord, 'id' | 'createdAt' | 'updatedAt'>
  ) => OnlineCourseRecord;
  onUpdateCourse: (id: string, patch: Partial<OnlineCourseRecord>) => void;
  onDeleteCourse: (id: string) => void;
  onIncrementLesson: (id: string, delta: number) => void;
  onLogTime: (id: string, minutes: number) => void;
  onAddModule: (courseId: string, title: string, durationMins?: number) => void;
  onToggleModule: (courseId: string, moduleId: string) => void;
  onDeleteModule: (courseId: string, moduleId: string) => void;
  onQueueStudyBlock: (course: OnlineCourseRecord) => void;
  onSyncSkill: (course: OnlineCourseRecord) => void;
}

export const OnlineCoursesSection: React.FC<OnlineCoursesSectionProps> = ({
  courses,
  skills,
  showAddForm,
  onToggleAddForm,
  onAddCourse,
  onUpdateCourse,
  onDeleteCourse,
  onIncrementLesson,
  onLogTime,
  onAddModule,
  onToggleModule,
  onDeleteModule,
  onQueueStudyBlock,
  onSyncSkill,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | OnlineCourseStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | OnlineCourseCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form state
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<OnlineCoursePlatform>('Coursera');
  const [category, setCategory] = useState<OnlineCourseCategory>('Online Course');
  const [instructorOrOrg, setInstructorOrOrg] = useState('');
  const [courseUrl, setCourseUrl] = useState('');
  const [totalLessons, setTotalLessons] = useState('12');
  const [completedLessons, setCompletedLessons] = useState('0');
  const [targetHours, setTargetHours] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [skillTag, setSkillTag] = useState('');
  const [starterModules, setStarterModules] = useState('');

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (q) {
        const hay = `${c.title} ${c.platform} ${c.category} ${c.instructorOrOrg ?? ''} ${
          c.skillTag ?? ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [courses, statusFilter, categoryFilter, searchQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const parsedModules = starterModules
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 30)
      .map((modTitle) => ({
        id: createId('cmod'),
        title: modTitle,
        completed: false,
      }));

    const numericTotal = Math.max(0, Number(totalLessons) || parsedModules.length || 0);
    const numericDone = Math.max(0, Number(completedLessons) || 0);
    const parsedTargetHours = Number(targetHours);

    onAddCourse({
      title: title.trim(),
      platform,
      category,
      instructorOrOrg: instructorOrOrg.trim() || undefined,
      courseUrl: courseUrl.trim() || undefined,
      status:
        numericTotal > 0 && numericDone >= numericTotal
          ? 'completed'
          : numericDone > 0
          ? 'in_progress'
          : 'not_started',
      completedLessons: numericDone,
      totalLessons: numericTotal,
      hoursSpent: 0,
      targetHours: parsedTargetHours > 0 ? parsedTargetHours : undefined,
      targetDate: targetDate.trim() || undefined,
      skillTag: skillTag.trim() || undefined,
      modules: parsedModules,
    });

    setTitle('');
    setInstructorOrOrg('');
    setCourseUrl('');
    setTotalLessons('12');
    setCompletedLessons('0');
    setTargetHours('');
    setTargetDate('');
    setSkillTag('');
    setStarterModules('');
    onToggleAddForm(false);
  };

  return (
    <section aria-label="Online Courses and Certifications" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface flex items-center gap-2">
            <BookOpenCheck className="w-5 h-5 text-primary" />
            <span>Online Courses, Certifications &amp; Self-Study ({courses.length})</span>
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Track Coursera, Udemy, YouTube, bootcamps, certifications, and technical books with lesson &amp; hour progress
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleAddForm(!showAddForm)}
          className="glass-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showAddForm ? 'Close Form' : 'Add Online Course'}</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleSubmit}
          className="glass-panel rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
        >
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Course or cert title (e.g. Designing Data-Intensive Applications, AWS SAA)"
            className="glass-input w-full min-w-0 lg:col-span-5 rounded px-3 py-1.5 text-body-sm text-on-surface"
          />
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as OnlineCoursePlatform)}
            aria-label="Course platform"
            className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 text-body-sm text-on-surface"
          >
            {ONLINE_COURSE_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as OnlineCourseCategory)}
            aria-label="Course category"
            className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 text-body-sm text-on-surface"
          >
            {ONLINE_COURSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={instructorOrOrg}
            onChange={(e) => setInstructorOrOrg(e.target.value)}
            placeholder="Instructor / Org"
            className="glass-input w-full min-w-0 lg:col-span-3 rounded px-3 py-1.5 text-body-sm text-on-surface"
          />

          <input
            type="number"
            min={0}
            value={completedLessons}
            onChange={(e) => setCompletedLessons(e.target.value)}
            placeholder="Done lessons"
            aria-label="Completed lessons"
            className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
          />
          <input
            type="number"
            min={0}
            value={totalLessons}
            onChange={(e) => setTotalLessons(e.target.value)}
            placeholder="Total lessons"
            aria-label="Total lessons"
            className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
          />
          <input
            type="number"
            min={0}
            step={0.5}
            value={targetHours}
            onChange={(e) => setTargetHours(e.target.value)}
            placeholder="Target hrs (opt)"
            className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
          />
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            aria-label="Target completion date"
            className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
          />
          <input
            type="text"
            value={skillTag}
            onChange={(e) => setSkillTag(e.target.value)}
            placeholder="Skill tag (e.g. Kubernetes)"
            className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 text-body-sm text-on-surface"
          />
          <input
            type="url"
            value={courseUrl}
            onChange={(e) => setCourseUrl(e.target.value)}
            placeholder="Course URL (https://...)"
            className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 text-body-sm text-on-surface"
          />

          <input
            type="text"
            value={starterModules}
            onChange={(e) => setStarterModules(e.target.value)}
            placeholder="Optional starter modules (comma-separated, e.g. Week 1 Setup, Week 2 Auth, Capstone)"
            className="glass-input sm:col-span-2 lg:col-span-8 rounded px-3 py-1.5 text-body-sm text-on-surface"
          />
          <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => onToggleAddForm(false)}
              className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="glass-btn-primary px-4 py-1.5 rounded font-label text-label-sm cursor-pointer"
            >
              Save Course
            </button>
          </div>
        </form>
      )}

      {courses.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${courses.length})` },
                { id: 'in_progress', label: 'In Progress' },
                { id: 'not_started', label: 'Not Started' },
                { id: 'paused', label: 'Paused' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer ${
                  statusFilter === s.id ? 'glass-btn-cyan' : 'glass-btn'
                }`}
              >
                {s.label}
              </button>
            ))}

            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | OnlineCourseCategory)
              }
              aria-label="Filter by course type"
              className="glass-input rounded px-2 py-1 text-[12px] text-on-surface"
            >
              <option value="all">All Types</option>
              {ONLINE_COURSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {courses.length > 2 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter courses..."
                className="glass-input rounded pl-8 pr-3 py-1 text-body-sm text-on-surface"
              />
            </div>
          )}
        </div>
      )}

      {courses.length === 0 ? (
        <div className="glass-tint-slate border-dashed rounded-md p-6 text-center flex flex-col items-center gap-2.5">
          <span className="font-title text-title-sm text-on-surface">
            No online courses or certifications tracked yet
          </span>
          <p className="text-body-sm text-on-surface-variant max-w-lg">
            Add your Coursera, Udemy, YouTube, freeCodeCamp, bootcamp, or technical book tracks to log completed lessons, study hours, syllabus modules, and earned certificates.
          </p>
          <button
            type="button"
            onClick={() => onToggleAddForm(true)}
            className="glass-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded font-label text-label-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add First Online Course</span>
          </button>
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="glass-tint-slate border-dashed rounded-md p-4 text-center text-body-sm text-on-surface-variant">
          No courses match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-gutter-md items-stretch">
          {filteredCourses.map((course) => {
            const skillName = (course.skillTag || course.title).trim().toLowerCase();
            const hasLinkedSkill = skills.some(
              (s) => s.name.trim().toLowerCase() === skillName
            );
            return (
              <OnlineCourseCard
                key={course.id}
                course={course}
                hasLinkedSkill={hasLinkedSkill}
                onUpdate={onUpdateCourse}
                onDelete={onDeleteCourse}
                onIncrementLesson={onIncrementLesson}
                onLogTime={onLogTime}
                onAddModule={onAddModule}
                onToggleModule={onToggleModule}
                onDeleteModule={onDeleteModule}
                onQueueStudyBlock={onQueueStudyBlock}
                onSyncSkill={onSyncSkill}
              />
            );
          })}
        </div>
      )}
    </section>
  );
};
