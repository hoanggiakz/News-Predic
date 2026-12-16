import {
  QuotaExceededError,
  RssHttpError,
  YoutubeApiError,
  type MappedRssItems,
} from '@htr/sources';
import { describe, expect, it } from 'vitest';

import {
  SCAN_TIME,
  article,
  articles,
  fakeRss,
  fakeTrendingYoutube,
  niche,
  scanHarness,
  storedCandidates,
  video,
  videos,
  type ChartReplies,
  type FeedReplies,
  type LogLine,
} from '../../tests/scan-fakes';
import { createJobLogger } from '../logger';

import { rssTargets } from './collect-rss';
import { runScanTrending } from './scan-trending';

const TECH_FEED = 'https://bao-thu.vn/rss/cong-nghe.rss';
const CARS_FEED = 'https://bao-thu.vn/rss/oto.rss';

const feed = (name: string, url: string) => ({ name, url, enabled: true });

const NICHES = [
  niche('trending'),
  niche('tech', {
    rssFeeds: [feed('Công nghệ', TECH_FEED)],
    includeKeywords: [{ term: 'xe điện', priority: 'high' }],
    excludeKeywords: ['xe đồ chơi'],
  }),
  niche('cars', {
    // The same feed as tech once its tracking parameter is dropped (BR-202).
    rssFeeds: [feed('Công nghệ', `${TECH_FEED}?utm_source=radar`), feed('Ô tô', CARS_FEED)],
  }),
];
const CHARTS: ChartReplies = { general: videos([video('v1')]) };

const hoursBefore = (hours: number): Date => new Date(SCAN_TIME.getTime() - hours * 3_600_000);
const okFeeds = (): FeedReplies => ({
  [TECH_FEED]: articles([article('https://bao-thu.vn/a1', 'Điện thoại mới')]),
  [CARS_FEED]: articles([article('https://bao-thu.vn/a2', 'Giá ô tô tháng 12')]),
});

function setup(feeds: FeedReplies, charts: ChartReplies = CHARTS) {
  const youtube = fakeTrendingYoutube(charts);
  const rss = fakeRss(feeds);
  const harness = scanHarness('scan-trending', youtube, { niches: NICHES }, rss);
  return { ...harness, youtube, rss, run: () => runScanTrending(harness.deps) };
}

const rssLines = (lines: LogLine[]): LogLine[] => lines.filter((line) => line.step === 'fetch_rss');

describe('rssTargets', () => {
  it('BR-202: reads a feed once across niches, matched by its normalized URL', () => {
    const logger = createJobLogger({
      job: 'scan-trending',
      dryRun: false,
      write: () => undefined,
      now: () => SCAN_TIME,
    });
    const targets = rssTargets(NICHES, logger);

    expect(targets.map((t) => [t.sourceKey, t.feedName, t.niches.map((n) => n.slug)])).toEqual([
      [`rss:${TECH_FEED}`, 'Công nghệ', ['tech', 'cars']],
      [`rss:${CARS_FEED}`, 'Ô tô', ['cars']],
    ]);
  });

  it('skips a feed whose URL cannot be read and logs it', () => {
    const lines: LogLine[] = [];
    const logger = createJobLogger({
      job: 'scan-trending',
      dryRun: false,
      write: (line) => lines.push(JSON.parse(line) as LogLine),
      now: () => SCAN_TIME,
    });
    const broken = niche('broken', { rssFeeds: [feed('Hỏng', 'ftp://bao-thu.vn/rss')] });

    expect(rssTargets([broken], logger)).toEqual([]);
    expect(lines).toEqual([
      expect.objectContaining({ warning: 'invalid_feed_url', niche: 'broken', feedName: 'Hỏng' }),
    ]);
  });
});

