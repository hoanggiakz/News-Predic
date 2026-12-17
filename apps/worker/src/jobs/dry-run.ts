import type { NicheConfig } from '@htr/config';
import type { HotLevel, SourceHealth, VelocityMethod } from '@htr/core';
import {
  itemKey,
  type ActiveNiche,
  type ItemToPersist,
  type Json,
  type Repositories,
} from '@htr/db';

import { DryRunBatch } from './dry-run-scoring';
import type { ScanJobResult } from './scan-run';

// Spec 001 R9: a dry run calls YouTube for real and runs the whole job, but reads niches from the
// seed YAML instead of the database and writes nothing, quota rows included (plan §3.9).

const DRY_RUN_SCAN_ID = 'dry-run';
// Spec 001 R9: the summary lists this many of the collected videos.
export const DRY_RUN_TOP_VIDEOS = 5;
// Spec 002 R8: and this many of the newest articles.
export const DRY_RUN_LATEST_RSS_ITEMS = 5;
// Spec 003 R5: and this many of the highest (item, niche) scores.
export const DRY_RUN_TOP_SCORES = 10;
export const DRY_RUN_SCORE_NOTE =
  'Scores compare items of this dry run only, not the stored items of the last 7 days, so they ' +
  'differ from a real scan. velocityMethod "absolute" marks a group with too few items for the ' +
  'percentile (spec 003 R5).';

/** Enabled niches of the seed file, shaped as the database returns them; the slug stands in for the id. */
export function activeNichesFromConfig(config: NicheConfig): ActiveNiche[] {
  return config.niches
    .filter((niche) => niche.enabled)
    .map((niche) => ({
      id: niche.slug,
      slug: niche.slug,
      youtubeCategoryIds: [...niche.youtube.categoryIds],
      includeKeywords: niche.keywords.map(({ term, priority }) => ({ term, priority })),
      excludeKeywords: [...niche.excludeKeywords],
      // The seed file has no per-feed switch: every feed it lists is on (spec 002 R5).
      rssFeeds: niche.rss.map(({ name, url }) => ({ name, url })),
      // Either side may be left out in the YAML, the same as a null column after the seed.
      thresholds: {
        instant: niche.thresholds?.instant ?? null,
        digest: niche.thresholds?.digest ?? null,
      },
    }));
}

/** Repositories that read the seed file and discard every write; quota starts at 0 each run. */
export function createDryRunRepositories(config: NicheConfig): Repositories {
  const niches = activeNichesFromConfig(config);
  const batch = new DryRunBatch();
  // No youtube, rss or scoring key: a dry run uses the default settings (spec 001 plan §3.4), so
  // Google News stays off (spec 002 P4). thresholds comes from the YAML, as the seed writes it.
  const appSettings: Record<string, Json> = {
    excludeKeywords: [...config.defaults.excludeKeywords],
    thresholds: { ...config.defaults.thresholds },
  };
  return {
    scans: {
      createScan: () => Promise.resolve(DRY_RUN_SCAN_ID),
      finishScan: () => Promise.resolve(),
    },
    quota: {
      recordUsage: () => Promise.resolve(),
      getUsageToday: () => Promise.resolve(0),
      getKeywordSearchCountToday: () => Promise.resolve(0),
    },
    items: batch,
    sourceHealth: {
      get: () => Promise.resolve(new Map<string, SourceHealth>()),
      save: () => Promise.resolve(),
    },
    nicheConfig: {
      loadActiveNiches: () => Promise.resolve(structuredClone(niches)),
      loadAppSettings: () => Promise.resolve(structuredClone(appSettings)),
    },
    scoring: batch,
  };
}

export type DryRunSummary = {
  status: ScanJobResult['status'];
  /** Estimated by the client; Google Cloud Console has the real figure (plan §3.6). */
  unitsUsed: number;
  itemsBySource: Record<string, number>;
  itemsByNiche: Record<string, number>;
  /** The first YouTube videos collected (spec 001 R9). */
  topVideos: { title: string; views: number | null; niches: string[] }[];
  /** Spec 002 R8: articles kept, invalid and dropped as too old, over every feed and search. */
  rss: { items: number; invalid: number; stale: number };
  /** Spec 002 R8: the newest articles, by publishedAt. */
  latestRssItems: { title: string; authorName: string | null; niches: string[] }[];
  /** Spec 003 R5: the highest (item, niche) scores, with their parts. */
  topScores: TopScore[];
  scoreNote: string;
};

