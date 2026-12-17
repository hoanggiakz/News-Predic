import { describe, expect, it } from 'vitest';

import type { HotScoreSettings } from './hot-score';
import { scoreItems, type ScoringInput, type ScoringNiche } from './score-items';

const NOW = new Date('2026-12-17T03:00:00Z');
const hoursBefore = (hours: number): Date => new Date(NOW.getTime() - hours * 3_600_000);

const SETTINGS: HotScoreSettings = {
  weights: { velocity: 0.5, coverage: 0.3, recency: 0.2 },
  maxItemAgeHours: 72,
  percentileWindowDays: 7,
  // Small, so a handful of items is enough to rank by percentile.
  minPercentileSample: 2,
  coverageCap: 3,
  minAgeHours: 1,
  velocityFullScore: { youtube: 50_000 },
};
const DEFAULTS = { instant: 80, digest: 50 };
const NICHES: ScoringNiche[] = [
  { id: 'tech', thresholds: DEFAULTS },
  { id: 'auto', thresholds: DEFAULTS },
];

/** A video published `ageHours` ago whose views at NOW give `velocity` views per hour. */
function input(itemId: string, nicheIds: string[], velocity: number, ageHours = 10): ScoringInput {
  return {
    itemId,
    sourceType: 'youtube',
    publishedAt: hoursBefore(ageHours),
    views: velocity * ageHours,
    capturedAt: NOW,
    nicheIds,
  };
}

const run = (items: ScoringInput[], niches = NICHES, settings = SETTINGS) =>
  scoreItems({ items, niches, settings, now: NOW });

const pairs = (result: ReturnType<typeof run>) =>
  result.scores.map((s) => [
    s.itemId,
    s.nicheId,
    s.breakdown.velocityScore,
    s.breakdown.sampleSize,
  ]);

describe('scoreItems', () => {
  it('BR-204: scores each item for each candidate niche against its own (niche, source type) group', () => {
    const result = run(
      [
        input('a', ['tech'], 100),
        input('b', ['tech', 'auto'], 300),
        input('t', ['tech'], 1_000_000),
      ].map((item) => (item.itemId === 't' ? { ...item, sourceType: 'threads' as const } : item)),
    );

    expect(pairs(result)).toEqual([
      ['a', 'tech', 0.25, 2],
      ['b', 'tech', 0.75, 2],
      // Alone in auto: below minPercentileSample, so the absolute scale (300 / 50 000).
      ['b', 'auto', 0.006, 1],
      // Threads has no absolute scale yet and too few items to rank, so it is not scored.
    ]);
  });

  it('BR-204, BR-201: ranks against items too old to be scored, but does not score them', () => {
    const result = run([input('fresh', ['tech'], 100), input('old', ['tech'], 1_000, 100)]);

    expect(pairs(result)).toEqual([['fresh', 'tech', 0.25, 2]]);
  });

  it('BR-204: leaves out of the sample items published before the comparison window', () => {
    const result = run([
      input('a', ['tech'], 100),
      input('b', ['tech'], 300),
      input('ancient', ['tech'], 5_000, 8 * 24),
    ]);

    expect(pairs(result).map(([, , , size]) => size)).toEqual([2, 2]);
  });

  it('BR-206: neither scores nor ranks against an item with no view count', () => {
    const silent = { ...input('rss', ['tech'], 0), sourceType: 'rss' as const, views: null };
    const result = run([input('a', ['tech'], 100), input('b', ['tech'], 300), silent]);

    expect(pairs(result)).toEqual([
      ['a', 'tech', 0.25, 2],
      ['b', 'tech', 0.75, 2],
    ]);
  });

  it('skips niches that are not enabled', () => {
    const result = run([input('a', ['tech', 'beauty'], 100), input('b', ['tech'], 300)]);

    expect(result.scores.map((s) => s.nicheId)).toEqual(['tech', 'tech']);
  });

  it("BR-205: sets each pair's level by its niche's thresholds", () => {
    const niches = [
      { id: 'tech', thresholds: DEFAULTS },
      { id: 'auto', thresholds: { instant: 40, digest: 20 } },
    ];
    // Velocity 50 000 on the absolute scale: 100 × (0.5 + 0.3 / 3 + 0.2 × (1 − 1/72)) = 79.7 → 80.
    const result = run([input('a', ['tech', 'auto'], 50_000, 1)], niches, {
      ...SETTINGS,
      minPercentileSample: 30,
    });

    expect(result.scores.map((s) => [s.nicheId, s.hotScore, s.hotLevel])).toEqual([
      ['tech', 80, 'instant'],
      ['auto', 80, 'instant'],
    ]);
    const lower = run([input('a', ['tech', 'auto'], 5_000, 36)], niches, {
      ...SETTINGS,
      minPercentileSample: 30,
    });
    // 100 × (0.5 × 0.1 + 0.1 + 0.2 × 0.5) = 25
    expect(lower.scores.map((s) => [s.nicheId, s.hotScore, s.hotLevel])).toEqual([
      ['tech', 25, 'ignore'],
      ['auto', 25, 'digest'],
    ]);
  });

  it('records everything needed to recompute the score', () => {
    const [score] = run([input('a', ['tech'], 100, 36), input('b', ['tech'], 300)]).scores;

    expect(score).toEqual({
      itemId: 'a',
      nicheId: 'tech',
      // 100 × (0.5 × 0.25 + 0.3 × 1/3 + 0.2 × 0.5) = 12.5 + 10 + 10 = 32.5 → 33
      hotScore: 33,
      hotLevel: 'ignore',
      breakdown: {
        velocity: 100,
        velocityScore: 0.25,
        velocityMethod: 'percentile',
        sampleSize: 2,
        coverageScore: 1 / 3,
        sourceCoverage: 1,
        recencyScore: 0.5,
        weights: SETTINGS.weights,
        thresholds: DEFAULTS,
        formulaVersion: 'v1',
      },
    });
  });

  it('counts items, pairs, absolute-scale pairs and pairs by level', () => {
    const result = run([input('a', ['tech', 'auto'], 100), input('b', ['tech'], 300)]);

    expect(result.counts).toEqual({
      items: 2,
      scores: 3,
      absolute: 1,
      instant: 0,
      // b in tech: 100 × (0.5 × 0.75 + 0.1 + 0.2 × (1 − 10/72)) = 64.7 → 65
      digest: 1,
      ignore: 2,
    });
  });
});
