import type { WorkspaceContextValue } from '../../context/WorkspaceContext';
import type { HeimdalV2ContextValue } from '../../context/HeimdalV2Context';
import type {
  AIPermissionLevel,
  AutomationWorkflow,
  DomainRoute,
  FinanceTransaction,
  PrimaryFocusCategory,
  ThemeMode,
} from '../../types/neuralTrack';
import {
  buildDiffFromObjects,
  resolveCanonicalRouteInput,
  type DiffField,
  type UndoSnapshot,
} from './platformRiskClient';

export interface PlatformExecutionOutcome {
  ok: boolean;
  summary: string;
  routeTarget?: DomainRoute;
  diffPreview?: DiffField[];
  undoSnapshot?: UndoSnapshot;
  error?: string;
}

export interface PlatformActionRequest {
  actionId: string;
  toolName: string;
  args: Record<string, unknown>;
}

function findByTitleOrId<T extends { id: string }>(
  list: T[],
  id: unknown,
  query: unknown,
  getText: (item: T) => string[]
): T | undefined {
  if (typeof id === 'string' && id.trim()) {
    const exact = list.find((item) => item.id === id.trim());
    if (exact) return exact;
  }
  if (typeof query === 'string' && query.trim()) {
    const q = query.trim().toLowerCase();
    return (
      list.find((item) => getText(item).some((t) => t.toLowerCase() === q)) ??
      list.find((item) => getText(item).some((t) => t.toLowerCase().includes(q)))
    );
  }
  return undefined;
}

