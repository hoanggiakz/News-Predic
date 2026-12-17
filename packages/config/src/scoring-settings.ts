import type { HotScoreSettings } from '@htr/core';
import { z } from 'zod';

// BR-204 knobs for the score step of both scan jobs (spec 003 R2, plan §3.2). The seed never writes
// app_settings.scoring; an admin adds it to override any of these (spec 007 edits it later).
export const DEFAULT_SCORING_SETTINGS = {
  weights: { velocity: 0.5, coverage: 0.3, recency: 0.2 },
  // BR-201: older items are not scored. Kept apart from app_settings.rss.maxItemAgeHours, which
  // decides what is stored (spec 003, question 8).
  maxItemAgeHours: 72,
  percentileWindowDays: 7,
  minPercentileSample: 30,
  coverageCap: 3,
  minAgeHours: 1,
  // Spec 003 question 4: close to the 90th percentile of 632 real videos on 2026-12-17.
  velocityFullScore: { youtube: 50_000 },
} as const;

// The weights may drift from 1 by this much, so 0.1 + 0.2 + 0.7 written by hand still passes.
const WEIGHT_SUM_TOLERANCE = 0.001;

const weight = z.number().min(0).max(1);
const positiveInt = z.int().positive();
const positive = z.number().positive();

const weightsSchema = z.strictObject({ velocity: weight, coverage: weight, recency: weight });
const velocityFullScoreSchema = z.strictObject({
  youtube: positive.optional(),
  threads: positive.optional(),
  rss: positive.optional(),
});

export const scoringSettingsSchema = z
  .strictObject({
    weights: weightsSchema,
    maxItemAgeHours: positiveInt,
    percentileWindowDays: positiveInt,
    minPercentileSample: positiveInt,
    coverageCap: positiveInt,
    minAgeHours: positive,
    velocityFullScore: velocityFullScoreSchema,
  })
  .refine(
    ({ weights }) =>
      Math.abs(weights.velocity + weights.coverage + weights.recency - 1) <= WEIGHT_SUM_TOLERANCE,
    { path: ['weights'], message: 'weights must add up to 1 (BR-204)' },
  );

// An override may set part of a nested object too: { weights: { velocity: 0.6, coverage: 0.2 } }.
const overrideSchema = z.strictObject({
  weights: weightsSchema.partial().optional(),
  maxItemAgeHours: positiveInt.optional(),
  percentileWindowDays: positiveInt.optional(),
  minPercentileSample: positiveInt.optional(),
  coverageCap: positiveInt.optional(),
  minAgeHours: positive.optional(),
  velocityFullScore: velocityFullScoreSchema.partial().optional(),
});

/** The core type, so the settings and the formula cannot drift apart. */
export type ScoringSettings = HotScoreSettings;

export class ScoringSettingsError extends Error {
  constructor(details: string) {
    super(`Invalid app_settings.scoring: ${details}`);
    this.name = 'ScoringSettingsError';
  }
}

// exactOptionalPropertyTypes: keys an override sets to undefined must not erase defaults.
const definedOnly = (value: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));

/**
 * Merges an optional override (the raw value of app_settings.scoring) onto the defaults, key by key
 * inside `weights` and `velocityFullScore` as well. The merged weights must still add up to 1.
 */
export function resolveScoringSettings(override: unknown): ScoringSettings {
  let provided: z.output<typeof overrideSchema> = {};
  if (override !== undefined && override !== null) {
    const parsed = overrideSchema.safeParse(override);
    if (!parsed.success) throw new ScoringSettingsError(z.prettifyError(parsed.error));
    provided = parsed.data;
  }
  const merged = {
    ...DEFAULT_SCORING_SETTINGS,
    ...definedOnly(provided),
    weights: { ...DEFAULT_SCORING_SETTINGS.weights, ...definedOnly(provided.weights ?? {}) },
    velocityFullScore: {
      ...DEFAULT_SCORING_SETTINGS.velocityFullScore,
      ...definedOnly(provided.velocityFullScore ?? {}),
    },
  };
  const result = scoringSettingsSchema.safeParse(merged);
  if (!result.success) throw new ScoringSettingsError(z.prettifyError(result.error));
  return result.data;
}
