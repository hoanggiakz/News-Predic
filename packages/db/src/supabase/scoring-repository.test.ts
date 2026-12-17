import type { ItemScore } from '@htr/core';
import { describe, expect, it } from 'vitest';

import { SCORING_INPUT_SELECT, itemScoreToRow, rowToScoringInput } from './scoring-repository';

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'item-1',
  source_type: 'youtube',
  published_at: '2026-12-14T00:00:00+00:00',
  item_metrics: [{ views: 1200, captured_at: '2026-12-15T03:00:00.123456+00:00' }],
  item_niche_candidates: [{ niche_id: 'niche-cars' }, { niche_id: 'niche-tech' }],
  ...overrides,
});

describe('rowToScoringInput', () => {
  it('turns an items row with its latest snapshot and candidates into a ScoringInput', () => {
    expect(rowToScoringInput(row())).toEqual({
      itemId: 'item-1',
      sourceType: 'youtube',
      publishedAt: new Date('2026-12-14T00:00:00Z'),
      views: 1200,
      capturedAt: new Date('2026-12-15T03:00:00.123Z'),
      nicheIds: ['niche-cars', 'niche-tech'],
    });
  });

  it('keeps a hidden view count as null', () => {
    const input = rowToScoringInput(
      row({ item_metrics: [{ views: null, captured_at: '2026-12-15T03:00:00+00:00' }] }),
    );
    expect(input?.views).toBeNull();
  });

  it('leaves out an item without any snapshot', () => {
    expect(rowToScoringInput(row({ item_metrics: [] }))).toBeNull();
  });

  it.each([
    ['an unknown source type', { source_type: 'tiktok' }],
    ['a date that is not a timestamp', { published_at: 'hôm qua' }],
    [
      'a negative view count',
      { item_metrics: [{ views: -1, captured_at: '2026-12-15T03:00:00Z' }] },
    ],
    ['no candidates array', { item_niche_candidates: null }],
  ])('rejects a row with %s', (_case, overrides) => {
    expect(() => rowToScoringInput(row(overrides))).toThrow(
      /^items scoring select returned an invalid row: /,
    );
  });

  it('asks for the snapshot and candidate columns it reads', () => {
    expect(SCORING_INPUT_SELECT).toContain('item_metrics(views, captured_at)');
    expect(SCORING_INPUT_SELECT).toContain('item_niche_candidates(niche_id)');
  });
});

describe('itemScoreToRow', () => {
  it('BR-204, BR-205: writes the score, level and breakdown under the item_scores columns', () => {
    const breakdown: ItemScore['breakdown'] = {
      velocity: 1200,
      velocityScore: 0.9,
      velocityMethod: 'percentile',
      sampleSize: 120,
      coverageScore: 1 / 3,
      sourceCoverage: 1,
      recencyScore: 0.6,
      weights: { velocity: 0.5, coverage: 0.3, recency: 0.2 },
      thresholds: { instant: 80, digest: 50 },
      formulaVersion: 'v1',
    };
    const score: ItemScore = {
      itemId: 'item-1',
      nicheId: 'niche-cars',
      hotScore: 67,
      hotLevel: 'digest',
      breakdown,
    };

    expect(itemScoreToRow('scan-1', score, new Date('2026-12-15T03:00:00Z'))).toEqual({
      item_id: 'item-1',
      niche_id: 'niche-cars',
      scan_id: 'scan-1',
      computed_at: '2026-12-15T03:00:00.000Z',
      hot_score: 67,
      hot_level: 'digest',
      score_breakdown: breakdown,
    });
  });
});
