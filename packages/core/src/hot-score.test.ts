import { describe, expect, it } from 'vitest';

import {
  HOT_SCORE_FORMULA_VERSION,
  coverageScore,
  hotLevel,
  hotScore,
  itemVelocity,
  percentileRank,
  recencyScore,
  velocityScore,
} from './hot-score';

const NOW = new Date('2026-12-17T03:00:00Z');
const hoursBefore = (hours: number): Date => new Date(NOW.getTime() - hours * 3_600_000);
const WEIGHTS = { velocity: 0.5, coverage: 0.3, recency: 0.2 };
const THRESHOLDS = { instant: 80, digest: 50 };

describe('itemVelocity', () => {
  it('divides views by the hours from publishing to the snapshot', () => {
    const snapshot = { views: 12_000, publishedAt: hoursBefore(10), capturedAt: hoursBefore(4) };
    expect(itemVelocity(snapshot, { minAgeHours: 1 })).toBe(2_000);
  });

  it('divides by minAgeHours for a video captured minutes after it went up', () => {
    const snapshot = { views: 900, publishedAt: hoursBefore(0.25), capturedAt: NOW };
    expect(itemVelocity(snapshot, { minAgeHours: 1 })).toBe(900);
  });

  it('BR-206: has no velocity when the source gives no view count', () => {
    const snapshot = { views: null, publishedAt: hoursBefore(5), capturedAt: NOW };
    expect(itemVelocity(snapshot, { minAgeHours: 1 })).toBeNull();
  });
});

describe('percentileRank', () => {
  it('BR-204: puts the smallest value near 0 and the largest near 1', () => {
    const sample = [10, 20, 30, 40];
    expect(percentileRank(10, sample)).toBe(0.125);
    expect(percentileRank(40, sample)).toBe(0.875);
  });

  it('BR-204: gives equal values the same mid rank', () => {
    expect(percentileRank(20, [10, 20, 20, 30])).toBe(0.5);
  });

  it('BR-204: ranks the only value in the middle', () => {
    expect(percentileRank(7, [7])).toBe(0.5);
  });

  it('refuses an empty sample', () => {
    expect(() => percentileRank(1, [])).toThrow(RangeError);
  });
});

describe('velocityScore', () => {
  const thirty = Array.from({ length: 30 }, (_, index) => (index + 1) * 100);

  it('BR-204: uses the percentile once there are 30 comparable items', () => {
    expect(velocityScore(3_000, thirty, { minPercentileSample: 30, fullScore: 50_000 })).toEqual({
      score: 29.5 / 30,
      method: 'percentile',
      sampleSize: 30,
    });
  });

  it('BR-204: falls back to the absolute scale with 29 comparable items', () => {
    const sample = thirty.slice(0, 29);
    expect(velocityScore(10_000, sample, { minPercentileSample: 30, fullScore: 50_000 })).toEqual({
      score: 0.2,
      method: 'absolute',
      sampleSize: 29,
    });
  });

  it('BR-204: caps the absolute scale at 1', () => {
    const result = velocityScore(80_000, [80_000], { minPercentileSample: 30, fullScore: 50_000 });
    expect(result?.score).toBe(1);
  });

  it('cannot score a small sample with no absolute scale', () => {
    expect(velocityScore(10, [10], { minPercentileSample: 30, fullScore: undefined })).toBeNull();
  });
});

describe('coverageScore', () => {
  it('BR-204: is a third per source type, capped at three', () => {
    expect(coverageScore(1, { coverageCap: 3 })).toBeCloseTo(1 / 3);
    expect(coverageScore(3, { coverageCap: 3 })).toBe(1);
    expect(coverageScore(5, { coverageCap: 3 })).toBe(1);
  });
});

describe('recencyScore', () => {
  const settings = { maxItemAgeHours: 72 };

  it('BR-204: falls from 1 to 0 over maxItemAgeHours', () => {
    expect(recencyScore(NOW, NOW, settings)).toBe(1);
    expect(recencyScore(hoursBefore(36), NOW, settings)).toBe(0.5);
    expect(recencyScore(hoursBefore(72), NOW, settings)).toBe(0);
    expect(recencyScore(hoursBefore(100), NOW, settings)).toBe(0);
  });

  it('BR-204, BR-504: scores 1 for an item dated after now, whatever offset it was written in', () => {
    expect(recencyScore(new Date('2026-12-17T11:00:00+07:00'), NOW, settings)).toBe(1);
    expect(recencyScore(new Date('2026-12-17T09:00:00+07:00'), NOW, settings)).toBe(1 - 1 / 72);
  });
});

describe('hotScore', () => {
  it('BR-204: matches a worked example', () => {
    // 100 × (0.5 × 0.8 + 0.3 × 1/3 + 0.2 × 0.5) = 40 + 10 + 10
    const parts = { velocityScore: 0.8, coverageScore: 1 / 3, recencyScore: 0.5 };
    expect(hotScore(parts, WEIGHTS)).toBe(60);
  });

  it('BR-204: rounds half up even when the float lands just below .5', () => {
    // 100 × (0.5 × 0.01 + 0.3 × 1/3 + 0.2 × 0.3) = 0.5 + 10 + 6 = 16.5, which floats compute as
    // 16.499999999999996, so a plain Math.round would give 16.
    const parts = { velocityScore: 0.01, coverageScore: 1 / 3, recencyScore: 0.3 };
    expect(hotScore(parts, WEIGHTS)).toBe(17);
  });

  it('BR-204: uses the weights it is given', () => {
    const parts = { velocityScore: 1, coverageScore: 0, recencyScore: 0 };
    expect(hotScore(parts, { velocity: 0.7, coverage: 0.2, recency: 0.1 })).toBe(70);
  });

  it('stays within 0 to 100', () => {
    expect(hotScore({ velocityScore: 1, coverageScore: 1, recencyScore: 1 }, WEIGHTS)).toBe(100);
    expect(hotScore({ velocityScore: 0, coverageScore: 0, recencyScore: 0 }, WEIGHTS)).toBe(0);
  });
});

describe('hotLevel', () => {
  it('BR-205: instant from 80, digest from 50, ignore below', () => {
    expect(hotLevel(80, THRESHOLDS)).toBe('instant');
    expect(hotLevel(79, THRESHOLDS)).toBe('digest');
    expect(hotLevel(50, THRESHOLDS)).toBe('digest');
    expect(hotLevel(49, THRESHOLDS)).toBe('ignore');
  });

  it("BR-205: uses a niche's own thresholds", () => {
    expect(hotLevel(70, { instant: 70, digest: 40 })).toBe('instant');
    expect(hotLevel(45, { instant: 70, digest: 40 })).toBe('digest');
  });
});

it('is formula v1', () => {
  expect(HOT_SCORE_FORMULA_VERSION).toBe('v1');
});
