import { KEYWORD_PRIORITIES } from '@htr/config';
import type { Item, SourceHealth } from '@htr/core';
import { z } from 'zod';

import { itemKey } from '../batch';
import type { Tables, TablesInsert, TablesUpdate } from '../database.types';
import type {
  ActiveNiche,
  FinishScanInput,
  ItemToPersist,
  NicheCandidate,
  QuotaUsageRecord,
} from '../repositories';

// Pure conversions between application types and table rows. BR-504: every instant is written as
// an ISO string in UTC and read back into a Date.

/** first_seen_scan_id is left out on purpose: the upsert must never move it (plan §3.7 step 1). */
export type ItemUpsertRow = Omit<TablesInsert<'items'>, 'first_seen_scan_id' | 'id'>;

export function itemToRow({ item, raw }: ItemToPersist, lastSeenAt: Date): ItemUpsertRow {
  return {
    source_type: item.sourceType,
    source_id: item.sourceId,
    url: item.url,
    title: item.title,
    description: item.description,
    author_name: item.authorName,
    author_id: item.authorId,
    published_at: item.publishedAt.toISOString(),
    youtube_category_id: item.youtubeCategoryId,
    duration_seconds: item.durationSeconds,
    thumbnail_url: item.thumbnailUrl,
    metrics_available: item.metricsAvailable,
    last_seen_at: lastSeenAt.toISOString(),
    raw,
  };
}

export function metricsToRow(
  itemId: string,
  scanId: string,
  capturedAt: Date,
  metrics: Item['metrics'],
): TablesInsert<'item_metrics'> {
  return {
    item_id: itemId,
    scan_id: scanId,
    captured_at: capturedAt.toISOString(),
    // Null stays null: a hidden count is never stored as 0 (spec 001 R4).
    views: metrics.views,
    likes: metrics.likes,
    comments: metrics.comments,
  };
}

/** Candidates name their item by (sourceType, sourceId); the upsert gives the row id to use. */
export function candidatesToRows(
  candidates: readonly NicheCandidate[],
  itemIdByKey: ReadonlyMap<string, string>,
): TablesInsert<'item_niche_candidates'>[] {
  return candidates.map((candidate) => {
    const key = itemKey(candidate.sourceType, candidate.sourceId);
    const itemId = itemIdByKey.get(key);
    if (itemId === undefined) throw new Error(`no stored item for candidate ${key}`);
    return {
      item_id: itemId,
      niche_id: candidate.nicheId,
      reason: candidate.reason,
      matched_term: candidate.matchedTerm,
    };
  });
}

export function quotaUsageToRow(record: QuotaUsageRecord): TablesInsert<'quota_usage'> {
  return {
    source_type: record.sourceType,
    quota_date: record.quotaDate,
    operation: record.operation,
    units: record.units,
    keyword: record.keyword,
    scan_id: record.scanId,
  };
}

export function finishScanToRow(input: FinishScanInput): TablesUpdate<'scans'> {
  return {
    status: input.status,
    finished_at: input.finishedAt.toISOString(),
    stats: input.stats ?? {},
    error_summary: input.errorSummary,
  };
}

/** alerted_at is left out so saving health never clears the last alert (spec 006 owns it). */
export function sourceHealthToRow(health: SourceHealth): TablesInsert<'source_health'> {
  return {
    source_key: health.sourceKey,
    consecutive_failures: health.consecutiveFailures,
    last_success_at: health.lastSuccessAt?.toISOString() ?? null,
    last_failure_at: health.lastFailureAt?.toISOString() ?? null,
    last_error: health.lastError,
  };
}

const toDate = (value: string | null): Date | null => (value === null ? null : new Date(value));

export type SourceHealthRow = Pick<
  Tables<'source_health'>,
  'source_key' | 'consecutive_failures' | 'last_success_at' | 'last_failure_at' | 'last_error'
>;

export const SOURCE_HEALTH_SELECT =
  'source_key, consecutive_failures, last_success_at, last_failure_at, last_error';

export function rowToSourceHealth(row: SourceHealthRow): SourceHealth {
  return {
    sourceKey: row.source_key,
    consecutiveFailures: row.consecutive_failures,
    lastSuccessAt: toDate(row.last_success_at),
    lastFailureAt: toDate(row.last_failure_at),
    lastError: row.last_error,
  };
}

// The select in loadActiveNiches embeds each niche's keywords and feeds. kind and priority come
// back as plain text, so they are checked here before the worker relies on them.
export const activeNicheRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  youtube_category_ids: z.array(z.string()),
  threshold_instant: z.number().nullable(),
  threshold_digest: z.number().nullable(),
  niche_keywords: z.array(
    z.object({
      term: z.string(),
      kind: z.enum(['include', 'exclude']),
      priority: z.enum(KEYWORD_PRIORITIES),
    }),
  ),
  niche_rss_feeds: z.array(z.object({ name: z.string(), url: z.string(), enabled: z.boolean() })),
});

export const ACTIVE_NICHE_SELECT =
  'id, slug, youtube_category_ids, threshold_instant, threshold_digest, ' +
  'niche_keywords(term, kind, priority), niche_rss_feeds(name, url, enabled)';

export function rowToActiveNiche(row: unknown): ActiveNiche {
  const niche = activeNicheRowSchema.parse(row);
  return {
    id: niche.id,
    slug: niche.slug,
    youtubeCategoryIds: niche.youtube_category_ids,
    includeKeywords: niche.niche_keywords
      .filter((keyword) => keyword.kind === 'include')
      .map(({ term, priority }) => ({ term, priority })),
    excludeKeywords: niche.niche_keywords
      .filter((keyword) => keyword.kind === 'exclude')
      .map((keyword) => keyword.term),
    rssFeeds: niche.niche_rss_feeds
      .filter((feed) => feed.enabled)
      .map(({ name, url }) => ({ name, url })),
    thresholds: { instant: niche.threshold_instant, digest: niche.threshold_digest },
  };
}
