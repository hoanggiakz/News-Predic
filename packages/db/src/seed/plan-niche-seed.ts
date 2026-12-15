import type { NicheConfig } from '@htr/config';

import type { Json } from '../database.types';

import type {
  NicheSeedPlan,
  SeedKeyword,
  SeedNiche,
  SeedNicheFields,
  SeedPlanSummary,
  SeedRssFeed,
  SeedState,
} from './types';

const keywordKey = (keyword: { term: string; kind: string }): string =>
  `${keyword.kind}\u0000${keyword.term}`;

/** Throws on a repeat the database's unique keys would reject, naming the niche and the value. */
function assertUnique<T>(slug: string, what: string, values: readonly T[], key: (v: T) => string) {
  const seen = new Set<string>();
  for (const value of values) {
    const k = key(value);
    if (seen.has(k))
      throw new Error(`niche ${slug}: ${what} "${k.replace('\u0000', ' ')}" repeats`);
    seen.add(k);
  }
}

/** The state the YAML asks for, in the same shape as what the database holds. */
export function seedStateFromConfig(config: NicheConfig): SeedState {
  const niches = config.niches.map((niche): SeedNiche => {
    const keywords: SeedKeyword[] = [
      ...niche.keywords.map(({ term, priority }) => ({ term, kind: 'include' as const, priority })),
      // Exclude keywords are never searched, so they always carry the default priority.
      ...niche.excludeKeywords.map((term) => ({
        term,
        kind: 'exclude' as const,
        priority: 'normal' as const,
      })),
    ];
    // unique (niche_id, term, kind) and unique (niche_id, url) in the migration.
    assertUnique(niche.slug, 'keyword', keywords, keywordKey);
    assertUnique(niche.slug, 'RSS url', niche.rss, (feed) => feed.url);
    return {
      slug: niche.slug,
      name: niche.name,
      enabled: niche.enabled,
      youtubeCategoryIds: niche.youtube.categoryIds,
      thresholdInstant: niche.thresholds?.instant ?? null,
      thresholdDigest: niche.thresholds?.digest ?? null,
      keywords,
      rssFeeds: niche.rss.map(({ name, url }) => ({ name, url, enabled: true })),
    };
  });
  // Plan §3.3: the YAML defaults become these app_settings keys.
  const { thresholds, relevanceMin, excludeKeywords } = config.defaults;
  return {
    niches,
    appSettings: {
      thresholds: { ...thresholds },
      relevanceMin,
      excludeKeywords: [...excludeKeywords],
    },
  };
}

function fieldsOf(niche: SeedNicheFields): SeedNicheFields {
  const { slug, name, enabled, youtubeCategoryIds, thresholdInstant, thresholdDigest } = niche;
  return { slug, name, enabled, youtubeCategoryIds, thresholdInstant, thresholdDigest };
}

/** JSON with object keys sorted, so two equal values always serialise the same way. */
function canonical(value: Json | undefined): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.keys(value)
      .sort()
      .filter((key) => value[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

const sameJson = (a: Json | undefined, b: Json | undefined): boolean =>
  canonical(a) === canonical(b);

const sameFields = (a: SeedNicheFields, b: SeedNicheFields): boolean =>
  sameJson(fieldsOf(a), fieldsOf(b));

function emptyPlan(): NicheSeedPlan {
  return {
    createNiches: [],
    updateNiches: [],
    disableNiches: [],
    addKeywords: [],
    updateKeywords: [],
    removeKeywords: [],
    addRssFeeds: [],
    updateRssFeeds: [],
    removeRssFeeds: [],
    upsertAppSettings: [],
  };
}

/** Keywords and RSS feeds of one niche are made to match the YAML exactly: add, change, remove. */
function planChildren(
  plan: NicheSeedPlan,
  slug: string,
  current: SeedNiche | null,
  desired: SeedNiche,
) {
  const currentKeywords = new Map((current?.keywords ?? []).map((k) => [keywordKey(k), k]));
  const desiredKeywords = new Map(desired.keywords.map((k) => [keywordKey(k), k]));
  for (const [key, keyword] of [...desiredKeywords].sort(([a], [b]) => a.localeCompare(b))) {
    const existing = currentKeywords.get(key);
    if (!existing) plan.addKeywords.push({ slug, ...keyword });
    else if (existing.priority !== keyword.priority) plan.updateKeywords.push({ slug, ...keyword });
  }
  for (const [key, { term, kind }] of [...currentKeywords].sort(([a], [b]) => a.localeCompare(b))) {
    if (!desiredKeywords.has(key)) plan.removeKeywords.push({ slug, term, kind });
  }

  const currentFeeds = new Map((current?.rssFeeds ?? []).map((f) => [f.url, f]));
  const desiredFeeds = new Map(desired.rssFeeds.map((f) => [f.url, f]));
  for (const [url, feed] of [...desiredFeeds].sort(([a], [b]) => a.localeCompare(b))) {
    const existing: SeedRssFeed | undefined = currentFeeds.get(url);
    if (!existing) plan.addRssFeeds.push({ slug, ...feed });
    else if (!sameJson(existing, feed)) plan.updateRssFeeds.push({ slug, ...feed });
  }
  for (const url of [...currentFeeds.keys()].sort()) {
    if (!desiredFeeds.has(url)) plan.removeRssFeeds.push({ slug, url });
  }
}

/**
 * BR-601: the operations that turn `current` into `desired`. Applying them and planning again gives
 * an empty plan, which is what makes the seed idempotent. BR-603: a niche missing from `desired` is
 * disabled and keeps its keywords and feeds; nothing is ever deleted except keywords and feeds that
 * the YAML of a niche it still lists has dropped.
 */
export function planNicheSeed(current: SeedState, desired: SeedState): NicheSeedPlan {
  const plan = emptyPlan();
  const currentBySlug = new Map(current.niches.map((niche) => [niche.slug, niche]));
  const desiredSlugs = new Set(desired.niches.map((niche) => niche.slug));

  for (const niche of [...desired.niches].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const existing = currentBySlug.get(niche.slug) ?? null;
    if (existing === null) plan.createNiches.push(fieldsOf(niche));
    else if (!sameFields(existing, niche)) plan.updateNiches.push(fieldsOf(niche));
    planChildren(plan, niche.slug, existing, niche);
  }

  for (const niche of [...current.niches].sort((a, b) => a.slug.localeCompare(b.slug))) {
    if (!desiredSlugs.has(niche.slug) && niche.enabled) plan.disableNiches.push(niche.slug);
  }

  for (const key of Object.keys(desired.appSettings).sort()) {
    const value = desired.appSettings[key];
    if (value !== undefined && !sameJson(current.appSettings[key], value)) {
      plan.upsertAppSettings.push({ key, value });
    }
  }
  return plan;
}

export function summarizeSeedPlan(plan: NicheSeedPlan): SeedPlanSummary {
  const created = new Set(plan.createNiches.map((niche) => niche.slug));
  const touched = [
    ...plan.updateNiches,
    ...plan.addKeywords,
    ...plan.updateKeywords,
    ...plan.removeKeywords,
    ...plan.addRssFeeds,
    ...plan.updateRssFeeds,
    ...plan.removeRssFeeds,
  ].map((op) => op.slug);
  return {
    created: created.size,
    updated: new Set(touched.filter((slug) => !created.has(slug))).size,
    disabled: plan.disableNiches.length,
    appSettings: plan.upsertAppSettings.length,
  };
}

export function isEmptySeedPlan(plan: NicheSeedPlan): boolean {
  return Object.values(plan).every((ops: readonly unknown[]) => ops.length === 0);
}
