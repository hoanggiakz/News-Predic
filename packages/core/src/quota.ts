// Unit costs set by the YouTube Data API, not by us, so they are constants rather than config.
export const YOUTUBE_OPERATION_COSTS = {
  'videos.list': 1,
  'search.list': 100,
} as const;

export type YoutubeOperation = keyof typeof YOUTUBE_OPERATION_COSTS;

// BR-102: YouTube resets the daily quota at midnight Pacific time.
export const YOUTUBE_QUOTA_TIME_ZONE = 'America/Los_Angeles';

const quotaDateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: YOUTUBE_QUOTA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** BR-102: the quota day (YYYY-MM-DD) that `now` falls in, by YouTube's Pacific-time reset. */
export function getQuotaDate(now: Date): string {
  const parts = Object.fromEntries(
    quotaDateFormat.formatToParts(now).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// Quota is counted in whole units, but limit × threshold is a float product that can land just below
// the intended integer (100 × 0.29 = 28.999…). The tiny epsilon keeps such a product on its integer.
const FLOAT_EPSILON = 1e-9;

function unitCeiling(value: number): number {
  return Math.floor(value + FLOAT_EPSILON);
}

export type CanSpendInput = {
  usedToday: number;
  cost: number;
  dailyLimit: number;
  operation: YoutubeOperation;
  stopThreshold: number;
};

/**
 * BR-102: search.list stops once the day's usage would pass `dailyLimit × stopThreshold`, keeping the
 * rest of the quota for cheap calls; videos.list may run until the full daily limit.
 */
export function canSpend({
  usedToday,
  cost,
  dailyLimit,
  operation,
  stopThreshold,
}: CanSpendInput): boolean {
  const ceiling =
    operation === 'search.list' ? unitCeiling(dailyLimit * stopThreshold) : dailyLimit;
  return usedToday + cost <= ceiling;
}

export type CanSearchKeywordInput = {
  searchesToday: number;
  maxPerDay: number;
};

/** BR-103: each high-priority keyword may be searched at most `maxPerDay` times per quota day. */
export function canSearchKeyword({ searchesToday, maxPerDay }: CanSearchKeywordInput): boolean {
  return searchesToday < maxPerDay;
}
