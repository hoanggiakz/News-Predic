import { itemSchema, type Item, type ItemInput, type ItemScore } from '@htr/core';
import { describe, expect, it } from 'vitest';

import type { NicheCandidate } from '../repositories';

import { createInMemoryRepositories } from './in-memory-repositories';
import type { NicheRow } from './in-memory-store';

const T1 = new Date('2026-12-15T01:00:00Z');
const T2 = new Date('2026-12-15T03:00:00Z');
const SINCE = new Date('2026-12-10T00:00:00Z');

function makeItem(sourceId: string, overrides: Partial<ItemInput> = {}): Item {
  return itemSchema.parse({
    sourceType: 'youtube',
    sourceId,
    url: `https://www.youtube.com/watch?v=${sourceId}`,
    title: `Video ${sourceId}`,
    description: null,
    authorName: 'Channel',
    authorId: 'UC1',
    publishedAt: new Date('2026-12-14T00:00:00Z'),
    youtubeCategoryId: '2',
    durationSeconds: 60,
    thumbnailUrl: null,
    metrics: { views: 100, likes: null, comments: null },
    metricsAvailable: true,
    ...overrides,
  });
}

const niche = (id: string): NicheRow => ({
  id,
  slug: id,
  name: id,
  enabled: true,
  thresholdInstant: null,
  thresholdDigest: null,
  rssFeeds: [],
  youtubeCategoryIds: [],
  includeKeywords: [],
  excludeKeywords: [],
});

const candidate = (item: Item, nicheId: string): NicheCandidate => ({
  sourceType: item.sourceType,
  sourceId: item.sourceId,
  nicheId,
  reason: 'category',
  matchedTerm: null,
});

function score(itemId: string, nicheId: string, hotScore: number): ItemScore {
  return {
    itemId,
    nicheId,
    hotScore,
    hotLevel: hotScore >= 80 ? 'instant' : hotScore >= 50 ? 'digest' : 'ignore',
    breakdown: {
      velocity: 100,
      velocityScore: 0.5,
      velocityMethod: 'percentile',
      sampleSize: 40,
      coverageScore: 1 / 3,
      sourceCoverage: 1,
      recencyScore: 0.9,
      weights: { velocity: 0.5, coverage: 0.3, recency: 0.2 },
      thresholds: { instant: 80, digest: 50 },
      formulaVersion: 'v1',
    },
  };
}

async function setup() {
  const repos = createInMemoryRepositories({ niches: [niche('cars'), niche('tech')] });
  const scan1 = await repos.scans.createScan({ job: 'scan-trending', startedAt: T1 });
  const scan2 = await repos.scans.createScan({ job: 'scan-trending', startedAt: T2 });
  const idOf = (sourceId: string): string =>
    [...repos.store.items.values()].find((row) => row.item.sourceId === sourceId)?.id ?? '';
  return { ...repos, scan1, scan2, idOf };
}

describe('InMemoryScoringRepository.loadScoringInputs', () => {
  it('BR-206: returns only items with metrics published since the cut-off', async () => {
    const { items, scoring, scan1 } = await setup();
    const kept = makeItem('kept');
    const old = makeItem('old', { publishedAt: new Date('2026-12-09T23:59:59Z') });
    const atCutOff = makeItem('at-cut-off', { publishedAt: SINCE });
    const article = makeItem('article', {
      sourceType: 'rss',
      url: 'https://vnexpress.net/a.html',
      metrics: { views: null, likes: null, comments: null },
      metricsAvailable: false,
    });
    await items.persistBatch(
      scan1,
      [kept, old, atCutOff, article].map((item) => ({ item, raw: null })),
      [],
      T1,
    );

    const inputs = await scoring.loadScoringInputs(SINCE);

    expect(inputs.map((input) => input.sourceType + ':' + input.publishedAt.toISOString())).toEqual(
      ['youtube:2026-12-14T00:00:00.000Z', 'youtube:2026-12-10T00:00:00.000Z'],
    );
  });

  it('leaves out an item that has no snapshot', async () => {
    const { items, scoring, store, scan1, idOf } = await setup();
    await items.persistBatch(scan1, [{ item: makeItem('v1'), raw: null }], [], T1);
    store.itemMetrics.clear();

    expect(await scoring.loadScoringInputs(SINCE)).toEqual([]);
    expect(idOf('v1')).not.toBe('');
  });

  it('takes the latest snapshot of each item', async () => {
    const { items, scoring, scan1, scan2, idOf } = await setup();
    await items.persistBatch(scan2, [{ item: makeItem('v1'), raw: null }], [], T2);
    await items.persistBatch(
      scan1,
      [
        {
          item: makeItem('v1', { metrics: { views: 50, likes: null, comments: null } }),
          raw: null,
        },
      ],
      [],
      T1,
    );

    expect(await scoring.loadScoringInputs(SINCE)).toEqual([
      {
        itemId: idOf('v1'),
        sourceType: 'youtube',
        publishedAt: new Date('2026-12-14T00:00:00Z'),
        views: 100,
        capturedAt: T2,
        nicheIds: [],
      },
    ]);
  });

  it('lists every candidate niche of the item', async () => {
    const { items, scoring, scan1 } = await setup();
    const video = makeItem('v1');
    await items.persistBatch(
      scan1,
      [{ item: video, raw: null }],
      [candidate(video, 'cars'), candidate(video, 'tech')],
      T1,
    );

    const [input] = await scoring.loadScoringInputs(SINCE);

    expect(input?.nicheIds).toEqual(['cars', 'tech']);
  });
});

describe('InMemoryScoringRepository.saveItemScores', () => {
  it('keeps only the latest score of each (item, niche) pair', async () => {
    const { items, scoring, store, scan1, scan2, idOf } = await setup();
    await items.persistBatch(scan1, [{ item: makeItem('v1'), raw: null }], [], T1);
    const id = idOf('v1');

    await scoring.saveItemScores(scan1, [score(id, 'cars', 40), score(id, 'tech', 60)], T1);
    await scoring.saveItemScores(scan2, [score(id, 'cars', 85)], T2);

    expect(store.itemScores.size).toBe(2);
    expect(store.itemScores.get(`${id}:cars`)).toMatchObject({
      scanId: scan2,
      computedAt: T2,
      hotScore: 85,
      hotLevel: 'instant',
    });
    expect(store.itemScores.get(`${id}:tech`)).toMatchObject({ scanId: scan1, hotScore: 60 });
  });

  it('writes nothing when one score breaks a key or check', async () => {
    const { items, scoring, store, scan1, idOf } = await setup();
    await items.persistBatch(scan1, [{ item: makeItem('v1'), raw: null }], [], T1);
    const id = idOf('v1');

    await expect(
      scoring.saveItemScores(scan1, [score(id, 'cars', 40), score(id, 'gone', 40)], T1),
    ).rejects.toThrow(/foreign key violation: niche gone/);
    await expect(scoring.saveItemScores(scan1, [score('nope', 'cars', 40)], T1)).rejects.toThrow(
      /foreign key violation: item nope/,
    );
    await expect(scoring.saveItemScores('no-scan', [], T1)).rejects.toThrow(/scan no-scan/);
    await expect(scoring.saveItemScores(scan1, [score(id, 'cars', 101)], T1)).rejects.toThrow(
      /check violation/,
    );
    await expect(
      scoring.saveItemScores(scan1, [score(id, 'cars', 40), score(id, 'cars', 50)], T1),
    ).rejects.toThrow(/duplicate/);
    expect(store.itemScores.size).toBe(0);
  });
});
