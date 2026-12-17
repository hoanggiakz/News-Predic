import {
  YOUTUBE_OPERATION_COSTS,
  canSearchKeyword,
  canSpend,
  getQuotaDate,
  normalizeText,
  type Item,
} from '@htr/core';
import type { YoutubeSettings } from '@htr/config';
import type { ActiveNiche } from '@htr/db';
import { MAX_VIDEO_IDS_PER_CALL, type YoutubeClient, type YoutubeError } from '@htr/sources';

import { ScanCollector } from './collector';
import { loadScanConfig, type ScanConfig } from './scan-config';
import { scoreCounts, scoreScan } from './score-step';
import { withScan, type ScanDeps, type ScanJobResult, type ScanRun } from './scan-run';
import { SOURCE_KEYS, SourceHealthTracker } from './source-health-tracker';

export type NicheYoutube = Pick<YoutubeClient, 'searchVideos' | 'fetchVideosByIds'>;
export type ScanNicheDeps = ScanDeps<NicheYoutube>;

/** One search per scan for a high-priority keyword, shared by every niche that lists it. */
export type SearchTarget = { term: string; niches: ActiveNiche[] };

type NicheContext = {
  deps: ScanNicheDeps;
  config: ScanConfig;
  run: ScanRun;
  collector: ScanCollector;
  /** youtube:search is one source: its health is decided once per scan (BR-105). */
  searchHealth: { succeeded: boolean; failure: YoutubeError | null };
};

const HOUR_MS = 60 * 60 * 1000;

/**
 * Spec 001 R6 step 2: only `high` keywords are searched (BR-103). A term listed by several niches is
 * searched once, so it is not charged twice against its daily limit.
 */
export function searchTargets(niches: readonly ActiveNiche[]): SearchTarget[] {
  const byTerm = new Map<string, SearchTarget>();
  for (const niche of niches) {
    for (const keyword of niche.includeKeywords) {
      if (keyword.priority !== 'high') continue;
      const key = normalizeText(keyword.term);
      const target = byTerm.get(key);
      if (target === undefined) byTerm.set(key, { term: keyword.term, niches: [niche] });
      else if (!target.niches.includes(niche)) target.niches.push(niche);
    }
  }
  return [...byTerm.values()];
}

/** Plan §3.8: a search is only worth starting if the videos.list call after it also fits. */
export function searchCost(settings: YoutubeSettings): number {
  const videoCalls = Math.ceil(settings.searchMaxResults / MAX_VIDEO_IDS_PER_CALL);
  return (
    YOUTUBE_OPERATION_COSTS['search.list'] + videoCalls * YOUTUBE_OPERATION_COSTS['videos.list']
  );
}

/** BR-103 then BR-102, read from quota_usage right before the call (spec 001 R6). */
async function skipReason(ctx: NicheContext, term: string): Promise<string | null> {
  if (ctx.run.quotaExhausted) return 'quota';
  const { quota } = ctx.deps.repos;
  const { settings } = ctx.config;
  const quotaDate = getQuotaDate(ctx.deps.now());

  const searchesToday = await quota.getKeywordSearchCountToday(quotaDate, term);
  if (!canSearchKeyword({ searchesToday, maxPerDay: settings.maxSearchesPerKeywordPerDay })) {
    return 'keyword_limit';
  }
  const usedToday = await quota.getUsageToday('youtube', quotaDate);
  const allowed = canSpend({
    usedToday,
    cost: searchCost(settings),
    dailyLimit: settings.dailyQuotaUnits,
    operation: 'search.list',
    stopThreshold: settings.searchStopThreshold,
  });
  return allowed ? null : 'quota';
}

type Found = { items: Item[]; videoIds: number; invalid: number; unitsUsed: number };

