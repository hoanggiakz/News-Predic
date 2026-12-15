import type { ItemToPersist, NicheCandidate } from './repositories';

/** The BR-202 unique key of an item, as one string. */
export const itemKey = (sourceType: string, sourceId: string): string =>
  `${sourceType}:${sourceId}`;

/**
 * Checks a persistBatch input before anything is written, so a bad batch fails the same way in
 * Supabase and in the fakes. Returns the problem, or null when the batch can be written.
 */
export function findBatchProblem(
  items: readonly ItemToPersist[],
  candidates: readonly NicheCandidate[],
): string | null {
  const keys = new Set<string>();
  for (const { item } of items) {
    const key = itemKey(item.sourceType, item.sourceId);
    // Postgres refuses an upsert that would touch the same row twice in one statement.
    if (keys.has(key)) return `upsert would affect item ${key} twice in one batch`;
    keys.add(key);
  }
  for (const candidate of candidates) {
    const key = itemKey(candidate.sourceType, candidate.sourceId);
    if (!keys.has(key)) return `candidate for item ${key} that is not in the batch`;
  }
  return null;
}
