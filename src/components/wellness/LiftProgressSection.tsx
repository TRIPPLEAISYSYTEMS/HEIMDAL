import React, { useMemo } from 'react';
import { Award, TrendingUp, Dumbbell } from 'lucide-react';
import { LiftEntry } from '../../types/neuralTrack';
import { useHeimdalV2 } from '../../context/HeimdalV2Context';
import { buildExerciseProgressTimeline } from '../../lib/heimdalV2Helpers';
import { LineTrendChart } from '../ui/SimpleCharts';

interface LiftProgressSectionProps {
  lifts: LiftEntry[];
  selectedExercise: string;
  onSelectExercise: (name: string) => void;
}

export const LiftProgressSection: React.FC<LiftProgressSectionProps> = ({
  lifts,
  selectedExercise,
  onSelectExercise,
}) => {
  const { data } = useHeimdalV2();

  const availableExercises = useMemo(() => {
    const names = new Set<string>();
    for (const l of lifts) {
      if (l.name.trim()) names.add(l.name.trim());
    }
    for (const h of data.liftProgressHistory) {
      if (h.exerciseName.trim()) names.add(h.exerciseName.trim());
    }
    for (const w of data.workouts) {
      for (const s of w.sets) {
        if (s.exerciseName.trim()) names.add(s.exerciseName.trim());
      }
    }
    return Array.from(names);
  }, [lifts, data.liftProgressHistory, data.workouts]);

  const activeExercise = useMemo(() => {
    if (selectedExercise && availableExercises.some((n) => n.toLowerCase() === selectedExercise.toLowerCase())) {
      return selectedExercise;
    }
    return availableExercises[0] ?? '';
  }, [availableExercises, selectedExercise]);

  const timeline = useMemo(() => {
    if (!activeExercise) return [];
    const base = buildExerciseProgressTimeline(data.liftProgressHistory, data.workouts, activeExercise);
    if (base.length > 0) return base;
    const currentLift = lifts.find((l) => l.name.trim().toLowerCase() === activeExercise.toLowerCase());
    if (!currentLift) return [];
    return [
      {
        id: `baseline-${currentLift.id}`,
        liftId: currentLift.id,
        exerciseName: currentLift.name,
        weightKg: currentLift.weightKg,
        sets: currentLift.sets,
        reps: currentLift.reps,
        deltaKg: 0,
        isPr: true,
        note: 'Current tracked baseline',
        recordedAt: new Date().toISOString(),
      },
    ];
  }, [activeExercise, data.liftProgressHistory, data.workouts, lifts]);

  const chartData = useMemo(
    () =>
      timeline.map((entry, idx) => ({
        label:
          timeline.length <= 4
            ? `#${idx + 1} (${entry.recordedAt.slice(5, 10)})`
            : entry.recordedAt.slice(5, 10),
        value: entry.weightKg,
      })),
    [timeline]
  );

  const summary = useMemo(() => {
    if (timeline.length === 0) {
      return { startKg: 0, currentKg: 0, netGainKg: 0, peakKg: 0 };
    }
    const startKg = timeline[0].weightKg;
    const currentKg = timeline[timeline.length - 1].weightKg;
    const peakKg = timeline.reduce((m, item) => Math.max(m, item.weightKg), 0);
    return {
      startKg,
      currentKg,
      netGainKg: Math.round((currentKg - startKg) * 10) / 10,
      peakKg,
    };
  }, [timeline]);

  return (
    <article className="glass-tint-cyan rounded-md p-4 sm:p-gutter-lg flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-primary" />
          <h2 className="font-headline text-headline-md text-on-surface">
            Strength Progress Graph &amp; Timeline
          </h2>
        </div>

        {availableExercises.length > 0 && (
          <select
            value={activeExercise}
            onChange={(e) => onSelectExercise(e.target.value)}
            aria-label="Select exercise for progress graph"
            className="glass-input rounded px-2.5 py-1 text-body-sm text-on-surface max-w-[220px]"
          >
            {availableExercises.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
      </header>

      {availableExercises.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {availableExercises.slice(0, 6).map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => onSelectExercise(name)}
              className={`px-2.5 py-1 rounded text-[11px] font-label cursor-pointer ${
                name.toLowerCase() === activeExercise.toLowerCase()
                  ? 'glass-btn-cyan text-primary'
                  : 'glass-btn text-on-surface-variant'
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {!activeExercise || timeline.length === 0 ? (
        <div className="glass-tint-slate border-dashed rounded p-4 text-center text-body-sm text-on-surface-variant">
          Add a lift exercise and update its weight over time to see your progression graph and milestone timeline.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="glass-panel rounded p-2.5">
              <span className="text-[10px] font-label uppercase text-on-surface-variant block">
                Current
              </span>
              <span className="font-mono text-mono-sm text-primary tabular-nums">
                {summary.currentKg} kg
              </span>
            </div>
            <div className="glass-panel rounded p-2.5">
              <span className="text-[10px] font-label uppercase text-on-surface-variant block">
                Peak PR
              </span>
              <span className="font-mono text-mono-sm text-warning tabular-nums">
                {summary.peakKg} kg
              </span>
            </div>
            <div className="glass-panel rounded p-2.5">
              <span className="text-[10px] font-label uppercase text-on-surface-variant block">
                Total Gain
              </span>
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  summary.netGainKg >= 0 ? 'text-success' : 'text-warning'
                }`}
              >
                {summary.netGainKg >= 0 ? `+${summary.netGainKg}` : summary.netGainKg} kg
              </span>
            </div>
            <div className="glass-panel rounded p-2.5">
              <span className="text-[10px] font-label uppercase text-on-surface-variant block">
                Checkpoints
              </span>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                {timeline.length} log{timeline.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          <LineTrendChart
            data={chartData}
            height={150}
            stroke="var(--heimdal-primary)"
            valueFormatter={(v) => `${v} kg`}
            emptyLabel="Update lift weight to plot strength trend."
          />

          <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
            {[...timeline].reverse().map((item, idx) => (
              <div
                key={item.id}
                className="glass-tint-slate rounded p-2.5 flex items-center justify-between gap-2 text-body-sm"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-6 h-6 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0 mt-0.5">
                    {item.isPr ? <Award className="w-3.5 h-3.5 text-warning" /> : <Dumbbell className="w-3 h-3" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-on-surface tabular-nums">
                        {item.weightKg} kg
                      </span>
                      <span className="font-mono text-[11px] text-on-surface-variant">
                        · {item.sets}×{item.reps}
                      </span>
                      {item.deltaKg !== 0 && (
                        <span
                          className={`font-mono text-[11px] px-1.5 py-0.2 rounded ${
                            item.deltaKg > 0
                              ? 'bg-success-container text-success'
                              : 'bg-warning-container text-warning'
                          }`}
                        >
                          {item.deltaKg > 0 ? `+${item.deltaKg}` : item.deltaKg} kg
                        </span>
                      )}
                      {item.isPr && idx === 0 && (
                        <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-warning-container text-warning">
                          PR
                        </span>
                      )}
                    </div>
                    <span className="block text-[11px] text-on-surface-variant truncate">
                      {new Date(item.recordedAt).toLocaleString()}
                      {item.note ? ` · ${item.note}` : ''}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </article>
  );
};
