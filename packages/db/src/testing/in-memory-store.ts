import { randomUUID } from 'node:crypto';

import type { HotLevel, Item, ScanStatus, ScoreBreakdown, SourceHealth } from '@htr/core';

import type {
  ActiveNiche,
  Json,
  NicheCandidateReason,
  QuotaUsageRecord,
  ScanJob,
} from '../repositories';

// Rows mirror the tables of the spec 001 migration, in application types, so the fakes can enforce
// the same unique keys and foreign keys the database does.

export type ScanRow = {
  id: string;
  job: ScanJob;
  status: ScanStatus;
  startedAt: Date;
  finishedAt: Date | null;
  stats: Json;
  errorSummary: string | null;
};

export type ItemRow = {
  id: string;
  item: Item;
  raw: Json | null;
  firstSeenScanId: string | null;
  lastSeenAt: Date;
};

export type ItemMetricsRow = {
  itemId: string;
  scanId: string;
  capturedAt: Date;
  views: number | null;
  likes: number | null;
  comments: number | null;
};

export type ItemScoreRow = {
  itemId: string;
  nicheId: string;
  scanId: string;
  computedAt: Date;
  hotScore: number;
  hotLevel: HotLevel;
  breakdown: ScoreBreakdown;
};

export type CandidateRow = {
  itemId: string;
  nicheId: string;
  reason: NicheCandidateReason;
  matchedTerm: string | null;
};

// rssFeeds is stored with its enabled flag; loadActiveNiches leaves the disabled ones out.
// thresholds is stored as two columns, as in the niches table.
export type NicheRow = Omit<ActiveNiche, 'rssFeeds' | 'thresholds'> & {
  name: string;
  enabled: boolean;
  thresholdInstant: number | null;
  thresholdDigest: number | null;
  rssFeeds: { name: string; url: string; enabled: boolean }[];
};

export class InMemoryStore {
  readonly scans = new Map<string, ScanRow>();
  /** Keyed by `${sourceType}:${sourceId}`, the BR-202 unique key. */
  readonly items = new Map<string, ItemRow>();
  /** Keyed by `${itemId}:${scanId}`, unique (item_id, scan_id). */
  readonly itemMetrics = new Map<string, ItemMetricsRow>();
  /** Keyed by `${itemId}:${nicheId}`, the primary key. */
  readonly candidates = new Map<string, CandidateRow>();
  /** Keyed by `${itemId}:${nicheId}`, the primary key of item_scores. */
  readonly itemScores = new Map<string, ItemScoreRow>();
  readonly quotaUsage: QuotaUsageRecord[] = [];
  readonly sourceHealth = new Map<string, SourceHealth>();
  readonly niches = new Map<string, NicheRow>();
  readonly appSettings = new Map<string, Json>();

  newId(): string {
    return randomUUID();
  }

  /** Throws like a foreign key violation when the scan does not exist. */
  requireScan(scanId: string): void {
    if (!this.scans.has(scanId)) throw new Error(`foreign key violation: scan ${scanId} not found`);
  }

  requireNiche(nicheId: string): void {
    if (!this.niches.has(nicheId)) {
      throw new Error(`foreign key violation: niche ${nicheId} not found`);
    }
  }
}

/** Runs a fake's work now but reports a failure as a rejected promise, as a database call does. */
export function settle<T>(work: () => T): Promise<T> {
  try {
    return Promise.resolve(work());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}
