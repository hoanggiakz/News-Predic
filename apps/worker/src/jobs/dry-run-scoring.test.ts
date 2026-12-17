import type { Item } from '@htr/core';
import type { NicheCandidate } from '@htr/db';
import { describe, expect, it } from 'vitest';

import { article, video } from '../../tests/scan-fakes';

import { DryRunBatch } from './dry-run-scoring';

const CAPTURED_AT = new Date('2026-12-15T03:00:00Z');
const SINCE = new Date('2026-12-08T03:00:00Z');

const candidate = (item: Item, nicheId: string): NicheCandidate => ({
  sourceType: item.sourceType,
  sourceId: item.sourceId,
  nicheId,
  reason: 'category',
  matchedTerm: null,
});

describe('DryRunBatch', () => {
  it('serves the batch of this dry run as the scoring inputs, keyed by itemKey (plan P4)', async () => {
    const batch = new DryRunBatch();
    const v1 = video('v1');
    const old: Item = { ...video('old'), publishedAt: new Date('2026-12-01T00:00:00Z') };
    const news = article('https://vnexpress.net/a1.html');

    const persisted = await batch.persistBatch(
      'dry-run',
      [v1, old, news].map((item) => ({ item, raw: null })),
      [candidate(v1, 'tech'), candidate(v1, 'trending'), candidate(news, 'tech')],
      CAPTURED_AT,
    );

    // BR-206: the article has no metrics; the old video is outside the comparison window.
    expect(await batch.loadScoringInputs(SINCE)).toEqual([
      {
        itemId: 'youtube:v1',
        sourceType: 'youtube',
        publishedAt: v1.publishedAt,
        views: 1000,
        capturedAt: CAPTURED_AT,
        nicheIds: ['tech', 'trending'],
      },
    ]);
    expect(persisted).toEqual({ items: 0, newItems: 0, snapshots: 0, newCandidates: 0 });
  });

  it('has nothing to compare before the batch arrives', async () => {
    expect(await new DryRunBatch().loadScoringInputs(SINCE)).toEqual([]);
  });
});
