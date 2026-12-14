import { describe, expect, it } from 'vitest';

import {
  API_KEY,
  captureError,
  fixture,
  ok,
  scriptedFetch,
  type Step,
} from '../../tests/youtube-fakes';

import { MAX_VIDEO_IDS_PER_CALL, createYoutubeClient } from './client';
import { QuotaExceededError, UnsupportedCategoryError, YoutubeApiError } from './errors';
import { YOUTUBE_API_BASE_URL } from './http';

function setup(steps: Step[]) {
  const { fetch, urls } = scriptedFetch(steps);
  const client = createYoutubeClient({ apiKey: API_KEY, fetch, sleep: () => Promise.resolve() });
  return { client, urls: () => urls.map((url) => new URL(url)) };
}

const trending = { regionCode: 'VN', maxResults: 50, pages: 2 };
const quotaExceeded = fixture('error-quota-exceeded.json', 403);

describe('fetchMostPopular', () => {
  it('BR-101: reads the official mostPopular chart page by page through nextPageToken', async () => {
    const { client, urls } = setup([
      fixture('most-popular.json'),
      fixture('most-popular-page2.json'),
    ]);
    const result = await client.fetchMostPopular(trending);

    expect(result.items.map((item) => item.sourceId)).toEqual([
      'fixtureVid1',
      'fixtureVid2',
      'fixtureVid3',
      'fixtureVid4',
      'fixtureVid5',
    ]);
    expect(result.unitsUsed).toBe(2);
    expect([...result.rawBySourceId.keys()]).toHaveLength(5);

    const [first, second] = urls();
    expect(`${first?.origin}${first?.pathname}`).toBe(`${YOUTUBE_API_BASE_URL}/videos`);
    expect(first?.searchParams.get('chart')).toBe('mostPopular');
    expect(first?.searchParams.get('regionCode')).toBe('VN');
    expect(first?.searchParams.get('maxResults')).toBe('50');
    expect(first?.searchParams.get('part')).toBe('snippet,statistics,contentDetails');
    expect(first?.searchParams.has('pageToken')).toBe(false);
    expect(first?.searchParams.has('videoCategoryId')).toBe(false);
    expect(second?.searchParams.get('pageToken')).toBe('CAMQAA');
  });

  it('stops at the page limit even when YouTube has more pages', async () => {
    const { client, urls } = setup([fixture('most-popular.json')]);
    const result = await client.fetchMostPopular({ ...trending, pages: 1 });

    expect(urls()).toHaveLength(1);
    expect(result.items).toHaveLength(3);
    expect(result.unitsUsed).toBe(1);
  });

  it('stops early when a page has no nextPageToken', async () => {
    const { client, urls } = setup([fixture('most-popular-page2.json')]);
    const result = await client.fetchMostPopular({ ...trending, pages: 5 });

    expect(urls()).toHaveLength(1);
    expect(result.items).toHaveLength(2);
  });

  it('makes no call when zero pages are asked for', async () => {
    const { client, urls } = setup([]);
    const result = await client.fetchMostPopular({ ...trending, pages: 0 });

    expect(urls()).toHaveLength(0);
    expect(result.unitsUsed).toBe(0);
  });

  it('sends the category and surfaces a category without a chart', async () => {
    const { client, urls } = setup([fixture('error-unsupported-category.json', 400)]);
    const error = await captureError(() =>
      client.fetchMostPopular({ ...trending, categoryId: '29', pages: 1 }),
    );

    expect(urls()[0]?.searchParams.get('videoCategoryId')).toBe('29');
    expect(error).toBeInstanceOf(UnsupportedCategoryError);
    expect(error.unitsUsed).toBe(1);
  });

  it('BR-102: a failure on page 2 still reports the units page 1 spent', async () => {
    const { client } = setup([fixture('most-popular.json'), quotaExceeded]);
    const error = await captureError(() => client.fetchMostPopular(trending));

    expect(error).toBeInstanceOf(QuotaExceededError);
    expect(error.unitsUsed).toBe(1);
  });

  it('BR-106: drops malformed videos into invalid and keeps the rest', async () => {
    const { client } = setup([fixture('malformed.json')]);
    const result = await client.fetchMostPopular({ ...trending, pages: 1 });

    expect(result.items.map((item) => item.sourceId)).toEqual(['malformVid2']);
    expect(result.invalid.map((entry) => entry.sourceId)).toEqual(['malformVid1']);
  });

  it('BR-106: a body that is not a list envelope fails and still costs its unit', async () => {
    const { client } = setup([ok({ unexpected: true })]);
    const error = await captureError(() => client.fetchMostPopular({ ...trending, pages: 1 }));

    expect(error).toBeInstanceOf(YoutubeApiError);
    expect(error).toMatchObject({ reason: 'invalid_response', unitsUsed: 1 });
  });
});

