import type { Item } from '@htr/core';
import { describe, expect, it } from 'vitest';

import { niche, video } from '../../tests/scan-fakes';

import { ScanCollector, type CollectedItems } from './collector';

const collected = (...items: Item[]): CollectedItems => ({ items, rawBySourceId: new Map() });

/** An RSS item that happens to share its sourceId with a video, which BR-202 allows. */
function article(sourceId: string): Item {
  return {
    ...video(sourceId, 'Bài báo trùng mã'),
    sourceType: 'rss',
    url: 'https://vnexpress.net/bai-bao-5100004.html',
    metrics: { views: null, likes: null, comments: null },
    metricsAvailable: false,
  };
}

describe('ScanCollector', () => {
  it('BR-202: keeps two items that share a sourceId but not a source type', () => {
    const collector = new ScanCollector([]);
    collector.addItems(collected(video('shared')), 'youtube:mostPopular');
    collector.addItems(collected(article('shared')), 'rss:https://vnexpress.net/rss/a.rss');

    const { items } = collector.batch();
    expect(items.map(({ item }) => [item.sourceType, item.sourceId])).toEqual([
      ['youtube', 'shared'],
      ['rss', 'shared'],
    ]);
  });

  it('BR-202: gives each of them its own candidate for the same niche', () => {
    const collector = new ScanCollector([]);
    const cars = niche('cars');
    collector.attach(video('shared'), cars, 'category');
    collector.attach(article('shared'), cars, 'rss_feed');

    expect(collector.batch().candidates).toEqual([
      {
        sourceType: 'youtube',
        sourceId: 'shared',
        nicheId: cars.id,
        reason: 'category',
        matchedTerm: null,
      },
      {
        sourceType: 'rss',
        sourceId: 'shared',
        nicheId: cars.id,
        reason: 'rss_feed',
        matchedTerm: null,
      },
    ]);
  });

  it('BR-202: keeps an item met in two sources once, and counts it for both sources', () => {
    const collector = new ScanCollector([]);
    collector.addItems(collected(video('v1'), video('v2')), 'youtube:mostPopular');
    collector.addItems(collected(video('v1')), 'youtube:mostPopular:28');

    expect(collector.itemCount).toBe(2);
    expect(collector.itemsBySource()).toEqual({
      'youtube:mostPopular': 2,
      'youtube:mostPopular:28': 1,
    });
  });
});
