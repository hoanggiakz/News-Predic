import { YOUTUBE_OPERATION_COSTS } from '@htr/core';
import { z } from 'zod';

import { DEFAULT_YOUTUBE_SETTINGS } from './youtube-settings';

// Named defaults from business-rules.md (plan spec 000 Q3). The two shared with the run-time
// YouTube settings come from there, and the search cost from the quota check in core, so the seed
// budget check and the scans use the same numbers.
// BR-103: search.list is the expensive call, allowed only for high-priority keywords.
export const MAX_HIGH_PRIORITY_KEYWORDS_PER_NICHE = 3;
export const MAX_SEARCHES_PER_KEYWORD_PER_DAY =
  DEFAULT_YOUTUBE_SETTINGS.maxSearchesPerKeywordPerDay;
export const SEARCH_LIST_COST_UNITS = YOUTUBE_OPERATION_COSTS['search.list'];
export const YOUTUBE_DAILY_QUOTA_UNITS = DEFAULT_YOUTUBE_SETTINGS.dailyQuotaUnits;
// Share of the daily quota that seeded keyword searches may plan to use, leaving room for videos.list.
export const MAX_SEARCH_QUOTA_SHARE = 0.5;

export const TRENDING_SLUG = 'trending';
export const KEYWORD_PRIORITIES = ['high', 'normal'] as const;

export type QuotaLimits = {
  maxHighPriorityKeywordsPerNiche: number;
  maxSearchesPerKeywordPerDay: number;
  searchListCostUnits: number;
  youtubeDailyQuotaUnits: number;
  maxSearchQuotaShare: number;
};

export const DEFAULT_QUOTA_LIMITS: QuotaLimits = {
  maxHighPriorityKeywordsPerNiche: MAX_HIGH_PRIORITY_KEYWORDS_PER_NICHE,
  maxSearchesPerKeywordPerDay: MAX_SEARCHES_PER_KEYWORD_PER_DAY,
  searchListCostUnits: SEARCH_LIST_COST_UNITS,
  youtubeDailyQuotaUnits: YOUTUBE_DAILY_QUOTA_UNITS,
  maxSearchQuotaShare: MAX_SEARCH_QUOTA_SHARE,
};

// BR-603: slugs are lowercase English kebab-case and never change once created.
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const hotScore = z.int().min(0).max(100);
const thresholdsSchema = z.strictObject({ instant: hotScore, digest: hotScore });

const keywordSchema = z.strictObject({
  term: z.string().trim().min(1),
  priority: z.enum(KEYWORD_PRIORITIES),
});

const rssFeedSchema = z.strictObject({
  name: z.string().trim().min(1),
  url: z.url({ protocol: /^https$/ }),
});

type Thresholds = z.output<typeof thresholdsSchema>;
type ThresholdOverride = { instant?: number | undefined; digest?: number | undefined } | undefined;

function checkThresholdOrder(
  thresholds: Thresholds,
  path: (string | number)[],
  ctx: z.RefinementCtx,
): void {
  // BR-205: instant must sit strictly above digest or the hot levels overlap.
  if (thresholds.instant <= thresholds.digest) {
    ctx.addIssue({
      code: 'custom',
      path,
      message: `thresholds.instant (${thresholds.instant}) must be greater than thresholds.digest (${thresholds.digest})`,
    });
  }
}

function effectiveThresholds(defaults: Thresholds, override: ThresholdOverride): Thresholds {
  return {
    instant: override?.instant ?? defaults.instant,
    digest: override?.digest ?? defaults.digest,
  };
}

function countHighPriority(keywords: readonly { priority: string }[]): number {
  return keywords.filter((keyword) => keyword.priority === 'high').length;
}