/** search.list, then videos.list for the statistics; on failure, the error and the units spent. */
async function findVideos(
  ctx: NicheContext,
  term: string,
): Promise<Found | { failed: YoutubeError; unitsUsed: number }> {
  const { deps, config, run } = ctx;
  const { settings } = config;
  const search = await run.call('search.list', term, () =>
    deps.youtube.searchVideos({
      q: term,
      publishedAfter: new Date(deps.now().getTime() - settings.searchLookbackHours * HOUR_MS),
      regionCode: settings.regionCode,
      relevanceLanguage: settings.relevanceLanguage,
      maxResults: settings.searchMaxResults,
    }),
  );
  if (!search.ok) return { failed: search.error, unitsUsed: search.error.unitsUsed };
  run.logInvalid(SOURCE_KEYS.search, search.value.invalid);

  const { videoIds } = search.value;
  const found: Found = {
    items: [],
    videoIds: videoIds.length,
    invalid: search.value.invalid.length,
    unitsUsed: search.value.unitsUsed,
  };
  if (videoIds.length === 0) return found;

  const details = await run.call('videos.list', null, () =>
    deps.youtube.fetchVideosByIds(videoIds),
  );
  if (!details.ok) {
    return { failed: details.error, unitsUsed: found.unitsUsed + details.error.unitsUsed };
  }
  run.logInvalid(SOURCE_KEYS.search, details.value.invalid);
  ctx.collector.addItems(details.value, SOURCE_KEYS.search);
  return {
    ...found,
    items: details.value.items,
    invalid: found.invalid + details.value.invalid.length,
    unitsUsed: found.unitsUsed + details.value.unitsUsed,
  };
}

/** Spec 001 R6 step 2 for one keyword: check the limits, search, attach `search` candidates. */
async function searchKeyword(ctx: NicheContext, target: SearchTarget): Promise<void> {
  const { logger } = ctx.deps;
  const base = {
    step: 'search' as const,
    startedAt: ctx.deps.now(),
    detail: { keyword: target.term },
  };

  const reason = await skipReason(ctx, target.term);
  if (reason !== null) {
    logger.step({ ...base, status: 'skipped', reason });
    return;
  }

  const result = await findVideos(ctx, target.term);
  if ('failed' in result) {
    const { failed, unitsUsed } = result;
    // A spent quota says nothing about the source itself (spec 001 R6 stops the job instead).
    if (!ctx.run.quotaExhausted) ctx.searchHealth.failure = failed;
    logger.step({ ...base, status: 'failed', unitsUsed, error: failed });
    return;
  }

  ctx.searchHealth.succeeded = true;
  for (const item of result.items) {
    for (const niche of target.niches) ctx.collector.attach(item, niche, 'search', target.term);
  }
  const counts = { videoIds: result.videoIds, items: result.items.length, invalid: result.invalid };
  logger.step({ ...base, status: 'succeeded', counts, unitsUsed: result.unitsUsed });
}

/** BR-105: youtube:search fails for the scan if any search call failed, else succeeds if one ran. */
function recordSearchHealth(ctx: NicheContext, health: SourceHealthTracker): void {
  const { failure, succeeded } = ctx.searchHealth;
  if (failure !== null)
    health.record(SOURCE_KEYS.search, { kind: 'failure', error: failure.message });
  else if (succeeded) health.record(SOURCE_KEYS.search, { kind: 'success' });
}

/** Spec 001 R6 (BR-102, BR-103): keyword searches for every enabled niche, then keyword matching. */
export async function runScanNiche(deps: ScanNicheDeps): Promise<ScanJobResult> {
  const config = await loadScanConfig(deps.repos.nicheConfig);
  const targets = searchTargets(config.niches);

  return withScan('scan-niche', deps, async (run) => {
    const collector = new ScanCollector(config.globalExclude);
    const health = await SourceHealthTracker.load(
      deps.repos.sourceHealth,
      [SOURCE_KEYS.search],
      deps.logger,
      deps.now,
    );
    const ctx: NicheContext = {
      deps,
      config,
      run,
      collector,
      searchHealth: { succeeded: false, failure: null },
    };

    for (const target of targets) await searchKeyword(ctx, target);
    recordSearchHealth(ctx, health);
    await health.save();
    const keywordCandidates = run.matchKeywords(collector, config.niches);
    const persisted = await run.persist(collector);
    const scored = await scoreScan({ deps, config, run });

    return run.finish(
      collector,
      {
        keywords: targets.length,
        items: collector.itemCount,
        candidates: collector.batch().candidates.length,
        keywordCandidates,
        excluded: collector.excluded,
        newItems: persisted.newItems,
        newCandidates: persisted.newCandidates,
        ...scoreCounts(scored),
      },
      scored.scores,
    );
  });
}
