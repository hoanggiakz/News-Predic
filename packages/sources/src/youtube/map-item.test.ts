import { readFileSync } from 'node:fs';

import { MAX_ITEM_DESCRIPTION_LENGTH } from '@htr/core';
import { describe, expect, it } from 'vitest';

import { mapVideos } from './map-item';
import { listResponseSchema, searchResultSchema } from './schemas';

function fixture(name: string): unknown {
  const url = new URL(`../../tests/fixtures/youtube/${name}`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

function videosOf(name: string): unknown[] {
  return listResponseSchema.parse(fixture(name)).items;
}

describe('mapVideos', () => {
  it('maps a mostPopular page to items', () => {
    const { items, invalid } = mapVideos(videosOf('most-popular.json'));

    expect(invalid).toEqual([]);
    expect(items.map((item) => item.sourceId)).toEqual([
      'fixtureVid1',
      'fixtureVid2',
      'fixtureVid3',
    ]);
    expect(items[0]).toEqual({
      sourceType: 'youtube',
      sourceId: 'fixtureVid1',
      url: 'https://www.youtube.com/watch?v=fixtureVid1',
      title: 'Đánh giá xe điện mới ra mắt tháng 12',
      description:
        'Trải nghiệm thực tế mẫu xe điện mới.\nThông số, giá bán và cảm nhận sau 500 km.',
      authorName: 'Kênh Xe Thử Nghiệm',
      authorId: 'UCfixtureChannel00000001',
      publishedAt: new Date('2026-12-13T02:15:00Z'),
      youtubeCategoryId: '2',
      durationSeconds: 754,
      thumbnailUrl: 'https://i.ytimg.com/vi/fixtureVid1/hqdefault.jpg',
      metrics: { views: 182_340, likes: 5_120, comments: 431 },
      metricsAvailable: true,
    });
  });

  it('keeps a hidden like count as null instead of 0', () => {
    const [, hidden] = mapVideos(videosOf('most-popular.json')).items;
    expect(hidden?.metrics).toEqual({ views: 2_450_012, likes: null, comments: 15_890 });
    expect(hidden?.metricsAvailable).toBe(true);
  });

  it('keeps disabled comments as null and reads a P0D duration as 0', () => {
    const [, , live] = mapVideos(videosOf('most-popular.json')).items;
    expect(live?.metrics.comments).toBeNull();
    expect(live?.durationSeconds).toBe(0);
  });

  it('turns an empty description into null and falls back to a smaller thumbnail', () => {
    const [, second, third] = mapVideos(videosOf('most-popular.json')).items;
    expect(second?.description).toBeNull();
    expect(second?.thumbnailUrl).toBe('https://i.ytimg.com/vi/fixtureVid2/mqdefault.jpg');
    expect(third?.thumbnailUrl).toBe('https://i.ytimg.com/vi/fixtureVid3/default.jpg');
  });

  it(`cuts the description to ${MAX_ITEM_DESCRIPTION_LENGTH} characters in the item and in raw`, () => {
    const [video] = videosOf('most-popular.json') as Record<string, Record<string, unknown>>[];
    const long = { ...video, snippet: { ...video?.snippet, description: 'mô tả '.repeat(200) } };

    const { items, rawBySourceId } = mapVideos([long]);

    expect(Array.from(items[0]?.description ?? '')).toHaveLength(MAX_ITEM_DESCRIPTION_LENGTH);
    expect(rawBySourceId.get('fixtureVid1')?.snippet.description).toBe(items[0]?.description);
  });

  it('marks metrics as unavailable when statistics are missing', () => {
    const [video] = videosOf('most-popular.json') as Record<string, unknown>[];
    const withoutStats = { ...video };
    delete withoutStats.statistics;

    const [item] = mapVideos([withoutStats]).items;

    expect(item?.metrics).toEqual({ views: null, likes: null, comments: null });
    expect(item?.metricsAvailable).toBe(false);
  });

  it('BR-106: a video missing snippet.publishedAt goes to invalid and the batch carries on', () => {
    const { items, invalid } = mapVideos(videosOf('malformed.json'));

    expect(items.map((item) => item.sourceId)).toEqual(['malformVid2']);
    expect(invalid).toHaveLength(1);
    expect(invalid[0]?.sourceId).toBe('malformVid1');
    expect(invalid[0]?.reason).toContain('snippet.publishedAt');
  });

  it('BR-106: rejects a non-numeric count and a value without an id', () => {
    const [video] = videosOf('most-popular.json') as Record<string, unknown>[];
    const badCount = { ...video, statistics: { viewCount: 'many' } };

    const { items, invalid } = mapVideos([badCount, 'not a video']);

    expect(items).toEqual([]);
    expect(invalid[0]).toMatchObject({ sourceId: 'fixtureVid1' });
    expect(invalid[0]?.reason).toContain('statistics.viewCount');
    expect(invalid[1]).not.toHaveProperty('sourceId');
  });

  it('BR-501: raw keeps only the fields needed for debugging', () => {
    const { rawBySourceId } = mapVideos(videosOf('most-popular.json'));
    const raw = rawBySourceId.get('fixtureVid1');

    expect(raw).toEqual({
      id: 'fixtureVid1',
      snippet: {
        publishedAt: '2026-12-13T02:15:00Z',
        channelId: 'UCfixtureChannel00000001',
        channelTitle: 'Kênh Xe Thử Nghiệm',
        title: 'Đánh giá xe điện mới ra mắt tháng 12',
        description:
          'Trải nghiệm thực tế mẫu xe điện mới.\nThông số, giá bán và cảm nhận sau 500 km.',
        categoryId: '2',
        defaultAudioLanguage: 'vi',
        liveBroadcastContent: 'none',
        thumbnailUrl: 'https://i.ytimg.com/vi/fixtureVid1/hqdefault.jpg',
      },
      statistics: { viewCount: 182_340, likeCount: 5_120, commentCount: 431 },
      contentDetails: { duration: 'PT12M34S' },
    });
    expect(JSON.stringify(raw)).not.toMatch(/localized|tags|etag|mqdefault/u);
  });
});

describe('response fixtures', () => {
  it('parse as list responses with the expected paging', () => {
    expect(listResponseSchema.parse(fixture('most-popular.json')).nextPageToken).toBe('CAMQAA');
    expect(
      listResponseSchema.parse(fixture('most-popular-page2.json')).nextPageToken,
    ).toBeUndefined();
    expect(mapVideos(videosOf('most-popular-page2.json')).items).toHaveLength(2);
    expect(mapVideos(videosOf('videos-by-ids.json')).items).toHaveLength(3);
  });

  it('search results carry only video ids', () => {
    const ids = listResponseSchema
      .parse(fixture('search.json'))
      .items.map((result) => searchResultSchema.parse(result).id.videoId);
    expect(ids).toEqual(['searchVid01', 'searchVid02', 'searchVid03']);
  });
});
