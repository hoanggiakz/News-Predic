import { isItemFresh } from './freshness';
import {
  HOT_SCORE_FORMULA_VERSION,
  coverageScore,
  hotLevel,
  hotScore,
  itemVelocity,
  recencyScore,
  velocityScore,
  type HotLevel,
  type HotScoreSettings,
  type HotScoreWeights,
  type HotThresholds,
  type VelocityMethod,
} from './hot-score';
import type { SourceType } from './item';

/** One item with its latest metrics snapshot and the niches it is a candidate for. */
export type ScoringInput = {
  itemId: string;
  sourceType: SourceType;
  publishedAt: Date;
  views: number | null;
  capturedAt: Date;
  nicheIds: readonly string[];
};

/** An enabled niche with the hot thresholds it uses (its own, or the defaults). */
export type ScoringNiche = { id: string; thresholds: HotThresholds };

/** Spec 003 R3: everything needed to recompute a score by hand. */
export type ScoreBreakdown = {
  velocity: number;
  velocityScore: number;
  velocityMethod: VelocityMethod;
  sampleSize: number;
  coverageScore: number;
  sourceCoverage: number;
  recencyScore: number;
  weights: HotScoreWeights;
  thresholds: HotThresholds;
  formulaVersion: string;
};

export type ItemScore = {
  itemId: string;
  nicheId: string;
  hotScore: number;
  hotLevel: HotLevel;
  breakdown: ScoreBreakdown;
};

export type ScoringCounts = {
  /** Items with at least one score. */
  items: number;
  /** (item, niche) pairs scored. */
  scores: number;
  /** Pairs whose velocity was put on the absolute scale for lack of comparable items. */
  absolute: number;
} & Record<HotLevel, number>;

export type ScoreItemsInput = {
  items: readonly ScoringInput[];
  niches: readonly ScoringNiche[];
  settings: HotScoreSettings;
  now: Date;
};

// Spec 003 §2: one item comes from exactly one source type; topics (spec 004) bring the real count.
const ITEM_SOURCE_COVERAGE = 1;
const MS_PER_DAY = 86_400_000;

type Measured = ScoringInput & { velocity: number };

const groupKey = (nicheId: string, sourceType: SourceType): string =>
  `${nicheId}\u0000${sourceType}`;

/**
 * BR-204: the velocities an item is ranked against, by (niche, source type), over every item
 * published within the window, including those too old to be scored themselves.
 */
function comparisonGroups(
  measured: readonly Measured[],
  input: ScoreItemsInput,
): Map<string, number[]> {
  const since = input.now.getTime() - input.settings.percentileWindowDays * MS_PER_DAY;
  const groups = new Map<string, number[]>();
  for (const item of measured) {
    if (item.publishedAt.getTime() < since) continue;
    for (const nicheId of new Set(item.nicheIds)) {
      const key = groupKey(nicheId, item.sourceType);
      const group = groups.get(key);
      if (group === undefined) groups.set(key, [item.velocity]);
      else group.push(item.velocity);
    }
  }
  return groups;
}

function scoreOne(
  item: Measured,
  niche: ScoringNiche,
  sample: readonly number[],
  input: ScoreItemsInput,
): ItemScore | null {
  const { settings, now } = input;
  const velocity = velocityScore(item.velocity, sample, {
    minPercentileSample: settings.minPercentileSample,
    fullScore: settings.velocityFullScore[item.sourceType],
  });
  if (velocity === null) return null;
  const parts = {
    velocityScore: velocity.score,
    coverageScore: coverageScore(ITEM_SOURCE_COVERAGE, settings),
    recencyScore: recencyScore(item.publishedAt, now, settings),
  };
  const score = hotScore(parts, settings.weights);
  return {
    itemId: item.itemId,
    nicheId: niche.id,
    hotScore: score,
    hotLevel: hotLevel(score, niche.thresholds),
    breakdown: {
      velocity: item.velocity,
      ...parts,
      velocityMethod: velocity.method,
      sampleSize: velocity.sampleSize,
      sourceCoverage: ITEM_SOURCE_COVERAGE,
      weights: settings.weights,
      thresholds: niche.thresholds,
      formulaVersion: HOT_SCORE_FORMULA_VERSION,
    },
  };
}

function countScores(scores: readonly ItemScore[]): ScoringCounts {
  const counts: ScoringCounts = {
    items: 0,
    scores: 0,
    absolute: 0,
    instant: 0,
    digest: 0,
    ignore: 0,
  };
  counts.items = new Set(scores.map((score) => score.itemId)).size;
  for (const score of scores) {
    counts.scores += 1;
    counts[score.hotLevel] += 1;
    if (score.breakdown.velocityMethod === 'absolute') counts.absolute += 1;
  }
  return counts;
}

/**
 * Spec 003 R4: scores every fresh item (BR-201) with a view count for each enabled niche it is a
 * candidate for, ranking its velocity among items of the same niche and source type (BR-204).
 * Items without a view count are left for topic scoring (BR-206, spec 004); niches missing from
 * `niches` (disabled) are skipped.
 */
export function scoreItems(input: ScoreItemsInput): {
  scores: ItemScore[];
  counts: ScoringCounts;
} {
  const { settings, now } = input;
  const measured: Measured[] = [];
  for (const item of input.items) {
    const velocity = itemVelocity(item, settings);
    if (velocity !== null) measured.push({ ...item, velocity });
  }
  const groups = comparisonGroups(measured, input);
  const nicheById = new Map(input.niches.map((niche) => [niche.id, niche]));

  const scores: ItemScore[] = [];
  for (const item of measured) {
    if (!isItemFresh(item.publishedAt, now, settings.maxItemAgeHours)) continue;
    for (const nicheId of new Set(item.nicheIds)) {
      const niche = nicheById.get(nicheId);
      const sample = groups.get(groupKey(nicheId, item.sourceType));
      if (niche === undefined || sample === undefined) continue;
      const score = scoreOne(item, niche, sample, input);
      if (score !== null) scores.push(score);
    }
  }
  return { scores, counts: countScores(scores) };
}