export type TopScore = {
  title: string;
  niche: string;
  hotScore: number;
  hotLevel: HotLevel;
  velocityScore: number;
  coverageScore: number;
  recencyScore: number;
  velocityMethod: VelocityMethod;
};

/** Spec 003 R5: the dry run's scores, highest first; item ids are itemKey (plan P4). */
function topScores(result: ScanJobResult, niches: readonly ActiveNiche[]): TopScore[] {
  const slugOf = new Map(niches.map((niche) => [niche.id, niche.slug]));
  const titleOf = new Map(
    result.items.map(({ item }) => [itemKey(item.sourceType, item.sourceId), item.title]),
  );
  return [...result.scores]
    .sort((a, b) => b.hotScore - a.hotScore)
    .slice(0, DRY_RUN_TOP_SCORES)
    .map(({ itemId, nicheId, hotScore, hotLevel, breakdown }) => ({
      title: titleOf.get(itemId) ?? itemId,
      niche: slugOf.get(nicheId) ?? nicheId,
      hotScore,
      hotLevel,
      velocityScore: breakdown.velocityScore,
      coverageScore: breakdown.coverageScore,
      recencyScore: breakdown.recencyScore,
      velocityMethod: breakdown.velocityMethod,
    }));
}

/** Candidate niche slugs of each item, keyed by (sourceType, sourceId) as the collector is (BR-202). */
function candidateNiches(
  result: ScanJobResult,
  niches: readonly ActiveNiche[],
): Map<string, string[]> {
  const slugOf = new Map(niches.map((niche) => [niche.id, niche.slug]));
  const nichesOf = new Map<string, string[]>();
  for (const candidate of result.candidates) {
    const slug = slugOf.get(candidate.nicheId) ?? candidate.nicheId;
    const key = itemKey(candidate.sourceType, candidate.sourceId);
    const list = nichesOf.get(key) ?? [];
    if (!list.includes(slug)) list.push(slug);
    nichesOf.set(key, list);
  }
  return nichesOf;
}

const ofSource =
  (sourceType: ItemToPersist['item']['sourceType']) =>
  ({ item }: ItemToPersist): boolean =>
    item.sourceType === sourceType;

/**
 * Spec 001 R9, spec 002 R8 and spec 003 R5: what a dry run found, by source and by candidate niche,
 * its first videos, its newest articles and its highest scores.
 */
export function summarizeDryRun(
  result: ScanJobResult,
  niches: readonly ActiveNiche[],
): DryRunSummary {
  const nichesOf = candidateNiches(result, niches);
  const nichesOfItem = ({ item }: ItemToPersist): string[] =>
    nichesOf.get(itemKey(item.sourceType, item.sourceId)) ?? [];

  const itemsByNiche: Record<string, number> = {};
  for (const slugs of nichesOf.values()) {
    for (const slug of slugs) itemsByNiche[slug] = (itemsByNiche[slug] ?? 0) + 1;
  }

  const latestArticles = result.items
    .filter(ofSource('rss'))
    .sort((a, b) => b.item.publishedAt.getTime() - a.item.publishedAt.getTime())
    .slice(0, DRY_RUN_LATEST_RSS_ITEMS);

  return {
    status: result.status,
    unitsUsed: result.unitsUsed,
    itemsBySource: result.itemsBySource,
    itemsByNiche,
    topVideos: result.items
      .filter(ofSource('youtube'))
      .slice(0, DRY_RUN_TOP_VIDEOS)
      .map((entry) => ({
        title: entry.item.title,
        views: entry.item.metrics.views,
        niches: nichesOfItem(entry),
      })),
    rss: {
      items: result.counts.rssItems ?? 0,
      invalid: result.counts.rssInvalid ?? 0,
      stale: result.counts.rssStale ?? 0,
    },
    latestRssItems: latestArticles.map((entry) => ({
      title: entry.item.title,
      authorName: entry.item.authorName,
      niches: nichesOfItem(entry),
    })),
    topScores: topScores(result, niches),
    scoreNote: DRY_RUN_SCORE_NOTE,
  };
}
