import { isItemFresh, normalizeUrl } from '@htr/core';
import type { ActiveNiche } from '@htr/db';
import type { RssClient } from '@htr/sources';

import type { JobLogger } from '../logger';

import type { ScanCollector } from './collector';
import type { ScanConfig } from './scan-config';
import type { ScanRun } from './scan-run';
import { SOURCE_KEYS, type SourceHealthTracker } from './source-health-tracker';

export type RssFetcher = Pick<RssClient, 'fetchFeed'>;

/** One category feed to read, with every enabled niche that lists it (spec 002 R6 step 3). */
export type RssTarget = {
  /** The normalized URL: the request goes there, and it keys the feed's health (R7). */
  url: string;
  sourceKey: string;
  /** The name the first niche gave the feed; it becomes the author of the feed's items (R2). */
  feedName: string;
  niches: ActiveNiche[];
};

/** Spec 002 R6: kept items, invalid items and items dropped as too old, summed over the feeds. */
export type RssCounts = { rssItems: number; rssInvalid: number; rssStale: number };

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

  const { value } = outcome;
  health.record(target.sourceKey, { kind: 'success' });
  // BR-201: items past the age cut-off cannot become hot, so they are not stored at all (spec §7).
  const fresh = value.items.filter((item) =>
    isItemFresh(item.publishedAt, run.startedAt, config.rss.maxItemAgeHours),
  );
  const stale = value.items.length - fresh.length;
  collector.addItems({ items: fresh, rawBySourceId: value.rawBySourceId }, target.sourceKey);
  run.logInvalid(target.sourceKey, value.invalid);
  for (const item of fresh) {
    for (const niche of target.niches) collector.attach(item, niche, 'rss_feed');
  }

  counts.rssItems += fresh.length;
  counts.rssInvalid += value.invalid.length;
  counts.rssStale += stale;
  const stepCounts = { items: fresh.length, invalid: value.invalid.length, stale };
  deps.logger.step({ ...base, status: 'succeeded', counts: stepCounts });
}

/**
 * Spec 002 R6 step 3: every category feed, one after another. It does not look at the YouTube quota
 * flag, so a spent quota or a bad key leaves the RSS part running (BR-105).
 */
export async function collectRss(
  ctx: RssContext,
  targets: readonly RssTarget[],
): Promise<RssCounts> {
  const counts: RssCounts = { rssItems: 0, rssInvalid: 0, rssStale: 0 };
  for (const target of targets) await collectFeed(ctx, target, counts);
  return counts;
}
