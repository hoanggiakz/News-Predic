import { TRENDING_SLUG } from '@htr/config';
import type { ActiveNiche } from '@htr/db';
import type { VideosResult, YoutubeClient } from '@htr/sources';

import type { LogStep } from '../logger';

import {
  collectGoogleNews,
  collectRss,
  emptyRssCounts,
  googleNewsTargets,
  rssTargets,
  type RssFetcher,
} from './collect-rss';
import { ScanCollector } from './collector';
import { loadScanConfig, type ScanConfig } from './scan-config';
import { scoreCounts, scoreScan } from './score-step';
import { withScan, type ScanDeps, type ScanJobResult, type ScanRun } from './scan-run';
import { SOURCE_KEYS, SourceHealthTracker } from './source-health-tracker';

export type TrendingYoutube = Pick<YoutubeClient, 'fetchMostPopular'>;
/** Spec 002 R6: scan-trending also reads the niches' RSS feeds. */
export type ScanTrendingDeps = ScanDeps<TrendingYoutube> & { rss: RssFetcher };

type TrendingContext = {
  deps: ScanTrendingDeps;
  config: ScanConfig;
  run: ScanRun;
  collector: ScanCollector;
  health: SourceHealthTracker;
};

type ChartTarget = {
  step: LogStep;
  sourceKey: string;
  categoryId?: string;
  pages: number;
};

/** Each category once, with the enabled niches that list it, in config order. */
function nichesByCategory(niches: readonly ActiveNiche[]): Map<string, ActiveNiche[]> {
  const byCategory = new Map<string, ActiveNiche[]>();
  for (const niche of niches) {
    for (const categoryId of niche.youtubeCategoryIds) {
      byCategory.set(categoryId, [...(byCategory.get(categoryId) ?? []), niche]);
    }
  }
  return byCategory;
}

/**
 * Fetches one mostPopular chart, logs the step and records the source's health (BR-105). Returns the
 * videos, or null when the call failed, the category has no chart, or the quota is spent.
 */
async function fetchChart(ctx: TrendingContext, target: ChartTarget): Promise<VideosResult | null> {
  const { deps, config, run, collector, health } = ctx;
  const startedAt = deps.now();
  const detail = target.categoryId === undefined ? undefined : { categoryId: target.categoryId };
  const base = { step: target.step, startedAt, ...(detail === undefined ? {} : { detail }) };

  if (run.quotaExhausted) {
    deps.logger.step({ ...base, status: 'skipped', reason: 'quota' });
    return null;
  }
  const outcome = await run.call('videos.list', null, () =>
    deps.youtube.fetchMostPopular({
      regionCode: config.settings.regionCode,
      maxResults: config.settings.pageSize,
      pages: target.pages,
      ...(target.categoryId === undefined ? {} : { categoryId: target.categoryId }),
    }),
  );

  if (outcome.ok) {
    const { value } = outcome;
    health.record(target.sourceKey, { kind: 'success' });
    collector.addItems(value, target.sourceKey);
    run.logInvalid(target.sourceKey, value.invalid);
    const counts = { items: value.items.length, invalid: value.invalid.length };
    deps.logger.step({ ...base, status: 'succeeded', counts, unitsUsed: value.unitsUsed });
    return value;
  }

  const { error } = outcome;
  if (outcome.kind === 'unsupported') {
    health.record(target.sourceKey, { kind: 'unsupported_category' });
    deps.logger.step({ ...base, status: 'skipped', reason: 'unsupported_category' });
  } else {
    // A spent quota says nothing about the source itself, so its health is left as it was.
    if (outcome.kind === 'failure') {
      health.record(target.sourceKey, { kind: 'failure', error: error.message });
    }
    deps.logger.step({ ...base, status: 'failed', unitsUsed: error.unitsUsed, error });
  }
  return null;
}

/** Spec 001 R5 step 2 and plan Q3: the general chart feeds the `trending` niche when it is enabled. */
async function fetchGeneralChart(ctx: TrendingContext): Promise<void> {
  const result = await fetchChart(ctx, {
    step: 'fetch_trending',
    sourceKey: SOURCE_KEYS.mostPopular,
    pages: ctx.config.settings.trendingPages,
  });
  const trending = ctx.config.niches.find((niche) => niche.slug === TRENDING_SLUG);
  if (result === null || trending === undefined) return;
  for (const item of result.items) ctx.collector.attach(item, trending, 'trending_chart');
}

/** Spec 001 R5 step 3: each category's chart feeds the niches that list it (BR-105: one failing
 * category does not stop the others). */
async function fetchCategoryCharts(ctx: TrendingContext): Promise<void> {
  for (const [categoryId, niches] of nichesByCategory(ctx.config.niches)) {
    const result = await fetchChart(ctx, {
      step: 'fetch_category',
      sourceKey: SOURCE_KEYS.category(categoryId),
      categoryId,
      pages: ctx.config.settings.categoryPages,
    });
    if (result === null) continue;
    for (const item of result.items) {
      for (const niche of niches) ctx.collector.attach(item, niche, 'category');
    }
  }
}

/**
 * Spec 001 R5 and spec 002 R6 (BR-104): the general and per-category trending charts, then the RSS
 * feeds and the Google News searches, then keyword matching over everything collected.
 */
export async function runScanTrending(deps: ScanTrendingDeps): Promise<ScanJobResult> {
  const config = await loadScanConfig(deps.repos.nicheConfig);
  const categoryKeys = [...nichesByCategory(config.niches).keys()].map(SOURCE_KEYS.category);

  return withScan('scan-trending', deps, async (run) => {
    const collector = new ScanCollector(config.globalExclude);
    const feeds = rssTargets(config.niches, deps.logger);
    const health = await SourceHealthTracker.load(
      deps.repos.sourceHealth,
      [
        SOURCE_KEYS.mostPopular,
        ...categoryKeys,
        ...feeds.map((feed) => feed.sourceKey),
        SOURCE_KEYS.googleNews,
      ],
      deps.logger,
      deps.now,
    );
    const ctx: TrendingContext = { deps, config, run, collector, health };

    await fetchGeneralChart(ctx);
    await fetchCategoryCharts(ctx);
    const rssCounts = emptyRssCounts();
    await collectRss(ctx, feeds, rssCounts);
    await collectGoogleNews(ctx, googleNewsTargets(config.niches), rssCounts);
    await health.save();
    const keywordCandidates = run.matchKeywords(collector, config.niches);
    const persisted = await run.persist(collector);
    const scored = await scoreScan({ deps, config, run });

    return run.finish(
      collector,
      {
        items: collector.itemCount,
        candidates: collector.batch().candidates.length,
        keywordCandidates,
        excluded: collector.excluded,
        newItems: persisted.newItems,
        newCandidates: persisted.newCandidates,
        ...rssCounts,
        ...scoreCounts(scored),
      },
      scored.scores,
    );
  });
}