describe('searchVideos', () => {
  const params = {
    q: 'xe điện',
    publishedAfter: new Date('2026-12-11T00:00:00Z'),
    regionCode: 'VN',
    relevanceLanguage: 'vi',
    maxResults: 25,
  };

  it('BR-101: calls the official search endpoint for recent videos and returns their ids', async () => {
    const { client, urls } = setup([fixture('search.json')]);
    const result = await client.searchVideos(params);

    expect(result).toEqual({
      videoIds: ['searchVid01', 'searchVid02', 'searchVid03'],
      unitsUsed: 100,
      invalid: [],
    });

    const [url] = urls();
    expect(`${url?.origin}${url?.pathname}`).toBe(`${YOUTUBE_API_BASE_URL}/search`);
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual({
      part: 'id',
      q: 'xe điện',
      type: 'video',
      order: 'viewCount',
      publishedAfter: '2026-12-11T00:00:00.000Z',
      regionCode: 'VN',
      relevanceLanguage: 'vi',
      maxResults: '25',
      key: API_KEY,
    });
  });

  it('BR-106: drops results without a video id and repeated ids', async () => {
    const video = (videoId: string) => ({ id: { kind: 'youtube#video', videoId } });
    const { client } = setup([
      ok({ items: [video('a'), { id: { kind: 'youtube#channel' } }, video('b'), video('a')] }),
    ]);
    const result = await client.searchVideos(params);

    expect(result.videoIds).toEqual(['a', 'b']);
    expect(result.invalid).toHaveLength(1);
  });

  it('BR-102: surfaces quota exhaustion', async () => {
    const { client } = setup([quotaExceeded]);
    const error = await captureError(() => client.searchVideos(params));

    expect(error).toBeInstanceOf(QuotaExceededError);
    expect(error.unitsUsed).toBe(0);
  });
});

describe('fetchVideosByIds', () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `vid${i}`);

  it('reads the videos for the given ids', async () => {
    const { client, urls } = setup([fixture('videos-by-ids.json')]);
    const result = await client.fetchVideosByIds(['searchVid01', 'searchVid02', 'searchVid03']);

    expect(result.items.map((item) => item.sourceId)).toEqual([
      'searchVid01',
      'searchVid02',
      'searchVid03',
    ]);
    expect(result.unitsUsed).toBe(1);
    const [url] = urls();
    expect(url?.searchParams.get('id')).toBe('searchVid01,searchVid02,searchVid03');
    expect(url?.searchParams.get('part')).toBe('snippet,statistics,contentDetails');
    expect(url?.searchParams.has('chart')).toBe(false);
  });

  it('splits more than 50 ids into batches of 50', async () => {
    const { client, urls } = setup([ok(), ok()]);
    const result = await client.fetchVideosByIds(ids(60));

    const batches = urls().map((url) => url.searchParams.get('id')?.split(',') ?? []);
    expect(batches.map((batch) => batch.length)).toEqual([MAX_VIDEO_IDS_PER_CALL, 10]);
    expect(batches.flat()).toEqual(ids(60));
    expect(result.unitsUsed).toBe(2);
  });

  it('sends each id once', async () => {
    const { client, urls } = setup([ok()]);
    await client.fetchVideosByIds(['a', 'b', 'a']);

    expect(urls()[0]?.searchParams.get('id')).toBe('a,b');
  });

  it('makes no call for an empty list', async () => {
    const { client, urls } = setup([]);
    const result = await client.fetchVideosByIds([]);

    expect(urls()).toHaveLength(0);
    expect(result).toMatchObject({ items: [], invalid: [], unitsUsed: 0 });
  });

  it('BR-102: a failed later batch still reports the units earlier batches spent', async () => {
    const { client } = setup([ok(), quotaExceeded]);
    const error = await captureError(() => client.fetchVideosByIds(ids(60)));

    expect(error).toBeInstanceOf(QuotaExceededError);
    expect(error.unitsUsed).toBe(1);
  });
});
