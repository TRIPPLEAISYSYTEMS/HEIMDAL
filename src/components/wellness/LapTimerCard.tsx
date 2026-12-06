import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Flag, Pause, Play, RotateCcw, Save, Timer, Trash2 } from 'lucide-react';
import { LapSplit } from '../../types/neuralTrack';
import { useHeimdalV2 } from '../../context/HeimdalV2Context';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatLapDuration } from '../../lib/heimdalV2Helpers';

export const LapTimerCard: React.FC = () => {
  const { data, saveLapTimerSession, deleteLapTimerSession } = useHeimdalV2();
  const { pushToast } = useWorkspace();

  const [label, setLabel] = useState('Track Intervals');
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [laps, setLaps] = useState<LapSplit[]>([]);

  const startEpochRef = useRef<number | null>(null);
  const accumulatedRef = useRef<number>(0);

  useEffect(() => {
    if (!running) return;
    startEpochRef.current = Date.now();
    const interval = window.setInterval(() => {
      if (startEpochRef.current !== null) {
        setElapsedMs(accumulatedRef.current + (Date.now() - startEpochRef.current));
      }
    }, 50);
    return () => {
      if (startEpochRef.current !== null) {
        accumulatedRef.current += Date.now() - startEpochRef.current;
        startEpochRef.current = null;
      }
      window.clearInterval(interval);
    };
  }, [running]);

  const currentElapsed = elapsedMs;
  const lastTotal = laps.length > 0 ? laps[laps.length - 1].totalMs : 0;
  const currentSplitMs = Math.max(0, currentElapsed - lastTotal);

  const fastestSplitMs = useMemo(() => {
    if (laps.length === 0) return null;
    return laps.reduce((min, l) => Math.min(min, l.splitMs), laps[0].splitMs);
  }, [laps]);

  const handleToggleRun = () => {
    if (running) {
      if (startEpochRef.current !== null) {
        const nextTotal = accumulatedRef.current + (Date.now() - startEpochRef.current);
        accumulatedRef.current = nextTotal;
        startEpochRef.current = null;
        setElapsedMs(nextTotal);
      }
      setRunning(false);
    } else {
      setRunning(true);
    }
  };

  const handleRecordLap = () => {
    const nowTotal =
      running && startEpochRef.current !== null
        ? accumulatedRef.current + (Date.now() - startEpochRef.current)
        : elapsedMs;
    if (nowTotal <= 0) return;
    const prevTotal = laps.length > 0 ? laps[laps.length - 1].totalMs : 0;
    const splitMs = Math.max(1, nowTotal - prevTotal);
    setLaps((prev) => [
      ...prev,
      {
        index: prev.length + 1,
        splitMs,
        totalMs: nowTotal,
      },
    ]);
  };

  const handleReset = () => {
    setRunning(false);
    startEpochRef.current = null;
    accumulatedRef.current = 0;
    setElapsedMs(0);
    setLaps([]);
  };

  const handleSaveSession = () => {
    const finalTotal =
      running && startEpochRef.current !== null
        ? accumulatedRef.current + (Date.now() - startEpochRef.current)
        : elapsedMs;
    if (finalTotal <= 0 && laps.length === 0) return;
    const finalLaps =
      laps.length > 0
        ? laps
        : [{ index: 1, splitMs: finalTotal, totalMs: finalTotal }];
    saveLapTimerSession({
      label: label.trim() || 'Lap Timer Session',
      totalMs: finalTotal,
      laps: finalLaps,
    });
    pushToast(
      `Lap session saved (${finalLaps.length} lap${finalLaps.length === 1 ? '' : 's'}) · +25 pts!`,
      'success'
    );
    handleReset();
  };

  return (
    <article className="glass-panel rounded-md p-4 sm:p-gutter-lg flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Timer className="w-4 h-4 text-primary" />
          <h2 className="font-headline text-headline-md text-on-surface">
            Lap &amp; Split Timer
          </h2>
        </div>
        <span className="font-mono text-[11px] text-success">
          +25 pts per saved session
        </span>
      </header>

      <input
        type="text"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        aria-label="Lap session label"
        placeholder="Session label (e.g. 400m Laps, Cycling Splits...)"
        className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
      />

      <div className="glass-tint-cyan rounded-md p-4 flex flex-col items-center gap-1.5 text-center">
        <span className="font-display text-3xl sm:text-4xl font-mono text-on-surface tabular-nums tracking-tight">
          {formatLapDuration(currentElapsed)}
        </span>
        <span className="font-mono text-xs text-primary tabular-nums">
          Current Lap #{laps.length + 1}: {formatLapDuration(currentSplitMs)}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={handleToggleRun}
          className={`py-2 px-3 rounded font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            running ? 'glass-btn-amber' : 'glass-btn-emerald'
          }`}
        >
          {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{running ? 'Pause' : currentElapsed > 0 ? 'Resume' : 'Start'}</span>
        </button>

        <button
          type="button"
          onClick={handleRecordLap}
          disabled={currentElapsed <= 0}
          className="glass-btn-cyan py-2 px-3 rounded font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Flag className="w-3.5 h-3.5" />
          <span>Lap</span>
        </button>

        <button
          type="button"
          onClick={handleReset}
          disabled={currentElapsed === 0 && laps.length === 0}
          className="glass-btn py-2 px-3 rounded font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onClick={handleSaveSession}
          disabled={currentElapsed <= 0 && laps.length === 0}
          className="glass-btn-primary py-2 px-3 rounded font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save</span>
        </button>
      </div>

      {laps.length > 0 && (
        <div className="glass-tint-slate rounded p-2.5 max-h-40 overflow-y-auto">
          <table className="w-full text-left font-mono text-xs tabular-nums">
            <thead>
              <tr className="text-on-surface-variant border-b border-outline-variant">
                <th className="py-1 pr-2">Lap</th>
                <th className="py-1 pr-2">Split</th>
                <th className="py-1 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {[...laps].reverse().map((lap) => {
                const isBest = laps.length > 1 && fastestSplitMs === lap.splitMs;
                return (
                  <tr key={lap.index} className="border-b border-outline-variant/40">
                    <td className="py-1 pr-2 text-on-surface">
                      #{lap.index} {isBest ? '★' : ''}
                    </td>
                    <td className={`py-1 pr-2 ${isBest ? 'text-success font-semibold' : 'text-primary'}`}>
                      {formatLapDuration(lap.splitMs)}
                    </td>
                    <td className="py-1 text-right text-on-surface-variant">
                      {formatLapDuration(lap.totalMs)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data.lapTimerSessions.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant">
          <span className="font-label text-[11px] uppercase text-on-surface-variant">
            Saved Lap Sessions ({data.lapTimerSessions.length})
          </span>
          <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
            {data.lapTimerSessions.slice(0, 6).map((sess) => {
              const best =
                sess.laps.length > 0
                  ? Math.min(...sess.laps.map((l) => l.splitMs))
                  : sess.totalMs;
              return (
                <div
                  key={sess.id}
                  className="glass-tint-slate rounded px-3 py-2 flex items-center justify-between gap-2 text-body-sm"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-on-surface block truncate">
                      {sess.label}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-variant">
                      {sess.laps.length} lap{sess.laps.length === 1 ? '' : 's'} · Best {formatLapDuration(best)} ·{' '}
                      {new Date(sess.performedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-mono-sm text-primary tabular-nums">
                      {formatLapDuration(sess.totalMs)}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteLapTimerSession(sess.id)}
                      aria-label={`Delete lap session ${sess.label}`}
                      className="p-1 text-on-surface-variant hover:text-error cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
};
