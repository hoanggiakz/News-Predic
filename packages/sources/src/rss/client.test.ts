import { describe, expect, it } from 'vitest';

import { fakeRssFetch, noSleep, rssFixture } from '../../tests/rss-fakes';

import { createRssClient } from './client';
import { RssFormatError, RssHttpError } from './errors';
import { googleNewsSearchUrl } from './google-news';
import type { RssRequestLimits } from './http';

const FEED_URL = 'https://vnexpress.net/rss/oto-xe-may.rss';
const SETTINGS: RssRequestLimits = {
  requestTimeoutMs: 10_000,
  minRequestIntervalMs: 0,
  maxResponseBytes: 5_000_000,
};

describe('createRssClient', () => {
  it('reads a category feed into items named after the configured feed', async () => {
    const { fetch } = fakeRssFetch({ [FEED_URL]: rssFixture('vnexpress-category.xml') });
    const client = createRssClient({ fetch, sleep: noSleep });
    const result = await client.fetchFeed({
      url: FEED_URL,
      kind: 'feed',
      feedName: 'VnExpress - Xe',
      settings: SETTINGS,
    });
    expect(result.items).toHaveLength(3);
    expect(result.invalid).toEqual([]);
    expect(result.items.every((item) => item.authorName === 'VnExpress - Xe')).toBe(true);
    expect(result.rawBySourceId.get(result.items[0]?.sourceId ?? '')?.feedUrl).toBe(FEED_URL);
  });

  it('reads a Google News search with its own mapping', async () => {
    const url = googleNewsSearchUrl('xe điện', { language: 'vi', region: 'VN' });
    const { fetch } = fakeRssFetch({ [url]: rssFixture('google-news-search.xml') });
    const client = createRssClient({ fetch, sleep: noSleep });
    const result = await client.fetchFeed({ url, kind: 'google_news', settings: SETTINGS });
    expect(result.items.map((item) => item.authorName)).toEqual([
      'Báo Dân trí',
      'Znews',
      'VnExpress',
    ]);
    expect(result.items.every((item) => item.description === null)).toBe(true);
  });

  it('BR-106: returns broken items in invalid alongside the good ones', async () => {
    const { fetch } = fakeRssFetch({ [FEED_URL]: rssFixture('malformed.xml') });
    const result = await createRssClient({ fetch, sleep: noSleep }).fetchFeed({
      url: FEED_URL,
      kind: 'feed',
      feedName: 'VnExpress - Xe',
      settings: SETTINGS,
    });
    expect(result.items).toHaveLength(1);
    expect(result.invalid).toHaveLength(3);
  });

  it('BR-105: throws an RssError for a feed that cannot be read', async () => {
    const { fetch } = fakeRssFetch({
      [FEED_URL]: rssFixture('not-rss.html'),
      'https://vnexpress.net/rss/khong-ton-tai.rss': { status: 404 },
    });
    const client = createRssClient({ fetch, sleep: noSleep });
    const read = (url: string) =>
      client.fetchFeed({ url, kind: 'feed', feedName: 'Feed', settings: SETTINGS });
    await expect(read(FEED_URL)).rejects.toBeInstanceOf(RssFormatError);
    await expect(read('https://vnexpress.net/rss/khong-ton-tai.rss')).rejects.toBeInstanceOf(
      RssHttpError,
    );
  });

  it('BR-101: requests only the URL it was given', async () => {
    const { fetch, requested } = fakeRssFetch({ [FEED_URL]: rssFixture('vnexpress-category.xml') });
    await createRssClient({ fetch, sleep: noSleep }).fetchFeed({
      url: FEED_URL,
      kind: 'feed',
      feedName: 'VnExpress - Xe',
      settings: SETTINGS,
    });
    expect(requested).toEqual([FEED_URL]);
  });
});
