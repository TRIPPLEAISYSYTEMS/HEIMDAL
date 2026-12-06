import { DailyBriefing, HeimdalV2Data, WorkspaceState } from '../types/neuralTrack';
import {
  computePriorityScore,
  formatMoney,
  formatTimezoneDateKey,
} from './heimdalV2Helpers';

export interface ProactiveRecommendation {
  id: string;
  title: string;
  explanation: string;
  moduleRoute: 'clients' | 'productivity' | 'knowledge' | 'learning' | 'ventures';
  actionTaskTitle: string;
}

export function generateDailyBriefingSnapshot(
  state: WorkspaceState,
  v2: HeimdalV2Data,
  period: 'morning' | 'evening'
): Omit<DailyBriefing, 'id'> {
  const tz = v2.preferences.timezone || 'Africa/Nairobi';
  const now = new Date();
  const dateKey = formatTimezoneDateKey(tz, now);

  const openTasks = state.priorityTasks.filter((t) => !t.completed);
  const completedTasks = state.priorityTasks.filter((t) => t.completed);

  const scoredTasks = openTasks
    .map((task) => ({
      task,
      score: computePriorityScore(
        v2.taskPriorityMeta[task.id],
        task.completed,
        v2.preferences.priorityWeights
      ),
    }))
    .sort((a, b) => b.score.score - a.score.score);

  const overdueCount = openTasks.filter((t) => {
    const due = v2.taskPriorityMeta[t.id]?.dueDateIso;
    return due ? new Date(due).getTime() < now.getTime() : false;
  }).length;

  const todayEvents = v2.calendarEvents.filter(
    (ev) => formatTimezoneDateKey(tz, new Date(ev.startIso)) === dateKey
  );

  const followUpsDue = v2.crmContacts.filter(
    (c) => c.nextFollowUpDate && new Date(c.nextFollowUpDate).getTime() <= now.getTime() + 86400_000
  );

  const dueFlashcards = v2.flashcards.filter(
    (f) => new Date(f.nextReviewAt).getTime() <= now.getTime()
  ).length;

  const pendingCaptures = v2.captureItems.filter((c) => c.status === 'unprocessed').length;

  const txIncome = v2.transactions
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + t.amountKes, 0);
  const txExpense = v2.transactions
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + t.amountKes, 0);

  const lines: string[] = [];
  if (period === 'morning') {
    lines.push(`### Morning Intelligence Briefing — ${dateKey} (${tz})`);
    lines.push('');
    lines.push(
      `**Primary Focus:** ${state.settings.lockedProjectTitle} (${state.settings.primaryFocusCategory})${
        state.settings.primaryFocusTime ? ` · ${state.settings.primaryFocusTime}` : ''
      }`
    );
    lines.push('');
    lines.push('#### Top Ranked Priorities');
    if (scoredTasks.length === 0) {
      lines.push('- No open priority tasks queued.');
    } else {
      scoredTasks.slice(0, 5).forEach((st) => {
        lines.push(
          `- **[${st.score.tier.toUpperCase()} · ${st.score.score}]** ${st.task.title} (${st.task.duration})`
        );
      });
    }
    lines.push('');
    lines.push('#### Today’s Schedule & Deadlines');
    if (todayEvents.length === 0) {
      lines.push('- No local calendar blocks scheduled today.');
    } else {
      todayEvents.forEach((ev) => {
        const time = new Date(ev.startIso).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        lines.push(`- ${time} — ${ev.title} (${ev.category || ev.source})`);
      });
    }
    lines.push('');
    lines.push('#### CRM, Finance & Learning Pulse');
    lines.push(
      `- CRM Follow-ups Due (24h): **${followUpsDue.length}**${
        followUpsDue.length > 0 ? ` (${followUpsDue.map((c) => c.name).slice(0, 3).join(', ')})` : ''
      }`
    );
    lines.push(
      `- Recorded Cash Flow: **+${formatMoney(txIncome, v2.preferences.primaryCurrency)}** income / **-${formatMoney(txExpense, v2.preferences.primaryCurrency)}** expenses`
    );
    lines.push(
      `- Study Flashcards Due: **${dueFlashcards}** · Unprocessed Captures: **${pendingCaptures}**`
    );
  } else {
    lines.push(`### Evening Recap & Tomorrow Setup — ${dateKey} (${tz})`);
    lines.push('');
    lines.push(`- Completed Priority Tasks: **${completedTasks.length}**`);
    lines.push(`- Remaining Open Tasks: **${openTasks.length}** (${overdueCount} overdue)`);
    lines.push(
      `- Focus Sessions Logged: **${v2.focusSessions.filter((s) => s.startedAt.startsWith(dateKey)).length}**`
    );
    lines.push(
      `- Active Habit Streaks: **${state.habits.reduce((m, h) => Math.max(m, h.streakDays), 0)}d** best · Study Streak **${state.academicsStreakDays}d**`
    );
    lines.push('');
    lines.push('#### Carry-Over Preview');
    if (scoredTasks.length === 0) {
      lines.push('- Queue clear for tomorrow.');
    } else {
      scoredTasks.slice(0, 4).forEach((st) => {
        lines.push(`- ${st.task.title} (${st.score.tier})`);
      });
    }
  }

  return {
    dateKey,
    period,
    timezone: tz,
    title: `${period === 'morning' ? 'Morning Briefing' : 'Evening Wrap-Up'} · ${dateKey}`,
    contentMarkdown: lines.join('\n'),
    generatedAt: now.toISOString(),
    metrics: {
      prioritiesCount: openTasks.length,
      overdueCount,
      eventsCount: todayEvents.length,
      followUpsDueCount: followUpsDue.length,
      completedCount: completedTasks.length,
    },
  };
}

