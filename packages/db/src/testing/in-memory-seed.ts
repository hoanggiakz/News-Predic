import type { NicheSeedRepository } from '../repositories';
import type { NicheSeedPlan, SeedState } from '../seed/types';

import { settle, type InMemoryStore, type NicheRow } from './in-memory-store';

type Niches = Map<string, NicheRow>;

function bySlug(niches: Niches, slug: string): NicheRow {
  for (const niche of niches.values()) if (niche.slug === slug) return niche;
  throw new Error(`niche ${slug} not found`);
}

function applyNicheOps(store: InMemoryStore, niches: Niches, plan: NicheSeedPlan): void {
  for (const fields of plan.createNiches) {
    if ([...niches.values()].some((niche) => niche.slug === fields.slug)) {
      throw new Error(`unique violation: niche slug ${fields.slug}`);
    }
    const id = store.newId();
    niches.set(id, {
      ...structuredClone(fields),
      id,
      includeKeywords: [],
      excludeKeywords: [],
      rssFeeds: [],
    });
  }
  for (const fields of plan.updateNiches)
    Object.assign(bySlug(niches, fields.slug), structuredClone(fields));
  // BR-603: disabled, never deleted; keywords and feeds stay.
  for (const slug of plan.disableNiches) bySlug(niches, slug).enabled = false;
}

function applyKeywordOps(niches: Niches, plan: NicheSeedPlan): void {
  for (const { slug, term, kind } of plan.removeKeywords) {
    const niche = bySlug(niches, slug);
    if (kind === 'include')
      niche.includeKeywords = niche.includeKeywords.filter((k) => k.term !== term);
    else niche.excludeKeywords = niche.excludeKeywords.filter((t) => t !== term);
  }
  for (const { slug, term, kind, priority } of plan.addKeywords) {
    const niche = bySlug(niches, slug);
    const taken =
      kind === 'include'
        ? niche.includeKeywords.some((k) => k.term === term)
        : niche.excludeKeywords.includes(term);
    if (taken) throw new Error(`unique violation: keyword ${slug}/${kind}/${term}`);
    // check (kind = 'include' or priority = 'normal') in the migration.
    if (kind === 'exclude' && priority !== 'normal')
      throw new Error('check violation: exclude priority');
    if (kind === 'include') niche.includeKeywords.push({ term, priority });
    else niche.excludeKeywords.push(term);
  }
  for (const { slug, term, kind, priority } of plan.updateKeywords) {
    const keyword = bySlug(niches, slug).includeKeywords.find((k) => k.term === term);
    if (kind !== 'include' || !keyword)
      throw new Error(`keyword ${slug}/${kind}/${term} not found`);
    keyword.priority = priority;
  }
}

function applyFeedOps(niches: Niches, plan: NicheSeedPlan): void {
  for (const { slug, url } of plan.removeRssFeeds) {
    const niche = bySlug(niches, slug);
    niche.rssFeeds = niche.rssFeeds.filter((feed) => feed.url !== url);
  }
  for (const { slug, ...feed } of plan.addRssFeeds) {
    const niche = bySlug(niches, slug);
    if (niche.rssFeeds.some((existing) => existing.url === feed.url)) {
      throw new Error(`unique violation: feed ${slug}/${feed.url}`);
    }
    niche.rssFeeds.push(feed);
  }
  for (const { slug, ...feed } of plan.updateRssFeeds) {
    const existing = bySlug(niches, slug).rssFeeds.find((f) => f.url === feed.url);
    if (!existing) throw new Error(`feed ${slug}/${feed.url} not found`);
    Object.assign(existing, feed);
  }
}

/** In-memory NicheSeedRepository. applySeed works on a copy and commits it only if every step passes. */
export class InMemoryNicheSeedRepository implements NicheSeedRepository {
  constructor(private readonly store: InMemoryStore) {}

  loadSeedState(): Promise<SeedState> {
    const niches = [...this.store.niches.values()].map((niche) => ({
      slug: niche.slug,
      name: niche.name,
      enabled: niche.enabled,
      youtubeCategoryIds: [...niche.youtubeCategoryIds],
      thresholdInstant: niche.thresholdInstant,
      thresholdDigest: niche.thresholdDigest,
      keywords: [
        ...niche.includeKeywords.map(({ term, priority }) => ({
          term,
          kind: 'include' as const,
          priority,
        })),
        ...niche.excludeKeywords.map((term) => ({
          term,
          kind: 'exclude' as const,
          priority: 'normal' as const,
        })),
      ],
      rssFeeds: niche.rssFeeds.map((feed) => ({ ...feed })),
    }));
    return Promise.resolve({
      niches,
      appSettings: structuredClone(Object.fromEntries(this.store.appSettings)),
    });
  }

  applySeed(plan: NicheSeedPlan): Promise<void> {
    return settle(() => {
      const niches: Niches = structuredClone(this.store.niches);
      applyNicheOps(this.store, niches, plan);
      applyKeywordOps(niches, plan);
      applyFeedOps(niches, plan);

      // Every step passed: commit, as the single transaction of apply_niche_seed would.
      this.store.niches.clear();
      for (const [id, niche] of niches) this.store.niches.set(id, niche);
      for (const { key, value } of plan.upsertAppSettings)
        this.store.appSettings.set(key, structuredClone(value));
    });
  }
}
