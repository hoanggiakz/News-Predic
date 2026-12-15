import type { KEYWORD_PRIORITIES } from '@htr/config';

import type { Json } from '../database.types';

// Taken from the sources rather than ../repositories, which imports these types (no import cycle).
type KeywordPriority = (typeof KEYWORD_PRIORITIES)[number];

// Spec 001 R2, plan §3.3. A seed compares the niche configuration stored in the database with the
// YAML and produces a plan; the database applies the plan in one transaction (apply_niche_seed).
// Everything refers to niches by slug (BR-603), so the plan can be sent to Postgres as JSON.

export type SeedKeyword = { term: string; kind: 'include' | 'exclude'; priority: KeywordPriority };

export type SeedRssFeed = { name: string; url: string; enabled: boolean };

/** The fields of a niche the YAML manages. relevance_min is not among them and is left alone. */
export type SeedNicheFields = {
  slug: string;
  name: string;
  enabled: boolean;
  youtubeCategoryIds: string[];
  /** Null means the niche uses the default from app_settings (BR-205). */
  thresholdInstant: number | null;
  thresholdDigest: number | null;
};

export type SeedNiche = SeedNicheFields & { keywords: SeedKeyword[]; rssFeeds: SeedRssFeed[] };

/** Either side of a comparison: what the database holds, or what the YAML asks for. */
export type SeedState = {
  niches: SeedNiche[];
  /** Only the keys the YAML defaults manage; other app_settings keys are never touched. */
  appSettings: Record<string, Json>;
};

export type NicheSeedPlan = {
  createNiches: SeedNicheFields[];
  updateNiches: SeedNicheFields[];
  /** BR-603: a niche gone from the YAML is disabled, never deleted. */
  disableNiches: string[];
  addKeywords: (SeedKeyword & { slug: string })[];
  updateKeywords: (SeedKeyword & { slug: string })[];
  removeKeywords: { slug: string; term: string; kind: SeedKeyword['kind'] }[];
  addRssFeeds: (SeedRssFeed & { slug: string })[];
  updateRssFeeds: (SeedRssFeed & { slug: string })[];
  removeRssFeeds: { slug: string; url: string }[];
  upsertAppSettings: { key: string; value: Json }[];
};

/** What `pnpm db:seed` prints (spec 001 R2). */
export type SeedPlanSummary = {
  created: number;
  /** Existing niches with any change: fields, keywords or RSS feeds. */
  updated: number;
  disabled: number;
  appSettings: number;
};
