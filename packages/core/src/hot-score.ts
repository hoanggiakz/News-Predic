import type { SourceType } from './item';

// BR-204: bump this whenever the shape of the formula changes. Weights and thresholds are config
// and are stored with each score instead (spec 003, question 7).
export const HOT_SCORE_FORMULA_VERSION = 'v1';

// Glossary: hotLevel (BR-205).
export const HOT_LEVELS = ['instant', 'digest', 'ignore'] as const;
export type HotLevel = (typeof HOT_LEVELS)[number];

export type HotScoreWeights = { velocity: number; coverage: number; recency: number };

/** BR-204 settings, validated by @htr/config (app_settings.scoring) before they reach here. */
export type HotScoreSettings = {
  /** Sum to 1. */
  weights: HotScoreWeights;
  /** BR-201: older items are not scored; also the span of recencyScore. */
  maxItemAgeHours: number;
  /** How far back the items a velocity is compared with were published. */
  percentileWindowDays: number;
  /** Fewer comparable items than this and velocityScore uses the absolute scale instead. */
  minPercentileSample: number;
  coverageCap: number;
  /** Floor of the age a velocity is divided by, so a video minutes old gets no inflated rate. */
  minAgeHours: number;
  /** Views per hour that score 1 on the absolute scale; absent for sources with no metrics. */
  velocityFullScore: Partial<Record<SourceType, number | undefined>>;
};

export type HotThresholds = { instant: number; digest: number };

export type VelocityMethod = 'percentile' | 'absolute';

export type VelocityScore = { score: number; method: VelocityMethod; sampleSize: number };

export type HotScoreParts = { velocityScore: number; coverageScore: number; recencyScore: number };

const MS_PER_HOUR = 3_600_000;

const hoursBetween = (from: Date, to: Date): number =>
  (to.getTime() - from.getTime()) / MS_PER_HOUR;

/**
 * Glossary velocity: views per hour since the item was published, at the time its views were
 * captured. Null when the source gives no view count (BR-206: nothing is estimated).
 */
export function itemVelocity(
  snapshot: { views: number | null; publishedAt: Date; capturedAt: Date },
  { minAgeHours }: Pick<HotScoreSettings, 'minAgeHours'>,
): number | null {
  if (snapshot.views === null) return null;
  return (
    snapshot.views / Math.max(hoursBetween(snapshot.publishedAt, snapshot.capturedAt), minAgeHours)
  );
}

/**
 * Mid-rank percentile of `value` within `sample`, which includes the value itself: values below it
 * count fully and equal values count half, so ties share one rank. Always within [0, 1].
 */
export function percentileRank(value: number, sample: readonly number[]): number {
  if (sample.length === 0) throw new RangeError('percentileRank needs a non-empty sample');
  let below = 0;
  let equal = 0;
  for (const other of sample) {
    if (other < value) below += 1;
    else if (other === value) equal += 1;
  }
  return (below + equal / 2) / sample.length;
}

/**
 * BR-204: the percentile of the velocity among comparable items, or, with fewer than
 * `minPercentileSample` of them, its share of `fullScore` capped at 1. Null when the sample is too
 * small and the source has no absolute scale.
 */
export function velocityScore(
  velocity: number,
  sample: readonly number[],
  settings: { minPercentileSample: number; fullScore: number | undefined },
): VelocityScore | null {
  const sampleSize = sample.length;
  if (sampleSize >= settings.minPercentileSample) {
    return { score: percentileRank(velocity, sample), method: 'percentile', sampleSize };
  }
  if (settings.fullScore === undefined) return null;
  return { score: Math.min(velocity / settings.fullScore, 1), method: 'absolute', sampleSize };
}

/** BR-204: min(sourceCoverage, cap) / cap. */
export function coverageScore(
  sourceCoverage: number,
  { coverageCap }: Pick<HotScoreSettings, 'coverageCap'>,
): number {
  return Math.min(sourceCoverage, coverageCap) / coverageCap;
}

/**
 * BR-204: 1 − hours since published / maxItemAgeHours, never below 0. An item dated after `now` is
 * as recent as can be and scores 1 (BR-504: both instants are compared, whatever their offset).
 */
export function recencyScore(
  publishedAt: Date,
  now: Date,
  { maxItemAgeHours }: Pick<HotScoreSettings, 'maxItemAgeHours'>,
): number {
  const share = hoursBetween(publishedAt, now) / maxItemAgeHours;
  return Math.min(1, Math.max(0, 1 - share));
}

/** BR-204: round(100 × weighted sum of the three parts), an integer from 0 to 100. */
export function hotScore(parts: HotScoreParts, weights: HotScoreWeights): number {
  const sum =
    weights.velocity * parts.velocityScore +
    weights.coverage * parts.coverageScore +
    weights.recency * parts.recencyScore;
  // Clears binary noise first, so 0.5 × 0.3 + … landing on x.4999999 still rounds as x.5 does.
  return Math.round(Number((100 * sum).toFixed(9)));
}

/** BR-205: instant from the instant threshold up, digest from the digest threshold up. */
export function hotLevel(score: number, thresholds: HotThresholds): HotLevel {
  if (score >= thresholds.instant) return 'instant';
  if (score >= thresholds.digest) return 'digest';
  return 'ignore';
}
