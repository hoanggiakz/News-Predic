import type { SourceHealth } from '@htr/core';
import type { Json } from '@htr/db';
import { RssHttpError, googleNewsSearchUrl } from '@htr/sources';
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
  videos,
  type FeedReplies,
  type LogLine,
} from '../../tests/scan-fakes';

import { googleNewsTargets } from './collect-rss';
import { runScanTrending } from './scan-trending';

const NICHES = [
  niche('tech', {
    includeKeywords: [
      { term: 'Xe điện', priority: 'high' },
      { term: 'pin', priority: 'normal' },
    ],
    excludeKeywords: ['xe đồ chơi'],
  }),
  // The same keyword as tech once matchKeywords normalizes it, spelled differently.
  niche('cars', { includeKeywords: [{ term: 'xe  điện', priority: 'normal' }] }),
];
const ENABLED = { rss: { googleNewsEnabled: true } };
const HEALTH_KEY = 'rss:google-news';

const searchUrl = (term: string): string =>
  googleNewsSearchUrl(term, { language: 'vi', region: 'VN' });
const okSearches = (): FeedReplies => ({
  [searchUrl('Xe điện')]: articles([article('https://news.google.com/rss/articles/a1', 'VF3')]),
  [searchUrl('pin')]: articles([]),
});

function setup(searches: FeedReplies, appSettings: Record<string, Json> = ENABLED) {
  const rss = fakeRss(searches);
  const youtube = fakeTrendingYoutube({ general: videos([]) });
  const harness = scanHarness('scan-trending', youtube, { niches: NICHES, appSettings }, rss);
  return { ...harness, rss, run: () => runScanTrending(harness.deps) };
}

const newsLines = (lines: LogLine[]): LogLine[] =>
  lines.filter((line) => line.step === 'fetch_google_news');

describe('googleNewsTargets', () => {
  it('takes every include keyword once, keeping each niche its own spelling', () => {
    const targets = googleNewsTargets(NICHES.map((row) => ({ ...row, rssFeeds: [] })));

    expect(
      targets.map((t) => [t.term, t.niches.map(({ niche: n, term }) => `${n.slug}:${term}`)]),
    ).toEqual([
      ['Xe điện', ['tech:Xe điện', 'cars:xe  điện']],
      ['pin', ['tech:pin']],
    ]);
  });
});

describe('runScanTrending with Google News', () => {
  it('sends nothing to Google News while the flag is off and leaves its health alone', async () => {
    const previous: SourceHealth = {
      sourceKey: HEALTH_KEY,
      consecutiveFailures: 2,
      lastSuccessAt: null,
      lastFailureAt: new Date('2026-12-14T03:00:00Z'),
      lastError: 'RSS request failed with HTTP 503 (retries_exhausted)',
    };
    const { repos, rss, lines, run } = setup({}, {});
    repos.store.sourceHealth.set(HEALTH_KEY, previous);

    await run();

    expect(rss.calls).toEqual([]);
    expect(newsLines(lines)).toEqual([
      expect.objectContaining({ status: 'skipped', reason: 'disabled' }),
    ]);
    expect(repos.store.sourceHealth.get(HEALTH_KEY)).toEqual(previous);
  });

  it('searches a keyword shared by two niches once and attaches search with each term', async () => {
    const { repos, rss, lines, run } = setup(okSearches());

    const result = await run();

    expect(rss.calls).toEqual([
      expect.objectContaining({ url: searchUrl('Xe điện'), kind: 'google_news' }),
      expect.objectContaining({ url: searchUrl('pin'), kind: 'google_news' }),
    ]);
    expect(storedCandidates(repos)).toEqual([
      'https://news.google.com/rss/articles/a1>cars:search(xe  điện)',
      'https://news.google.com/rss/articles/a1>tech:search(Xe điện)',
    ]);
    expect(newsLines(lines)).toMatchObject([
      { status: 'succeeded', detail: { term: 'Xe điện' }, counts: { items: 1 } },
      { status: 'succeeded', detail: { term: 'pin' }, counts: { items: 0 } },
    ]);
    expect(result.counts).toMatchObject({ rssItems: 1, failedCalls: 0 });
    expect(result.itemsBySource).toMatchObject({ [HEALTH_KEY]: 1 });
    expect(repos.store.sourceHealth.get(HEALTH_KEY)).toMatchObject({
      consecutiveFailures: 0,
      lastSuccessAt: SCAN_TIME,
    });
  });

  it('BR-203: an exclude term blocks the search candidate of that niche only', async () => {
    const { repos, run } = setup({
      ...okSearches(),
      [searchUrl('Xe điện')]: articles([
        article('https://news.google.com/rss/articles/a1', 'Mở hộp xe đồ chơi chạy xe điện'),
      ]),
    });

    await run();

    expect(storedCandidates(repos)).toEqual([
      'https://news.google.com/rss/articles/a1>cars:search(xe  điện)',
    ]);
  });

  it('BR-105: failed keywords count as failed calls but fail rss:google-news once per scan', async () => {
    const { repos, lines, run } = setup({
      [searchUrl('Xe điện')]: new RssHttpError(503, 'retries_exhausted'),
      [searchUrl('pin')]: new RssHttpError(429, 'retries_exhausted'),
    });

    const result = await run();

    expect(result.counts).toMatchObject({ failedCalls: 2 });
    expect(newsLines(lines).map((line) => line.status)).toEqual(['failed', 'failed']);
    expect(repos.store.sourceHealth.get(HEALTH_KEY)).toMatchObject({
      consecutiveFailures: 1,
      lastFailureAt: SCAN_TIME,
    });
  });

  it('BR-105: one failed keyword lets the others carry on', async () => {
    const { repos, run } = setup({
      ...okSearches(),
      [searchUrl('pin')]: new RssHttpError(503, 'retries_exhausted'),
    });

    const result = await run();

    expect(result.status).toBe('partial');
    expect(storedCandidates(repos)).toContain(
      'https://news.google.com/rss/articles/a1>tech:search(Xe điện)',
    );
    expect(repos.store.sourceHealth.get(HEALTH_KEY)?.consecutiveFailures).toBe(1);
  });
});
