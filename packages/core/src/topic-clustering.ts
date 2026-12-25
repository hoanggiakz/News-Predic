/**
 * Spec 004 R3 settings, validated by @htr/config (app_settings.clustering) before they reach here.
 * Weights, the 72-hour limit, the coverage cap and the hot thresholds come from spec 003 instead.
 */
export type ClusteringSettings = {
  /** BR-207: items about one event are at most this many hours apart. */
  windowHours: number;
  /** Lowest title similarity (0-1) for two items to be about the same event (ADR-003). */
  similarityThreshold: number;
  /** Days of titles the IDF table is built from. */
  idfWindowDays: number;
  /** BR-206: how far back the mentions of a topic are counted. */
  mentionWindowHours: number;
  /** Mentions within the window that score 1 for items without metrics (spec 004 Q4). */
  mentionFullScore: number;
};
