import { isItemFresh, normalizeText, normalizeUrl, type Item } from '@htr/core';
import type { ActiveNiche } from '@htr/db';
import {
  googleNewsSearchUrl,
  type MappedRssItems,
  type RssClient,
  type RssError,
} from '@htr/sources';

import type { JobLogger } from '../logger';

import type { ScanCollector } from './collector';
import type { ScanConfig } from './scan-config';
import type { ScanRun } from './scan-run';
import { SOURCE_KEYS, type SourceHealthTracker } from './source-health-tracker';

export type RssFetcher = Pick<RssClient, 'fetchFeed'>;

/** One category feed to read, with every enabled niche that lists it (spec 002 R6 step 1). */
export type RssTarget = {
  /** The normalized URL: the request goes there, and it keys the feed's health (R7). */
  url: string;
  sourceKey: string;
  /** The name the first niche gave the feed; it becomes the author of the feed's items (R2). */
  feedName: string;
  niches: ActiveNiche[];
};

/**
 * One Google News search per keyword, with every enabled niche that lists it and the niche's own
 * spelling of the term, which becomes its `matched_term` (spec 002 R4).
 */
export type GoogleNewsTarget = {
  term: string;
  niches: { niche: ActiveNiche; term: string }[];
};

/**
 * Spec 002 R6: kept items, invalid items and items dropped as too old, summed over the category
 * feeds and the Google News searches.
 */
export type RssCounts = { rssItems: number; rssInvalid: number; rssStale: number };

export const emptyRssCounts = (): RssCounts => ({ rssItems: 0, rssInvalid: 0, rssStale: 0 });

export type RssContext = {
  deps: { rss: RssFetcher; logger: JobLogger; now: () => Date };
  config: ScanConfig;
  run: ScanRun;
  collector: ScanCollector;
  health: SourceHealthTracker;
};

/**
 * Each feed once across niches, matched by normalized URL (BR-202), in config order. A URL that
 * cannot be normalized is logged and skipped; the other feeds carry on.
 */
export function rssTargets(niches: readonly ActiveNiche[], logger: JobLogger): RssTarget[] {
  const byUrl = new Map<string, RssTarget>();
  for (const niche of niches) {
    for (const feed of niche.rssFeeds) {
      const url = normalizeUrl(feed.url);
      if (url === null) {
        logger.warn('invalid_feed_url', { niche: niche.slug, feedName: feed.name });
        continue;
      }
      const target = byUrl.get(url);
      if (target === undefined) {
        byUrl.set(url, {
          url,
          sourceKey: SOURCE_KEYS.rssFeed(url),
          feedName: feed.name,
          niches: [niche],
        });
      } else if (!target.niches.includes(niche)) {
        target.niches.push(niche);
      }
    }
  }
  return [...byUrl.values()];
}

/**
 * Spec 002 R4: every include keyword of the enabled niches, high and normal, once across niches as
 * matchKeywords compares them (normalizeText), in config order.
 */
export function googleNewsTargets(niches: readonly ActiveNiche[]): GoogleNewsTarget[] {
  const byTerm = new Map<string, GoogleNewsTarget>();
  for (const niche of niches) {
    for (const keyword of niche.includeKeywords) {
      const key = normalizeText(keyword.term);
      const target = byTerm.get(key);
      const entry = { niche, term: keyword.term };
      if (target === undefined) byTerm.set(key, { term: keyword.term, niches: [entry] });
      else if (!target.niches.some((listed) => listed.niche === niche)) target.niches.push(entry);
    }
  }
  return [...byTerm.values()];
}

/**
 * Adds a result's fresh items to the collector and to `counts`, logs its invalid items, and returns
 * the fresh items with the counts of its log line. BR-201: items past the age cut-off cannot become
 * hot, so they are not stored at all (spec 002 §7).
 */
function keepFresh(
  ctx: RssContext,
  value: MappedRssItems,
  sourceKey: string,
  counts: RssCounts,
): { fresh: Item[]; stepCounts: Record<string, number> } {
  const { config, run, collector } = ctx;
  const fresh = value.items.filter((item) =>
    isItemFresh(item.publishedAt, run.startedAt, config.rss.maxItemAgeHours),
  );
  const stale = value.items.length - fresh.length;
  collector.addItems({ items: fresh, rawBySourceId: value.rawBySourceId }, sourceKey);
  run.logInvalid(sourceKey, value.invalid);
  counts.rssItems += fresh.length;
  counts.rssInvalid += value.invalid.length;
  counts.rssStale += stale;
  return { fresh, stepCounts: { items: fresh.length, invalid: value.invalid.length, stale } };
}

