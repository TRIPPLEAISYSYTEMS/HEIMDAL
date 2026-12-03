import React, { useState } from 'react';
import {
  Check,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { getTodayDateInput } from '../../lib/id';
import { HabitItem, HabitKind } from '../../types/neuralTrack';

interface HabitTrackerSectionProps {
  externalAddOpen?: boolean;
  onExternalAddHandled?: () => void;
}

export const HabitTrackerSection: React.FC<HabitTrackerSectionProps> = ({
  externalAddOpen = false,
  onExternalAddHandled,
}) => {
  const {
    state,
    addHabit,
    updateHabit,
    deleteHabit,
    logHabitWin,
    logHabitCravingResisted,
    resetHabitStreak,
  } = useWorkspace();

  const [showAddForm, setShowAddForm] = useState(false);
  const [filterKind, setFilterKind] = useState<'all' | HabitKind>('all');

  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<HabitKind>('build');
  const [newTarget, setNewTarget] = useState('');
  const [newTone, setNewTone] = useState<HabitItem['tone']>('success');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<HabitItem>>({});

  const isAddFormVisible = showAddForm || externalAddOpen;
  const today = getTodayDateInput();

  const filteredHabits = state.habits.filter((h) =>
    filterKind === 'all' ? true : h.kind === filterKind
  );

  const totalWins = state.habits.reduce((sum, h) => sum + h.winsCount, 0);
  const totalCravings = state.habits.reduce((sum, h) => sum + h.cravingsResisted, 0);

  const handleCloseAdd = () => {
    setShowAddForm(false);
    onExternalAddHandled?.();
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    addHabit({
      name: newName,
      kind: newKind,
      targetLabel: newTarget,
      tone: newTone,
    });
    setNewName('');
    setNewTarget('');
    setNewKind('build');
    setNewTone('success');
    handleCloseAdd();
  };

  const toneClasses = (tone: HabitItem['tone']) => {
    if (tone === 'warning') {
      return {
        border: 'border-warning/40',
        pill: 'bg-warning-container text-on-warning-container',
        accent: 'text-warning',
        btn: 'bg-warning text-on-warning',
      };
    }
    if (tone === 'primary') {
      return {
        border: 'border-primary/40',
        pill: 'bg-primary-container text-on-primary-container',
        accent: 'text-primary',
        btn: 'bg-primary text-on-primary',
      };
    }
    return {
      border: 'border-success/40',
      pill: 'bg-success-container text-on-success-container',
      accent: 'text-success',
      btn: 'bg-success text-on-success',
    };
  };

  return (
    <section
      id="habit-tracker-section"
      aria-label="Habit Tracker"
      className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline text-headline-md text-on-surface">
              Habit Tracker
            </h2>
            <span className="font-mono text-mono-sm text-success tabular-nums">
              {state.habits.length} habits · {totalWins} wins · {totalCravings} cravings beaten
            </span>
          </div>
          <p className="text-body-sm text-on-surface-variant">
            Track daily build habits and habits you are breaking with streaks, wins, and cravings resisted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {state.habits.length > 0 && (
            <div className="inline-flex items-center gap-1 p-0.5 rounded bg-surface-container-low border border-outline-variant">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'build', label: 'Build' },
                  { id: 'quit', label: 'Break' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterKind(tab.id)}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                    filterKind === tab.id
                      ? 'bg-primary-container text-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (isAddFormVisible) {
                handleCloseAdd();
              } else {
                setShowAddForm(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isAddFormVisible ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{isAddFormVisible ? 'Close' : 'Add Habit'}</span>
          </button>
        </div>
      </header>

      {isAddFormVisible && (
        <form
          onSubmit={handleAddSubmit}
          className="bg-surface-container-low border border-primary/40 rounded-md p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end"
        >
          <label className="flex flex-col gap-1 lg:col-span-4 min-w-0">
            <span className="text-[11px] font-label text-on-surface-variant">Habit Name</span>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Deep Reading 30m, No Late Sugar, Cold Shower..."
              className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 lg:col-span-2 min-w-0">
            <span className="text-[11px] font-label text-on-surface-variant">Type</span>
            <select
              value={newKind}
              onChange={(e) => {
                const kind = e.target.value as HabitKind;
                setNewKind(kind);
                setNewTone(kind === 'quit' ? 'success' : 'primary');
              }}
              className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="build">Build Habit</option>
              <option value="quit">Break / Abstain</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 lg:col-span-3 min-w-0">
            <span className="text-[11px] font-label text-on-surface-variant">
              Daily Cue / Target (optional)
            </span>
            <input
              type="text"
              value={newTarget}
              onChange={(e) => setNewTarget(e.target.value)}
              placeholder="e.g. 30m before sleep, Zero intake"
              className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 lg:col-span-1 min-w-0">
            <span className="text-[11px] font-label text-on-surface-variant">Accent</span>
            <select
              value={newTone}
              onChange={(e) => setNewTone(e.target.value as HabitItem['tone'])}
              className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="success">Green</option>
              <option value="primary">Cyan</option>
              <option value="warning">Amber</option>
            </select>
          </label>

          <div className="sm:col-span-2 lg:col-span-2 flex items-center gap-1.5">
            <button
              type="submit"
              className="flex-1 py-1.5 px-3 rounded bg-success text-on-success font-label text-label-sm hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              Save Habit
            </button>
            <button
              type="button"
              onClick={handleCloseAdd}
              className="py-1.5 px-2.5 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {state.habits.length === 0 ? (
        <div className="bg-surface-container-low border border-dashed border-outline-variant rounded-md p-6 text-center flex flex-col items-center gap-2.5">
          <Sparkles className="w-6 h-6 text-primary" />
          <p className="font-title text-title-sm text-on-surface">
            No habits tracked yet
          </p>
          <p className="text-body-sm text-on-surface-variant max-w-md">
            Add any daily discipline to build or bad habit to break. Log daily wins, beat cravings, and protect your best streaks.
          </p>
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add First Habit</span>
          </button>
        </div>
      ) : filteredHabits.length === 0 ? (
        <div className="bg-surface-container-low border border-dashed border-outline-variant rounded-md p-5 text-center">
          <span className="text-body-sm text-on-surface-variant">
            No {filterKind === 'build' ? 'build' : 'break/abstain'} habits match this filter.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md">
          {filteredHabits.map((habit) => {
            const styles = toneClasses(habit.tone);
            const checkedToday = habit.lastCheckedDate === today;
            const isEditing = editingId === habit.id;

            if (isEditing) {
              return (
                <form
                  key={habit.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateHabit(habit.id, {
                      name: editForm.name?.trim() || habit.name,
                      kind: editForm.kind ?? habit.kind,
                      targetLabel: editForm.targetLabel?.trim() || undefined,
                      tone: editForm.tone ?? habit.tone,
                      streakDays: Number(editForm.streakDays ?? habit.streakDays),
                      bestStreakDays: Number(editForm.bestStreakDays ?? habit.bestStreakDays),
                      winsCount: Number(editForm.winsCount ?? habit.winsCount),
                      cravingsResisted: Number(
                        editForm.cravingsResisted ?? habit.cravingsResisted
                      ),
                    });
                    setEditingId(null);
                  }}
                  className="bg-surface-container-low border border-primary/50 rounded-md p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm text-primary uppercase">
                      Edit Habit
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel habit edit"
                      className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <input
                    type="text"
                    required
                    value={editForm.name ?? ''}
                    onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Habit name"
                    className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editForm.kind ?? habit.kind}
                      onChange={(e) =>
                        setEditForm((f) => ({ ...f, kind: e.target.value as HabitKind }))
                      }
                      className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    >
                      <option value="build">Build</option>
                      <option value="quit">Break / Abstain</option>
                    </select>
                    <select
                      value={editForm.tone ?? habit.tone}
                      onChange={(e) =>
                        setEditForm((f) => ({ ...f, tone: e.target.value as HabitItem['tone'] }))
                      }
                      className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    >
                      <option value="success">Green</option>
                      <option value="primary">Cyan</option>
                      <option value="warning">Amber</option>
                    </select>
                  </div>

                  <input
                    type="text"
                    value={editForm.targetLabel ?? ''}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, targetLabel: e.target.value }))
                    }
                    placeholder="Target / Cue (optional)"
                    className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-label text-on-surface-variant">Streak (d)</span>
                      <input
                        type="number"
                        min={0}
                        value={editForm.streakDays ?? 0}
                        onChange={(e) =>
                          setEditForm((f) => ({ ...f, streakDays: Number(e.target.value) }))
                        }
                        className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2 py-1 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-label text-on-surface-variant">Best (d)</span>
                      <input
                        type="number"
                        min={0}
                        value={editForm.bestStreakDays ?? 0}
                        onChange={(e) =>
                          setEditForm((f) => ({ ...f, bestStreakDays: Number(e.target.value) }))
                        }
                        className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2 py-1 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-label text-on-surface-variant">Wins</span>
                      <input
                        type="number"
                        min={0}
                        value={editForm.winsCount ?? 0}
                        onChange={(e) =>
                          setEditForm((f) => ({ ...f, winsCount: Number(e.target.value) }))
                        }
                        className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2 py-1 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-label text-on-surface-variant">Cravings</span>
                      <input
                        type="number"
                        min={0}
                        value={editForm.cravingsResisted ?? 0}
                        onChange={(e) =>
                          setEditForm((f) => ({
                            ...f,
                            cravingsResisted: Number(e.target.value),
                          }))
                        }
                        className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2 py-1 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        deleteHabit(habit.id);
                        setEditingId(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container border border-outline-variant text-warning hover:border-warning font-label text-label-sm cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <article
                key={habit.id}
                className={`group bg-surface-container-low border ${styles.border} rounded-md p-3.5 flex flex-col justify-between gap-3`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-sm font-label text-[11px] uppercase ${styles.pill}`}>
                        {habit.kind === 'quit' ? 'Break' : 'Build'}
                      </span>
                      {habit.targetLabel && (
                        <span className="font-mono text-[11px] text-on-surface-variant truncate max-w-[160px]">
                          {habit.targetLabel}
                        </span>
                      )}
                    </div>
                    <h3 className="font-title text-title-sm text-on-surface break-words">
                      {habit.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => resetHabitStreak(habit.id)}
                      title="Reset current streak (best streak preserved)"
                      aria-label={`Reset streak for ${habit.name}`}
                      className="p-1.5 rounded text-on-surface-variant hover:text-warning hover:bg-surface-container transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(habit.id);
                        setEditForm({ ...habit });
                      }}
                      title="Edit habit"
                      aria-label={`Edit ${habit.name}`}
                      className="p-1.5 rounded text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteHabit(habit.id)}
                      title="Delete habit"
                      aria-label={`Delete ${habit.name}`}
                      className="p-1.5 rounded text-on-surface-variant hover:text-warning hover:bg-surface-container transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-surface-container border border-outline-variant rounded p-2 flex flex-col">
                    <span className="inline-flex items-center gap-1 text-[10px] font-label text-on-surface-variant uppercase">
                      <Flame className={`w-3 h-3 ${styles.accent}`} />
                      Streak
                    </span>
                    <span className="font-mono text-mono-md text-on-surface tabular-nums">
                      {habit.streakDays}d
                    </span>
                    <span className="font-mono text-[10px] text-on-surface-variant tabular-nums">
                      Best {habit.bestStreakDays}d
                    </span>
                  </div>

                  <div className="bg-surface-container border border-outline-variant rounded p-2 flex flex-col">
                    <span className="inline-flex items-center gap-1 text-[10px] font-label text-on-surface-variant uppercase">
                      <Trophy className="w-3 h-3 text-warning" />
                      Wins
                    </span>
                    <span className="font-mono text-mono-md text-on-surface tabular-nums">
                      {habit.winsCount}
                    </span>
                    <span className="font-mono text-[10px] text-on-surface-variant">
                      {checkedToday ? 'Won today' : 'Pending'}
                    </span>
                  </div>

                  <div className="bg-surface-container border border-outline-variant rounded p-2 flex flex-col">
                    <span className="inline-flex items-center gap-1 text-[10px] font-label text-on-surface-variant uppercase">
                      <ShieldCheck className="w-3 h-3 text-success" />
                      Cravings
                    </span>
                    <span className="font-mono text-mono-md text-on-surface tabular-nums">
                      {habit.cravingsResisted}
                    </span>
                    <span className="font-mono text-[10px] text-on-surface-variant">
                      Resisted
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => logHabitWin(habit.id)}
                    className={`w-full py-2 px-3 rounded font-label text-label-sm inline-flex items-center justify-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap ${
                      checkedToday
                        ? 'bg-surface-container-highest border border-success/50 text-success hover:border-success'
                        : `${styles.btn} hover:opacity-90`
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{checkedToday ? 'Won Today (+1)' : 'Log Win (+1d)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => logHabitCravingResisted(habit.id)}
                    className="w-full py-2 px-3 rounded bg-surface-container border border-outline-variant text-on-surface hover:border-success/50 hover:text-success font-label text-label-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Craving Beaten (+1)</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
