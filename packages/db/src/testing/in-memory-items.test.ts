import { itemSchema, type Item, type ItemInput } from '@htr/core';
import { describe, expect, it } from 'vitest';

import type { ItemToPersist, NicheCandidate } from '../repositories';

import { createInMemoryRepositories } from './in-memory-repositories';
import type { NicheRow } from './in-memory-store';

const T1 = new Date('2026-12-15T01:00:00Z');
const T2 = new Date('2026-12-15T03:00:00Z');

function makeItem(overrides: Partial<ItemInput> = {}): Item {
  return itemSchema.parse({
    sourceType: 'youtube',
    sourceId: 'vid1',
    url: 'https://www.youtube.com/watch?v=vid1',
    title: 'Original title',
    description: null,
    authorName: 'Channel',
    authorId: 'UC1',
    publishedAt: new Date('2026-12-14T00:00:00Z'),
    youtubeCategoryId: '2',
    durationSeconds: 60,
    thumbnailUrl: null,
    metrics: { views: 100, likes: null, comments: 3 },
    metricsAvailable: true,
    ...overrides,
  });
}

const entry = (item: Item): ItemToPersist => ({ item, raw: { id: item.sourceId } });

const niche = (id: string, slug: string): NicheRow => ({
  id,
  slug,
  name: slug,
  enabled: true,
  thresholdInstant: null,
  thresholdDigest: null,
  rssFeeds: [],
  youtubeCategoryIds: [],
  includeKeywords: [],
  excludeKeywords: [],
});

const candidate = (overrides: Partial<NicheCandidate> = {}): NicheCandidate => ({
  sourceType: 'youtube',
  sourceId: 'vid1',
  nicheId: 'niche-cars',
  reason: 'category',
  matchedTerm: null,
  ...overrides,
});

async function setup() {
  const repos = createInMemoryRepositories({
    niches: [niche('niche-cars', 'cars'), niche('niche-trending', 'trending')],
  });
  const scan1 = await repos.scans.createScan({ job: 'scan-trending', startedAt: T1 });
  const scan2 = await repos.scans.createScan({ job: 'scan-trending', startedAt: T2 });
  return { ...repos, scan1, scan2 };
}

describe('InMemoryItemRepository.persistBatch', () => {
  it('BR-202: the same (sourceType, sourceId) twice gives one item that keeps firstSeenScanId', async () => {
    const { items, store, scan1, scan2 } = await setup();

    const first = await items.persistBatch(scan1, [entry(makeItem())], [], T1);
    const second = await items.persistBatch(
      scan2,
      [entry(makeItem({ title: 'New title', thumbnailUrl: 'https://i.ytimg.com/x.jpg' }))],
      [],
      T2,
    );

    expect(store.items.size).toBe(1);
    const [row] = store.items.values();
    expect(row?.firstSeenScanId).toBe(scan1);
    expect(row?.item.title).toBe('New title');
    expect(row?.item.thumbnailUrl).toBe('https://i.ytimg.com/x.jpg');
    expect(row?.lastSeenAt).toEqual(T2);
    expect(first).toMatchObject({ items: 1, newItems: 1 });
    expect(second).toMatchObject({ items: 1, newItems: 0 });
  });

  it('BR-202: keeps items apart when only the source type differs', async () => {
    const { items, store, scan1 } = await setup();
    await items.persistBatch(
      scan1,
      [entry(makeItem()), entry(makeItem({ sourceType: 'rss', url: 'https://example.com/a' }))],
      [],
      T1,
    );

    expect(store.items.size).toBe(2);
  });

  it('BR-202: refuses a batch that repeats an item, as one SQL upsert would', async () => {
    const { items, store, scan1 } = await setup();

    await expect(
      items.persistBatch(scan1, [entry(makeItem()), entry(makeItem())], [], T1),
    ).rejects.toThrow(/twice/);
    expect(store.items.size).toBe(0);
  });

  it('stores one snapshot per item and scan, so re-running a scan adds none', async () => {
    const { items, store, scan1, scan2 } = await setup();

    await items.persistBatch(scan1, [entry(makeItem())], [], T1);
    const rerun = await items.persistBatch(scan1, [entry(makeItem())], [], T1);
    await items.persistBatch(
      scan2,
      [entry(makeItem({ metrics: { views: 250, likes: null, comments: 4 } }))],
      [],
      T2,
    );

    expect(rerun.snapshots).toBe(0);
    const snapshots = [...store.itemMetrics.values()];
    expect(snapshots.map((row) => [row.scanId, row.views, row.likes])).toEqual([
      [scan1, 100, null],
      [scan2, 250, null],
    ]);
  });

  it('BR-206: writes no snapshot for an item without metrics, but stores the item and its candidate', async () => {
    const { items, store, scan1 } = await setup();
    const article = makeItem({
      sourceType: 'rss',
      sourceId: 'https://vnexpress.net/gia-xe-dien-giam-5100004.html',
      url: 'https://vnexpress.net/gia-xe-dien-giam-5100004.html',
      youtubeCategoryId: null,
      durationSeconds: null,
      metrics: { views: null, likes: null, comments: null },
      metricsAvailable: false,
    });

    const result = await items.persistBatch(
      scan1,
      [entry(makeItem()), entry(article)],
      [
        candidate({
          sourceType: 'rss',
          sourceId: article.sourceId,
          reason: 'rss_feed',
        }),
      ],
      T1,
    );

    expect(result).toEqual({ items: 2, newItems: 2, snapshots: 1, newCandidates: 1 });
    expect(store.items.size).toBe(2);
    expect(store.itemMetrics.size).toBe(1);
    const [snapshot] = store.itemMetrics.values();
    expect(snapshot?.views).toBe(100);
    expect([...store.candidates.values()].map((row) => row.reason)).toEqual(['rss_feed']);
  });

  it('keeps an existing candidate as it was and adds new ones', async () => {
    const { items, store, scan1, scan2 } = await setup();

    await items.persistBatch(scan1, [entry(makeItem())], [candidate()], T1);
    const later = await items.persistBatch(
      scan2,
      [entry(makeItem())],
      [
        candidate({ reason: 'keyword', matchedTerm: 'xe điện' }),
        candidate({ nicheId: 'niche-trending', reason: 'trending_chart' }),
      ],
      T2,
    );

    expect(later.newCandidates).toBe(1);
    expect([...store.candidates.values()].map((row) => [row.nicheId, row.reason])).toEqual([
      ['niche-cars', 'category'],
      ['niche-trending', 'trending_chart'],
    ]);
  });

  it('fails like a foreign key violation and writes nothing', async () => {
    const { items, store, scan1 } = await setup();

    await expect(items.persistBatch('no-such-scan', [entry(makeItem())], [], T1)).rejects.toThrow(
      /foreign key/,
    );
    await expect(
      items.persistBatch(scan1, [entry(makeItem())], [candidate({ nicheId: 'no-such-niche' })], T1),
    ).rejects.toThrow(/foreign key/);
    await expect(
      items.persistBatch(scan1, [entry(makeItem())], [candidate({ sourceId: 'other' })], T1),
    ).rejects.toThrow(/not in the batch/);
    expect(store.items.size).toBe(0);
    expect(store.itemMetrics.size).toBe(0);
  });
});
