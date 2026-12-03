import React, { useState } from 'react';
import { Bell, CheckSquare, Pencil, Plus, Square, Trash2 } from 'lucide-react';
import { GoogleTaskItem, GoogleTaskList } from '../../lib/googleWorkspaceApi';
import { getTodayDateInput } from '../../lib/id';

interface GoogleTasksPanelProps {
  taskLists: GoogleTaskList[];
  selectedTaskListId: string;
  onSelectTaskList: (id: string) => void;
  tasks: GoogleTaskItem[];
  mutating: boolean;
  onAddGoogleTask: (opts: {
    title: string;
    notes?: string;
    dueIso?: string;
    listId?: string;
  }) => Promise<GoogleTaskItem | null>;
  onRequestToggleTask: (task: GoogleTaskItem) => void;
  onRequestEditTask: (task: GoogleTaskItem, updates: { title: string; notes: string }) => void;
  onRequestDeleteTask: (task: GoogleTaskItem) => void;
  onPrefillCalendarReminder: (title: string, description: string) => void;
}

export const GoogleTasksPanel: React.FC<GoogleTasksPanelProps> = ({
  taskLists,
  selectedTaskListId,
  onSelectTaskList,
  tasks,
  mutating,
  onAddGoogleTask,
  onRequestToggleTask,
  onRequestEditTask,
  onRequestDeleteTask,
  onPrefillCalendarReminder,
}) => {
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(getTodayDateInput());
  const [taskNotes, setTaskNotes] = useState('');

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskNotes, setEditTaskNotes] = useState('');

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const dueIso = taskDueDate ? `${taskDueDate}T00:00:00.000Z` : undefined;
    const created = await onAddGoogleTask({
      title: taskTitle,
      notes: taskNotes,
      dueIso,
      listId: selectedTaskListId,
    });
    if (created) {
      setTaskTitle('');
      setTaskNotes('');
    }
  };

  return (
    <section className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckSquare className="w-5 h-5 text-primary" />
          <h2 className="font-headline text-headline-md text-on-surface">Google Tasks</h2>
        </div>
        {taskLists.length > 0 && (
          <select
            value={selectedTaskListId}
            onChange={(e) => onSelectTaskList(e.target.value)}
            aria-label="Select Google Task list"
            className="bg-surface-container-low border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
          >
            {taskLists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.title}
              </option>
            ))}
          </select>
        )}
      </header>

      <form
        onSubmit={handleCreateTask}
        className="bg-surface-container-low border border-primary/35 rounded p-3 flex flex-col gap-2.5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            placeholder="New Google Task title..."
            className="w-full min-w-0 sm:col-span-2 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
          />
          <input
            type="date"
            value={taskDueDate}
            onChange={(e) => setTaskDueDate(e.target.value)}
            aria-label="Task due date"
            className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            value={taskNotes}
            onChange={(e) => setTaskNotes(e.target.value)}
            placeholder="Optional task notes..."
            className="w-full sm:flex-1 min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={mutating}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Add Google Task</span>
          </button>
        </div>
      </form>

      <div className="flex flex-col gap-2 max-h-[460px] overflow-y-auto pr-1">
        {tasks.length === 0 ? (
          <div className="bg-surface-container-low border border-dashed border-outline-variant rounded p-5 text-center text-body-sm text-on-surface-variant">
            No tasks in this Google Task list yet. Create one above.
          </div>
        ) : (
          tasks.map((task) => {
            const isCompleted = task.status === 'completed';
            if (editingTaskId === task.id) {
              return (
                <form
                  key={task.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editTaskTitle.trim()) return;
                    onRequestEditTask(task, {
                      title: editTaskTitle.trim(),
                      notes: editTaskNotes.trim(),
                    });
                    setEditingTaskId(null);
                  }}
                  className="bg-surface-container-high border border-primary/45 rounded p-3 flex flex-col gap-2"
                >
                  <input
                    type="text"
                    value={editTaskTitle}
                    onChange={(e) => setEditTaskTitle(e.target.value)}
                    className="bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    value={editTaskNotes}
                    onChange={(e) => setEditTaskNotes(e.target.value)}
                    placeholder="Notes..."
                    className="bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingTaskId(null)}
                      className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                    >
                      Review &amp; Save
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <div
                key={task.id}
                className="group bg-surface-container-low border border-outline-variant rounded p-3 flex items-start justify-between gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => onRequestToggleTask(task)}
                  aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
                  className="mt-0.5 text-primary hover:text-success cursor-pointer shrink-0"
                >
                  {isCompleted ? (
                    <CheckSquare className="w-4 h-4 text-success" />
                  ) : (
                    <Square className="w-4 h-4 text-on-surface-variant" />
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <p
                    className={`text-body-md ${
                      isCompleted ? 'line-through text-on-surface-variant' : 'text-on-surface'
                    }`}
                  >
                    {task.title}
                  </p>
                  {task.notes && (
                    <p className="text-body-sm text-on-surface-variant truncate">{task.notes}</p>
                  )}
                  {task.due && (
                    <span className="inline-block mt-1 font-mono text-mono-sm text-primary">
                      Due {task.due.slice(0, 10)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPrefillCalendarReminder(task.title, task.notes ?? '')}
                    title="Prefill Calendar Reminder from this task"
                    aria-label={`Schedule Calendar reminder for ${task.title}`}
                    className="p-1.5 rounded text-on-surface-variant hover:text-primary cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTaskId(task.id);
                      setEditTaskTitle(task.title);
                      setEditTaskNotes(task.notes ?? '');
                    }}
                    aria-label={`Edit ${task.title}`}
                    className="p-1.5 rounded text-on-surface-variant hover:text-primary cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteTask(task)}
                    aria-label={`Delete ${task.title}`}
                    className="p-1.5 rounded text-on-surface-variant hover:text-warning cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
