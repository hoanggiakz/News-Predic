import type { ClusteringSettings } from '@htr/core';
import { z } from 'zod';

// Spec 004 R3 knobs for the cluster step of both scan jobs. The seed never writes
// app_settings.clustering; an admin adds it to override any of these.
export const DEFAULT_CLUSTERING_SETTINGS = {
  // BR-207.
  windowHours: 48,
  // Provisional: spec 004 §7 measured 0.40 by hand. Task T2.2 picks the value on the labelled pairs
  // (plan P6, P10) and ADR-003 records it.
  similarityThreshold: 0.4,
  idfWindowDays: 7,
  // BR-206.
  mentionWindowHours: 2,
  // Spec 004 Q4: three mentions in two hours score 1.
  mentionFullScore: 3,
} as const satisfies ClusteringSettings;

const positiveInt = z.int().positive();
const positive = z.number().positive();
const shape = {
  windowHours: positiveInt,
  similarityThreshold: z.number().min(0).max(1),
  idfWindowDays: positiveInt,
  mentionWindowHours: positive,
  mentionFullScore: positive,
};

export const clusteringSettingsSchema = z.strictObject(
  shape,
) satisfies z.ZodType<ClusteringSettings>;

const overrideSchema = clusteringSettingsSchema.partial();

export class ClusteringSettingsError extends Error {
  constructor(details: string) {
    super(`Invalid app_settings.clustering: ${details}`);
    this.name = 'ClusteringSettingsError';
  }
}

// exactOptionalPropertyTypes: keys an override sets to undefined must not erase defaults.
const definedOnly = (value: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));

/** Merges an optional override (the raw value of app_settings.clustering) onto the defaults. */
export function resolveClusteringSettings(override: unknown): ClusteringSettings {
  let provided: z.output<typeof overrideSchema> = {};
  if (override !== undefined && override !== null) {
    const parsed = overrideSchema.safeParse(override);
    if (!parsed.success) throw new ClusteringSettingsError(z.prettifyError(parsed.error));
    provided = parsed.data;
  }
  const result = clusteringSettingsSchema.safeParse({
    ...DEFAULT_CLUSTERING_SETTINGS,
    ...definedOnly(provided),
  });
  if (!result.success) throw new ClusteringSettingsError(z.prettifyError(result.error));
  return result.data;
}
