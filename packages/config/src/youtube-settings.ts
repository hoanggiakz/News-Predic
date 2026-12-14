import { z } from 'zod';

// Run-time knobs for the YouTube scans (spec 001 R3, R4; plan section 3.4). Defaults follow
// business-rules.md and the spec; app_settings.youtube may override any of them (spec 007 edits it).
export const DEFAULT_YOUTUBE_SETTINGS = {
  // BR-102: the free daily quota of the YouTube Data API.
  dailyQuotaUnits: 10_000,
  // BR-102: search.list stops at 90% of the daily quota.
  searchStopThreshold: 0.9,
  // BR-103: each high-priority keyword is searched at most twice a day.
  maxSearchesPerKeywordPerDay: 2,
  trendingPages: 2,
  categoryPages: 1,
  // The most videos.list returns in one page.
  pageSize: 50,
  searchMaxResults: 25,
  // Matches the BR-201 freshness window, so searches do not pull items scoring would drop.
  searchLookbackHours: 72,
  regionCode: 'VN',
  relevanceLanguage: 'vi',
} as const;

// The API caps maxResults at 50 for both videos.list and search.list.
const API_MAX_RESULTS = 50;

const positiveInt = z.int().positive();

export const youtubeSettingsSchema = z.strictObject({
  dailyQuotaUnits: positiveInt,
  searchStopThreshold: z.number().gt(0).max(1),
  maxSearchesPerKeywordPerDay: z.int().nonnegative(),
  trendingPages: positiveInt,
  categoryPages: positiveInt,
  pageSize: positiveInt.max(API_MAX_RESULTS),
  searchMaxResults: positiveInt.max(API_MAX_RESULTS),
  searchLookbackHours: positiveInt,
  // ISO 3166-1 alpha-2, as the API expects.
  regionCode: z.string().regex(/^[A-Z]{2}$/u),
  // ISO 639-1 code, optionally with a region or script subtag.
  relevanceLanguage: z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/u),
});

export type YoutubeSettings = z.output<typeof youtubeSettingsSchema>;

export class YoutubeSettingsError extends Error {
  constructor(details: string) {
    super(`Invalid app_settings.youtube: ${details}`);
    this.name = 'YoutubeSettingsError';
  }
}

/**
 * Merges an optional override (the raw value of app_settings.youtube) onto the defaults.
 * Missing fields keep their default; unknown or out-of-range fields are rejected.
 */
export function resolveYoutubeSettings(override: unknown): YoutubeSettings {
  if (override === undefined || override === null) return { ...DEFAULT_YOUTUBE_SETTINGS };

  const result = youtubeSettingsSchema.partial().safeParse(override);
  if (!result.success) throw new YoutubeSettingsError(z.prettifyError(result.error));

  // exactOptionalPropertyTypes: drop keys an override sets to undefined so they cannot erase defaults.
  const provided = Object.fromEntries(
    Object.entries(result.data).filter(([, value]) => value !== undefined),
  );
  return youtubeSettingsSchema.parse({ ...DEFAULT_YOUTUBE_SETTINGS, ...provided });
}
