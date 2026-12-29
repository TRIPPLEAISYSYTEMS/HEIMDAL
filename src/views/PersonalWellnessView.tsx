import React, { useMemo, useState } from 'react';
import {
  Flame,
  Footprints,
  GraduationCap,
  Plus,
  Minus,
  Pencil,
  Trash2,
  Check,
  X,
  Dumbbell,
  Apple,
  Moon,
  Award,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useSectionNav } from '../context/SectionNavContext';
import { LiftEntry, NutritionEntry, TrainingDay, WorkoutSessionRecord } from '../types/neuralTrack';
import { HabitTrackerSection } from '../components/wellness/HabitTrackerSection';
import { LiftProgressSection } from '../components/wellness/LiftProgressSection';
import { LapTimerCard } from '../components/wellness/LapTimerCard';
import { HydrationBodyPointsStrip } from '../components/wellness/HydrationBodyPointsStrip';
import { getTodayDateInput, createId } from '../lib/id';
import { BarChart, LineTrendChart } from '../components/ui/SimpleCharts';

export const PersonalWellnessView: React.FC = () => {
  const {
    state,
    logHabitWin,
    updateStreaks,
    toggleTrainingDay,
    updateTrainingDay,
    incrementLiftWeight,
    addLift,
    updateLift,
    deleteLift,
    addHabitTrigger,
    deleteHabitTrigger,
    pushToast,
  } = useWorkspace();

  const {
    data,
    addExercise,
    addWorkoutSession,
    addBodyMeasurement,
    addNutritionEntry,
    deleteNutritionEntry,
    addSleepLog,
    recordLiftProgress,
    awardAchievementPoints,
  } = useHeimdalV2();

  const { subTabs, setSubTab } = useSectionNav();
  const tab = subTabs.wellness;
  const setTab = (next: 'habits' | 'workouts' | 'nutrition_sleep') => setSubTab('wellness', next);
  const [selectedLiftExercise, setSelectedLiftExercise] = useState<string>(
    state.lifts[0]?.name ?? data.liftProgressHistory[0]?.exerciseName ?? ''
  );

  // V1 Streaks, Training Split, Lifts & Triggers (100% preserved)
  const [editingStreaks, setEditingStreaks] = useState(false);
  const [gymInput, setGymInput] = useState(String(state.gymRunStreakDays));
  const [acadInput, setAcadInput] = useState(String(state.academicsStreakDays));
  const [openAddHabitFromHero, setOpenAddHabitFromHero] = useState(false);

  const [editSplitMode, setEditSplitMode] = useState(false);
  const [editingDayId, setEditingDayId] = useState<string | null>(null);
  const [editDayForm, setEditDayForm] = useState<Partial<TrainingDay>>({});

  const [showAddLift, setShowAddLift] = useState(false);
  const [newLiftName, setNewLiftName] = useState('');
  const [newLiftWeight, setNewLiftWeight] = useState('60');
  const [newLiftSets, setNewLiftSets] = useState('3');
  const [newLiftReps, setNewLiftReps] = useState('8');
  const [editingLiftId, setEditingLiftId] = useState<string | null>(null);
  const [editLiftForm, setEditLiftForm] = useState<Partial<LiftEntry>>({});

  const [showAddTrigger, setShowAddTrigger] = useState(false);
  const [triggerTitle, setTriggerTitle] = useState('');
  const [triggerReplacement, setTriggerReplacement] = useState('');
  const triggerBadge = 'Resisted';
  const [triggerHabitName, setTriggerHabitName] = useState('');

  // V2 Workout Logger & Exercise Library
  const [newExName, setNewExName] = useState('');
  const [newExGroup, setNewExGroup] = useState('Strength');
  const [workoutTitle, setWorkoutTitle] = useState('Push / Strength Session');
  const [workoutDuration, setWorkoutDuration] = useState('55');
  const [draftSets, setDraftSets] = useState<WorkoutSessionRecord['sets']>([]);
  const [setExName, setSetExName] = useState(data.exercises[0]?.name ?? 'Barbell Bench Press');
  const [setWeight, setSetWeight] = useState('60');
  const [setReps, setSetReps] = useState('8');
  const [setRest, setSetRest] = useState('90');

  // V2 Nutrition, Hydration, Body Measurements & Sleep
  const [mealType, setMealType] = useState<NutritionEntry['mealType']>('lunch');
  const [foodName, setFoodName] = useState('');
  const [cals, setCals] = useState('550');
  const [protein, setProtein] = useState('35');
  const [carbs, setCarbs] = useState('50');
  const [fats, setFats] = useState('18');
  const [waterMl, setWaterMl] = useState('500');

  const [bodyWeightKg, setBodyWeightKg] = useState('');
  const [bodyFatPct, setBodyFatPct] = useState('');
  const [sleepHours, setSleepHours] = useState('7.5');
  const [sleepQuality, setSleepQuality] = useState('8');
  const [sleepNotes, setSleepNotes] = useState('');

  const today = getTodayDateInput();
  const totalHabitWins = state.habits.reduce((sum, h) => sum + h.winsCount, 0);
  const totalCravingsBeaten = state.habits.reduce((sum, h) => sum + h.cravingsResisted, 0);
  const bestHabitStreak = state.habits.reduce((max, h) => Math.max(max, h.streakDays), 0);
  const checkedTodayCount = state.habits.filter((h) => h.lastCheckedDate === today).length;
  const leadHabit = state.habits.find((h) => h.lastCheckedDate !== today) ?? state.habits[0];

  const activeTrainingDays = state.trainingDays.filter((d) => d.type !== 'recovery');
  const doneTrainingDays = activeTrainingDays.filter((d) => d.completed);
  const gymTargetCount = Math.max(1, activeTrainingDays.length);
  const gymProgressPct = Math.min(100, Math.round((doneTrainingDays.length / gymTargetCount) * 100));
  const academicsProgressPct = Math.min(100, Math.round((state.academicsStreakDays / 14) * 100));
  const totalRunKm = state.trainingDays
    .filter((d) => d.completed && d.type === 'run')
    .reduce((sum, d) => sum + (d.distanceKm ?? 0), 0);
  const totalLiftKg = state.trainingDays
    .filter((d) => d.completed && d.type === 'gym')
    .reduce((sum, d) => sum + (d.volumeKg ?? 0), 0);

  const todayNutritionSummary = useMemo(() => {
    const todays = data.nutritionEntries.filter((n) => n.date === today);
    return {
      calories: todays.reduce((s, n) => s + n.calories, 0),
      proteinG: todays.reduce((s, n) => s + n.proteinG, 0),
      waterMl: todays.reduce((s, n) => s + n.waterMl, 0),
    };
  }, [data.nutritionEntries, today]);

  const workoutVolumeChart = useMemo(
    () =>
      data.workouts
        .slice(0, 8)
        .reverse()
        .map((w) => ({
          label: w.performedAt.slice(5, 10),
          value: w.totalVolumeKg,
        })),
    [data.workouts]
  );

  const bodyWeightChart = useMemo(
    () =>
      data.bodyMeasurements
        .slice(0, 10)
        .reverse()
        .map((m) => ({
          label: m.date.slice(5),
          value: m.weightKg,
        })),
    [data.bodyMeasurements]
  );

  const maxWeightByExercise = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of data.workouts) {
      for (const s of w.sets) {
        const cur = map.get(s.exerciseName) ?? 0;
        if (s.weightKg > cur) map.set(s.exerciseName, s.weightKg);
      }
    }
    return map;
  }, [data.workouts]);

  const handleSaveStreaks = (e: React.FormEvent) => {
    e.preventDefault();
    updateStreaks({
      gymRunStreakDays: Math.max(0, Number(gymInput) || 0),
      academicsStreakDays: Math.max(0, Number(acadInput) || 0),
    });
    setEditingStreaks(false);
  };

  const handleAddDraftSet = () => {
    const weight = Math.max(0, Number(setWeight) || 0);
    const reps = Math.max(1, Number(setReps) || 1);
    const prevMax = maxWeightByExercise.get(setExName) ?? 0;
    const isPr = weight > prevMax && prevMax > 0;
    setDraftSets((prev) => [
      ...prev,
      {
        id: createId('wset'),
        exerciseName: setExName,
        setNumber: prev.filter((s) => s.exerciseName === setExName).length + 1,
        reps,
        weightKg: weight,
        restSeconds: Math.max(0, Number(setRest) || 60),
        isPr,
      },
    ]);
  };

  const handleSaveWorkoutSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (draftSets.length === 0) return;
    const totalVolumeKg = draftSets.reduce((s, st) => s + st.weightKg * st.reps, 0);
    const prCount = draftSets.filter((s) => s.isPr).length;
    const titleTrimmed = workoutTitle.trim() || 'Training Session';
    const session = addWorkoutSession({
      title: titleTrimmed,
      durationMinutes: Math.max(5, Number(workoutDuration) || 45),
      sets: draftSets,
      totalVolumeKg,
      notes: prCount > 0 ? `${prCount} Personal Record(s) achieved!` : '',
      performedAt: new Date().toISOString(),
    });

    const peakByExercise = new Map<string, WorkoutSessionRecord['sets'][number] & { count: number }>();
    for (const s of draftSets) {
      const existing = peakByExercise.get(s.exerciseName);
      if (!existing) {
        peakByExercise.set(s.exerciseName, { ...s, count: 1 });
      } else {
        peakByExercise.set(s.exerciseName, {
          ...(s.weightKg >= existing.weightKg ? s : existing),
          count: existing.count + 1,
        });
      }
    }
    peakByExercise.forEach((peak, exName) => {
      recordLiftProgress({
        exerciseName: exName,
        weightKg: peak.weightKg,
        sets: peak.count,
        reps: peak.reps,
        isPr: peak.isPr,
        note: `Workout: ${titleTrimmed} (${session.id})`,
        awardPoints: false,
      });
      setSelectedLiftExercise(exName);
    });

    setDraftSets([]);
    pushToast(
      `Workout saved (${totalVolumeKg.toLocaleString()} kg volume${prCount > 0 ? `, ${prCount} PR!` : ''}) · +${25 + prCount * 25} pts!`,
      'success'
    );
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header + Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Wellness, Discipline &amp; Training Intelligence
          </h1>
          <p className="text-body-md text-on-surface-variant">
            Habit streaks, 3+3 training split, full set/rep/PR workout logger, nutrition macros &amp; sleep recovery.
          </p>
        </div>

        <div className="inline-flex lg:hidden rounded-lg glass-panel p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('habits')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'habits' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Habits &amp; Split
          </button>
          <button
            type="button"
            onClick={() => setTab('workouts')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'workouts' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Dumbbell className="w-3.5 h-3.5" />
            Workout Logger ({data.workouts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('nutrition_sleep')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'nutrition_sleep' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Apple className="w-3.5 h-3.5" />
            Nutrition, Body &amp; Sleep
          </button>
        </div>
      </div>

      {tab === 'habits' && (
        <>
          {/* Unified 3-Streak Command Row (V1 Preserved) */}
          <section aria-label="Habit and Training Streaks" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
                Active Discipline Streaks
              </span>
              <button
                type="button"
                onClick={() => {
                  setGymInput(String(state.gymRunStreakDays));
                  setAcadInput(String(state.academicsStreakDays));
                  setEditingStreaks((prev) => !prev);
                }}
                className="glass-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{editingStreaks ? 'Close' : 'Edit Streaks'}</span>
              </button>
            </div>

            {editingStreaks && (
              <form
                onSubmit={handleSaveStreaks}
                className="glass-panel rounded-md p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
              >
                <label className="flex flex-col gap-1 min-w-0">
                  <span className="text-[11px] font-label text-on-surface-variant">Gym+Run (d)</span>
                  <input
                    type="number"
                    min={0}
                    value={gymInput}
                    onChange={(e) => setGymInput(e.target.value)}
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1 min-w-0">
                  <span className="text-[11px] font-label text-on-surface-variant">Academics (d)</span>
                  <input
                    type="number"
                    min={0}
                    value={acadInput}
                    onChange={(e) => setAcadInput(e.target.value)}
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                </label>
                <button
                  type="submit"
                  className="glass-btn-primary w-full py-1.5 px-3 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Save Streaks
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              <article className="glass-tint-emerald rounded-md p-4 sm:p-gutter-lg flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-success-container text-on-success-container font-label text-label-sm">
                    <Flame className="w-3.5 h-3.5" />
                    HABIT TRACKER
                  </span>
                  <span className="font-mono text-mono-sm text-success tabular-nums">
                    {totalCravingsBeaten} cravings beaten
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-display-sm text-on-surface font-mono tabular-nums">
                    {bestHabitStreak} Days Best
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                    {checkedTodayCount}/{state.habits.length} today · {totalHabitWins} wins
                  </span>
                </div>
                {leadHabit ? (
                  <button
                    type="button"
                    onClick={() => {
                      logHabitWin(leadHabit.id);
                      awardAchievementPoints({
                        category: 'habit',
                        title: `Habit Win: ${leadHabit.name}`,
                        points: 15,
                        detail: `${leadHabit.streakDays + 1}-day streak`,
                      });
                    }}
                    className="glass-btn-emerald w-full min-h-[44px] py-2 px-3 rounded font-label text-label-lg cursor-pointer truncate"
                  >
                    Log Win: {leadHabit.name}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenAddHabitFromHero(true);
                      document
                        .getElementById('habit-tracker-section')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="glass-btn-emerald w-full min-h-[44px] py-2 px-3 rounded font-label text-label-lg cursor-pointer"
                  >
                    + Add First Habit
                  </button>
                )}
              </article>

              <article className="glass-tint-cyan rounded-md p-4 sm:p-gutter-lg flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container font-label text-label-sm">
                    <Footprints className="w-3.5 h-3.5" />
                    GYM + RUN STREAK
                  </span>
                  <span className="font-mono text-mono-sm text-primary tabular-nums">
                    {doneTrainingDays.length} / {activeTrainingDays.length} done
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="font-display text-display-sm text-on-surface font-mono tabular-nums">
                    {state.gymRunStreakDays} Days
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    {state.trainingDays.filter((d) => d.type === 'gym').length} Lifts ·{' '}
                    {state.trainingDays.filter((d) => d.type === 'run').length} Runs
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300"
                    style={{ width: `${gymProgressPct}%` }}
                  />
                </div>
              </article>

              <article className="glass-tint-amber rounded-md p-4 sm:p-gutter-lg flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-label text-label-sm">
                    <GraduationCap className="w-3.5 h-3.5" />
                    ACADEMICS STREAK
                  </span>
                  <span className="font-mono text-mono-sm text-warning">
                    {state.settings.dailyStudyFloorMins}m/day min
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="font-display text-display-sm text-on-surface font-mono tabular-nums">
                    {state.academicsStreakDays} Days
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    {state.settings.daysRemaining > 0
                      ? `${state.settings.daysRemaining}d to finish`
                      : 'Set target in Settings'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                  <div
                    className="h-full bg-warning rounded-full transition-all duration-300"
                    style={{ width: `${academicsProgressPct}%` }}
                  />
                </div>
              </article>
            </div>
          </section>

          <HydrationBodyPointsStrip />

          <HabitTrackerSection
            externalAddOpen={openAddHabitFromHero}
            onExternalAddHandled={() => setOpenAddHabitFromHero(false)}
          />

          {/* Weekly 3+3 Split */}
          <section className="glass-panel rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Weekly 3+3 Training Split
                </h2>
                <p className="text-body-sm text-on-surface-variant">
                  {editSplitMode
                    ? 'Click any day below to customize its session title, details, or metrics'
                    : '3 Strength Sessions + 3 Run Sessions + 1 Recovery Day (click a day to toggle)'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-mono-sm text-success tabular-nums">
                  {totalRunKm.toFixed(1)} km run · {totalLiftKg.toLocaleString()} kg lifted
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditSplitMode((prev) => !prev);
                    setEditingDayId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer whitespace-nowrap ${
                    editSplitMode ? 'glass-btn-primary' : 'glass-btn'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{editSplitMode ? 'Done Editing' : 'Edit Split'}</span>
                </button>
              </div>
            </header>

            {editingDayId && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const existingDay = state.trainingDays.find((d) => d.id === editingDayId);
                  updateTrainingDay(editingDayId, {
                    ...editDayForm,
                    title: (editDayForm.title ?? existingDay?.title ?? '').trim() || existingDay?.title || 'Training',
                    subtitle: (editDayForm.subtitle ?? existingDay?.subtitle ?? '').trim(),
                    volumeKg: Math.max(0, Number(editDayForm.volumeKg) || 0),
                    distanceKm: Math.max(0, Number(editDayForm.distanceKm) || 0),
                  });
                  setEditingDayId(null);
                }}
                className="glass-tint-cyan rounded p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-center"
              >
                <input
                  type="text"
                  value={editDayForm.title ?? ''}
                  onChange={(e) => setEditDayForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Session title"
                  className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={editDayForm.subtitle ?? ''}
                  onChange={(e) => setEditDayForm((f) => ({ ...f, subtitle: e.target.value }))}
                  placeholder="Subtitle"
                  className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
                <select
                  value={editDayForm.type ?? 'gym'}
                  onChange={(e) =>
                    setEditDayForm((f) => ({ ...f, type: e.target.value as TrainingDay['type'] }))
                  }
                  className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                >
                  <option value="gym">Strength / Gym</option>
                  <option value="run">Run / Cardio</option>
                  <option value="recovery">Recovery</option>
                </select>
                {editDayForm.type === 'run' ? (
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    value={editDayForm.distanceKm ?? 0}
                    onChange={(e) =>
                      setEditDayForm((f) => ({ ...f, distanceKm: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    placeholder="Distance (km)"
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                ) : editDayForm.type === 'gym' ? (
                  <input
                    type="number"
                    step="50"
                    min={0}
                    value={editDayForm.volumeKg ?? 0}
                    onChange={(e) =>
                      setEditDayForm((f) => ({ ...f, volumeKg: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    placeholder="Volume (kg)"
                    className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                ) : (
                  <span className="text-body-sm text-on-surface-variant px-2">Rest / Mobility</span>
                )}
                <div className="sm:col-span-2 flex items-center gap-1.5">
                  <button
                    type="submit"
                    className="glass-btn-primary flex-1 py-1.5 px-3 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                  >
                    Save Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingDayId(null)}
                    className="glass-btn py-1.5 px-2.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {state.trainingDays.map((day) => (
                <button
                  key={day.id}
                  type="button"
                  onClick={() => {
                    if (editSplitMode) {
                      setEditingDayId(day.id);
                      setEditDayForm({
                        title: day.title,
                        subtitle: day.subtitle,
                        type: day.type,
                        volumeKg: day.volumeKg ?? 0,
                        distanceKm: day.distanceKm ?? 0,
                      });
                    } else {
                      const willComplete = !day.completed;
                      toggleTrainingDay(day.id);
                      if (willComplete) {
                        awardAchievementPoints({
                          category: 'workout',
                          title: `Training Day Complete: ${day.title}`,
                          points: 20,
                          detail: day.day,
                          sourceKey: `split-${day.id}-${today}`,
                        });
                      }
                    }
                  }}
                  className={`last:col-span-2 sm:last:col-span-1 text-left rounded p-3 flex flex-col gap-1 transition-all cursor-pointer hover:brightness-110 ${
                    editingDayId === day.id
                      ? 'glass-tint-cyan ring-1 ring-primary'
                      : day.completed
                      ? 'glass-tint-emerald'
                      : day.isToday
                      ? 'glass-tint-cyan'
                      : 'glass-tint-slate'
                  }`}
                >
                  <span
                    className={`font-mono text-mono-sm ${
                      day.completed
                        ? 'text-success'
                        : day.isToday
                        ? 'text-primary'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    {day.day}
                    {editSplitMode
                      ? ' · EDIT'
                      : day.completed
                      ? ' ✓'
                      : day.isToday
                      ? ' · TODAY'
                      : ''}
                  </span>
                  <span
                    className={`font-title text-title-sm ${
                      day.type === 'recovery' ? 'text-on-surface-variant' : 'text-on-surface'
                    }`}
                  >
                    {day.title}
                  </span>
                  <span className="text-body-sm text-on-surface-variant">{day.subtitle}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Progressive Overload & Triggers */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
            <article className="glass-tint-cyan rounded-md p-4 sm:p-gutter-lg flex flex-col gap-3">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Progressive Overload Tracker
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddLift((prev) => !prev)}
                  className="glass-btn-cyan inline-flex items-center gap-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Lift</span>
                </button>
              </header>

              {showAddLift && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = newLiftName.trim();
                    if (!trimmed) return;
                    const weight = Math.max(0, Number(newLiftWeight) || 60);
                    const sets = Math.max(1, Math.round(Number(newLiftSets) || 3));
                    const reps = Math.max(1, Math.round(Number(newLiftReps) || 8));
                    addLift(trimmed, weight, sets, reps);
                    recordLiftProgress({
                      exerciseName: trimmed,
                      weightKg: weight,
                      sets,
                      reps,
                      note: 'Initial lift baseline',
                    });
                    setSelectedLiftExercise(trimmed);
                    setNewLiftName('');
                    setShowAddLift(false);
                  }}
                  className="glass-panel rounded p-2.5 grid grid-cols-2 sm:grid-cols-8 gap-2 items-end"
                >
                  <label className="col-span-2 sm:col-span-3 flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-label text-on-surface-variant">Exercise</span>
                    <input
                      type="text"
                      value={newLiftName}
                      onChange={(e) => setNewLiftName(e.target.value)}
                      placeholder="Exercise name..."
                      className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                    />
                  </label>
                  <label className="col-span-1 sm:col-span-2 flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-label text-on-surface-variant">Weight (kg)</span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={newLiftWeight}
                      onChange={(e) => setNewLiftWeight(e.target.value)}
                      className="glass-input w-full min-w-0 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                    />
                  </label>
                  <label className="col-span-1 sm:col-span-1 flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-label text-on-surface-variant">Sets</span>
                    <input
                      type="number"
                      min={1}
                      value={newLiftSets}
                      onChange={(e) => setNewLiftSets(e.target.value)}
                      className="glass-input w-full min-w-0 rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
                    />
                  </label>
                  <label className="col-span-1 sm:col-span-1 flex flex-col gap-1 min-w-0">
                    <span className="text-[11px] font-label text-on-surface-variant">Reps</span>
                    <input
                      type="number"
                      min={1}
                      value={newLiftReps}
                      onChange={(e) => setNewLiftReps(e.target.value)}
                      className="glass-input w-full min-w-0 rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
                    />
                  </label>
                  <button
                    type="submit"
                    className="glass-btn-primary col-span-1 sm:col-span-1 w-full py-1.5 px-3 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                  >
                    Add
                  </button>
                </form>
              )}

              <div className="flex flex-col gap-2">
                {state.lifts.length === 0 ? (
                  <div className="glass-tint-slate border-dashed rounded p-4 text-center">
                    <span className="text-body-sm text-on-surface-variant">
                      No lifts tracked yet. Click &ldquo;Add Lift&rdquo; above to start progressive overload tracking.
                    </span>
                  </div>
                ) : (
                  state.lifts.map((lift) => {
                    const isEditing = editingLiftId === lift.id;
                    if (isEditing) {
                      return (
                        <form
                          key={lift.id}
                          onSubmit={(e) => {
                            e.preventDefault();
                            const nextName = (editLiftForm.name ?? lift.name).trim() || lift.name;
                            const nextWeight = Math.max(0, Number(editLiftForm.weightKg) || 0);
                            const nextSets = Math.max(1, Math.round(Number(editLiftForm.sets) || 1));
                            const nextReps = Math.max(1, Math.round(Number(editLiftForm.reps) || 1));
                            const delta = Math.round((nextWeight - lift.weightKg) * 10) / 10;
                            updateLift(lift.id, {
                              ...editLiftForm,
                              name: nextName,
                              weightKg: nextWeight,
                              sets: nextSets,
                              reps: nextReps,
                              deltaKg: Math.round((lift.deltaKg + delta) * 10) / 10,
                            });
                            recordLiftProgress({
                              liftId: lift.id,
                              exerciseName: nextName,
                              weightKg: nextWeight,
                              sets: nextSets,
                              reps: nextReps,
                              deltaKg: delta,
                              note: delta > 0 ? 'Strength progression update' : 'Updated lift specs',
                            });
                            setSelectedLiftExercise(nextName);
                            pushToast(
                              delta > 0
                                ? `Updated ${nextName} to ${nextWeight} kg (+${delta} kg)! Points logged.`
                                : `Updated ${nextName} (${nextWeight} kg).`,
                              'success'
                            );
                            setEditingLiftId(null);
                          }}
                          className="glass-panel rounded p-2.5 flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="text"
                            value={editLiftForm.name ?? ''}
                            onChange={(e) =>
                              setEditLiftForm((f) => ({ ...f, name: e.target.value }))
                            }
                            aria-label="Exercise name"
                            className="glass-input flex-1 min-w-[120px] rounded px-2 py-1 text-body-sm text-on-surface"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={editLiftForm.weightKg ?? 60}
                            onChange={(e) =>
                              setEditLiftForm((f) => ({ ...f, weightKg: Number(e.target.value) }))
                            }
                            aria-label="Weight in kg"
                            className="glass-input w-20 rounded px-2 py-1 font-mono text-mono-sm text-on-surface"
                          />
                          <input
                            type="number"
                            min={1}
                            value={editLiftForm.sets ?? 3}
                            onChange={(e) =>
                              setEditLiftForm((f) => ({ ...f, sets: Number(e.target.value) }))
                            }
                            aria-label="Sets"
                            className="glass-input w-14 rounded px-2 py-1 font-mono text-mono-sm text-on-surface"
                          />
                          <input
                            type="number"
                            min={1}
                            value={editLiftForm.reps ?? 8}
                            onChange={(e) =>
                              setEditLiftForm((f) => ({ ...f, reps: Number(e.target.value) }))
                            }
                            aria-label="Reps"
                            className="glass-input w-14 rounded px-2 py-1 font-mono text-mono-sm text-on-surface"
                          />
                          <button
                            type="submit"
                            aria-label="Save lift"
                            className="glass-btn-primary w-7 h-7 rounded inline-flex items-center justify-center cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLiftId(null)}
                            aria-label="Cancel lift edit"
                            className="glass-btn w-7 h-7 rounded inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      );
                    }

                    const isSelectedLift =
                      selectedLiftExercise.toLowerCase() === lift.name.toLowerCase();

                    return (
                      <div
                        key={lift.id}
                        className={`group glass-tint-slate rounded p-3 flex flex-wrap items-center justify-between gap-2 ${
                          isSelectedLift ? 'ring-1 ring-primary/60' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedLiftExercise(lift.name)}
                          className="text-body-md text-on-surface truncate text-left hover:text-primary cursor-pointer"
                        >
                          {lift.name}
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-mono-sm tabular-nums text-primary mr-1">
                            {lift.weightKg} kg · {lift.sets}×{lift.reps}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLiftId(lift.id);
                              setEditLiftForm({
                                name: lift.name,
                                weightKg: lift.weightKg,
                                sets: lift.sets,
                                reps: lift.reps,
                              });
                            }}
                            aria-label={`Edit ${lift.name}`}
                            className="glass-btn w-7 h-7 rounded-sm inline-flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const nextWeight = Math.max(
                                0,
                                Math.round((lift.weightKg - 2.5) * 10) / 10
                              );
                              incrementLiftWeight(lift.id, -2.5);
                              recordLiftProgress({
                                liftId: lift.id,
                                exerciseName: lift.name,
                                weightKg: nextWeight,
                                sets: lift.sets,
                                reps: lift.reps,
                                deltaKg: -2.5,
                                note: 'Deload / reduction',
                              });
                              setSelectedLiftExercise(lift.name);
                            }}
                            aria-label={`Decrease ${lift.name}`}
                            className="glass-btn w-7 h-7 rounded-sm inline-flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const nextWeight = Math.round((lift.weightKg + 2.5) * 10) / 10;
                              incrementLiftWeight(lift.id, 2.5);
                              recordLiftProgress({
                                liftId: lift.id,
                                exerciseName: lift.name,
                                weightKg: nextWeight,
                                sets: lift.sets,
                                reps: lift.reps,
                                deltaKg: 2.5,
                                note: 'Progressive overload (+2.5 kg)',
                              });
                              setSelectedLiftExercise(lift.name);
                            }}
                            aria-label={`Increase ${lift.name}`}
                            className="glass-btn-emerald w-7 h-7 rounded-sm inline-flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteLift(lift.id)}
                            aria-label={`Delete ${lift.name}`}
                            className="p-1 text-on-surface-variant hover:text-warning cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </article>

            <LiftProgressSection
              lifts={state.lifts}
              selectedExercise={selectedLiftExercise}
              onSelectExercise={setSelectedLiftExercise}
            />
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
            <LapTimerCard />

            <article className="glass-tint-violet rounded-md p-4 sm:p-gutter-lg flex flex-col gap-3">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Habit Triggers &amp; Urge Log
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddTrigger((prev) => !prev)}
                  className="glass-btn-emerald inline-flex items-center gap-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Trigger</span>
                </button>
              </header>

              {showAddTrigger && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!triggerTitle.trim()) return;
                    addHabitTrigger(
                      triggerTitle,
                      triggerReplacement,
                      triggerBadge,
                      triggerHabitName || undefined
                    );
                    setTriggerTitle('');
                    setTriggerReplacement('');
                    setTriggerHabitName('');
                    setShowAddTrigger(false);
                  }}
                  className="glass-panel rounded p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2"
                >
                  <input
                    type="text"
                    value={triggerTitle}
                    onChange={(e) => setTriggerTitle(e.target.value)}
                    placeholder="Trigger context..."
                    className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                  <input
                    type="text"
                    value={triggerReplacement}
                    onChange={(e) => setTriggerReplacement(e.target.value)}
                    placeholder="Replacement action..."
                    className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                  />
                  <button
                    type="submit"
                    className="glass-btn-emerald sm:col-span-2 py-1.5 rounded font-label text-label-sm cursor-pointer"
                  >
                    Save Trigger
                  </button>
                </form>
              )}

              <div className="flex flex-col gap-2">
                {state.habitTriggers.length === 0 ? (
                  <div className="glass-tint-slate border-dashed rounded p-4 text-center text-body-sm text-on-surface-variant">
                    No habit triggers logged yet.
                  </div>
                ) : (
                  state.habitTriggers.map((item) => (
                    <div
                      key={item.id}
                      className="glass-tint-slate rounded p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-title text-title-sm text-on-surface block truncate">
                          {item.title}
                        </span>
                        <span className="text-body-sm text-on-surface-variant">{item.replacement}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteHabitTrigger(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="p-1.5 text-on-surface-variant hover:text-warning cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </article>
          </section>
        </>
      )}

      {tab === 'workouts' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md">
          {/* Workout Session Logger */}
          <section className="xl:col-span-7 glass-panel rounded-md p-4 flex flex-col gap-4">
            <h2 className="font-headline text-headline-md text-on-surface">
              Full Workout Session Logger (Sets · Reps · Weight · PR Detection)
            </h2>

            <form onSubmit={handleSaveWorkoutSession} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={workoutTitle}
                  onChange={(e) => setWorkoutTitle(e.target.value)}
                  placeholder="Session title"
                  className="glass-input sm:col-span-2 rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="number"
                  min={5}
                  value={workoutDuration}
                  onChange={(e) => setWorkoutDuration(e.target.value)}
                  placeholder="Minutes"
                  className="glass-input rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
                />
              </div>

              <div className="glass-tint-slate rounded p-3 grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                <label className="col-span-2 sm:col-span-4 flex flex-col gap-1">
                  <span className="text-[11px] font-label text-on-surface-variant">Exercise</span>
                  <select
                    value={setExName}
                    onChange={(e) => setSetExName(e.target.value)}
                    className="glass-input rounded px-2 py-1.5 text-body-sm text-on-surface"
                  >
                    {data.exercises.map((ex) => (
                      <option key={ex.id} value={ex.name}>
                        {ex.name} ({ex.muscleGroup})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="text-[11px] font-label text-on-surface-variant">Kg</span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={setWeight}
                    onChange={(e) => setSetWeight(e.target.value)}
                    className="glass-input rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                </label>
                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="text-[11px] font-label text-on-surface-variant">Reps</span>
                  <input
                    type="number"
                    min={1}
                    value={setReps}
                    onChange={(e) => setSetReps(e.target.value)}
                    className="glass-input rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                </label>
                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="text-[11px] font-label text-on-surface-variant">Rest (s)</span>
                  <input
                    type="number"
                    min={0}
                    value={setRest}
                    onChange={(e) => setSetRest(e.target.value)}
                    className="glass-input rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleAddDraftSet}
                  className="col-span-2 glass-btn-cyan py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  + Log Set
                </button>
              </div>

              {draftSets.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  {draftSets.map((s) => (
                    <div
                      key={s.id}
                      className="glass-panel rounded px-3 py-1.5 flex items-center justify-between text-body-sm"
                    >
                      <span className="text-on-surface">
                        {s.exerciseName} · Set #{s.setNumber}:{' '}
                        <strong className="font-mono">
                          {s.weightKg}kg × {s.reps}
                        </strong>
                      </span>
                      <div className="flex items-center gap-2">
                        {s.isPr && (
                          <span className="font-mono text-[11px] text-success inline-flex items-center gap-1">
                            <Award className="w-3.5 h-3.5" />
                            NEW PR
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setDraftSets((p) => p.filter((x) => x.id !== s.id))}
                          className="text-on-surface-variant hover:text-error cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="submit"
                    className="glass-btn-emerald py-2 rounded font-label text-label-sm cursor-pointer mt-1"
                  >
                    Save Complete Workout ({draftSets.reduce((s, x) => s + x.weightKg * x.reps, 0)} kg volume)
                  </button>
                </div>
              )}
            </form>

            <div className="flex flex-col gap-2">
              <h3 className="font-title text-title-sm text-on-surface">Recent Workout History</h3>
              {data.workouts.length === 0 ? (
                <div className="glass-tint-slate border-dashed rounded p-4 text-center text-body-sm text-on-surface-variant">
                  Log sets above and save a session to start charting volume &amp; personal records.
                </div>
              ) : (
                data.workouts.slice(0, 6).map((w) => (
                  <div key={w.id} className="glass-tint-slate rounded p-3 flex items-center justify-between">
                    <div>
                      <div className="font-title text-on-surface">{w.title}</div>
                      <div className="text-[12px] font-mono text-on-surface-variant">
                        {w.sets.length} sets · {w.durationMinutes}m · {w.performedAt.slice(0, 10)}
                      </div>
                    </div>
                    <span className="font-mono text-mono-sm text-success tabular-nums">
                      {w.totalVolumeKg.toLocaleString()} kg
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Volume Chart + Exercise Library */}
          <div className="xl:col-span-5 flex flex-col gap-gutter-md">
            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                Training Volume Trajectory (kg)
              </h2>
              <BarChart
                data={workoutVolumeChart}
                valueFormatter={(v) => `${Math.round(v)}kg`}
                emptyLabel="Save workout sessions to track volume progression."
              />
            </section>

            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                Custom Exercise Library
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newExName.trim()) return;
                  addExercise({
                    name: newExName.trim(),
                    muscleGroup: newExGroup.trim() || 'Full Body',
                    equipment: 'Custom',
                    isCustom: true,
                  });
                  setSetExName(newExName.trim());
                  setNewExName('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  required
                  value={newExName}
                  onChange={(e) => setNewExName(e.target.value)}
                  placeholder="Exercise name..."
                  className="glass-input flex-1 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="text"
                  value={newExGroup}
                  onChange={(e) => setNewExGroup(e.target.value)}
                  placeholder="Muscle group"
                  className="glass-input w-28 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
                <button
                  type="submit"
                  className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  + Add
                </button>
              </form>
            </section>

            <LapTimerCard />
          </div>
        </div>
      )}

      {tab === 'nutrition_sleep' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md">
          {/* Nutrition & Hydration */}
          <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-on-surface">
                Nutrition &amp; Hydration ({today})
              </h2>
              <span className="font-mono text-[12px] text-primary tabular-nums">
                {todayNutritionSummary.calories} kcal · {todayNutritionSummary.proteinG}g P ·{' '}
                {todayNutritionSummary.waterMl}ml
              </span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!foodName.trim()) return;
                addNutritionEntry({
                  date: today,
                  mealType,
                  foodName: foodName.trim(),
                  calories: Math.max(0, Number(cals) || 0),
                  proteinG: Math.max(0, Number(protein) || 0),
                  carbsG: Math.max(0, Number(carbs) || 0),
                  fatsG: Math.max(0, Number(fats) || 0),
                  waterMl: Math.max(0, Number(waterMl) || 0),
                });
                setFoodName('');
              }}
              className="grid grid-cols-2 sm:grid-cols-6 gap-2"
            >
              <select
                value={mealType}
                onChange={(e) => setMealType(e.target.value as NutritionEntry['mealType'])}
                className="glass-input sm:col-span-2 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
                <option value="hydration">Hydration</option>
              </select>
              <input
                type="text"
                required
                value={foodName}
                onChange={(e) => setFoodName(e.target.value)}
                placeholder="Meal or drink..."
                className="glass-input sm:col-span-4 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <input
                type="number"
                value={cals}
                onChange={(e) => setCals(e.target.value)}
                placeholder="kcal"
                className="glass-input rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
              />
              <input
                type="number"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                placeholder="Prot (g)"
                className="glass-input rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
              />
              <input
                type="number"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                placeholder="Carbs"
                className="glass-input rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
              />
              <input
                type="number"
                value={fats}
                onChange={(e) => setFats(e.target.value)}
                placeholder="Fats"
                className="glass-input rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
              />
              <input
                type="number"
                value={waterMl}
                onChange={(e) => setWaterMl(e.target.value)}
                placeholder="Water ml"
                className="glass-input rounded px-2 py-1.5 font-mono text-body-sm text-on-surface"
              />
              <button
                type="submit"
                className="glass-btn-emerald rounded px-3 py-1.5 font-label text-label-sm cursor-pointer"
              >
                + Log
              </button>
            </form>

            <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
              {data.nutritionEntries.slice(0, 8).map((n) => (
                <div
                  key={n.id}
                  className="glass-tint-slate rounded px-3 py-2 flex items-center justify-between text-body-sm"
                >
                  <div>
                    <span className="font-medium text-on-surface">{n.foodName}</span>
                    <span className="block text-[11px] font-mono text-on-surface-variant">
                      {n.date} · {n.calories} kcal · {n.proteinG}g P · {n.waterMl}ml
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteNutritionEntry(n.id)}
                    className="p-1 text-on-surface-variant hover:text-error cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Body Measurements + Sleep Recovery */}
          <div className="flex flex-col gap-gutter-md">
            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                Body Weight &amp; Composition Trend
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const w = Number(bodyWeightKg);
                  if (!Number.isFinite(w) || w <= 0) return;
                  addBodyMeasurement({
                    date: today,
                    weightKg: w,
                    bodyFatPct: Number(bodyFatPct) || undefined,
                  });
                  setBodyWeightKg('');
                  setBodyFatPct('');
                }}
                className="flex gap-2"
              >
                <input
                  type="number"
                  step="0.1"
                  required
                  value={bodyWeightKg}
                  onChange={(e) => setBodyWeightKg(e.target.value)}
                  placeholder="Weight (kg)"
                  className="glass-input flex-1 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <input
                  type="number"
                  step="0.1"
                  value={bodyFatPct}
                  onChange={(e) => setBodyFatPct(e.target.value)}
                  placeholder="Body Fat % (opt)"
                  className="glass-input w-32 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <button
                  type="submit"
                  className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  Log
                </button>
              </form>
              <LineTrendChart
                data={bodyWeightChart}
                valueFormatter={(v) => `${v.toFixed(1)} kg`}
                emptyLabel="Log body weight entries to track composition trend."
              />
            </section>

            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface flex items-center gap-2">
                <Moon className="w-4 h-4 text-primary" />
                Sleep &amp; Recovery Score
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addSleepLog({
                    date: today,
                    hoursSlept: Math.max(0, Number(sleepHours) || 7),
                    qualityScore: Math.min(10, Math.max(1, Number(sleepQuality) || 7)),
                    isRestDay: false,
                    notes: sleepNotes.trim(),
                  });
                  setSleepNotes('');
                  pushToast('Sleep & recovery logged.', 'success');
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                <input
                  type="number"
                  step="0.5"
                  value={sleepHours}
                  onChange={(e) => setSleepHours(e.target.value)}
                  placeholder="Hours slept"
                  className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={sleepQuality}
                  onChange={(e) => setSleepQuality(e.target.value)}
                  placeholder="Quality 1-10"
                  className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <button
                  type="submit"
                  className="glass-btn-primary rounded px-3 py-1.5 font-label text-label-sm cursor-pointer"
                >
                  Log Recovery
                </button>
                <input
                  type="text"
                  value={sleepNotes}
                  onChange={(e) => setSleepNotes(e.target.value)}
                  placeholder="Recovery notes (soreness, deep sleep, readiness...)"
                  className="glass-input sm:col-span-3 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
              </form>
              {data.sleepLogs.slice(0, 4).map((s) => (
                <div
                  key={s.id}
                  className="glass-tint-slate rounded px-3 py-2 flex items-center justify-between text-body-sm"
                >
                  <span className="text-on-surface">
                    {s.date} · {s.hoursSlept}h slept
                  </span>
                  <span className="font-mono text-primary">Readiness {s.qualityScore}/10</span>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
    </main>
  );
};
