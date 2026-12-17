import { describe, expect, it } from 'vitest';
import {
  buildExerciseProgressTimeline,
  classifyCaptureHeuristic,
  computeAchievementPointsTotals,
  computePriorityScore,
  computeSm2NextReview,
  computeWeightedIdeaScore,
  convertFromKes,
  convertToKes,
  DEFAULT_IDEA_WEIGHTS,
  DEFAULT_PRIORITY_WEIGHTS,
  detectCalendarConflicts,
  extractNaturalLanguageFilter,
  findDuplicateTransactions,
  formatLapDuration,
  formatTimezoneDateKey,
  getDefaultPreferences,
  normalizeV2Route,
  parseFinanceCsv,
  summarizeHydrationProgress,
} from '../lib/heimdalV2Helpers';
import { buildPaletteItems } from '../lib/commandPalette';
import { createInitialWorkspaceState } from '../data/initialState';
import { generateDailyBriefingSnapshot } from '../lib/briefingEngine';
import { createInitialHeimdalV2Data } from '../context/HeimdalV2Context';
import { computeCourseProgressPct } from '../components/academic/StudyHubHeroBanner';
import type { CalendarEventItem, FinanceTransaction, WorkspaceState } from '../types/neuralTrack';

describe('Heimdal V2 Core Domain Helpers', () => {
  it('computes priority score deterministically with urgency, importance, and deadline proximity', () => {
    const now = new Date('2026-12-06T08:00:00Z').getTime();
    const urgent = computePriorityScore(
      {
        urgency: 5,
        importance: 5,
        strategicRelevance: 5,
        estimatedMinutes: 25,
        dueDateIso: '2026-12-06T12:00:00Z',
        dependencyIds: ['t0'],
      },
      false,
      DEFAULT_PRIORITY_WEIGHTS,
      now
    );
    const low = computePriorityScore(
      {
        urgency: 1,
        importance: 2,
        strategicRelevance: 1,
        estimatedMinutes: 120,
        dependencyIds: [],
      },
      false,
      DEFAULT_PRIORITY_WEIGHTS,
      now
    );
    const done = computePriorityScore({ urgency: 5, importance: 5 }, true, DEFAULT_PRIORITY_WEIGHTS, now);

    expect(urgent.score).toBeGreaterThan(80);
    expect(urgent.tier).toBe('critical');
    expect(low.score).toBeLessThan(urgent.score);
    expect(done.score).toBe(0);
  });

  it('converts currencies cleanly into KES base and back', () => {
    const kesFromUsd = convertToKes(100, 'USD');
    expect(kesFromUsd).toBe(12900);
    expect(convertFromKes(12900, 'USD')).toBe(100);
    expect(convertToKes(5000, 'KES')).toBe(5000);
  });

  it('parses finance CSV rows and deduplicates against existing ledger entries', () => {
    const csv = [
      'Date,Description,Amount,Type,Category,Currency',
      '2026-12-01,Client Deposit,50000,income,Revenue,KES',
      '2026-12-02,Cloud Hosting,-25,expense,Infrastructure,USD',
      '2026-12-01,Client Deposit,50000,income,Revenue,KES',
    ].join('\n');

    const parsed = parseFinanceCsv(csv, 'acc-mpesa');
    expect(parsed).toHaveLength(3);
    expect(parsed[1].amountKes).toBe(3225);

    const existing: FinanceTransaction[] = [
      {
        id: 'tx-1',
        accountId: 'acc-mpesa',
        type: 'income',
        amount: 50000,
        currency: 'KES',
        amountKes: 50000,
        category: 'Revenue',
        description: 'Client Deposit',
        notes: '',
        paymentStatus: 'paid',
        reconciled: true,
        date: '2026-12-01',
        createdAt: '2026-12-01T10:00:00Z',
      },
    ];

    const { unique, duplicates } = findDuplicateTransactions(parsed, existing);
    expect(unique).toHaveLength(1);
    expect(unique[0].description).toBe('Cloud Hosting');
    expect(duplicates).toHaveLength(2);
  });

  it('detects overlapping calendar intervals while ignoring specified event id', () => {
    const existing: CalendarEventItem[] = [
      {
        id: 'ev-1',
        title: 'Deep Work',
        description: '',
        startIso: '2026-12-06T09:00:00Z',
        endIso: '2026-12-06T10:30:00Z',
        source: 'heimdal',
        reminderMinutes: 15,
      },
    ];

    const overlapping = detectCalendarConflicts(
      '2026-12-06T10:00:00Z',
      '2026-12-06T11:00:00Z',
      existing
    );
    expect(overlapping).toHaveLength(1);

    const selfIgnored = detectCalendarConflicts(
      '2026-12-06T09:00:00Z',
      '2026-12-06T10:30:00Z',
      existing,
      'ev-1'
    );
    expect(selfIgnored).toHaveLength(0);

    const disjoint = detectCalendarConflicts(
      '2026-12-06T10:30:00Z',
      '2026-12-06T11:30:00Z',
      existing
    );
    expect(disjoint).toHaveLength(0);
  });

  it('advances and resets SM-2 spaced-repetition intervals correctly', () => {
    const base = { easeFactor: 2.5, intervalDays: 0, repetitions: 0 };
    const r1 = computeSm2NextReview(base, 5, new Date('2026-12-06T00:00:00Z'));
    expect(r1.repetitions).toBe(1);
    expect(r1.intervalDays).toBe(1);

    const r2 = computeSm2NextReview(r1, 5, new Date('2026-12-07T00:00:00Z'));
    expect(r2.repetitions).toBe(2);
    expect(r2.intervalDays).toBe(6);

    const lapse = computeSm2NextReview(r2, 1, new Date('2026-12-13T00:00:00Z'));
    expect(lapse.repetitions).toBe(0);
    expect(lapse.intervalDays).toBe(1);
  });

  it('evaluates weighted 9-factor opportunity score accurately', () => {
    const strong = computeWeightedIdeaScore(
      {
        marketDemand: 9,
        revenuePotential: 9,
        startupCost: 8,
        competition: 7,
        technicalFeasibility: 9,
        operationalComplexity: 8,
        timeToLaunch: 8,
        strategicRelevance: 9,
        risk: 7,
      },
      DEFAULT_IDEA_WEIGHTS
    );
    expect(strong).toBeGreaterThan(8.0);
  });

  it('classifies captures and extracts natural language search filters', () => {
    const fin = classifyCaptureHeuristic('Pay KES 12,500 server invoice via M-Pesa', 'text');
    expect(fin.category).toBe('Financial');

    const crm = classifyCaptureHeuristic('Follow up with Acme lead on proposal', 'text');
    expect(crm.category).toBe('Client');

    const unclear = classifyCaptureHeuristic('Blue elephant', 'text');
    expect(unclear.needsClarification).toBe(true);

    expect(extractNaturalLanguageFilter('show overdue tasks').intent).toBe('overdue_tasks');
    expect(extractNaturalLanguageFilter('find my notes about postgres').intent).toBe('notes');
    expect(extractNaturalLanguageFilter('find my notes about postgres').subject).toBe('postgres');
  });

  it('formats timezone dates and generates daily briefing snapshots safely', () => {
    const key = formatTimezoneDateKey('Africa/Nairobi', new Date('2026-12-06T21:30:00Z'));
    expect(key).toBe('2026-12-07'); // UTC+3 crosses midnight into Dec 7 in Nairobi

    const v2 = createInitialHeimdalV2Data();
    const minState = {
      activeRoute: 'command-center',
      focusLockActive: true,
      drawerOpen: false,
      tunnelVisionOpen: false,
      settingsOpen: false,
      selectedTaskId: 't1',
      settings: {
        lockedProjectTitle: 'Launch Heimdal V2',
        lockedProjectDomain: 'Ventures',
        primaryFocusCategory: 'Venture',
        primaryFocusEntityId: 'v1',
        primaryFocusTime: '09:00',
        degreeCreditsDone: 90,
        degreeCreditsTotal: 120,
        daysRemaining: 45,
        dailyStudyFloorMins: 90,
        avgCycleTime: '2d',
      },
      priorityTasks: [
        {
          id: 't1',
          title: 'Deploy Postgres migration',
          tag: 'Venture',
          duration: '45m',
          completed: false,
          subtasks: [],
          reminders: [],
          attachments: [],
          scratchpad: '',
        },
      ],
      academicUnits: [],
      academicDeliverables: [],
      studyBlocks: [],
      ventures: [],
      shippedReleases: [],
      clientProjects: [],
      scopeCreepItems: [],
      habits: [],
      gymRunStreakDays: 0,
      academicsStreakDays: 0,
      trainingDays: [],
      lifts: [],
      habitTriggers: [],
      waitlistIdeas: [],
      parkedIdeaCount: 0,
      acknowledgedNotifications: [],
      workHistory: [],
      platformAlarms: [],
    } as unknown as WorkspaceState;

    const briefing = generateDailyBriefingSnapshot(minState, v2, 'morning');
    expect(briefing.contentMarkdown).toContain('Launch Heimdal V2');
    expect(briefing.contentMarkdown).toContain('Deploy Postgres migration');
    expect(getDefaultPreferences().primaryCurrency).toBe('KES');
  });

  it('builds chronological lift progress timelines, formats lap timers, checks hydration reminders, and aggregates achievement points', () => {
    const timeline = buildExerciseProgressTimeline(
      [
        {
          id: 'lp-1',
          exerciseName: 'Barbell Bench Press',
          weightKg: 60,
          sets: 3,
          reps: 8,
          deltaKg: 0,
          isPr: true,
          recordedAt: '2026-12-01T10:00:00Z',
        },
        {
          id: 'lp-2',
          exerciseName: 'Barbell Bench Press',
          weightKg: 67.5,
          sets: 3,
          reps: 8,
          deltaKg: 7.5,
          isPr: true,
          recordedAt: '2026-12-05T10:00:00Z',
        },
      ],
      [],
      'barbell bench press'
    );
    expect(timeline).toHaveLength(2);
    expect(timeline[1].deltaKg).toBe(7.5);
    expect(timeline[1].isPr).toBe(true);

    expect(formatLapDuration(65430)).toBe('01:05.43');
    expect(formatLapDuration(3661000)).toBe('01:01:01.00');

    const hydration = summarizeHydrationProgress(
      [
        {
          id: 'h1',
          date: '2026-12-06',
          mealType: 'hydration',
          foodName: 'Water',
          calories: 0,
          proteinG: 0,
          carbsG: 0,
          fatsG: 0,
          waterMl: 1500,
        },
      ],
      '2026-12-06',
      { dailyTargetMl: 3000, reminderEnabled: true, reminderIntervalMinutes: 120 },
      new Date('2026-12-06T12:00:00Z').getTime()
    );
    expect(hydration.pct).toBe(50);
    expect(hydration.remainingMl).toBe(1500);
    expect(hydration.shouldRemind).toBe(true);

    const pts = computeAchievementPointsTotals([
      { id: 'p1', category: 'lift', title: 'Bench PR', points: 35, createdAt: '2026-12-06T10:00:00Z' },
      { id: 'p2', category: 'lap_timer', title: 'Track Laps', points: 25, createdAt: '2026-12-06T11:00:00Z' },
      { id: 'p3', category: 'hydration', title: 'Water Goal', points: 40, createdAt: '2026-12-06T18:00:00Z' },
    ]);
    expect(pts.totalPoints).toBe(100);
    expect(pts.byCategory.lift).toBe(35);
    expect(pts.byCategory.lap_timer).toBe(25);
  });

  it('initializes onlineCourses in Study Hub data and computes lesson, module, and completed course progress accurately', () => {
    const v2 = createInitialHeimdalV2Data();
    expect(Array.isArray(v2.onlineCourses)).toBe(true);
    expect(v2.onlineCourses).toHaveLength(0);

    const byLessons = computeCourseProgressPct({
      id: 'oc-1',
      title: 'Designing Data-Intensive Applications',
      platform: 'Book / Docs',
      category: 'Self-Study / Book',
      status: 'in_progress',
      completedLessons: 6,
      totalLessons: 12,
      hoursSpent: 8.5,
      modules: [],
      createdAt: '2026-12-06T10:00:00Z',
      updatedAt: '2026-12-06T10:00:00Z',
    });
    expect(byLessons).toBe(50);

    const byModules = computeCourseProgressPct({
      id: 'oc-2',
      title: 'AWS Solutions Architect',
      platform: 'Coursera',
      category: 'Certification',
      status: 'in_progress',
      completedLessons: 0,
      totalLessons: 0,
      hoursSpent: 4,
      modules: [
        { id: 'm1', title: 'IAM & VPC', completed: true },
        { id: 'm2', title: 'EC2 & Auto Scaling', completed: true },
        { id: 'm3', title: 'S3 & Storage', completed: false },
        { id: 'm4', title: 'Serverless', completed: false },
      ],
      createdAt: '2026-12-06T10:00:00Z',
      updatedAt: '2026-12-06T10:00:00Z',
    });
    expect(byModules).toBe(50);

    const completedNoCounts = computeCourseProgressPct({
      id: 'oc-3',
      title: 'Docker Workshop',
      platform: 'YouTube',
      category: 'Workshop',
      status: 'completed',
      completedLessons: 0,
      totalLessons: 0,
      hoursSpent: 3,
      certificateEarned: true,
      modules: [],
      createdAt: '2026-12-06T10:00:00Z',
      updatedAt: '2026-12-06T10:00:00Z',
    });
    expect(completedNoCounts).toBe(100);
  });

  it('routes intelligence to Intelligence Hub and redirects legacy agent routes cleanly', () => {
    expect(normalizeV2Route('intelligence')).toBe('intelligence');
    expect(normalizeV2Route('agent')).toBe('intelligence');
    expect(normalizeV2Route('command-center')).toBe('command-center');

    const palette = buildPaletteItems(
      createInitialWorkspaceState(),
      { tasks: [], events: [], alarms: [] },
      createInitialHeimdalV2Data()
    );
    expect(palette.some((item) => item.kind === 'route' && item.route === 'command-center')).toBe(
      true
    );
  });
});
