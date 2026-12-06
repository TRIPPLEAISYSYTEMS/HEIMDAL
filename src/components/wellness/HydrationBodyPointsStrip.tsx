import React, { useEffect, useMemo, useState } from 'react';
import { Award, Bell, BellOff, Droplets, Scale, Sliders, Trophy } from 'lucide-react';
import { AchievementPointCategory } from '../../types/neuralTrack';
import { useHeimdalV2 } from '../../context/HeimdalV2Context';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  computeAchievementPointsTotals,
  summarizeHydrationProgress,
} from '../../lib/heimdalV2Helpers';
import { getTodayDateInput } from '../../lib/id';
import { LineTrendChart } from '../ui/SimpleCharts';

export const HydrationBodyPointsStrip: React.FC = () => {
  const {
    data,
    addNutritionEntry,
    addBodyMeasurement,
    updateHydrationConfig,
    pushNotification,
  } = useHeimdalV2();
  const { pushToast } = useWorkspace();

  const today = getTodayDateInput();
  const [showHydrationPrefs, setShowHydrationPrefs] = useState(false);
  const [targetMlInput, setTargetMlInput] = useState(String(data.hydrationConfig.dailyTargetMl || 3000));
  const [intervalMinsInput, setIntervalMinsInput] = useState(
    String(data.hydrationConfig.reminderIntervalMinutes || 120)
  );
  const [quickWeightKg, setQuickWeightKg] = useState('');
  const [targetWeightInput, setTargetWeightInput] = useState(
    data.hydrationConfig.targetBodyWeightKg ? String(data.hydrationConfig.targetBodyWeightKg) : ''
  );
  const [pointsFilter, setPointsFilter] = useState<'all' | AchievementPointCategory>('all');

  const hydrationStatus = useMemo(
    () => summarizeHydrationProgress(data.nutritionEntries, today, data.hydrationConfig),
    [data.nutritionEntries, today, data.hydrationConfig]
  );

  // Trigger periodic in-app hydration notification without spamming
  useEffect(() => {
    if (!hydrationStatus.shouldRemind) return;
    const nowIso = new Date().toISOString();
    updateHydrationConfig({ lastRemindedAt: nowIso });
    pushNotification({
      title: 'Daily Hydration Reminder',
      message: `Drink water: ${hydrationStatus.remainingMl} ml left to reach your ${hydrationStatus.targetMl} ml daily goal.`,
      category: 'wellness',
      severity: 'info',
      route: 'wellness',
    });
  }, [
    hydrationStatus.shouldRemind,
    hydrationStatus.remainingMl,
    hydrationStatus.targetMl,
    updateHydrationConfig,
    pushNotification,
  ]);

  const handleQuickWater = (ml: number) => {
    addNutritionEntry({
      date: today,
      mealType: 'hydration',
      foodName: `Water Intake (+${ml} ml)`,
      calories: 0,
      proteinG: 0,
      carbsG: 0,
      fatsG: 0,
      waterMl: ml,
    });
    const nextTotal = hydrationStatus.consumedMl + ml;
    const hitGoal = hydrationStatus.consumedMl < hydrationStatus.targetMl && nextTotal >= hydrationStatus.targetMl;
    updateHydrationConfig({ lastRemindedAt: new Date().toISOString(), snoozedUntil: undefined });
    pushToast(
      hitGoal
        ? `Hydration goal hit (${nextTotal} ml)! +50 pts awarded.`
        : `Logged +${ml} ml water (+10 pts).`,
      'success'
    );
  };

  const handleSnoozeReminder = () => {
    const snoozedUntil = new Date(Date.now() + 60 * 60_000).toISOString();
    updateHydrationConfig({ snoozedUntil });
    pushToast('Water reminder snoozed for 1 hour.', 'primary');
  };

  const sortedBodyMeasurements = useMemo(
    () =>
      [...data.bodyMeasurements].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      ),
    [data.bodyMeasurements]
  );

  const latestWeight =
    sortedBodyMeasurements.length > 0
      ? sortedBodyMeasurements[sortedBodyMeasurements.length - 1]
      : null;
  const previousWeight =
    sortedBodyMeasurements.length > 1
      ? sortedBodyMeasurements[sortedBodyMeasurements.length - 2]
      : null;
  const weightDelta =
    latestWeight && previousWeight
      ? Math.round((latestWeight.weightKg - previousWeight.weightKg) * 10) / 10
      : 0;

  const weightChartData = useMemo(
    () =>
      sortedBodyMeasurements.slice(-10).map((m) => ({
        label: m.date.slice(5),
        value: m.weightKg,
      })),
    [sortedBodyMeasurements]
  );

  const pointsSummary = useMemo(
    () => computeAchievementPointsTotals(data.achievementPointsLog),
    [data.achievementPointsLog]
  );

  const filteredPoints = useMemo(
    () =>
      pointsFilter === 'all'
        ? data.achievementPointsLog
        : data.achievementPointsLog.filter((p) => p.category === pointsFilter),
    [data.achievementPointsLog, pointsFilter]
  );

  return (
    <section className="flex flex-col gap-gutter-md">
      {/* Active Hydration Reminder Banner */}
      {data.hydrationConfig.reminderEnabled && !hydrationStatus.goalReached && (
        <div className="glass-tint-cyan rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-4 h-4 text-primary shrink-0" />
            <div className="text-body-sm">
              <strong className="text-on-surface">Daily Water Reminder:</strong>{' '}
              <span className="text-on-surface-variant">
                {hydrationStatus.consumedMl} / {hydrationStatus.targetMl} ml logged today — drink{' '}
                <strong className="font-mono text-primary">{hydrationStatus.remainingMl} ml</strong> more to hit your daily target.
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleQuickWater(250)}
              className="glass-btn-emerald px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
            >
              Drink +250ml
            </button>
            <button
              type="button"
              onClick={handleSnoozeReminder}
              className="glass-btn px-2.5 py-1.5 rounded font-label text-label-sm cursor-pointer text-on-surface-variant"
            >
              Snooze 1h
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        {/* Daily Water Tracker & Reminder Config */}
        <article className="glass-panel rounded-md p-4 flex flex-col gap-3">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Droplets className="w-4 h-4 text-primary" />
              <h2 className="font-headline text-headline-md text-on-surface">
                Daily Hydration &amp; Reminder
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateHydrationConfig({ reminderEnabled: !data.hydrationConfig.reminderEnabled })
                }
                className={`px-2.5 py-1 rounded font-label text-label-sm inline-flex items-center gap-1 cursor-pointer ${
                  data.hydrationConfig.reminderEnabled
                    ? 'glass-btn-cyan text-primary'
                    : 'glass-btn text-on-surface-variant'
                }`}
              >
                {data.hydrationConfig.reminderEnabled ? (
                  <Bell className="w-3.5 h-3.5" />
                ) : (
                  <BellOff className="w-3.5 h-3.5" />
                )}
                <span>{data.hydrationConfig.reminderEnabled ? 'Reminder On' : 'Paused'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHydrationPrefs((v) => !v)}
                aria-label="Configure daily water target"
                className="glass-btn p-1.5 rounded cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>
            </div>
          </header>

          {showHydrationPrefs && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateHydrationConfig({
                  dailyTargetMl: Math.max(500, Math.round(Number(targetMlInput) || 3000)),
                  reminderIntervalMinutes: Math.max(
                    15,
                    Math.round(Number(intervalMinsInput) || 120)
                  ),
                });
                setShowHydrationPrefs(false);
                pushToast('Daily hydration target & reminder schedule updated.', 'success');
              }}
              className="glass-tint-slate rounded p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end"
            >
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-label text-on-surface-variant">Daily Target (ml)</span>
                <input
                  type="number"
                  min={500}
                  step={100}
                  value={targetMlInput}
                  onChange={(e) => setTargetMlInput(e.target.value)}
                  className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-label text-on-surface-variant">Remind Every (mins)</span>
                <input
                  type="number"
                  min={15}
                  step={15}
                  value={intervalMinsInput}
                  onChange={(e) => setIntervalMinsInput(e.target.value)}
                  className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
              </label>
              <button
                type="submit"
                className="glass-btn-primary py-1.5 px-3 rounded font-label text-label-sm cursor-pointer"
              >
                Save Goal
              </button>
            </form>
          )}

          <div className="flex items-baseline justify-between gap-2">
            <div>
              <span className="font-display text-2xl font-mono text-on-surface tabular-nums">
                {hydrationStatus.consumedMl} ml
              </span>
              <span className="font-mono text-xs text-on-surface-variant ml-2">
                / {hydrationStatus.targetMl} ml daily goal
              </span>
            </div>
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                hydrationStatus.goalReached ? 'text-success' : 'text-primary'
              }`}
            >
              {hydrationStatus.pct}%
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                hydrationStatus.goalReached ? 'bg-success' : 'bg-primary'
              }`}
              style={{ width: `${hydrationStatus.pct}%` }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[250, 500, 750, 1000].map((ml) => (
              <button
                key={ml}
                type="button"
                onClick={() => handleQuickWater(ml)}
                className="glass-btn-cyan py-2 px-2.5 rounded font-mono text-xs cursor-pointer"
              >
                +{ml} ml
              </button>
            ))}
          </div>
          <span className="text-[11px] text-on-surface-variant">
            +10 pts per water log · +40 bonus pts on daily goal completion.
          </span>
        </article>

        {/* Body Weight Tracker */}
        <article className="glass-panel rounded-md p-4 flex flex-col gap-3">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-success" />
              <h2 className="font-headline text-headline-md text-on-surface">
                Body Weight Progress
              </h2>
            </div>
            {latestWeight ? (
              <span className="font-mono text-mono-sm text-success tabular-nums">
                {latestWeight.weightKg.toFixed(1)} kg
                {previousWeight && (
                  <span className="text-on-surface-variant ml-1.5">
                    ({weightDelta >= 0 ? `+${weightDelta}` : weightDelta} kg)
                  </span>
                )}
              </span>
            ) : (
              <span className="font-mono text-xs text-on-surface-variant">+15 pts per weigh-in</span>
            )}
          </header>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const kg = Number(quickWeightKg);
              if (!Number.isFinite(kg) || kg <= 0) return;
              addBodyMeasurement({
                date: today,
                weightKg: Math.round(kg * 10) / 10,
              });
              const targetKg = Number(targetWeightInput);
              if (Number.isFinite(targetKg) && targetKg > 0) {
                updateHydrationConfig({ targetBodyWeightKg: Math.round(targetKg * 10) / 10 });
              }
              setQuickWeightKg('');
              pushToast(`Body weight logged (${kg.toFixed(1)} kg) · +15 pts!`, 'success');
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-2"
          >
            <input
              type="number"
              step="0.1"
              min={20}
              required
              value={quickWeightKg}
              onChange={(e) => setQuickWeightKg(e.target.value)}
              placeholder="Current weight (kg)"
              className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
            />
            <input
              type="number"
              step="0.1"
              min={20}
              value={targetWeightInput}
              onChange={(e) => setTargetWeightInput(e.target.value)}
              placeholder="Goal kg (optional)"
              className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
            />
            <button
              type="submit"
              className="glass-btn-emerald py-1.5 px-3 rounded font-label text-label-sm cursor-pointer"
            >
              Log Weight (+15 pts)
            </button>
          </form>

          <LineTrendChart
            data={weightChartData}
            height={115}
            stroke="var(--heimdal-success)"
            valueFormatter={(v) => `${v.toFixed(1)} kg`}
            emptyLabel="Log your body weight to graph trend over time."
          />
        </article>
      </div>

      {/* Achievement Points Tracker & Activity Ledger */}
      <article className="glass-tint-amber rounded-md p-4 flex flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-warning" />
            <h2 className="font-headline text-headline-md text-on-surface">
              Wellness &amp; Achievement Points Ledger
            </h2>
          </div>
          <span className="font-mono text-mono-lg text-warning tabular-nums">
            {pointsSummary.totalPoints.toLocaleString()} pts logged
          </span>
        </header>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `All (${data.achievementPointsLog.length})` },
              { id: 'lift', label: `Lifts (${pointsSummary.byCategory.lift} pts)` },
              { id: 'lap_timer', label: `Laps (${pointsSummary.byCategory.lap_timer} pts)` },
              { id: 'body_weight', label: `Weight (${pointsSummary.byCategory.body_weight} pts)` },
              { id: 'hydration', label: `Water (${pointsSummary.byCategory.hydration} pts)` },
              { id: 'workout', label: `Workouts (${pointsSummary.byCategory.workout} pts)` },
              { id: 'habit', label: `Habits (${pointsSummary.byCategory.habit} pts)` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setPointsFilter(f.id)}
              className={`px-2.5 py-1 rounded text-[11px] font-label cursor-pointer ${
                pointsFilter === f.id ? 'glass-btn-amber text-warning' : 'glass-btn text-on-surface-variant'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredPoints.length === 0 ? (
          <div className="glass-tint-slate border-dashed rounded p-3 text-center text-body-sm text-on-surface-variant">
            Log lifts, increase weights, save lap sessions, record body weight, or hit water goals to track achievement points here.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
            {filteredPoints.slice(0, 20).map((entry) => (
              <div
                key={entry.id}
                className="glass-panel rounded px-3 py-2 flex items-center justify-between gap-2 text-body-sm"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Award className="w-3.5 h-3.5 text-warning shrink-0" />
                  <div className="min-w-0">
                    <span className="font-medium text-on-surface block truncate">{entry.title}</span>
                    <span className="text-[11px] font-mono text-on-surface-variant truncate block">
                      {entry.category.replace('_', ' ')} · {new Date(entry.createdAt).toLocaleString()}
                      {entry.detail ? ` · ${entry.detail}` : ''}
                    </span>
                  </div>
                </div>
                <span className="font-mono text-mono-sm text-success shrink-0 tabular-nums">
                  +{entry.points}
                </span>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
};
