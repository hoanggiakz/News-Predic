import type {
  ItemRepository,
  ItemToPersist,
  NicheCandidate,
  PersistBatchResult,
} from '../repositories';

import { itemKey, settle, type InMemoryStore, type ItemRow } from './in-memory-store';

/** Fails the batch before any write, as a database error would abort the statement. */
function checkBatch(
  store: InMemoryStore,
  scanId: string,
  items: readonly ItemToPersist[],
  candidates: readonly NicheCandidate[],
): void {
  store.requireScan(scanId);

  const keys = new Set<string>();
  for (const { item } of items) {
    const key = itemKey(item.sourceType, item.sourceId);
    // Postgres refuses an upsert that would touch the same row twice in one statement.
    if (keys.has(key)) throw new Error(`upsert would affect item ${key} twice in one batch`);
    keys.add(key);
  }

  for (const candidate of candidates) {
    const key = itemKey(candidate.sourceType, candidate.sourceId);
    if (!keys.has(key)) throw new Error(`candidate for item ${key} that is not in the batch`);
    store.requireNiche(candidate.nicheId);
  }
}

/** BR-202: one row per (sourceType, sourceId); an existing row keeps its id and first scan. */
function upsertItem(
  store: InMemoryStore,
  scanId: string,
  { item, raw }: ItemToPersist,
  capturedAt: Date,
): { row: ItemRow; isNew: boolean } {
  const key = itemKey(item.sourceType, item.sourceId);
  const existing = store.items.get(key);
  const row: ItemRow = existing
    ? { ...existing, item, raw, lastSeenAt: capturedAt }
    : { id: store.newId(), item, raw, firstSeenScanId: null, lastSeenAt: capturedAt };
  // Plan §3.7 step 2: only rows without a first scan get this one, so re-runs never move it.
  const isNew = row.firstSeenScanId === null;
  if (isNew) row.firstSeenScanId = scanId;
  store.items.set(key, row);
  return { row, isNew };
}

/** In-memory ItemRepository with the unique keys of items, item_metrics and candidates. */
export class InMemoryItemRepository implements ItemRepository {
  constructor(private readonly store: InMemoryStore) {}

  persistBatch(
    scanId: string,
    items: readonly ItemToPersist[],
    candidates: readonly NicheCandidate[],
    capturedAt: Date,
  ): Promise<PersistBatchResult> {
    return settle(() => this.write(scanId, items, candidates, capturedAt));
  }

  private write(
    scanId: string,
    items: readonly ItemToPersist[],
    candidates: readonly NicheCandidate[],
    capturedAt: Date,
  ): PersistBatchResult {
    checkBatch(this.store, scanId, items, candidates);
    const result: PersistBatchResult = { items: 0, newItems: 0, snapshots: 0, newCandidates: 0 };
    const itemIds = new Map<string, string>();

    for (const entry of items) {
      const { row, isNew } = upsertItem(this.store, scanId, entry, capturedAt);
      itemIds.set(itemKey(row.item.sourceType, row.item.sourceId), row.id);
      result.items += 1;
      if (isNew) result.newItems += 1;

      // unique (item_id, scan_id): a re-run of the same scan adds no second snapshot.
      const metricsKey = `${row.id}:${scanId}`;
      if (!this.store.itemMetrics.has(metricsKey)) {
        this.store.itemMetrics.set(metricsKey, {
          itemId: row.id,
          scanId,
          capturedAt,
          ...row.item.metrics,
        });
        result.snapshots += 1;
      }
    }

    for (const candidate of candidates) {
      const itemId = itemIds.get(itemKey(candidate.sourceType, candidate.sourceId)) ?? '';
      const key = `${itemId}:${candidate.nicheId}`;
      // Existing candidates are kept as they were, including their reason (spec 001 R7).
      if (this.store.candidates.has(key)) continue;
      this.store.candidates.set(key, {
        itemId,
        nicheId: candidate.nicheId,
        reason: candidate.reason,
        matchedTerm: candidate.matchedTerm,
      });
      result.newCandidates += 1;
    }
    return result;
  }
}
