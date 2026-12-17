import { itemSchema, type Item } from '@htr/core';
import { describe, expect, it } from 'vitest';

import type { NicheCandidate } from '../repositories';

import {
  ACTIVE_NICHE_SELECT,
  candidatesToRows,
  finishScanToRow,
  itemToRow,
  metricsToRow,
  quotaUsageToRow,
  rowToActiveNiche,
  rowToSourceHealth,
  sourceHealthToRow,
} from './rows';

const SEEN = new Date('2026-12-15T01:30:00Z');

const item: Item = itemSchema.parse({
  sourceType: 'youtube',
  sourceId: 'vid1',
  url: 'https://www.youtube.com/watch?v=vid1',
  title: 'Xe điện mới',
  description: null,
  authorName: 'Kênh',
  authorId: 'UC1',
  publishedAt: new Date('2026-12-14T23:00:00+07:00'),
  youtubeCategoryId: '2',
  durationSeconds: 45,
  thumbnailUrl: 'https://i.ytimg.com/vi/vid1/hqdefault.jpg',
  metrics: { views: 1200, likes: null, comments: 7 },
  metricsAvailable: true,
});

describe('itemToRow', () => {
  it('BR-202: maps every column and never sends first_seen_scan_id', () => {
    const row = itemToRow({ item, raw: { id: 'vid1' } }, SEEN);

    expect(row).toEqual({
      source_type: 'youtube',
      source_id: 'vid1',
      url: 'https://www.youtube.com/watch?v=vid1',
      title: 'Xe điện mới',
      description: null,
      author_name: 'Kênh',
      author_id: 'UC1',
      published_at: '2026-12-14T16:00:00.000Z',
      youtube_category_id: '2',
      duration_seconds: 45,
      thumbnail_url: 'https://i.ytimg.com/vi/vid1/hqdefault.jpg',
      metrics_available: true,
      last_seen_at: '2026-12-15T01:30:00.000Z',
      raw: { id: 'vid1' },
    });
    expect(row).not.toHaveProperty('first_seen_scan_id');
  });

  it('BR-504: writes instants in UTC whatever offset they were parsed with', () => {
    expect(itemToRow({ item, raw: null }, SEEN).published_at.endsWith('Z')).toBe(true);
  });
});

describe('metricsToRow', () => {
  it('keeps a hidden count as null, never 0', () => {
    expect(metricsToRow('item-1', 'scan-1', SEEN, item.metrics)).toEqual({
      item_id: 'item-1',
      scan_id: 'scan-1',
      captured_at: '2026-12-15T01:30:00.000Z',
      views: 1200,
      likes: null,
      comments: 7,
    });
  });
});

describe('candidatesToRows', () => {
  const candidate: NicheCandidate = {
    sourceType: 'youtube',
    sourceId: 'vid1',
    nicheId: 'niche-1',
    reason: 'trending_chart',
    matchedTerm: null,
  };

  it('uses the stored item id for each candidate', () => {
    const rows = candidatesToRows([candidate], new Map([['youtube:vid1', 'item-1']]));

    expect(rows).toEqual([
      { item_id: 'item-1', niche_id: 'niche-1', reason: 'trending_chart', matched_term: null },
    ]);
  });

  it('fails when the item was not stored', () => {
    expect(() => candidatesToRows([candidate], new Map())).toThrow(/youtube:vid1/);
  });
});

describe('quotaUsageToRow and finishScanToRow', () => {
  it('BR-103: keeps the keyword and scan of a search', () => {
    expect(
      quotaUsageToRow({
        sourceType: 'youtube',
        quotaDate: '2026-12-14',
        operation: 'search.list',
        units: 100,
        keyword: 'xe điện',
        scanId: 'scan-1',
      }),
    ).toEqual({
      source_type: 'youtube',
      quota_date: '2026-12-14',
      operation: 'search.list',
      units: 100,
      keyword: 'xe điện',
      scan_id: 'scan-1',
    });
  });

  it('writes the final status, time, stats and summary of a scan', () => {
    expect(
      finishScanToRow({
        status: 'partial',
        finishedAt: SEEN,
        stats: { videos: 5 },
        errorSummary: 'quota exceeded',
      }),
    ).toEqual({
      status: 'partial',
      finished_at: '2026-12-15T01:30:00.000Z',
      stats: { videos: 5 },
      error_summary: 'quota exceeded',
    });
  });
});

