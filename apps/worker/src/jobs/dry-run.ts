import type { NicheConfig } from '@htr/config';
import type { SourceHealth } from '@htr/core';
import {
  itemKey,
  type ActiveNiche,
  type Json,
  type PersistBatchResult,
  type Repositories,
} from '@htr/db';

import type { ScanJobResult } from './scan-run';

// Spec 001 R9: a dry run calls YouTube for real and runs the whole job, but reads niches from the
// seed YAML instead of the database and writes nothing, quota rows included (plan §3.9).

const DRY_RUN_SCAN_ID = 'dry-run';
// Spec 001 R9: the summary lists this many of the collected videos.
export const DRY_RUN_TOP_VIDEOS = 5;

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
    }));
}

/** Repositories that read the seed file and discard every write; quota starts at 0 each run. */
export function createDryRunRepositories(config: NicheConfig): Repositories {
  const niches = activeNichesFromConfig(config);
  // No youtube key: a dry run uses the default YouTube settings (plan §3.4).
  const appSettings: Record<string, Json> = {
    excludeKeywords: [...config.defaults.excludeKeywords],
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
    items: {
      persistBatch: (): Promise<PersistBatchResult> =>
        Promise.resolve({ items: 0, newItems: 0, snapshots: 0, newCandidates: 0 }),
    },
    sourceHealth: {
      get: () => Promise.resolve(new Map<string, SourceHealth>()),
      save: () => Promise.resolve(),
    },
    nicheConfig: {
      loadActiveNiches: () => Promise.resolve(structuredClone(niches)),
      loadAppSettings: () => Promise.resolve(structuredClone(appSettings)),
    },
  };
}

export type DryRunSummary = {
  status: ScanJobResult['status'];
  /** Estimated by the client; Google Cloud Console has the real figure (plan §3.6). */
  unitsUsed: number;
  itemsBySource: Record<string, number>;
  itemsByNiche: Record<string, number>;
  topVideos: { title: string; views: number | null; niches: string[] }[];
};

/** Spec 001 R9: what a dry run found, by source and by candidate niche, and its first videos. */
export function summarizeDryRun(
  result: ScanJobResult,
  niches: readonly ActiveNiche[],
): DryRunSummary {
  const slugOf = new Map(niches.map((niche) => [niche.id, niche.slug]));
  // BR-202: keyed by (sourceType, sourceId), as the collector keys items.
  const nichesOf = new Map<string, string[]>();
  for (const candidate of result.candidates) {
    const slug = slugOf.get(candidate.nicheId) ?? candidate.nicheId;
    const key = itemKey(candidate.sourceType, candidate.sourceId);
    const list = nichesOf.get(key) ?? [];
    if (!list.includes(slug)) list.push(slug);
    nichesOf.set(key, list);
  }

  const itemsByNiche: Record<string, number> = {};
  for (const slugs of nichesOf.values()) {
    for (const slug of slugs) itemsByNiche[slug] = (itemsByNiche[slug] ?? 0) + 1;
  }

  return {
    status: result.status,
    unitsUsed: result.unitsUsed,
    itemsBySource: result.itemsBySource,
    itemsByNiche,
    topVideos: result.items.slice(0, DRY_RUN_TOP_VIDEOS).map(({ item }) => ({
      title: item.title,
      views: item.metrics.views,
      niches: nichesOf.get(itemKey(item.sourceType, item.sourceId)) ?? [],
    })),
  };
}
