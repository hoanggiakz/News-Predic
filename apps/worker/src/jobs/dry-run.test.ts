import { nicheConfigSchema, type NicheConfig } from '@htr/config';
import { describe, expect, it } from 'vitest';

import type { MappedRssItems } from '@htr/sources';

import {
  article,
  articles,
  fakeRss,
  fakeTrendingYoutube,
  video,
  videos,
  type LogLine,
} from '../../tests/scan-fakes';
import { createJobLogger } from '../logger';

import {
  DRY_RUN_LATEST_RSS_ITEMS,
  DRY_RUN_SCORE_NOTE,
  DRY_RUN_TOP_SCORES,
  DRY_RUN_TOP_VIDEOS,
  activeNichesFromConfig,
  createDryRunRepositories,
  summarizeDryRun,
} from './dry-run';
import { runScanTrending } from './scan-trending';

function nicheEntry(slug: string, fields: Record<string, unknown> = {}) {
  return {
    slug,
    name: slug,
    enabled: true,
    youtube: { categoryIds: [] },
    keywords: [],
    excludeKeywords: [],
    rss: [],
    ...fields,
  };
}

const TECH_FEED = 'https://vnexpress.net/rss/khoa-hoc-cong-nghe.rss';

const CONFIG: NicheConfig = nicheConfigSchema.parse({
  version: 1,
  defaults: {
    thresholds: { instant: 80, digest: 50 },
    relevanceMin: 0.7,
    excludeKeywords: ['xổ số'],
  },
  niches: [
    nicheEntry('trending'),
    nicheEntry('tech', {
      youtube: { categoryIds: ['28'] },
      thresholds: { digest: 40 },
      keywords: [{ term: 'xe điện', priority: 'high' }],
      rss: [{ name: 'Khoa học công nghệ', url: TECH_FEED }],
    }),
    nicheEntry('old', { enabled: false, youtube: { categoryIds: ['10'] } }),
  ],
});

const SCAN_NOW = new Date('2026-12-15T03:00:00Z');
const hoursBefore = (hours: number): Date => new Date(SCAN_NOW.getTime() - hours * 3_600_000);

async function dryRunTrending(
  replies: Parameters<typeof fakeTrendingYoutube>[0],
  techFeed: MappedRssItems = articles([]),
) {
  const lines: LogLine[] = [];
  const now = () => SCAN_NOW;
  const deps = {
    youtube: fakeTrendingYoutube(replies),
    rss: fakeRss({ [TECH_FEED]: techFeed }),
    repos: createDryRunRepositories(CONFIG),
    logger: createJobLogger({
      job: 'scan-trending',
      dryRun: true,
      write: (l) => lines.push(JSON.parse(l) as LogLine),
      now,
    }),
    now,
  };
  return { result: await runScanTrending(deps), youtube: deps.youtube, rss: deps.rss, lines };
}

describe('activeNichesFromConfig', () => {
  it('BR-603: keeps enabled niches only, with the slug standing in for the id', () => {
    expect(activeNichesFromConfig(CONFIG)).toEqual([
      {
        id: 'trending',
        slug: 'trending',
        youtubeCategoryIds: [],
        includeKeywords: [],
        excludeKeywords: [],
        rssFeeds: [],
        thresholds: { instant: null, digest: null },
      },
      {
        id: 'tech',
        slug: 'tech',
        youtubeCategoryIds: ['28'],
        includeKeywords: [{ term: 'xe điện', priority: 'high' }],
        excludeKeywords: [],
        rssFeeds: [
          {
            name: 'Khoa học công nghệ',
            url: 'https://vnexpress.net/rss/khoa-hoc-cong-nghe.rss',
          },
        ],
        // BR-205: a side the YAML leaves out is null, as after the seed.
        thresholds: { instant: null, digest: 40 },
      },
    ]);
  });
});

