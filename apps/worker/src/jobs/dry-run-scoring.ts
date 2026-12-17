import type { ScoringInput } from '@htr/core';
import {
  itemKey,
  type ItemRepository,
  type ItemToPersist,
  type NicheCandidate,
  type PersistBatchResult,
  type ScoringRepository,
} from '@htr/db';

const NOTHING_WRITTEN: PersistBatchResult = {
  items: 0,
  newItems: 0,
  snapshots: 0,
  newCandidates: 0,
};

/**
 * Spec 003 plan P4: a dry run writes nothing, so the score step compares the run's own items only.
 * The batch persist would have written is kept here and served back as the scoring inputs, with
 * itemKey(sourceType, sourceId) standing in for the item id.
 */
export class DryRunBatch implements ItemRepository, ScoringRepository {
  private items: readonly ItemToPersist[] = [];
  private candidates: readonly NicheCandidate[] = [];
  private capturedAt = new Date(0);

  persistBatch(
    _scanId: string,
    items: readonly ItemToPersist[],
    candidates: readonly NicheCandidate[],
    capturedAt: Date,
  ): Promise<PersistBatchResult> {
    this.items = items;
    this.candidates = candidates;
    this.capturedAt = capturedAt;
    return Promise.resolve(NOTHING_WRITTEN);
  }

  loadScoringInputs(since: Date): Promise<ScoringInput[]> {
    const nicheIds = new Map<string, string[]>();
    for (const candidate of this.candidates) {
      const key = itemKey(candidate.sourceType, candidate.sourceId);
      nicheIds.set(key, [...(nicheIds.get(key) ?? []), candidate.nicheId]);
    }
    const inputs = this.items
      // BR-206: as in the database read, items without engagement numbers are left out.
      .filter(({ item }) => item.metricsAvailable && item.publishedAt >= since)
      .map(({ item }): ScoringInput => {
        const key = itemKey(item.sourceType, item.sourceId);
        return {
          itemId: key,
          sourceType: item.sourceType,
          publishedAt: item.publishedAt,
          views: item.metrics.views,
          capturedAt: this.capturedAt,
          nicheIds: nicheIds.get(key) ?? [],
        };
      });
    return Promise.resolve(inputs);
  }

  // Nothing is written in a dry run; the scores reach the summary through ScanJobResult.
  saveItemScores(): Promise<void> {
    return Promise.resolve();
  }
}
