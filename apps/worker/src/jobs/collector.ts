import { hasExcludedKeyword, matchKeywords, type Item } from '@htr/core';
import {
  itemKey,
  type ActiveNiche,
  type ItemToPersist,
  type Json,
  type NicheCandidate,
  type NicheCandidateReason,
} from '@htr/db';

/** What a source returns: validated items and the trimmed raw payload of each, by sourceId. */
export type CollectedItems = {
  items: readonly Item[];
  rawBySourceId: ReadonlyMap<string, Json>;
};

/** BR-202: an item is one per (sourceType, sourceId), so a video id and a link never collide. */
const keyOf = (item: Item): string => itemKey(item.sourceType, item.sourceId);

/** Plan §3.5: keywords are matched against the title and description only. */
export function itemMatchText(item: Item): string {
  return item.description === null ? item.title : `${item.title}\n${item.description}`;
}

/** A niche's own exclude terms plus the global ones (spec 001 R3). */
export function excludeTermsFor(niche: ActiveNiche, globalExclude: readonly string[]): string[] {
  return [...niche.excludeKeywords, ...globalExclude];
}

/**
 * Gathers the items and niche candidates of one scan. An item met more than once (general chart and
 * a category, two categories, or two feeds) is kept once with all its candidates (spec 001 plan
 * §3.8), so the batch written to the database has one row per item (BR-202).
 */
export class ScanCollector {
  private readonly items = new Map<string, ItemToPersist>();
  private readonly candidates = new Map<string, NicheCandidate>();
  /** Candidates refused because the item holds an exclude term of that niche (BR-203). */
  excluded = 0;

  constructor(private readonly globalExclude: readonly string[]) {}

  /** Items each source returned, by source key (dry-run summary, spec 001 R9 and spec 002 R8). */
  private readonly bySource = new Map<string, Set<string>>();

  /** Adds the items one source returned, keeping each item once across sources. */
  addItems(result: CollectedItems, sourceKey: string): readonly Item[] {
    const seen = this.bySource.get(sourceKey) ?? new Set<string>();
    this.bySource.set(sourceKey, seen);
    for (const item of result.items) {
      const key = keyOf(item);
      seen.add(key);
      if (this.items.has(key)) continue;
      const raw = result.rawBySourceId.get(item.sourceId) ?? null;
      this.items.set(key, { item, raw });
    }
    return result.items;
  }

  /**
   * Attaches `item` to `niche` unless the item holds one of the niche's exclude terms (BR-203, for
   * every reason: plan §3.8). The first reason found for a pair is kept, as the table holds one row
   * per (item, niche).
   */
  attach(
    item: Item,
    niche: ActiveNiche,
    reason: NicheCandidateReason,
    matchedTerm: string | null = null,
  ): void {
    const key = `${keyOf(item)}:${niche.id}`;
    if (this.candidates.has(key)) return;
    if (hasExcludedKeyword(itemMatchText(item), excludeTermsFor(niche, this.globalExclude))) {
      this.excluded += 1;
      return;
    }
    this.candidates.set(key, {
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      nicheId: niche.id,
      reason,
      matchedTerm,
    });
  }

  /** Spec 001 R5 step 4: every collected item against the keywords of every enabled niche. */
  matchKeywords(niches: readonly ActiveNiche[]): number {
    const before = this.candidates.size;
    for (const { item } of this.items.values()) {
      const text = itemMatchText(item);
      for (const niche of niches) {
        const include = niche.includeKeywords.map((keyword) => keyword.term);
        const [first] = matchKeywords(text, include, excludeTermsFor(niche, this.globalExclude));
        if (first !== undefined) this.attach(item, niche, 'keyword', first);
      }
    }
    return this.candidates.size - before;
  }

  /** How many distinct items each source returned; an item two sources share counts in both. */
  itemsBySource(): Record<string, number> {
    return Object.fromEntries([...this.bySource].map(([key, ids]) => [key, ids.size]));
  }

  get itemCount(): number {
    return this.items.size;
  }

  batch(): { items: ItemToPersist[]; candidates: NicheCandidate[] } {
    return { items: [...this.items.values()], candidates: [...this.candidates.values()] };
  }
}
