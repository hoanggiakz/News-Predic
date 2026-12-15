import { itemSchema, type Item } from '@htr/core';
import { describe, expect, it } from 'vitest';

import { findBatchProblem } from './batch';
import type { NicheCandidate } from './repositories';

const makeItem = (sourceId: string, sourceType: Item['sourceType'] = 'youtube'): Item =>
  itemSchema.parse({
    sourceType,
    sourceId,
    url: `https://example.com/${sourceId}`,
    title: sourceId,
    description: null,
    authorName: null,
    authorId: null,
    publishedAt: new Date('2026-12-14T00:00:00Z'),
    youtubeCategoryId: null,
    durationSeconds: null,
    thumbnailUrl: null,
    metrics: { views: null, likes: null, comments: null },
    metricsAvailable: false,
  });

const candidateFor = (sourceId: string): NicheCandidate => ({
  sourceType: 'youtube',
  sourceId,
  nicheId: 'niche-1',
  reason: 'keyword',
  matchedTerm: 'xe',
});

describe('findBatchProblem', () => {
  it('accepts distinct items with candidates that point at them', () => {
    const items = [makeItem('a'), makeItem('b'), makeItem('a', 'rss')].map((item) => ({
      item,
      raw: null,
    }));

    expect(findBatchProblem(items, [candidateFor('a'), candidateFor('b')])).toBeNull();
  });

  it('BR-202: reports an item repeated in one batch', () => {
    const items = [makeItem('a'), makeItem('a')].map((item) => ({ item, raw: null }));

    expect(findBatchProblem(items, [])).toMatch(/youtube:a twice/);
  });

  it('reports a candidate whose item is not in the batch', () => {
    expect(findBatchProblem([{ item: makeItem('a'), raw: null }], [candidateFor('z')])).toMatch(
      /youtube:z/,
    );
  });
});