describe('runScanTrending with RSS feeds', () => {
  it('calls a feed listed by two niches once and attaches its items to both', async () => {
    const { repos, rss, run } = setup(okFeeds());

    await run();

    expect(rss.calls.map((call) => call.url)).toEqual([TECH_FEED, CARS_FEED]);
    expect(rss.calls[0]).toMatchObject({ kind: 'feed', feedName: 'Công nghệ' });
    expect(storedCandidates(repos)).toEqual([
      'https://bao-thu.vn/a1>cars:rss_feed',
      'https://bao-thu.vn/a1>tech:rss_feed',
      'https://bao-thu.vn/a2>cars:rss_feed',
      'v1>trending:trending_chart',
    ]);
  });

  it('BR-105: a failing feed stops neither the other feeds nor YouTube, and the scan is partial', async () => {
    const { repos, lines, run } = setup({
      ...okFeeds(),
      [TECH_FEED]: new RssHttpError(500, 'retries_exhausted'),
    });

    const result = await run();

    expect(result.status).toBe('partial');
    expect(result.counts).toMatchObject({ failedCalls: 1, rssItems: 1 });
    expect([...repos.store.items.values()].map((row) => row.item.sourceId).sort()).toEqual([
      'https://bao-thu.vn/a2',
      'v1',
    ]);
    expect(rssLines(lines)).toMatchObject([
      {
        status: 'failed',
        detail: { sourceKey: `rss:${TECH_FEED}` },
        error: { name: 'RssHttpError', reason: 'retries_exhausted' },
      },
      { status: 'succeeded', counts: { items: 1, invalid: 0, stale: 0 } },
    ]);
    expect(repos.store.sourceHealth.get(`rss:${TECH_FEED}`)?.consecutiveFailures).toBe(1);
    expect(repos.store.sourceHealth.get(`rss:${CARS_FEED}`)).toMatchObject({
      consecutiveFailures: 0,
      lastSuccessAt: SCAN_TIME,
    });
  });

  it.each([
    ['the quota is spent', new QuotaExceededError('videos.list')],
    [
      'the key is rejected',
      new YoutubeApiError('YouTube videos.list failed with HTTP 400', {
        operation: 'videos.list',
        unitsUsed: 0,
        status: 400,
        reason: 'keyInvalid',
      }),
    ],
  ])('BR-105: the RSS part still runs when %s', async (_case, error) => {
    const { repos, rss, run } = setup(okFeeds(), { general: error });

    await run();

    expect(rss.calls).toHaveLength(2);
    expect(storedCandidates(repos)).toContain('https://bao-thu.vn/a2>cars:rss_feed');
  });

  it('BR-202: the same article from two feeds is stored once, with a candidate per niche', async () => {
    const shared = article('https://bao-thu.vn/a1', 'Điện thoại mới');
    const { repos, run } = setup({
      [TECH_FEED]: articles([shared]),
      [CARS_FEED]: articles([shared]),
    });

    const result = await run();

    const rssItems = [...repos.store.items.values()].filter((row) => row.item.sourceType === 'rss');
    expect(rssItems.map((row) => row.item.sourceId)).toEqual([shared.sourceId]);
    expect(result.itemsBySource).toMatchObject({
      [`rss:${TECH_FEED}`]: 1,
      [`rss:${CARS_FEED}`]: 1,
    });
    expect(storedCandidates(repos)).toEqual([
      'https://bao-thu.vn/a1>cars:rss_feed',
      'https://bao-thu.vn/a1>tech:rss_feed',
      'v1>trending:trending_chart',
    ]);
  });

  it('BR-203: an exclude term blocks the rss_feed candidate of that niche only', async () => {
    const { repos, run } = setup({
      ...okFeeds(),
      [TECH_FEED]: articles([article('https://bao-thu.vn/a1', 'Mở hộp xe đồ chơi điều khiển')]),
    });

    await run();

    expect(storedCandidates(repos)).toEqual([
      'https://bao-thu.vn/a1>cars:rss_feed',
      'https://bao-thu.vn/a2>cars:rss_feed',
      'v1>trending:trending_chart',
    ]);
  });

  it('BR-201: drops items older than maxItemAgeHours and counts them as stale', async () => {
    const feed: MappedRssItems = articles([
      article('https://bao-thu.vn/moi', 'Tin mới', hoursBefore(72)),
      article('https://bao-thu.vn/cu', 'Tin cũ', hoursBefore(73)),
    ]);
    const { repos, lines, run } = setup({ ...okFeeds(), [TECH_FEED]: feed });

    const result = await run();

    const stored = [...repos.store.items.values()].map((row) => row.item.sourceId);
    expect(stored).toContain('https://bao-thu.vn/moi');
    expect(stored).not.toContain('https://bao-thu.vn/cu');
    expect(result.counts).toMatchObject({ rssItems: 2, rssInvalid: 0, rssStale: 1 });
    expect(rssLines(lines)[0]).toMatchObject({ counts: { items: 1, invalid: 0, stale: 1 } });
  });

  it('writes no item_metrics or quota_usage row for an article', async () => {
    const { repos, run } = setup(okFeeds());

    await run();

    const rssItemIds = new Set(
      [...repos.store.items.values()]
        .filter((row) => row.item.sourceType === 'rss')
        .map((row) => row.id),
    );
    expect(rssItemIds.size).toBe(2);
    const snapshots = [...repos.store.itemMetrics.values()];
    expect(snapshots).toHaveLength(1);
    expect(snapshots.some((row) => rssItemIds.has(row.itemId))).toBe(false);
    expect(repos.store.quotaUsage.map((row) => row.operation)).toEqual(['videos.list']);
  });

  it('matches articles against niche keywords like videos', async () => {
    const { repos, run } = setup({
      ...okFeeds(),
      [CARS_FEED]: articles([article('https://bao-thu.vn/a2', 'Giá xe điện giảm mạnh')]),
    });

    await run();

    expect(storedCandidates(repos)).toContain('https://bao-thu.vn/a2>tech:keyword(xe điện)');
  });

  it('BR-105: logs source_failing once a feed has failed three scans in a row', async () => {
    const { lines, run } = setup({ ...okFeeds(), [CARS_FEED]: new RssHttpError(404, 'not_found') });

    for (let scan = 0; scan < 3; scan += 1) await run();

    expect(lines.filter((line) => line.alert === 'source_failing')).toEqual([
      expect.objectContaining({ sourceKey: `rss:${CARS_FEED}`, consecutiveFailures: 3 }),
    ]);
  });
});