export function previewPlatformActionDiff(
  toolName: string,
  args: Record<string, unknown>,
  workspace: WorkspaceContextValue,
  v2: HeimdalV2ContextValue
): { summary: string; diffPreview: DiffField[]; routeTarget?: DomainRoute } {
  const wsState = workspace.getLatestState();
  const v2Data = v2.data;

  switch (toolName) {
    case 'update_workspace_preferences': {
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      if (args.theme !== undefined) {
        before.theme = v2Data.preferences.theme;
        after.theme = args.theme;
      }
      if (args.focusLockActive !== undefined) {
        before.focusLockActive = wsState.focusLockActive;
        after.focusLockActive = Boolean(args.focusLockActive);
      }
      if (args.lockedProjectTitle !== undefined) {
        before.lockedProjectTitle = wsState.settings.lockedProjectTitle;
        after.lockedProjectTitle = String(args.lockedProjectTitle);
      }
      if (args.primaryFocusCategory !== undefined) {
        before.primaryFocusCategory = wsState.settings.primaryFocusCategory;
        after.primaryFocusCategory = String(args.primaryFocusCategory);
      }
      if (args.primaryFocusTime !== undefined) {
        before.primaryFocusTime = wsState.settings.primaryFocusTime;
        after.primaryFocusTime = String(args.primaryFocusTime);
      }
      if (args.sidebarCollapsed !== undefined) {
        before.sidebarCollapsed = v2Data.preferences.sidebarCollapsed;
        after.sidebarCollapsed = Boolean(args.sidebarCollapsed);
      }
      if (args.timezone !== undefined) {
        before.timezone = v2Data.preferences.timezone;
        after.timezone = String(args.timezone);
      }
      if (args.aiPermissionLevel !== undefined) {
        before.aiPermissionLevel = v2Data.preferences.aiPermissionLevel;
        after.aiPermissionLevel = Number(args.aiPermissionLevel);
      }
      if (args.pilotSafetyPolicy !== undefined) {
        before.pilotSafetyPolicy = 'current policy';
        after.pilotSafetyPolicy = String(args.pilotSafetyPolicy);
      }
      return {
        summary: 'Update HEIMDAL workspace preferences',
        diffPreview: buildDiffFromObjects(before, after),
        routeTarget: 'settings',
      };
    }

    case 'manage_finance_transaction': {
      const act = String(args.action || 'log').toLowerCase();
      if (act === 'delete') {
        const tx = findByTitleOrId(v2Data.transactions, args.transactionId, args.description, (x) => [
          x.description,
          x.category,
        ]);
        return {
          summary: tx
            ? `Delete finance entry "${tx.description}" (KES ${tx.amountKes.toLocaleString()})`
            : 'Delete finance transaction',
          diffPreview: tx
            ? buildDiffFromObjects(
                {
                  description: tx.description,
                  type: tx.type,
                  amountKes: tx.amountKes,
                  category: tx.category,
                },
                { description: '(deleted)', type: '(deleted)', amountKes: 0, category: '(deleted)' }
              )
            : [],
          routeTarget: 'finance',
        };
      }
      const amt = Number(args.amountKes ?? args.amount ?? 0);
      return {
        summary: `${act === 'update' ? 'Update' : 'Log'} ${args.type || 'expense'}: ${args.description || 'Transaction'} (KES ${amt.toLocaleString()})`,
        diffPreview: buildDiffFromObjects(
          { transaction: act === 'update' ? String(args.transactionId || '') : '(new)' },
          {
            type: args.type || 'expense',
            category: args.category || 'General',
            description: args.description || 'Heimdal Voice Entry',
            amountKes: amt,
          }
        ),
        routeTarget: 'finance',
      };
    }

    case 'delete_workspace_record': {
      const recType = String(args.recordType || 'record').toLowerCase();
      const label = String(args.matchTitle || args.recordId || recType);
      return {
        summary: `Delete ${recType.replace(/_/g, ' ')}: "${label}"`,
        diffPreview: buildDiffFromObjects(
          { recordType: recType, target: label, status: 'Active' },
          { recordType: recType, target: label, status: 'Deleted' }
        ),
      };
    }

    case 'manage_automation_workflow': {
      const act = String(args.action || 'create').toLowerCase();
      const wfName = String(args.name || args.workflowId || 'Workflow');
      return {
        summary: `${act.charAt(0).toUpperCase() + act.slice(1)} automation "${wfName}"`,
        diffPreview: buildDiffFromObjects(
          { action: act, workflow: wfName },
          {
            action: act,
            workflow: wfName,
            trigger: args.triggerEvent ?? '(unchanged)',
            enabled: args.enabled ?? '(unchanged)',
          }
        ),
        routeTarget: 'automations',
      };
    }

    default:
      return {
        summary: `Execute platform action "${toolName}"`,
        diffPreview: buildDiffFromObjects({}, args),
      };
  }
}

