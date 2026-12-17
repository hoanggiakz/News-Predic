import type { ItemScore, ScoringInput } from '@htr/core';

import type { ScoringRepository } from '../repositories';

import { settle, type InMemoryStore, type ItemMetricsRow } from './in-memory-store';

/** Fails the whole call before any write, as a database error aborts the upsert statement. */
function checkScores(store: InMemoryStore, scanId: string, scores: readonly ItemScore[]): void {
  store.requireScan(scanId);
  const itemIds = new Set([...store.items.values()].map((row) => row.id));
  const seen = new Set<string>();
  for (const score of scores) {
    if (!itemIds.has(score.itemId)) {
      throw new Error(`foreign key violation: item ${score.itemId} not found`);
    }
    store.requireNiche(score.nicheId);
    // check (hot_score between 0 and 100) on a smallint column.
    if (!Number.isInteger(score.hotScore) || score.hotScore < 0 || score.hotScore > 100) {
      throw new Error(`check violation: hot_score ${score.hotScore} is not 0-100`);
    }
    const key = `${score.itemId}:${score.nicheId}`;
    // Postgres refuses an upsert that touches the same row twice in one statement.
    if (seen.has(key)) throw new Error(`duplicate item_scores key ${key} in one batch`);
    seen.add(key);
  }
}

/** In-memory ScoringRepository over the items, item_metrics and candidates of the shared store. */
export class InMemoryScoringRepository implements ScoringRepository {
  constructor(private readonly store: InMemoryStore) {}

  loadScoringInputs(since: Date): Promise<ScoringInput[]> {
    const latest = this.latestSnapshots();
    const inputs: ScoringInput[] = [];
    for (const { id, item } of this.store.items.values()) {
      // BR-206: items without engagement numbers are never scored.
      if (!item.metricsAvailable || item.publishedAt < since) continue;
      const snapshot = latest.get(id);
      if (!snapshot) continue;
      inputs.push({
        itemId: id,
        sourceType: item.sourceType,
        publishedAt: item.publishedAt,
        views: snapshot.views,
        capturedAt: snapshot.capturedAt,
        nicheIds: [...this.store.candidates.values()]
          .filter((candidate) => candidate.itemId === id)
          .map((candidate) => candidate.nicheId),
      });
    }
    return Promise.resolve(inputs);
  }

  saveItemScores(scanId: string, scores: readonly ItemScore[], computedAt: Date): Promise<void> {
    return settle(() => {
      checkScores(this.store, scanId, scores);
      for (const score of scores) {
        this.store.itemScores.set(`${score.itemId}:${score.nicheId}`, {
          itemId: score.itemId,
          nicheId: score.nicheId,
          scanId,
          computedAt,
          hotScore: score.hotScore,
          hotLevel: score.hotLevel,
          breakdown: structuredClone(score.breakdown),
        });
      }
    });
  }

  private latestSnapshots(): Map<string, ItemMetricsRow> {
    const latest = new Map<string, ItemMetricsRow>();
    for (const row of this.store.itemMetrics.values()) {
      const current = latest.get(row.itemId);
      if (!current || row.capturedAt > current.capturedAt) latest.set(row.itemId, row);
    }
    return latest;
  }
}