/** One niche, usable on its own (the dashboard niche form validates with it, screens.md S5). */
export function createNicheSchema(limits: QuotaLimits = DEFAULT_QUOTA_LIMITS) {
  return z
    .strictObject({
      slug: z.string().regex(SLUG_PATTERN, 'slug must be lowercase kebab-case'),
      name: z.string().trim().min(1),
      enabled: z.boolean(),
      youtube: z.strictObject({ categoryIds: z.array(z.string().regex(/^\d+$/)) }),
      keywords: z.array(keywordSchema),
      excludeKeywords: z.array(z.string().trim().min(1)),
      rss: z.array(rssFeedSchema),
      // Per-niche override of the default hot thresholds (BR-205); either side may be omitted.
      thresholds: thresholdsSchema.partial().optional(),
    })
    .superRefine((niche, ctx) => {
      // BR-103: cap high-priority keywords so search.list stays within quota.
      const high = countHighPriority(niche.keywords);
      if (high > limits.maxHighPriorityKeywordsPerNiche) {
        ctx.addIssue({
          code: 'custom',
          path: ['keywords'],
          message: `at most ${limits.maxHighPriorityKeywordsPerNiche} high-priority keywords per niche, found ${high}`,
        });
      }
      const override = niche.thresholds;
      if (override?.instant !== undefined && override.digest !== undefined) {
        checkThresholdOrder(
          { instant: override.instant, digest: override.digest },
          ['thresholds'],
          ctx,
        );
      }
    });
}

/** Planned daily search.list units for enabled niches (BR-103). Disabled niches never search. */
export function estimateSearchQuotaUnits(
  niches: readonly { enabled: boolean; keywords: readonly { priority: string }[] }[],
  limits: QuotaLimits = DEFAULT_QUOTA_LIMITS,
): number {
  const highKeywords = niches
    .filter((niche) => niche.enabled)
    .reduce((sum, niche) => sum + countHighPriority(niche.keywords), 0);
  return highKeywords * limits.maxSearchesPerKeywordPerDay * limits.searchListCostUnits;
}

/** The whole seed file config/seed/niches.yaml. */
export function createNicheConfigSchema(limits: QuotaLimits = DEFAULT_QUOTA_LIMITS) {
  return z
    .strictObject({
      version: z.literal(1),
      defaults: z.strictObject({
        thresholds: thresholdsSchema,
        relevanceMin: z.number().min(0).max(1),
        excludeKeywords: z.array(z.string().trim().min(1)),
      }),
      niches: z.array(createNicheSchema(limits)),
    })
    .superRefine((config, ctx) => {
      checkThresholdOrder(config.defaults.thresholds, ['defaults', 'thresholds'], ctx);

      const seen = new Set<string>();
      config.niches.forEach((niche, index) => {
        // BR-603: slug is the stable identity of a niche, so it must be unique.
        if (seen.has(niche.slug)) {
          ctx.addIssue({
            code: 'custom',
            path: ['niches', index, 'slug'],
            message: `duplicate slug "${niche.slug}"`,
          });
        }
        seen.add(niche.slug);

        // A one-sided override can only be checked against the defaults; no override means the
        // defaults apply as is, and a full override was already checked by the niche schema.
        const override = niche.thresholds;
        if (
          override !== undefined &&
          (override.instant === undefined || override.digest === undefined)
        ) {
          checkThresholdOrder(
            effectiveThresholds(config.defaults.thresholds, override),
            ['niches', index, 'thresholds'],
            ctx,
          );
        }
      });

      const trendingCount = config.niches.filter((niche) => niche.slug === TRENDING_SLUG).length;
      if (trendingCount !== 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['niches'],
          message: `exactly one niche must have slug "${TRENDING_SLUG}", found ${trendingCount}`,
        });
      }

      // BR-103: the seeded keyword searches must fit in the planned share of the daily quota.
      const planned = estimateSearchQuotaUnits(config.niches, limits);
      const budget = limits.youtubeDailyQuotaUnits * limits.maxSearchQuotaShare;
      if (planned > budget) {
        ctx.addIssue({
          code: 'custom',
          path: ['niches'],
          message: `planned search.list quota ${planned} units/day exceeds budget ${budget}`,
        });
      }
    });
}

export const nicheSchema = createNicheSchema();
export const nicheConfigSchema = createNicheConfigSchema();

export type Niche = z.output<typeof nicheSchema>;
export type NicheConfig = z.output<typeof nicheConfigSchema>;