describe('summarizeDryRun', () => {
  it('counts items by source and by candidate niche, and lists the first five', async () => {
    const general = [
      video('v1', 'Giá xe điện tháng 12'),
      ...['v2', 'v3', 'v4', 'v5', 'v6'].map((id) => video(id)),
    ];
    const { result, youtube } = await dryRunTrending({
      general: videos(general, 2),
      '28': videos([video('v1', 'Giá xe điện tháng 12'), video('v7', 'Kết quả xổ số')]),
    });
    const summary = summarizeDryRun(result, activeNichesFromConfig(CONFIG));

    // The disabled niche's category is never fetched.
    expect(youtube.calls.map((call) => call.categoryId)).toEqual([undefined, '28']);
    expect(summary).toEqual({
      status: 'succeeded',
      unitsUsed: 3,
      itemsBySource: {
        'youtube:mostPopular': 6,
        'youtube:mostPopular:28': 2,
        [`rss:${TECH_FEED}`]: 0,
      },
      // v7 holds the global exclude term "xổ số", so tech does not get it (BR-203).
      itemsByNiche: { trending: 6, tech: 1 },
      topVideos: [
        { title: 'Giá xe điện tháng 12', views: 1000, niches: ['trending', 'tech'] },
        ...['v2', 'v3', 'v4', 'v5'].map((id) => ({
          title: `Video ${id}`,
          views: 1000,
          niches: ['trending'],
        })),
      ],
      rss: { items: 0, invalid: 0, stale: 0 },
      latestRssItems: [],
      topScores: expect.any(Array) as unknown,
      scoreNote: DRY_RUN_SCORE_NOTE,
    });
    expect(summary.topVideos).toHaveLength(DRY_RUN_TOP_VIDEOS);
  });

  it('adds the rss counts and the newest articles with their candidate niches (spec 002 R8)', async () => {
    const feed: MappedRssItems = {
      items: [
        article('https://vnexpress.net/a1', 'Bài 1', hoursBefore(6)),
        article('https://vnexpress.net/a2', 'Xe điện giảm giá', hoursBefore(1)),
        article('https://vnexpress.net/a3', 'Bài 3', hoursBefore(5)),
        article('https://vnexpress.net/a4', 'Kết quả xổ số', hoursBefore(2)),
        article('https://vnexpress.net/a5', 'Bài 5', hoursBefore(4)),
        article('https://vnexpress.net/a6', 'Bài 6', hoursBefore(3)),
        article('https://vnexpress.net/cu', 'Bài cũ', hoursBefore(80)),
      ],
      rawBySourceId: new Map(),
      invalid: [{ sourceId: 'https://vnexpress.net/hong', reason: 'missing_pub_date' }],
    };
    const { result, rss, lines } = await dryRunTrending(
      { general: videos([video('v1'), video('v2')]), '28': videos([]) },
      feed,
    );

    const summary = summarizeDryRun(result, activeNichesFromConfig(CONFIG));

    expect(summary.rss).toEqual({ items: 6, invalid: 1, stale: 1 });
    // Articles never take a slot among the videos.
    expect(summary.topVideos.map((entry) => entry.title)).toEqual(['Video v1', 'Video v2']);
    expect(summary.latestRssItems).toEqual([
      { title: 'Xe điện giảm giá', authorName: 'Báo thử', niches: ['tech'] },
      // The global exclude term "xổ số" keeps it from every niche (BR-203).
      { title: 'Kết quả xổ số', authorName: 'Báo thử', niches: [] },
      { title: 'Bài 6', authorName: 'Báo thử', niches: ['tech'] },
      { title: 'Bài 5', authorName: 'Báo thử', niches: ['tech'] },
      { title: 'Bài 3', authorName: 'Báo thử', niches: ['tech'] },
    ]);
    expect(summary.latestRssItems).toHaveLength(DRY_RUN_LATEST_RSS_ITEMS);
    // P4: the dry-run settings have no rss key, so Google News stays off.
    expect(rss.calls.map((call) => call.kind)).toEqual(['feed']);
    expect(lines.filter((line) => line.step === 'fetch_google_news')).toEqual([
      expect.objectContaining({ status: 'skipped', reason: 'disabled' }),
    ]);
  });
});

describe('summarizeDryRun topScores (spec 003 R5)', () => {
  it('lists the ten highest (item, niche) scores with their title, niche and parts', async () => {
    // 50,000 more views per step: each step adds about 3 points (15 hours old, absolute scale).
    const chart = Array.from({ length: 12 }, (_, index) => ({
      ...video(`v${index + 1}`),
      metrics: { views: (index + 1) * 50_000, likes: null, comments: null },
    }));
    const ev = {
      ...video('ev', 'Xe điện VF3'),
      metrics: { views: 3_000_000, likes: null, comments: null },
    };
    const { result } = await dryRunTrending({ general: videos(chart), '28': videos([ev]) });

    const { topScores } = summarizeDryRun(result, activeNichesFromConfig(CONFIG));

    expect(topScores).toHaveLength(DRY_RUN_TOP_SCORES);
    expect(topScores[0]).toMatchObject({
      title: 'Xe điện VF3',
      niche: 'tech',
      // BR-205: tech digest is 40 in the YAML, instant falls back to 80.
      hotScore: 76,
      hotLevel: 'digest',
      velocityScore: 1,
      velocityMethod: 'absolute',
    });
    expect(topScores[0]?.coverageScore).toBeCloseTo(1 / 3);
    expect(topScores[0]?.recencyScore).toBeCloseTo(1 - 15 / 72);
    expect(topScores.slice(1).map(({ title, niche }) => `${niche}:${title}`)).toEqual(
      [12, 11, 10, 9, 8, 7, 6, 5, 4].map((n) => `trending:Video v${n}`),
    );
  });

  it('compares the items of the dry run only and writes nothing (plan P4)', async () => {
    const { result } = await dryRunTrending({
      general: videos([video('v1'), video('v2')]),
      '28': videos([]),
    });

    expect(result.scores.map((score) => score.breakdown.sampleSize)).toEqual([2, 2]);
    expect(result.scores.map((score) => score.itemId)).toEqual(['youtube:v1', 'youtube:v2']);
    expect(summarizeDryRun(result, activeNichesFromConfig(CONFIG)).scoreNote).toBe(
      DRY_RUN_SCORE_NOTE,
    );
  });
});

describe('createDryRunRepositories', () => {
  it('writes nothing and starts quota at zero (spec 001 R9)', async () => {
    const repos = createDryRunRepositories(CONFIG);
    await repos.quota.recordUsage({
      sourceType: 'youtube',
      quotaDate: '2026-12-14',
      operation: 'search.list',
      units: 100,
      keyword: 'xe điện',
      scanId: null,
    });

    expect(await repos.quota.getUsageToday('youtube', '2026-12-14')).toBe(0);
    expect(await repos.quota.getKeywordSearchCountToday('2026-12-14', 'xe điện')).toBe(0);
    // BR-205: the default thresholds come from the YAML, as the seed writes them (spec 003 P4).
    expect(await repos.nicheConfig.loadAppSettings()).toEqual({
      excludeKeywords: ['xổ số'],
      thresholds: { instant: 80, digest: 50 },
    });
    await repos.scoring.saveItemScores('dry-run', [], new Date());
    expect(await repos.scoring.loadScoringInputs(new Date(0))).toEqual([]);
    expect(await repos.sourceHealth.get(['youtube:search'])).toEqual(new Map());
  });
});