/**
 * Reads one feed, records its health and attaches its fresh items to the niches that list it
 * (`rss_feed`). A feed that fails is one failed call; the scan carries on (BR-105).
 */
async function collectFeed(ctx: RssContext, target: RssTarget, counts: RssCounts): Promise<void> {
  const { deps, config, run, collector, health } = ctx;
  const startedAt = deps.now();
  const base = { step: 'fetch_rss', startedAt, detail: { sourceKey: target.sourceKey } } as const;
  const outcome = await run.callRss(() =>
    deps.rss.fetchFeed({
      url: target.url,
      settings: config.rss,
      kind: 'feed',
      feedName: target.feedName,
    }),
  );
  if (!outcome.ok) {
    health.record(target.sourceKey, { kind: 'failure', error: outcome.error.message });
    deps.logger.step({ ...base, status: 'failed', error: outcome.error });
    return;
  }

  health.record(target.sourceKey, { kind: 'success' });
  const { fresh, stepCounts } = keepFresh(ctx, outcome.value, target.sourceKey, counts);
  for (const item of fresh) {
    for (const niche of target.niches) collector.attach(item, niche, 'rss_feed');
  }
  deps.logger.step({ ...base, status: 'succeeded', counts: stepCounts });
}

/**
 * Spec 002 R6 step 1: every category feed, one after another. It does not look at the YouTube quota
 * flag, so a spent quota or a bad key leaves the RSS part running (BR-105).
 */
export async function collectRss(
  ctx: RssContext,
  targets: readonly RssTarget[],
  counts: RssCounts,
): Promise<void> {
  for (const target of targets) await collectFeed(ctx, target, counts);
}

/** rss:google-news is one source: its health is decided once per scan (BR-105). */
type GoogleNewsHealth = { succeeded: boolean; failure: RssError | null };

/** Spec 002 R4 for one keyword: search, then attach `search` candidates with each niche's term. */
async function searchGoogleNews(
  ctx: RssContext,
  target: GoogleNewsTarget,
  counts: RssCounts,
  searchHealth: GoogleNewsHealth,
): Promise<void> {
  const { deps, config, run, collector } = ctx;
  const startedAt = deps.now();
  const base = { step: 'fetch_google_news', startedAt, detail: { term: target.term } } as const;
  const locale = { language: config.rss.googleNewsLanguage, region: config.rss.googleNewsRegion };
  const outcome = await run.callRss(() =>
    deps.rss.fetchFeed({
      url: googleNewsSearchUrl(target.term, locale),
      settings: config.rss,
      kind: 'google_news',
    }),
  );
  if (!outcome.ok) {
    searchHealth.failure = outcome.error;
    deps.logger.step({ ...base, status: 'failed', error: outcome.error });
    return;
  }

  searchHealth.succeeded = true;
  const { fresh, stepCounts } = keepFresh(ctx, outcome.value, SOURCE_KEYS.googleNews, counts);
  for (const item of fresh) {
    for (const { niche, term } of target.niches) collector.attach(item, niche, 'search', term);
  }
  deps.logger.step({ ...base, status: 'succeeded', counts: stepCounts });
}

/**
 * Spec 002 R4 and R6 step 2: Google News only runs when app_settings.rss.googleNewsEnabled is on
 * (decision Q-GN). Off, nothing is sent to news.google.com and its health is left as it was.
 */
export async function collectGoogleNews(
  ctx: RssContext,
  targets: readonly GoogleNewsTarget[],
  counts: RssCounts,
): Promise<void> {
  const { deps, config, health } = ctx;
  if (!config.rss.googleNewsEnabled) {
    const startedAt = deps.now();
    deps.logger.step({
      step: 'fetch_google_news',
      status: 'skipped',
      startedAt,
      reason: 'disabled',
    });
    return;
  }

  const searchHealth: GoogleNewsHealth = { succeeded: false, failure: null };
  for (const target of targets) await searchGoogleNews(ctx, target, counts, searchHealth);
  // BR-105: like youtube:search, one failed keyword fails the source once for the whole scan.
  if (searchHealth.failure !== null) {
    health.record(SOURCE_KEYS.googleNews, { kind: 'failure', error: searchHealth.failure.message });
  } else if (searchHealth.succeeded) {
    health.record(SOURCE_KEYS.googleNews, { kind: 'success' });
  }
}
