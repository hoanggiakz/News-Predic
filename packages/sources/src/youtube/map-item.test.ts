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

// Recorded from the VN mostPopular chart and search on 2026-12-15 (spec 001 T7.2, plan Q9).
const FIRST_ID = 'piUzZQKz2Xk';

/** The first recorded video as YouTube sent it, for cases the recordings do not contain. */
function firstVideo(): Record<string, Record<string, unknown>> {
  return structuredClone(videosOf('most-popular.json')[0]) as Record<
    string,
    Record<string, unknown>
  >;
}

function descriptionOf(video: Record<string, Record<string, unknown>>): string {
  return String(video.snippet?.description);
}

describe('mapVideos', () => {
  it('maps a mostPopular page to items', () => {
    const { items, invalid } = mapVideos(videosOf('most-popular.json'));

    expect(invalid).toEqual([]);
    expect(items.map((item) => item.sourceId)).toEqual([FIRST_ID, 'ETNCSy03aAQ', 'OELe3cVVjUU']);
    expect(items[0]).toEqual({
      sourceType: 'youtube',
      sourceId: FIRST_ID,
      url: `https://www.youtube.com/watch?v=${FIRST_ID}`,
      title:
        '🔴 TRỰC TIẾP: WANIN FLASH WOLVES vs CATHAY ONE TEAM | SWISS STAGE | AIC 2026 (NGÀY 13/12)',
      description: descriptionOf(firstVideo()),
      authorName: 'Liên Quân Mobile eSports-Garena',
      authorId: 'UCpnQwjzvDm1MOMtZV2zkVpA',
      publishedAt: new Date('2026-12-13T17:39:54Z'),
      youtubeCategoryId: '20',
      // PT11H35M26S: a finished live stream.
      durationSeconds: 41_726,
      thumbnailUrl: `https://i.ytimg.com/vi/${FIRST_ID}/hqdefault.jpg`,
      metrics: { views: 2_115_720, likes: 4_960, comments: 43 },
      metricsAvailable: true,
    });
  });

  it('keeps a hidden like count and disabled comments as null instead of 0', () => {
    const [, hidden] = mapVideos(videosOf('most-popular-page2.json')).items;
    expect(hidden?.sourceId).toBe('NysD9KO5Bic');
    expect(hidden?.metrics).toEqual({ views: 177_345, likes: null, comments: null });
    expect(hidden?.metricsAvailable).toBe(true);
  });

  it('keeps a real zero comment count as 0', () => {
    const [, , music] = mapVideos(videosOf('most-popular.json')).items;
    expect(music?.metrics.comments).toBe(0);
  });

  it('turns an empty description into null', () => {
    const [short] = mapVideos(videosOf('videos-by-ids.json')).items;
    expect(short?.sourceId).toBe('oIRyWpfFQTY');
    expect(short?.description).toBeNull();
  });

  // The recordings hold neither a P0D duration nor a video without large thumbnails.
  it('reads a P0D duration as 0', () => {
    const video = firstVideo();
    video.contentDetails = { ...video.contentDetails, duration: 'P0D' };
    expect(mapVideos([video]).items[0]?.durationSeconds).toBe(0);
  });

  it('falls back to a smaller thumbnail', () => {
    const video = firstVideo();
    const thumbnails = video.snippet?.thumbnails as Record<string, unknown>;
    const { default: smallest, medium } = thumbnails;
    video.snippet = { ...video.snippet, thumbnails: { default: smallest, medium } };
    const [withMedium] = mapVideos([video]).items;
    video.snippet = { ...video.snippet, thumbnails: { default: smallest } };
    const [withDefault] = mapVideos([video]).items;

    expect(withMedium?.thumbnailUrl).toBe(`https://i.ytimg.com/vi/${FIRST_ID}/mqdefault.jpg`);
    expect(withDefault?.thumbnailUrl).toBe(`https://i.ytimg.com/vi/${FIRST_ID}/default.jpg`);
  });

  it(`cuts the description to ${MAX_ITEM_DESCRIPTION_LENGTH} characters in the item and in raw`, () => {
    const [video] = videosOf('most-popular.json') as Record<string, Record<string, unknown>>[];
    const long = { ...video, snippet: { ...video?.snippet, description: 'mô tả '.repeat(200) } };

    const { items, rawBySourceId } = mapVideos([long]);

    expect(Array.from(items[0]?.description ?? '')).toHaveLength(MAX_ITEM_DESCRIPTION_LENGTH);
    expect(rawBySourceId.get(FIRST_ID)?.snippet.description).toBe(items[0]?.description);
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

    expect(items.map((item) => item.sourceId)).toEqual(['6dMots8y54k']);
    expect(invalid).toHaveLength(1);
    expect(invalid[0]?.sourceId).toBe('ITEAxinsQmc');
    expect(invalid[0]?.reason).toContain('snippet.publishedAt');
  });

  it('BR-106: rejects a non-numeric count and a value without an id', () => {
    const [video] = videosOf('most-popular.json') as Record<string, unknown>[];
    const badCount = { ...video, statistics: { viewCount: 'many' } };

    const { items, invalid } = mapVideos([badCount, 'not a video']);

    expect(items).toEqual([]);
    expect(invalid[0]).toMatchObject({ sourceId: FIRST_ID });
    expect(invalid[0]?.reason).toContain('statistics.viewCount');
    expect(invalid[1]).not.toHaveProperty('sourceId');
  });

  it('BR-501: raw keeps only the fields needed for debugging', () => {
    const { rawBySourceId } = mapVideos(videosOf('most-popular.json'));
    const raw = rawBySourceId.get(FIRST_ID);

    expect(raw).toEqual({
      id: FIRST_ID,
      snippet: {
        publishedAt: '2026-12-13T17:39:54Z',
        channelId: 'UCpnQwjzvDm1MOMtZV2zkVpA',
        channelTitle: 'Liên Quân Mobile eSports-Garena',
        title:
          '🔴 TRỰC TIẾP: WANIN FLASH WOLVES vs CATHAY ONE TEAM | SWISS STAGE | AIC 2026 (NGÀY 13/12)',
        description: descriptionOf(firstVideo()),
        categoryId: '20',
        defaultAudioLanguage: 'vi',
        liveBroadcastContent: 'none',
        thumbnailUrl: `https://i.ytimg.com/vi/${FIRST_ID}/hqdefault.jpg`,
      },
      statistics: { viewCount: 2_115_720, likeCount: 4_960, commentCount: 43 },
      contentDetails: { duration: 'PT11H35M26S' },
    });
    // The recording carries tags, localized text, etags and five thumbnail sizes.
    expect(JSON.stringify(firstVideo())).toMatch(/localized/u);
    expect(JSON.stringify(raw)).not.toMatch(/localized|tags|etag|mqdefault/u);
  });
});

describe('response fixtures', () => {
  it('parse as list responses with the expected paging', () => {
    expect(listResponseSchema.parse(fixture('most-popular.json')).nextPageToken).toBe('CDIQAA');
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
    expect(ids).toEqual(['oIRyWpfFQTY', 'F32SO-yz_5c', 'r8zrpzZBCyU']);
  });
});
