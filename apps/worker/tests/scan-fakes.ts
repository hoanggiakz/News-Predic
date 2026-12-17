import type { Item } from '@htr/core';
import type { ActiveNiche, Json } from '@htr/db';
import { createInMemoryRepositories, type NicheRow } from '@htr/db/testing';
import type {
  FetchFeedInput,
  FetchMostPopularParams,
  MappedRssItems,
  SearchResult,
  SearchVideosParams,
  VideosResult,
} from '@htr/sources';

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

/**
 * A niche row for the in-memory store. It also carries the ActiveNiche thresholds built from its
 * two columns, so tests can pass it where the jobs take an ActiveNiche.
 */
export function niche(
  slug: string,
  fields: Partial<NicheRow> = {},
): NicheRow & Pick<ActiveNiche, 'thresholds'> {
  const row: NicheRow = {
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
  return { ...row, thresholds: { instant: row.thresholdInstant, digest: row.thresholdDigest } };
}

/** An article as the RSS client maps it (spec 002 R2): no metrics, no YouTube fields. */
export function article(sourceId: string, title = `Bài ${sourceId}`, publishedAt?: Date): Item {
  return {
    sourceType: 'rss',
    sourceId,
    url: sourceId,
    title,
    description: null,
    authorName: 'Báo thử',
    authorId: 'bao-thu.vn',
    publishedAt: publishedAt ?? new Date('2026-12-15T01:00:00Z'),
    youtubeCategoryId: null,
    durationSeconds: null,
    thumbnailUrl: null,
    metrics: { views: null, likes: null, comments: null },
    metricsAvailable: false,
  };
}

export function articles(items: Item[]): MappedRssItems {
  return { items, rawBySourceId: new Map(), invalid: [] };
}

/** Replies by feed URL: the mapped articles, or the error the request throws. */
export type FeedReplies = Record<string, MappedRssItems | Error>;

export function fakeRss(replies: FeedReplies) {
  const calls: FetchFeedInput[] = [];
  return {
    calls,
    fetchFeed(input: FetchFeedInput): Promise<MappedRssItems> {
      calls.push(input);
      const reply = replies[input.url];
      if (reply === undefined) return Promise.reject(new Error('unexpected feed request'));
      return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
    },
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

/** Replies by search term: the video ids found, or the error the search throws. */
export type SearchReplies = Record<string, string[] | Error>;

export type NicheYoutubeOptions = {
  /** Titles of the videos videos.list returns, by id; others get "Video <id>". */
  titles?: Record<string, string>;
  /** Ids whose videos.list lookup throws the given error. */
  detailsError?: Record<string, Error>;
};

/** search.list answers from `searches`; videos.list returns one video per requested id. */
export function fakeNicheYoutube(searches: SearchReplies, options: NicheYoutubeOptions = {}) {
  const searchCalls: SearchVideosParams[] = [];
  const detailCalls: string[][] = [];
  const title = (id: string): string => options.titles?.[id] ?? `Video ${id}`;
  return {
    searchCalls,
    detailCalls,
    searchVideos(params: SearchVideosParams): Promise<SearchResult> {
      searchCalls.push(params);
      const reply = searches[params.q];
      if (reply === undefined) return Promise.reject(new Error('unexpected search'));
      if (reply instanceof Error) return Promise.reject(reply);
      return Promise.resolve({ videoIds: reply, unitsUsed: 100, invalid: [] });
    },
    fetchVideosByIds(ids: readonly string[]): Promise<VideosResult> {
      detailCalls.push([...ids]);
      const error = ids
        .map((id) => options.detailsError?.[id])
        .find((found) => found !== undefined);
      if (error !== undefined) return Promise.reject(error);
      return Promise.resolve(videos(ids.map((id) => video(id, title(id)))));
    },
  };
}

export type LogLine = Record<string, unknown>;

/**
 * In-memory repositories, a logger that keeps parsed lines, and a clock tests can move. With no RSS
 * client given, any feed request fails the test as an unexpected call.
 */
export function scanHarness<Youtube>(
  job: JobName,
  youtube: Youtube,
  seed: { niches: NicheRow[]; appSettings?: Record<string, Json> },
  rss: ReturnType<typeof fakeRss> = fakeRss({}),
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
  return { repos, lines, clock, deps: { youtube, rss, repos, logger, now } };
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
