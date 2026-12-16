import { findBatchProblem, itemKey } from '../batch';
import type { DbClient } from '../client';
import type {
  ItemRepository,
  ItemToPersist,
  NicheCandidate,
  PersistBatchResult,
} from '../repositories';

import { rowsOf } from './errors';
import { candidatesToRows, itemToRow, metricsToRow } from './rows';

// Ids go into the query string of an `in` filter; chunks keep the URL well under proxy limits.
const IDS_PER_FILTER = 100;

function chunk<T>(values: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < values.length; start += size) {
    chunks.push(values.slice(start, start + size));
  }
  return chunks;
}

/**
 * Spec 001 R7 and plan §3.7. The four steps are separate calls, not one transaction; each is safe
 * to repeat, so a job that dies halfway is put right by the next run.
 */
export class SupabaseItemRepository implements ItemRepository {
  constructor(private readonly db: DbClient) {}

  async persistBatch(
    scanId: string,
    items: readonly ItemToPersist[],
    candidates: readonly NicheCandidate[],
    capturedAt: Date,
  ): Promise<PersistBatchResult> {
    const problem = findBatchProblem(items, candidates);
    if (problem !== null) throw new Error(problem);
    if (items.length === 0) return { items: 0, newItems: 0, snapshots: 0, newCandidates: 0 };

    // 1. BR-202: upsert by (source_type, source_id). first_seen_scan_id is not sent, so an existing
    // row keeps it; the other columns take this scan's values.
    const stored = rowsOf(
      'items upsert',
      await this.db
        .from('items')
        .upsert(
          items.map((entry) => itemToRow(entry, capturedAt)),
          { onConflict: 'source_type,source_id' },
        )
        .select('id, source_type, source_id, first_seen_scan_id'),
    );
    const itemIdByKey = new Map(
      stored.map((row) => [itemKey(row.source_type, row.source_id), row.id]),
    );

    const newItems = await this.markFirstSeen(
      scanId,
      stored.filter((row) => row.first_seen_scan_id === null).map((row) => row.id),
    );

    return {
      items: stored.length,
      newItems,
      snapshots: await this.addSnapshots(scanId, items, itemIdByKey, capturedAt),
      newCandidates: await this.addCandidates(candidates, itemIdByKey),
    };
  }

  /**
   * 3. One snapshot per (item_id, scan_id); a repeat of the same scan inserts nothing. Items
   * without engagement numbers (RSS) get none (BR-206).
   */
  private async addSnapshots(
    scanId: string,
    items: readonly ItemToPersist[],
    itemIdByKey: ReadonlyMap<string, string>,
    capturedAt: Date,
  ): Promise<number> {
    const rows = items
      .filter(({ item }) => item.metricsAvailable)
      .map(({ item }) => {
        const key = itemKey(item.sourceType, item.sourceId);
        const itemId = itemIdByKey.get(key);
        if (itemId === undefined) throw new Error(`items upsert returned no row for ${key}`);
        return metricsToRow(itemId, scanId, capturedAt, item.metrics);
      });
    if (rows.length === 0) return 0;
    const added = rowsOf(
      'item_metrics insert',
      await this.db
        .from('item_metrics')
        .upsert(rows, { onConflict: 'item_id,scan_id', ignoreDuplicates: true })
        .select('item_id'),
    );
    return added.length;
  }

  /** 2. Items without a first scan get this one; the null filter keeps re-runs from moving it. */
  private async markFirstSeen(scanId: string, itemIds: readonly string[]): Promise<number> {
    let marked = 0;
    for (const ids of chunk(itemIds, IDS_PER_FILTER)) {
      const rows = rowsOf(
        'items first_seen_scan_id update',
        await this.db
          .from('items')
          .update({ first_seen_scan_id: scanId })
          .in('id', ids)
          .is('first_seen_scan_id', null)
          .select('id'),
      );
      marked += rows.length;
    }
    return marked;
  }

  /** 4. Spec 001 R7: existing candidates are kept as they were; only new pairs are added. */
  private async addCandidates(
    candidates: readonly NicheCandidate[],
    itemIdByKey: ReadonlyMap<string, string>,
  ): Promise<number> {
    if (candidates.length === 0) return 0;
    const added = rowsOf(
      'item_niche_candidates insert',
      await this.db
        .from('item_niche_candidates')
        .upsert(candidatesToRows(candidates, itemIdByKey), {
          onConflict: 'item_id,niche_id',
          ignoreDuplicates: true,
        })
        .select('item_id'),
    );
    return added.length;
  }
}