export function buildProactiveRecommendations(
  state: WorkspaceState,
  v2: HeimdalV2Data
): ProactiveRecommendation[] {
  const recs: ProactiveRecommendation[] = [];
  const now = Date.now();

  const pendingScope = state.scopeCreepItems.filter((s) => s.status === 'pending');
  if (pendingScope.length > 0) {
    recs.push({
      id: 'rec-scope-creep',
      title: `Review ${pendingScope.length} out-of-scope client request(s)`,
      explanation: `Pending scope additions total +${pendingScope.reduce((s, i) => s + i.hours, 0)}h across client work without signed add-on status.`,
      moduleRoute: 'clients',
      actionTaskTitle: `Scope review: ${pendingScope[0].title}`,
    });
  }

  const staleContacts = v2.crmContacts.filter((c) => {
    if (c.stage === 'Won / Active Client' || c.stage === 'Lost') return false;
    const ref = c.lastContactedAt ? new Date(c.lastContactedAt).getTime() : new Date(c.updatedAt).getTime();
    return now - ref > 14 * 86400_000;
  });
  if (staleContacts.length > 0) {
    recs.push({
      id: `rec-crm-${staleContacts[0].id}`,
      title: `Follow up with stale prospect: ${staleContacts[0].name}`,
      explanation: `No recorded outreach for >14 days while in stage "${staleContacts[0].stage}".`,
      moduleRoute: 'clients',
      actionTaskTitle: `Follow up with ${staleContacts[0].name}`,
    });
  }

  const unprocessed = v2.captureItems.filter((c) => c.status === 'unprocessed');
  if (unprocessed.length >= 3) {
    recs.push({
      id: 'rec-capture-triage',
      title: `Triage ${unprocessed.length} unprocessed items in Capture Inbox`,
      explanation: 'Routing captured notes and ideas prevents knowledge backlog and surfaces actionable tasks.',
      moduleRoute: 'knowledge',
      actionTaskTitle: 'Triage Universal Capture Inbox',
    });
  }

  const dueCards = v2.flashcards.filter((c) => new Date(c.nextReviewAt).getTime() <= now);
  if (dueCards.length > 0) {
    recs.push({
      id: 'rec-spaced-rep',
      title: `Review ${dueCards.length} due flashcards in Learning`,
      explanation: 'Spaced-repetition intervals have matured for your active academic units.',
      moduleRoute: 'learning',
      actionTaskTitle: `Review ${dueCards.length} flashcards`,
    });
  }

  return recs.filter((r) => {
    const entry = v2.dismissedRecommendations[r.id];
    if (!entry) return true;
    if (entry.status === 'dismissed' || entry.status === 'converted') return false;
    if (entry.status === 'deferred' && entry.untilIso) {
      return new Date(entry.untilIso).getTime() <= now;
    }
    return false;
  });
}
