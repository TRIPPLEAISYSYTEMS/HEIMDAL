import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Link2,
  ExternalLink,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  CheckSquare,
  CalendarClock,
  AlarmClock,
  Upload,
  Download,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAuth } from '../context/AuthContext';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { GoogleSignInButton } from './GoogleSignInButton';
import { AttachmentPreviewModal } from './attachments/AttachmentPreviewModal';
import {
  ATTACHMENT_FILE_ACCEPT,
  getAttachmentBlob,
  normalizeExternalUrl,
} from '../lib/attachmentStorage';
import { safeHttpsUrl } from '../lib/workspaceSync';
import type { AttachmentItem } from '../types/neuralTrack';

function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDefaultTimeString(offsetMinutes = 30): string {
  const d = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const ContextDrawer: React.FC = () => {
  const {
    state,
    updatePriorityTask,
    toggleSubtask,
    addSubtask,
    deleteSubtask,
    addAttachment,
    addTaskFileAttachment,
    deleteAttachment,
    cycleReminderState,
    updateScratchpad,
    pushToast,
    setActiveRoute,
  } = useWorkspace();

  const { supabaseConfigured, user } = useAuth();
  const {
    needsGoogleAuth,
    googleLoading,
    googleMutating,
    connectGoogleWorkspace,
    addGoogleTask,
    scheduleCalendarReminder,
    addPlatformAlarm,
  } = useGoogleWorkspace();

  const [newSubtask, setNewSubtask] = useState('');
  const [editingTask, setEditingTask] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDuration, setEditDuration] = useState('');

  const [showAddAttachment, setShowAddAttachment] = useState(false);
  const [attName, setAttName] = useState('');
  const [attMeta, setAttMeta] = useState('');
  const [attType, setAttType] = useState<'file' | 'link'>('link');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentItem | null>(null);
  const taskFileInputRef = useRef<HTMLInputElement | null>(null);

  const [showQuickScheduler, setShowQuickScheduler] = useState(false);
  const [schedDate, setSchedDate] = useState(() => getTodayDateString());
  const [schedTime, setSchedTime] = useState(() => getDefaultTimeString(30));
  const [schedLeadMins, setSchedLeadMins] = useState(15);
  const [schedPlatformAlarm, setSchedPlatformAlarm] = useState(true);

  const selectedTask =
    state.priorityTasks.find((t) => t.id === state.selectedTaskId) ||
    state.priorityTasks[0];

  useEffect(() => {
    setEditingTask(false);
    setShowAddAttachment(false);
    setShowQuickScheduler(false);
    setPreviewAttachment(null);
  }, [selectedTask?.id]);

  if (!state.drawerOpen) return null;

  if (!selectedTask) {
    return (
      <aside className="w-full xl:w-[320px] shrink-0 bg-surface-container-low border-t xl:border-t-0 xl:border-l border-outline-variant p-4 sm:p-gutter-lg flex flex-col justify-center items-center text-center gap-2 min-h-[220px]">
        <span className="font-label text-label-sm text-primary uppercase tracking-wider">
          Task Context
        </span>
        <p className="text-body-sm text-on-surface-variant max-w-[230px]">
          Add or select a priority task to manage subtasks, reminders, attachments, and scratchpad notes.
        </p>
      </aside>
    );
  }

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtask.trim()) return;
    addSubtask(selectedTask.id, newSubtask);
    setNewSubtask('');
  };

  const handleSaveTaskEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    updatePriorityTask(selectedTask.id, {
      title: editTitle.trim(),
      duration: editDuration.trim() || selectedTask.duration,
    });
    setEditingTask(false);
  };

  const handleAddAttachment = (e: React.FormEvent) => {
    e.preventDefault();
    if (attType === 'file') {
      taskFileInputRef.current?.click();
      return;
    }
    if (!attName.trim()) return;
    const normalizedUrl = attMeta.trim() ? normalizeExternalUrl(attMeta) : '';
    addAttachment(selectedTask.id, attName, normalizedUrl || attMeta, 'link');
    setAttName('');
    setAttMeta('');
    setShowAddAttachment(false);
  };

  const handleTaskFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingFile(true);
    try {
      let uploadedAny = false;
      for (const file of Array.from(fileList)) {
        const ok = await addTaskFileAttachment(selectedTask.id, file);
        if (ok) uploadedAny = true;
      }
      if (uploadedAny) {
        setShowAddAttachment(false);
      }
    } finally {
      setUploadingFile(false);
      if (taskFileInputRef.current) {
        taskFileInputRef.current.value = '';
      }
    }
  };

  const handleDownloadTaskFile = async (att: AttachmentItem) => {
    if (!att.storageKey) {
      pushToast(`${att.name} (${att.meta})`, 'primary');
      return;
    }
    const record = await getAttachmentBlob(
      att.storageKey,
      att.storagePath,
      user?.uid ?? null,
      att.name,
      att.mimeType
    );
    if (!record) {
      setPreviewAttachment(att);
      return;
    }
    const url = URL.createObjectURL(record.blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = att.name;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <aside className="w-full xl:w-[320px] shrink-0 bg-surface-container-low border-t xl:border-t-0 xl:border-l border-outline-variant p-4 sm:p-gutter-lg flex flex-col gap-5">
      <div className="border-b border-outline-variant pb-3">
        {editingTask ? (
          <form onSubmit={handleSaveTaskEdit} className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-primary uppercase tracking-wider">
              Edit Task Details
            </span>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Task title..."
              className="bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={editDuration}
                onChange={(e) => setEditDuration(e.target.value)}
                placeholder="Duration (e.g. 45m)"
                className="flex-1 bg-surface-container border border-outline-variant rounded px-2.5 py-1 font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Save task edit"
                className="inline-flex items-center justify-center w-7 h-7 rounded bg-primary text-on-primary cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setEditingTask(false)}
                aria-label="Cancel task edit"
                className="inline-flex items-center justify-center w-7 h-7 rounded bg-surface-container border border-outline-variant text-on-surface-variant cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col min-w-0">
              <span className="font-label text-label-sm text-primary uppercase tracking-wider">
                Task Context
              </span>
              <h2 className="font-title text-title-sm text-on-surface truncate">
                {selectedTask.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditTitle(selectedTask.title);
                setEditDuration(selectedTask.duration);
                setEditingTask(true);
              }}
              aria-label="Edit selected task"
              title="Edit task title & duration"
              className="inline-flex items-center justify-center w-7 h-7 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/40 shrink-0 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Subtask Checklist */}
      <fieldset className="flex flex-col gap-2.5">
        <legend className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider mb-1">
          Subtask Checklist
        </legend>
        {selectedTask.subtasks.map((sub) => (
          <div key={sub.id} className="group flex items-center justify-between gap-2">
            <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
              <input
                type="checkbox"
                checked={sub.completed}
                onChange={() => toggleSubtask(selectedTask.id, sub.id)}
                className="w-4 h-4 rounded-sm bg-surface-container border-outline text-primary accent-primary focus:ring-primary cursor-pointer shrink-0"
              />
              <span
                className={`text-body-sm transition-colors truncate ${
                  sub.completed
                    ? 'text-on-surface-variant line-through'
                    : 'text-on-surface'
                }`}
              >
                {sub.title}
              </span>
            </label>
            <button
              type="button"
              onClick={() => deleteSubtask(selectedTask.id, sub.id)}
              aria-label={`Delete subtask ${sub.title}`}
              className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-warning p-1.5 lg:p-0.5 rounded cursor-pointer transition-opacity shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        <form onSubmit={handleAddSubtask} className="flex items-center gap-1.5 mt-1">
          <input
            type="text"
            value={newSubtask}
            onChange={(e) => setNewSubtask(e.target.value)}
            placeholder="Add subtask..."
            className="flex-1 bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Add subtask"
            className="inline-flex items-center justify-center w-7 h-7 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </form>
      </fieldset>

      {/* Smart Escalating Reminders */}
      <div className="flex flex-col gap-2 pt-3 border-t border-outline-variant">
        <span className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
          Escalating Reminders
        </span>
        <div className="grid grid-cols-3 gap-2">
          {selectedTask.reminders.map((rem) => {
            const cls =
              rem.state === 'active'
                ? 'bg-warning-container border-warning/40 text-on-warning-container'
                : rem.state === 'done'
                ? 'bg-surface-container border-outline-variant text-on-surface-variant'
                : 'bg-surface-container border-outline-variant text-on-surface';
            return (
              <button
                key={rem.id}
                type="button"
                onClick={() => cycleReminderState(selectedTask.id, rem.id)}
                title="Click to cycle reminder status"
                className={`text-center py-1.5 rounded-sm border font-mono text-mono-sm cursor-pointer transition-colors hover:border-primary/40 ${cls}`}
              >
                {rem.label}
              </button>
            );
          })}
        </div>

        {/* Google Tasks & Calendar / Alarm Quick Actions */}
        <div className="mt-1.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-[11px] text-primary uppercase tracking-wider">
              Google Sync &amp; Alarms
            </span>
            <button
              type="button"
              onClick={() => setActiveRoute('calendar-tasks')}
              className="text-[11px] font-mono text-on-surface-variant hover:text-primary hover:underline cursor-pointer"
            >
              Open Full View
            </button>
          </div>

          {needsGoogleAuth ? (
            <div className="bg-surface-container border border-outline-variant rounded p-2.5 flex flex-col gap-2">
              <p className="text-[12px] text-on-surface-variant">
                Connect Google via Supabase Auth to push this task or sync Calendar reminders. You can also set an instant in-app alarm.
              </p>
              {!supabaseConfigured && (
                <p className="text-[11px] text-warning">
                  Requires <code className="font-mono">VITE_SUPABASE_URL</code> &amp;{' '}
                  <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>.
                </p>
              )}
              <GoogleSignInButton
                onClick={() => void connectGoogleWorkspace()}
                loading={googleLoading}
                label="Connect Google"
              />
              <button
                type="button"
                onClick={() => {
                  const targetIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();
                  addPlatformAlarm(selectedTask.title, targetIso, false);
                }}
                className="w-full min-h-[34px] px-2.5 py-1.5 rounded bg-warning-container/70 border border-warning/40 text-on-warning-container hover:border-warning font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <AlarmClock className="w-3.5 h-3.5" />
                <span>Quick +15m Alarm</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={googleMutating}
                  onClick={() => {
                    void addGoogleTask({
                      title: selectedTask.title,
                      notes: selectedTask.scratchpad?.trim()
                        ? `${selectedTask.tag} (${selectedTask.duration}) — ${selectedTask.scratchpad.trim()}`
                        : `Heimdal ${selectedTask.tag} task (${selectedTask.duration})`,
                    });
                  }}
                  className="min-h-[34px] px-2.5 py-1.5 rounded bg-surface-container border border-outline-variant hover:border-primary/50 text-on-surface font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="truncate">Google Task</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQuickScheduler((prev) => !prev)}
                  className={`min-h-[34px] px-2.5 py-1.5 rounded border font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    showQuickScheduler
                      ? 'bg-primary-container border-primary/50 text-primary'
                      : 'bg-surface-container border-outline-variant hover:border-success/50 text-on-surface'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5 text-success shrink-0" />
                  <span className="truncate">Calendar Alarm</span>
                </button>
              </div>

              {showQuickScheduler && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const start = new Date(`${schedDate}T${schedTime}:00`);
                    if (Number.isNaN(start.getTime())) return;
                    const end = new Date(start.getTime() + 30 * 60 * 1000);
                    const created = await scheduleCalendarReminder({
                      summary: selectedTask.title,
                      description:
                        selectedTask.scratchpad?.trim() ||
                        `Scheduled from Heimdal (${selectedTask.tag} · ${selectedTask.duration})`,
                      startIso: start.toISOString(),
                      endIso: end.toISOString(),
                      overrides: [{ method: 'popup', minutes: schedLeadMins }],
                      alsoRingPlatformAlarm: schedPlatformAlarm,
                    });
                    if (created) {
                      setShowQuickScheduler(false);
                    }
                  }}
                  className="bg-surface-container border border-success/40 rounded p-2.5 flex flex-col gap-2"
                >
                  <div className="grid grid-cols-1 gap-1.5">
                    <input
                      type="date"
                      required
                      value={schedDate}
                      onChange={(e) => setSchedDate(e.target.value)}
                      aria-label="Reminder date"
                      className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2 py-1 font-mono text-[11px] text-on-surface focus:border-success focus:outline-none"
                    />
                    <input
                      type="time"
                      required
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      aria-label="Reminder time"
                      className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-2 py-1 font-mono text-[11px] text-on-surface focus:border-success focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      value={schedLeadMins}
                      onChange={(e) => setSchedLeadMins(Number(e.target.value))}
                      aria-label="Popup reminder lead time"
                      className="flex-1 min-w-[120px] bg-surface-container-low border border-outline-variant rounded px-2 py-1 font-mono text-[11px] text-on-surface focus:border-success focus:outline-none"
                    >
                      <option value={0}>Popup at time (0m)</option>
                      <option value={5}>Popup 5m before</option>
                      <option value={15}>Popup 15m before</option>
                      <option value={30}>Popup 30m before</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-on-surface-variant cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={schedPlatformAlarm}
                        onChange={(e) => setSchedPlatformAlarm(e.target.checked)}
                        className="w-3.5 h-3.5 accent-warning cursor-pointer"
                      />
                      <span>Alarm chime</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={googleMutating}
                    className="w-full py-1.5 rounded bg-success text-on-success font-label text-label-sm hover:bg-success/90 disabled:opacity-60 cursor-pointer"
                  >
                    Set Calendar Reminder &amp; Alarm
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* File / Link Attachments */}
      <div className="flex flex-col gap-2 pt-3 border-t border-outline-variant">
        <div className="flex items-center justify-between">
          <span className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
            Attachments
          </span>
          <button
            type="button"
            onClick={() => setShowAddAttachment((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-mono text-primary hover:underline cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Add
          </button>
        </div>

        {showAddAttachment && (
          <form
            onSubmit={handleAddAttachment}
            className="bg-surface-container border border-primary/30 rounded p-2.5 flex flex-col gap-2"
          >
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setAttType('link')}
                className={`px-2 py-1 rounded text-[11px] font-label cursor-pointer transition-colors ${
                  attType === 'link'
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-low border border-outline-variant text-on-surface-variant'
                }`}
              >
                Link
              </button>
              <button
                type="button"
                onClick={() => setAttType('file')}
                className={`px-2 py-1 rounded text-[11px] font-label cursor-pointer transition-colors ${
                  attType === 'file'
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-low border border-outline-variant text-on-surface-variant'
                }`}
              >
                Upload File
              </button>
            </div>

            {attType === 'file' ? (
              <div className="flex flex-col gap-1.5 items-center py-2 px-2 rounded border border-dashed border-outline-variant bg-surface-container-low">
                <input
                  ref={taskFileInputRef}
                  type="file"
                  multiple
                  accept={ATTACHMENT_FILE_ACCEPT}
                  onChange={(e) => void handleTaskFilesSelected(e.target.files)}
                  className="hidden"
                  aria-label="Upload task file attachment"
                />
                <button
                  type="button"
                  disabled={uploadingFile}
                  onClick={() => taskFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-primary/50 text-on-surface hover:text-primary font-label text-label-sm cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingFile ? 'Uploading...' : 'Choose File (max 25 MB)'}</span>
                </button>
                <span className="text-[11px] text-on-surface-variant text-center">
                  Stored securely in Supabase Storage
                </span>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={attName}
                  onChange={(e) => setAttName(e.target.value)}
                  placeholder="Link title..."
                  className="bg-surface-container-low border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={attMeta}
                    onChange={(e) => setAttMeta(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 min-w-[110px] bg-surface-container-low border border-outline-variant rounded px-2 py-1 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        {selectedTask.attachments.length === 0 ? (
          <span className="text-body-sm text-on-surface-variant">
            No attachments linked to this task.
          </span>
        ) : (
          selectedTask.attachments.map((att) => {
            const safeLink = att.type === 'link' ? safeHttpsUrl(att.meta) : '';
            const isStoredFile = att.type !== 'link' && Boolean(att.storageKey);
            return (
              <div
                key={att.id}
                className="group flex items-center justify-between p-2.5 rounded bg-surface-container border border-outline-variant hover:border-primary/40 transition-colors"
              >
                {safeLink ? (
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 min-w-0 flex-1 text-left hover:text-primary transition-colors"
                  >
                    <Link2 className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-body-sm text-on-surface truncate">{att.name}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (isStoredFile) {
                        setPreviewAttachment(att);
                      } else {
                        pushToast(`${att.name} (${att.meta})`, 'primary');
                      }
                    }}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {att.type === 'file' || att.type === 'media' ? (
                      <FileText className="w-4 h-4 text-primary shrink-0" />
                    ) : (
                      <Link2 className="w-4 h-4 text-on-surface-variant shrink-0" />
                    )}
                    <span className="text-body-sm text-on-surface truncate">{att.name}</span>
                  </button>
                )}
                <div className="flex items-center gap-1.5 shrink-0 ml-2">
                  {att.type === 'file' || att.type === 'media' ? (
                    <>
                      <span className="font-mono text-mono-sm text-on-surface-variant">
                        {att.meta}
                      </span>
                      {isStoredFile && (
                        <button
                          type="button"
                          onClick={() => void handleDownloadTaskFile(att)}
                          aria-label={`Download ${att.name}`}
                          className="text-on-surface-variant hover:text-primary cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  ) : safeLink ? (
                    <a
                      href={safeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${att.name}`}
                      className="text-on-surface-variant hover:text-primary"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5 text-on-surface-variant" />
                  )}
                <button
                  type="button"
                  onClick={() => deleteAttachment(selectedTask.id, att.id)}
                  aria-label={`Remove ${att.name}`}
                  className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-warning p-1.5 lg:p-0.5 rounded cursor-pointer transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Scratchpad */}
      <div className="flex flex-col gap-2 pt-3 border-t border-outline-variant flex-1">
        <label
          htmlFor="scratchpad-notes"
          className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider"
        >
          Quick Scratchpad
        </label>
        <textarea
          id="scratchpad-notes"
          rows={5}
          value={selectedTask.scratchpad}
          onChange={(e) => updateScratchpad(selectedTask.id, e.target.value)}
          placeholder="Jot down edge cases or blocker notes..."
          className="w-full flex-1 bg-surface-container border border-outline-variant rounded p-3 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none resize-none"
        />
      </div>

      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </aside>
  );
};

