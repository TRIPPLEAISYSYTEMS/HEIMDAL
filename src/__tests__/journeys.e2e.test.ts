import { describe, expect, it } from 'vitest';
import {
  classifyCaptureHeuristic,
  computeSm2NextReview,
  computeWeightedIdeaScore,
  convertToKes,
  DEFAULT_IDEA_WEIGHTS,
  findDuplicateTransactions,
  parseFinanceCsv,
} from '../lib/heimdalV2Helpers';
import { createInitialHeimdalV2Data } from '../context/HeimdalV2Context';
import { DEFAULT_CRM_STAGES } from '../types/neuralTrack';

describe('End-to-End Critical User Journeys', () => {
  it('Journey 1: Capture -> Opportunity Scoring -> Venture Readiness Lifecycle', () => {
    const store = createInitialHeimdalV2Data();
    const rawIdea = 'Launch B2B M-Pesa reconciliation SaaS opportunity for Kenyan SMEs';
    const classification = classifyCaptureHeuristic(rawIdea, 'text');
    expect(classification.category).toBe('Financial');

    const oppScore = computeWeightedIdeaScore(
      {
        marketDemand: 9,
        revenuePotential: 8,
        startupCost: 8,
        competition: 7,
        technicalFeasibility: 9,
        operationalComplexity: 8,
        timeToLaunch: 8,
        strategicRelevance: 9,
        risk: 7,
      },
      store.preferences.ideaEvaluationWeights ?? DEFAULT_IDEA_WEIGHTS
    );
    expect(oppScore).toBeGreaterThanOrEqual(8.0);
    expect(store.opportunities).toEqual([]);
  });

  it('Journey 2: 11-Stage CRM Pipeline Valuation & KES Multi-Currency Finance Reconciliation', () => {
    expect(DEFAULT_CRM_STAGES).toHaveLength(11);
    expect(DEFAULT_CRM_STAGES[0]).toBe('New prospect');
    expect(DEFAULT_CRM_STAGES).toContain('Won');

    const usdDealKes = convertToKes(2500, 'USD');
    const eurDealKes = convertToKes(1000, 'EUR');
    expect(usdDealKes + eurDealKes).toBe(2500 * 129 + 1000 * 139.5);

    const csv = [
      'Date,Description,Amount,Type,Category,Currency',
      '2026-12-04,Retainer USD,1000,income,Client Retainer,USD',
      '2026-12-05,Office Fiber,5500,expense,Internet,KES',
    ].join('\n');
    const firstPass = parseFinanceCsv(csv, 'acc-mpesa');
    const { unique: firstUnique } = findDuplicateTransactions(firstPass, []);
    expect(firstUnique).toHaveLength(2);

    const persisted = firstUnique.map((row, idx) => ({
      ...row,
      id: `tx-${idx}`,
      createdAt: '2026-12-05T10:00:00Z',
    }));
    const reimport = findDuplicateTransactions(firstPass, persisted);
    expect(reimport.unique).toHaveLength(0);
    expect(reimport.duplicates).toHaveLength(2);
  });

  it('Journey 3: Academic Flashcard Mastery Progression Over Multiple Reviews', () => {
    let card = {
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: '2026-12-01T00:00:00Z',
    };
    const d1 = new Date('2026-12-01T08:00:00Z');
    card = computeSm2NextReview(card, 4, d1);
    expect(card.intervalDays).toBe(1);

    const d2 = new Date(card.nextReviewAt);
    card = computeSm2NextReview(card, 5, d2);
    expect(card.intervalDays).toBe(6);

    const d3 = new Date(card.nextReviewAt);
    card = computeSm2NextReview(card, 5, d3);
    expect(card.intervalDays).toBeGreaterThanOrEqual(15);
    expect(card.repetitions).toBe(3);
  });
});
