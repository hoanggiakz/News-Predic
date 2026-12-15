import type { Item } from '@htr/core';
import type { Json } from '@htr/db';
import { createInMemoryRepositories, type NicheRow } from '@htr/db/testing';
import type { FetchMostPopularParams, VideosResult } from '@htr/sources';

import type { JobName } from '../src/jobs';
import { createJobLogger } from '../src/logger';

// Test doubles for the scan jobs: a scripted YouTube client over the in-memory repositories.

export const SCAN_TIME = new Date('2026-12-15T03:00:00Z');

export function video(sourceId: string, title = `Video ${sourceId}`): Item {
  return {
    sourceType: 'youtube',
    sourceId,
    url: `https://www.youtube.com/watch?v=${sourceId}`,
    title,
    description: null,
    authorName: 'Kênh thử',
    authorId: 'UCtest',
    publishedAt: new Date('2026-12-14T12:00:00Z'),
    youtubeCategoryId: null,
    durationSeconds: 120,
    thumbnailUrl: null,
    metrics: { views: 1000, likes: null, comments: 5 },
    metricsAvailable: true,
  };
}

export function videos(items: Item[], unitsUsed = 1): VideosResult {
  return { items, rawBySourceId: new Map(), invalid: [], unitsUsed };
}

export function niche(slug: string, fields: Partial<NicheRow> = {}): NicheRow {
  return {
    id: `niche-${slug}`,
    slug,
    name: slug,
    enabled: true,
    thresholdInstant: null,
    thresholdDigest: null,
    rssFeeds: [],
    youtubeCategoryIds: [],
    includeKeywords: [],
    excludeKeywords: [],
    ...fields,
  };
}

/** Replies by chart: `general` for the chart without a category, else the category id. */
export type ChartReplies = Record<string, VideosResult | Error>;

export function fakeTrendingYoutube(replies: ChartReplies) {
  const calls: FetchMostPopularParams[] = [];
  return {
    calls,
    fetchMostPopular(params: FetchMostPopularParams): Promise<VideosResult> {
      calls.push(params);
      const reply = replies[params.categoryId ?? 'general'];
      if (reply === undefined) return Promise.reject(new Error('unexpected chart request'));
      return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
    },
  };
}

export type LogLine = Record<string, unknown>;

/** In-memory repositories, a logger that keeps parsed lines, and a clock tests can move. */
export function scanHarness<Youtube>(
  job: JobName,
  youtube: Youtube,
  seed: { niches: NicheRow[]; appSettings?: Record<string, Json> },
) {
  const repos = createInMemoryRepositories(seed);
  const lines: LogLine[] = [];
  const clock = { now: SCAN_TIME };
  const now = (): Date => clock.now;
  const logger = createJobLogger({
    job,
    dryRun: false,
    write: (line) => lines.push(JSON.parse(line) as LogLine),
    now,
  });
  return { repos, lines, clock, deps: { youtube, repos, logger, now } };
}

/** Candidates in the store as `sourceId>nicheSlug:reason`, sorted, for readable assertions. */
export function storedCandidates(repos: ReturnType<typeof createInMemoryRepositories>): string[] {
  const { store } = repos;
  const sourceIdOf = new Map([...store.items.values()].map((row) => [row.id, row.item.sourceId]));
  return [...store.candidates.values()]
    .map((row) => {
      const slug = store.niches.get(row.nicheId)?.slug ?? row.nicheId;
      const term = row.matchedTerm === null ? '' : `(${row.matchedTerm})`;
      return `${sourceIdOf.get(row.itemId) ?? row.itemId}>${slug}:${row.reason}${term}`;
    })
    .sort();
}