describe('source health rows', () => {
  const health = {
    sourceKey: 'youtube:mostPopular:29',
    consecutiveFailures: 0,
    lastSuccessAt: null,
    lastFailureAt: SEEN,
    lastError: 'unsupported_category',
  };

  it('BR-105: round-trips through a row without touching alerted_at', () => {
    const row = sourceHealthToRow(health);

    expect(row).not.toHaveProperty('alerted_at');
    expect(
      rowToSourceHealth({
        source_key: row.source_key,
        consecutive_failures: row.consecutive_failures ?? 0,
        last_success_at: row.last_success_at ?? null,
        last_failure_at: row.last_failure_at ?? null,
        last_error: row.last_error ?? null,
      }),
    ).toEqual(health);
  });

  it('reads timestamps in the form Postgres returns them', () => {
    const read = rowToSourceHealth({
      source_key: 'youtube:search',
      consecutive_failures: 3,
      last_success_at: '2026-12-15T01:30:00+00:00',
      last_failure_at: null,
      last_error: null,
    });

    expect(read.lastSuccessAt?.toISOString()).toBe('2026-12-15T01:30:00.000Z');
  });
});

describe('rowToActiveNiche', () => {
  it('splits keywords into include (with priority) and exclude', () => {
    expect(
      rowToActiveNiche({
        id: 'niche-1',
        slug: 'cars',
        youtube_category_ids: ['2'],
        threshold_instant: null,
        threshold_digest: null,
        niche_keywords: [
          { term: 'xe điện', kind: 'include', priority: 'high' },
          { term: 'ô tô', kind: 'include', priority: 'normal' },
          { term: 'đồ chơi', kind: 'exclude', priority: 'normal' },
        ],
        niche_rss_feeds: [],
      }),
    ).toEqual({
      id: 'niche-1',
      slug: 'cars',
      youtubeCategoryIds: ['2'],
      includeKeywords: [
        { term: 'xe điện', priority: 'high' },
        { term: 'ô tô', priority: 'normal' },
      ],
      excludeKeywords: ['đồ chơi'],
      rssFeeds: [],
      thresholds: { instant: null, digest: null },
    });
  });

  it('BR-205: carries the niche thresholds, null where the niche sets none', () => {
    const niche = rowToActiveNiche({
      id: 'niche-1',
      slug: 'cars',
      youtube_category_ids: [],
      threshold_instant: 85,
      threshold_digest: null,
      niche_keywords: [],
      niche_rss_feeds: [],
    });
    expect(niche.thresholds).toEqual({ instant: 85, digest: null });
    expect(ACTIVE_NICHE_SELECT).toContain('threshold_instant, threshold_digest');
  });

  it('keeps only the feeds that are switched on (spec 002 R5)', () => {
    const niche = rowToActiveNiche({
      id: 'niche-1',
      slug: 'cars',
      youtube_category_ids: [],
      threshold_instant: null,
      threshold_digest: null,
      niche_keywords: [],
      niche_rss_feeds: [
        { name: 'VnExpress - Xe', url: 'https://vnexpress.net/rss/oto-xe-may.rss', enabled: true },
        { name: 'Feed cũ', url: 'https://example.com/old.rss', enabled: false },
      ],
    });
    expect(niche.rssFeeds).toEqual([
      { name: 'VnExpress - Xe', url: 'https://vnexpress.net/rss/oto-xe-may.rss' },
    ]);
  });

  it('rejects a keyword kind the worker does not know', () => {
    expect(() =>
      rowToActiveNiche({
        id: 'niche-1',
        slug: 'cars',
        youtube_category_ids: [],
        threshold_instant: null,
        threshold_digest: null,
        niche_keywords: [{ term: 'x', kind: 'maybe', priority: 'normal' }],
        niche_rss_feeds: [],
      }),
    ).toThrow();
  });

  it('asks Supabase for the feeds of each niche', () => {
    expect(ACTIVE_NICHE_SELECT).toContain('niche_rss_feeds(name, url, enabled)');
  });
});
