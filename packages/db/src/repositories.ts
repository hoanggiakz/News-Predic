import type { KEYWORD_PRIORITIES } from '@htr/config';
import type {
  FinalScanStatus,
  Item,
  ItemScore,
  ScoringInput,
  SourceHealth,
  SourceType,
} from '@htr/core';

import type { Json } from './database.types';
import type { NicheSeedPlan, SeedState } from './seed/types';

// Plan §3.7: repositories follow what a job needs to do, not one per table, so the worker can be
// tested against the in-memory fakes in ./testing and run against Supabase unchanged.

export type { Json } from './database.types';

export const SCAN_JOBS = ['scan-trending', 'scan-niche'] as const;
export type ScanJob = (typeof SCAN_JOBS)[number];

// data-model.md item_niche_candidates.reason; trending_chart is the general chart (plan Q3).
export const NICHE_CANDIDATE_REASONS = [
  'trending_chart',
  'category',
  'keyword',
  'search',
  'rss_feed',
] as const;
export type NicheCandidateReason = (typeof NICHE_CANDIDATE_REASONS)[number];

export type KeywordPriority = (typeof KEYWORD_PRIORITIES)[number];

export type FinishScanInput = {
  status: FinalScanStatus;
  finishedAt: Date;
  /** Counts per step and source; never holds a secret (BR-503). */
  stats: Json;
  errorSummary: string | null;
};

export interface ScanRepository {
  /** Opens a scan in status `running` and returns its id. */
  createScan(input: { job: ScanJob; startedAt: Date }): Promise<string>;
  finishScan(scanId: string, input: FinishScanInput): Promise<void>;
}

export type QuotaUsageRecord = {
  sourceType: SourceType;
  /** YYYY-MM-DD; for YouTube the America/Los_Angeles date from getQuotaDate (BR-102). */
  quotaDate: string;
  operation: string;
  units: number;
  /** Set for keyword searches so BR-103 can count them per day. */
  keyword: string | null;
  scanId: string | null;
};

export interface QuotaRepository {
  /** Spec 001 R7: called right after each API call, before its result is used. */
  recordUsage(record: QuotaUsageRecord): Promise<void>;
  /** BR-102: units spent by one source on one quota date. */
  getUsageToday(sourceType: SourceType, quotaDate: string): Promise<number>;
  /** BR-103: how many YouTube search.list calls a keyword has had on one quota date. */
  getKeywordSearchCountToday(quotaDate: string, keyword: string): Promise<number>;
}

export type ItemToPersist = {
  item: Item;
  /** Trimmed source payload (BR-501), or null when there is none. */
  raw: Json | null;
};

/** A niche an item was attached to before AI confirms it (glossary: nicheCandidate). */
export type NicheCandidate = {
  sourceType: SourceType;
  sourceId: string;
  nicheId: string;
  reason: NicheCandidateReason;
  matchedTerm: string | null;
};

export type PersistBatchResult = {
  items: number;
  /** Items seen for the first time in this scan. */
  newItems: number;
  snapshots: number;
  /** Candidates added; existing ones are kept as they were. */
  newCandidates: number;
};

export interface ItemRepository {
  /**
   * Spec 001 R7, BR-202: upserts items by (sourceType, sourceId), keeping firstSeenScanId; adds one
   * metrics snapshot for this scan per item that has metrics (BR-206: none for metricsAvailable =
   * false, as RSS items are); adds candidates without touching existing ones.
   * Items must be unique by (sourceType, sourceId) within one batch, as in a single SQL upsert.
   */
  persistBatch(
    scanId: string,
    items: readonly ItemToPersist[],
    candidates: readonly NicheCandidate[],
    capturedAt: Date,
  ): Promise<PersistBatchResult>;
}

export interface SourceHealthRepository {
  /** BR-105: the stored health of each key; keys never seen are absent from the map. */
  get(sourceKeys: readonly string[]): Promise<Map<string, SourceHealth>>;
  save(rows: readonly SourceHealth[]): Promise<void>;
}

export type ActiveNiche = {
  id: string;
  slug: string;
  youtubeCategoryIds: string[];
  includeKeywords: { term: string; priority: KeywordPriority }[];
  excludeKeywords: string[];
  /** The niche's category feeds that are switched on (spec 002 R5); disabled feeds are left out. */
  rssFeeds: { name: string; url: string }[];
  /**
   * The niche's own hot thresholds (BR-205); null where it sets none, so that side falls back to
   * app_settings.thresholds (spec 003 plan P1).
   */
  thresholds: { instant: number | null; digest: number | null };
};

/** Spec 003 R3: what the score step reads and writes. */
export interface ScoringRepository {
  /**
   * Items with metrics (BR-206) published at or after `since`, each with its latest snapshot and
   * every niche it is a candidate for. Items without a snapshot are left out: nothing to compare.
   */
  loadScoringInputs(since: Date): Promise<ScoringInput[]>;
  /**
   * Upserts on (item_id, niche_id), so only the latest score of each pair is kept (spec 003 Q5).
   * Pairs must be unique within one call, as in a single SQL upsert.
   */
  saveItemScores(scanId: string, scores: readonly ItemScore[], computedAt: Date): Promise<void>;
}

export interface NicheConfigRepository {
  /** Enabled niches with their keywords; disabled niches are never scanned (BR-603). */
  loadActiveNiches(): Promise<ActiveNiche[]>;
  /** Raw app_settings values by key; callers validate them with @htr/config before use. */
  loadAppSettings(): Promise<Record<string, Json>>;
}

/** Spec 001 R2: what `pnpm db:seed` reads and writes. Kept apart from the worker's repositories. */
export interface NicheSeedRepository {
  /** Every niche, enabled or not, with its keywords and feeds, and all app_settings. */
  loadSeedState(): Promise<SeedState>;
  /** Applies the whole plan in one transaction, or nothing of it. */
  applySeed(plan: NicheSeedPlan): Promise<void>;
}

/** Everything a scan job needs from storage; Supabase and the in-memory fakes both provide it. */
export type Repositories = {
  scans: ScanRepository;
  quota: QuotaRepository;
  items: ItemRepository;
  sourceHealth: SourceHealthRepository;
  nicheConfig: NicheConfigRepository;
  scoring: ScoringRepository;
};