export function executePlatformAction(
  req: PlatformActionRequest,
  workspace: WorkspaceContextValue,
  v2: HeimdalV2ContextValue
): PlatformExecutionOutcome {
  const { actionId, toolName, args } = req;
  const wsState = workspace.getLatestState();
  const v2Data = v2.data;
  const nowIso = new Date().toISOString();

  try {
    switch (toolName) {
      case 'navigate_to_domain': {
        const rawRoute = String(args.route || 'command-center');
        const resolved = resolveCanonicalRouteInput(rawRoute);
        if (!resolved) {
          return { ok: false, summary: `Unknown HEIMDAL view "${rawRoute}"`, error: 'Invalid route' };
        }
        const prevRoute = wsState.activeRoute;
        workspace.setActiveRoute(resolved);
        return {
          ok: true,
          routeTarget: resolved,
          summary: `Navigated to ${resolved}`,
          diffPreview: buildDiffFromObjects({ activeRoute: prevRoute }, { activeRoute: resolved }),
          undoSnapshot: {
            actionId,
            label: `Return to ${prevRoute}`,
            routeTarget: prevRoute,
            createdAt: nowIso,
            revert: () => workspace.setActiveRoute(prevRoute),
          },
        };
      }

      case 'update_workspace_preferences': {
        const prevTheme = v2Data.preferences.theme;
        const prevSidebar = v2Data.preferences.sidebarCollapsed;
        const prevTimezone = v2Data.preferences.timezone;
        const prevPerm = v2Data.preferences.aiPermissionLevel;
        const prevFocusLock = wsState.focusLockActive;
        const prevTitle = wsState.settings.lockedProjectTitle;
        const prevCat = wsState.settings.primaryFocusCategory;
        const prevTime = wsState.settings.primaryFocusTime;

        const before: Record<string, unknown> = {};
        const after: Record<string, unknown> = {};
        const prefPatch: Record<string, unknown> = {};
        const settingsPatch: Record<string, unknown> = {};

        if (args.theme === 'light' || args.theme === 'dark' || args.theme === 'god') {
          before.theme = prevTheme;
          after.theme = args.theme;
          v2.setTheme(args.theme as ThemeMode);
        }
        if (typeof args.sidebarCollapsed === 'boolean') {
          before.sidebarCollapsed = prevSidebar;
          after.sidebarCollapsed = args.sidebarCollapsed;
          prefPatch.sidebarCollapsed = args.sidebarCollapsed;
        }
        if (typeof args.timezone === 'string' && args.timezone.trim()) {
          before.timezone = prevTimezone;
          after.timezone = args.timezone.trim();
          prefPatch.timezone = args.timezone.trim();
        }
        if (typeof args.aiPermissionLevel === 'number') {
          const clamped = Math.max(1, Math.min(4, Math.round(args.aiPermissionLevel))) as AIPermissionLevel;
          before.aiPermissionLevel = prevPerm;
          after.aiPermissionLevel = clamped;
          v2.setAIPermissionLevel(clamped);
        }
        if (Object.keys(prefPatch).length > 0) {
          v2.updatePreferences(prefPatch);
        }
        if (typeof args.focusLockActive === 'boolean' && args.focusLockActive !== prevFocusLock) {
          before.focusLockActive = prevFocusLock;
          after.focusLockActive = args.focusLockActive;
          workspace.toggleFocusLock();
        }
        if (typeof args.lockedProjectTitle === 'string' && args.lockedProjectTitle.trim()) {
          before.lockedProjectTitle = prevTitle;
          after.lockedProjectTitle = args.lockedProjectTitle.trim();
          settingsPatch.lockedProjectTitle = args.lockedProjectTitle.trim();
        }
        if (
          typeof args.primaryFocusCategory === 'string' &&
          ['Venture', 'School', 'Client', 'Task'].includes(args.primaryFocusCategory)
        ) {
          before.primaryFocusCategory = prevCat;
          after.primaryFocusCategory = args.primaryFocusCategory;
          settingsPatch.primaryFocusCategory = args.primaryFocusCategory as PrimaryFocusCategory;
        }
        if (typeof args.primaryFocusTime === 'string' && args.primaryFocusTime.trim()) {
          before.primaryFocusTime = prevTime;
          after.primaryFocusTime = args.primaryFocusTime.trim();
          settingsPatch.primaryFocusTime = args.primaryFocusTime.trim();
        }
        if (Object.keys(settingsPatch).length > 0) {
          workspace.updateSettings(settingsPatch);
        }

        const diff = buildDiffFromObjects(before, after);
        return {
          ok: true,
          routeTarget: 'settings',
          summary:
            diff.length > 0
              ? `Updated ${diff.map((d) => `${d.field} -> ${d.after}`).join(', ')}`
              : 'Preferences already match requested values',
          diffPreview: diff,
          undoSnapshot: {
            actionId,
            label: 'Revert workspace preferences',
            routeTarget: 'settings',
            createdAt: nowIso,
            revert: () => {
              v2.setTheme(prevTheme);
              v2.updatePreferences({
                sidebarCollapsed: prevSidebar,
                timezone: prevTimezone,
              });
              v2.setAIPermissionLevel(prevPerm);
              workspace.updateSettings({
                lockedProjectTitle: prevTitle,
                primaryFocusCategory: prevCat,
                primaryFocusTime: prevTime,
              });
              if (workspace.getLatestState().focusLockActive !== prevFocusLock) {
                workspace.toggleFocusLock();
              }
            },
          },
        };
      }

      case 'create_task':
      case 'manage_focus_priority_task': {
        const title = String(args.title || '').trim();
        const op = String(args.operation || 'add_task').toLowerCase();
        if (op === 'toggle_task') {
          const match = findByTitleOrId(wsState.priorityTasks, args.taskId, title, (t) => [t.title]);
          if (!match) {
            return { ok: false, summary: `Priority task "${title}" not found`, error: 'Not found' };
          }
          const wasCompleted = match.completed;
          workspace.togglePriorityTask(match.id);
          return {
            ok: true,
            routeTarget: 'command-center',
            summary: `${wasCompleted ? 'Reopened' : 'Completed'} task "${match.title}"`,
            diffPreview: buildDiffFromObjects(
              { completed: wasCompleted },
              { completed: !wasCompleted }
            ),
            undoSnapshot: {
              actionId,
              label: `Undo toggle on "${match.title}"`,
              routeTarget: 'command-center',
              createdAt: nowIso,
              revert: () => workspace.togglePriorityTask(match.id),
            },
          };
        }
        if (!title) {
          return { ok: false, summary: 'Task title is required', error: 'Missing title' };
        }
        const tag = (['Deep Focus', 'Admin', 'Physical', 'Academic', 'Venture'].includes(
          String(args.tag)
        )
          ? String(args.tag)
          : 'Deep Focus') as 'Deep Focus' | 'Admin' | 'Physical' | 'Academic' | 'Venture';
        const duration = String(args.duration || '30m');
        const createdId = workspace.addPriorityTask(title, tag, duration);
        return {
          ok: true,
          routeTarget: 'command-center',
          summary: `Added priority task "${title}" (${tag}, ${duration})`,
          diffPreview: buildDiffFromObjects({}, { title, tag, duration }),
          undoSnapshot: {
            actionId,
            label: `Remove added task "${title}"`,
            routeTarget: 'command-center',
            createdAt: nowIso,
            revert: () => workspace.deletePriorityTask(createdId),
          },
        };
      }

      case 'manage_finance_transaction': {
        const act = String(args.action || 'log').toLowerCase();
        if (act === 'log') {
          const rawType = String(args.type || 'expense').toLowerCase();
          const txType: FinanceTransaction['type'] =
            rawType === 'income' || rawType === 'savings' || rawType === 'debt' || rawType === 'transfer'
              ? (rawType as FinanceTransaction['type'])
              : 'expense';
          const amount = Number(args.amountKes ?? args.amount ?? 0);
          if (!Number.isFinite(amount) || amount <= 0) {
            return { ok: false, summary: 'Finance amount must be greater than 0', error: 'Invalid amount' };
          }
          const description = String(args.description || 'Heimdal voice entry').trim();
          const category = String(args.category || (txType === 'income' ? 'Revenue' : 'Operations')).trim();
          const date =
            typeof args.date === 'string' && args.date.trim()
              ? args.date.trim()
              : new Date().toISOString().slice(0, 10);
          const defaultAccountId = v2Data.financialAccounts[0]?.id ?? 'acc_default';
          const created = v2.addTransaction({
            accountId: defaultAccountId,
            type: txType,
            amount,
            currency: 'KES',
            category,
            description,
            notes: '',
            paymentStatus: 'paid',
            reconciled: false,
            date,
          });
          return {
            ok: true,
            routeTarget: 'finance',
            summary: `Logged ${txType}: "${description}" (KES ${amount.toLocaleString()})`,
            diffPreview: buildDiffFromObjects({}, { type: txType, category, description, amountKes: amount, date }),
            undoSnapshot: {
              actionId,
              label: `Remove finance entry "${description}"`,
              routeTarget: 'finance',
              createdAt: nowIso,
              revert: () => v2.deleteTransaction(created.id),
            },
          };
        }

        const existing = findByTitleOrId(v2Data.transactions, args.transactionId, args.description, (t) => [
          t.description,
          t.category,
        ]);
        if (!existing) {
          return { ok: false, summary: 'Matching finance transaction not found', error: 'Not found' };
        }

        if (act === 'delete') {
          const backup = { ...existing };
          v2.deleteTransaction(existing.id);
          return {
            ok: true,
            routeTarget: 'finance',
            summary: `Deleted finance entry "${backup.description}" (KES ${backup.amountKes.toLocaleString()})`,
            diffPreview: buildDiffFromObjects(
              { description: backup.description, amountKes: backup.amountKes },
              { description: '(deleted)', amountKes: 0 }
            ),
            undoSnapshot: {
              actionId,
              label: `Restore finance entry "${backup.description}"`,
              routeTarget: 'finance',
              createdAt: nowIso,
              revert: () => {
                v2.addTransaction({
                  accountId: backup.accountId,
                  type: backup.type,
                  amount: backup.amount,
                  currency: backup.currency,
                  category: backup.category,
                  description: backup.description,
                  notes: backup.notes,
                  paymentStatus: backup.paymentStatus,
                  reconciled: backup.reconciled,
                  date: backup.date,
                });
              },
            },
          };
        }

        const prevSnap = { ...existing };
        const patch: Partial<FinanceTransaction> = {};
        if (typeof args.description === 'string' && args.description.trim()) patch.description = args.description.trim();
        if (typeof args.category === 'string' && args.category.trim()) patch.category = args.category.trim();
        if (typeof args.amountKes === 'number' && Number.isFinite(args.amountKes)) {
          patch.amount = args.amountKes;
          patch.amountKes = args.amountKes;
        }
        v2.updateTransaction(existing.id, patch);
        return {
          ok: true,
          routeTarget: 'finance',
          summary: `Updated finance entry "${existing.description}"`,
          diffPreview: buildDiffFromObjects(
            { description: prevSnap.description, category: prevSnap.category, amountKes: prevSnap.amountKes },
            {
              description: patch.description ?? prevSnap.description,
              category: patch.category ?? prevSnap.category,
              amountKes: patch.amountKes ?? prevSnap.amountKes,
            }
          ),
          undoSnapshot: {
            actionId,
            label: `Revert finance entry "${prevSnap.description}"`,
            routeTarget: 'finance',
            createdAt: nowIso,
            revert: () =>
              v2.updateTransaction(existing.id, {
                description: prevSnap.description,
                category: prevSnap.category,
                amount: prevSnap.amount,
                amountKes: prevSnap.amountKes,
              }),
          },
        };
      }

      case 'manage_automation_workflow': {
        const act = String(args.action || 'create').toLowerCase();
        if (act === 'create') {
          const name = String(args.name || 'Heimdal Automation').trim();
          const triggerRaw = String(args.triggerEvent || 'lead.created');
          const triggerEvent = (
            [
              'task.completed',
              'lead.created',
              'briefing.generated',
              'opportunity.shortlisted',
              'client.followup_due',
              'capture.approved',
            ].includes(triggerRaw)
              ? triggerRaw
              : 'lead.created'
          ) as AutomationWorkflow['triggerEvent'];
          const actionRaw = String(args.actionType || 'create_notification');
          const actionType = (
            ['create_notification', 'create_task', 'n8n_webhook'].includes(actionRaw)
              ? actionRaw
              : 'create_notification'
          ) as AutomationWorkflow['actionType'];
          const created = v2.addAutomationWorkflow({
            name,
            triggerEvent,
            actionType,
            enabled: typeof args.enabled === 'boolean' ? args.enabled : true,
            actionConfig: {
              message: String(args.message || `Triggered by ${triggerEvent}`),
              ...(typeof args.n8nUrl === 'string' && args.n8nUrl.trim() ? { url: args.n8nUrl.trim() } : {}),
            },
          });
          return {
            ok: true,
            routeTarget: 'automations',
            summary: `Created automation workflow "${name}"`,
            diffPreview: buildDiffFromObjects({}, { name, triggerEvent, actionType, enabled: created.enabled }),
            undoSnapshot: {
              actionId,
              label: `Remove workflow "${name}"`,
              routeTarget: 'automations',
              createdAt: nowIso,
              revert: () => v2.deleteAutomationWorkflow(created.id),
            },
          };
        }

        const existing = findByTitleOrId(v2Data.automationWorkflows, args.workflowId, args.name, (w) => [w.name]);
        if (!existing) {
          return { ok: false, summary: 'Matching automation workflow not found', error: 'Not found' };
        }
        if (act === 'toggle' || act === 'update') {
          const prevEnabled = existing.enabled;
          const nextEnabled = typeof args.enabled === 'boolean' ? args.enabled : !prevEnabled;
          v2.updateAutomationWorkflow(existing.id, { enabled: nextEnabled });
          return {
            ok: true,
            routeTarget: 'automations',
            summary: `${nextEnabled ? 'Enabled' : 'Paused'} workflow "${existing.name}"`,
            diffPreview: buildDiffFromObjects({ enabled: prevEnabled }, { enabled: nextEnabled }),
            undoSnapshot: {
              actionId,
              label: `Revert workflow "${existing.name}"`,
              routeTarget: 'automations',
              createdAt: nowIso,
              revert: () => v2.updateAutomationWorkflow(existing.id, { enabled: prevEnabled }),
            },
          };
        }
        if (act === 'trigger') {
          void v2.triggerAutomationEvent(existing.triggerEvent, `Heimdal Pilot triggered ${existing.name}`);
          return {
            ok: true,
            routeTarget: 'automations',
            summary: `Triggered automation "${existing.name}"`,
            diffPreview: buildDiffFromObjects({ status: 'Idle' }, { status: 'Triggered' }),
          };
        }
        if (act === 'delete') {
          const backup = { ...existing };
          v2.deleteAutomationWorkflow(existing.id);
          return {
            ok: true,
            routeTarget: 'automations',
            summary: `Deleted automation "${backup.name}"`,
            diffPreview: buildDiffFromObjects({ name: backup.name }, { name: '(deleted)' }),
            undoSnapshot: {
              actionId,
              label: `Restore workflow "${backup.name}"`,
              routeTarget: 'automations',
              createdAt: nowIso,
              revert: () =>
                v2.addAutomationWorkflow({
                  name: backup.name,
                  triggerEvent: backup.triggerEvent,
                  actionType: backup.actionType,
                  enabled: backup.enabled,
                  actionConfig: backup.actionConfig,
                }),
            },
          };
        }
        return { ok: false, summary: `Unsupported automation action "${act}"`, error: 'Bad action' };
      }

      case 'manage_knowledge_capture': {
        const act = String(args.action || '').toLowerCase();
        if (act === 'approve' || act === 'archive' || act === 'delete_capture') {
          const cap = findByTitleOrId(v2Data.captureItems, args.itemId, args.matchTitle, (c) => [
            c.title ?? '',
            c.rawContent,
          ]);
          if (!cap) return { ok: false, summary: 'Capture item not found', error: 'Not found' };
          if (act === 'delete_capture') {
            v2.deleteCaptureItem(cap.id);
            return {
              ok: true,
              routeTarget: 'knowledge',
              summary: `Deleted capture "${cap.title || cap.rawContent.slice(0, 40)}"`,
              diffPreview: buildDiffFromObjects({ status: cap.status }, { status: 'Deleted' }),
            };
          }
          const prevStatus = cap.status;
          const nextStatus = act === 'approve' ? 'approved' : 'archived';
          v2.updateCaptureItem(cap.id, { status: nextStatus });
          return {
            ok: true,
            routeTarget: 'knowledge',
            summary: `${act === 'approve' ? 'Approved' : 'Archived'} capture "${cap.title || 'Untitled'}"`,
            diffPreview: buildDiffFromObjects({ status: prevStatus }, { status: nextStatus }),
            undoSnapshot: {
              actionId,
              label: `Revert capture status`,
              routeTarget: 'knowledge',
              createdAt: nowIso,
              revert: () => v2.updateCaptureItem(cap.id, { status: prevStatus }),
            },
          };
        }

        const note = findByTitleOrId(v2Data.notes, args.itemId, args.matchTitle, (n) => [n.title]);
        if (!note) return { ok: false, summary: 'Note not found', error: 'Not found' };
        if (act === 'delete_note') {
          const backup = { ...note };
          v2.deleteNote(note.id);
          return {
            ok: true,
            routeTarget: 'knowledge',
            summary: `Deleted note "${backup.title}"`,
            diffPreview: buildDiffFromObjects({ title: backup.title }, { title: '(deleted)' }),
            undoSnapshot: {
              actionId,
              label: `Restore note "${backup.title}"`,
              routeTarget: 'knowledge',
              createdAt: nowIso,
              revert: () =>
                v2.addNote({
                  title: backup.title,
                  content: backup.content,
                  category: backup.category,
                  tags: backup.tags,
                  pinned: backup.pinned,
                }),
            },
          };
        }
        const prevTitle = note.title;
        const prevContent = note.content;
        v2.updateNote(note.id, {
          ...(typeof args.title === 'string' && args.title.trim() ? { title: args.title.trim() } : {}),
          ...(typeof args.content === 'string' ? { content: args.content } : {}),
        });
        return {
          ok: true,
          routeTarget: 'knowledge',
          summary: `Updated note "${args.title || prevTitle}"`,
          diffPreview: buildDiffFromObjects(
            { title: prevTitle },
            { title: args.title || prevTitle, contentUpdated: Boolean(args.content) }
          ),
          undoSnapshot: {
            actionId,
            label: `Revert note "${prevTitle}"`,
            routeTarget: 'knowledge',
            createdAt: nowIso,
            revert: () => v2.updateNote(note.id, { title: prevTitle, content: prevContent }),
          },
        };
      }

      case 'create_note': {
        const title = String(args.title || 'Heimdal Note').trim();
        const content = String(args.content || '').trim();
        const created = v2.addNote({
          title,
          content,
          category: 'Idea',
          tags: Array.isArray(args.tags) ? args.tags.map(String) : ['heimdal'],
          pinned: false,
        });
        return {
          ok: true,
          routeTarget: 'knowledge',
          summary: `Created note "${title}"`,
          diffPreview: buildDiffFromObjects({}, { title, content }),
          undoSnapshot: {
            actionId,
            label: `Remove note "${title}"`,
            routeTarget: 'knowledge',
            createdAt: nowIso,
            revert: () => v2.deleteNote(created.id),
          },
        };
      }

      case 'delete_workspace_record': {
        const recType = String(args.recordType || '').toLowerCase();
        const query = args.matchTitle;
        const id = args.recordId;

        if (recType === 'task') {
          const item = findByTitleOrId(wsState.priorityTasks, id, query, (t) => [t.title]);
          if (!item) return { ok: false, summary: 'Task not found', error: 'Not found' };
          workspace.deletePriorityTask(item.id);
          return {
            ok: true,
            routeTarget: 'command-center',
            summary: `Deleted task "${item.title}"`,
            diffPreview: buildDiffFromObjects({ task: item.title }, { task: '(deleted)' }),
            undoSnapshot: {
              actionId,
              label: `Restore task "${item.title}"`,
              routeTarget: 'command-center',
              createdAt: nowIso,
              revert: () => workspace.addPriorityTask(item.title, item.tag, item.duration),
            },
          };
        }
        if (recType === 'client_project') {
          const item = findByTitleOrId(wsState.clientProjects, id, query, (c) => [c.title, c.client]);
          if (!item) return { ok: false, summary: 'Client project not found', error: 'Not found' };
          workspace.deleteClientProject(item.id);
          return {
            ok: true,
            routeTarget: 'clients',
            summary: `Deleted client project "${item.title}"`,
            diffPreview: buildDiffFromObjects({ project: item.title }, { project: '(deleted)' }),
          };
        }
        if (recType === 'venture') {
          const item = findByTitleOrId(wsState.ventures, id, query, (v) => [v.name]);
          if (!item) return { ok: false, summary: 'Venture not found', error: 'Not found' };
          workspace.deleteVenture(item.id);
          return {
            ok: true,
            routeTarget: 'ventures',
            summary: `Deleted venture "${item.name}"`,
            diffPreview: buildDiffFromObjects({ venture: item.name }, { venture: '(deleted)' }),
          };
        }
        if (recType === 'waitlist_idea') {
          const item = findByTitleOrId(wsState.waitlistIdeas, id, query, (w) => [w.title]);
          if (!item) return { ok: false, summary: 'Waitlist idea not found', error: 'Not found' };
          workspace.deleteWaitlistIdea(item.id);
          return {
            ok: true,
            routeTarget: 'ventures',
            summary: `Deleted waitlist idea "${item.title}"`,
            diffPreview: buildDiffFromObjects({ idea: item.title }, { idea: '(deleted)' }),
          };
        }
        if (recType === 'note') {
          const item = findByTitleOrId(v2Data.notes, id, query, (n) => [n.title]);
          if (!item) return { ok: false, summary: 'Note not found', error: 'Not found' };
          v2.deleteNote(item.id);
          return {
            ok: true,
            routeTarget: 'knowledge',
            summary: `Deleted note "${item.title}"`,
            diffPreview: buildDiffFromObjects({ note: item.title }, { note: '(deleted)' }),
          };
        }
        if (recType === 'workflow') {
          const item = findByTitleOrId(v2Data.automationWorkflows, id, query, (w) => [w.name]);
          if (!item) return { ok: false, summary: 'Workflow not found', error: 'Not found' };
          v2.deleteAutomationWorkflow(item.id);
          return {
            ok: true,
            routeTarget: 'automations',
            summary: `Deleted workflow "${item.name}"`,
            diffPreview: buildDiffFromObjects({ workflow: item.name }, { workflow: '(deleted)' }),
          };
        }
        if (recType === 'custom_module') {
          const item = findByTitleOrId(v2Data.customModules, id, query, (m) => [m.name, m.slug]);
          if (!item) return { ok: false, summary: 'Custom module not found', error: 'Not found' };
          v2.deleteCustomModule(item.id);
          return {
            ok: true,
            routeTarget: 'command-center',
            summary: `Deleted custom module "${item.name}"`,
            diffPreview: buildDiffFromObjects({ module: item.name }, { module: '(deleted)' }),
          };
        }
        if (recType === 'custom_tool') {
          const item = findByTitleOrId(v2Data.customTools, id, query, (t) => [t.name]);
          if (!item) return { ok: false, summary: 'Custom tool not found', error: 'Not found' };
          v2.deleteCustomTool(item.id);
          return {
            ok: true,
            routeTarget: 'intelligence',
            summary: `Deleted custom tool "${item.name}"`,
            diffPreview: buildDiffFromObjects({ tool: item.name }, { tool: '(deleted)' }),
          };
        }
        return { ok: false, summary: `Unsupported recordType "${recType}"`, error: 'Unsupported' };
      }

      default:
        return {
          ok: false,
          summary: `Action "${toolName}" is not wired in the platform executor`,
          error: 'Unsupported action',
        };
    }
  } catch (err) {
    return {
      ok: false,
      summary: `Failed executing "${toolName}"`,
      error: err instanceof Error ? err.message : 'Execution error',
    };
  }
}
