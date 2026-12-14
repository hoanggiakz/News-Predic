import { describe, expect, it } from 'vitest';

import {
  DEFAULT_QUOTA_LIMITS,
  MAX_SEARCHES_PER_KEYWORD_PER_DAY,
  YOUTUBE_DAILY_QUOTA_UNITS,
} from './niche-config';
import {
  DEFAULT_YOUTUBE_SETTINGS,
  YoutubeSettingsError,
  resolveYoutubeSettings,
} from './youtube-settings';

describe('resolveYoutubeSettings', () => {
  it('BR-102, BR-103: returns the business-rule defaults when there is no override', () => {
    const settings = resolveYoutubeSettings(undefined);
    expect(settings).toEqual(DEFAULT_YOUTUBE_SETTINGS);
    expect(settings).toMatchObject({
      dailyQuotaUnits: 10_000,
      searchStopThreshold: 0.9,
      maxSearchesPerKeywordPerDay: 2,
      trendingPages: 2,
      categoryPages: 1,
      pageSize: 50,
      searchMaxResults: 25,
      searchLookbackHours: 72,
      regionCode: 'VN',
      relevanceLanguage: 'vi',
    });
    expect(resolveYoutubeSettings(null)).toEqual(DEFAULT_YOUTUBE_SETTINGS);
  });

  it('merges a partial override onto the defaults', () => {
    const settings = resolveYoutubeSettings({ trendingPages: 3, searchStopThreshold: 0.8 });
    expect(settings.trendingPages).toBe(3);
    expect(settings.searchStopThreshold).toBe(0.8);
    expect(settings.dailyQuotaUnits).toBe(DEFAULT_YOUTUBE_SETTINGS.dailyQuotaUnits);
  });

  it('does not let an explicit undefined erase a default', () => {
    expect(resolveYoutubeSettings({ trendingPages: undefined }).trendingPages).toBe(2);
  });

  it('returns a fresh object each time, so callers cannot change the defaults', () => {
    const settings = resolveYoutubeSettings(undefined);
    settings.trendingPages = 9;
    expect(resolveYoutubeSettings(undefined).trendingPages).toBe(2);
  });

  it('BR-102: rejects a stop threshold above 100% or at zero', () => {
    expect(() => resolveYoutubeSettings({ searchStopThreshold: 1.2 })).toThrow(
      YoutubeSettingsError,
    );
    expect(() => resolveYoutubeSettings({ searchStopThreshold: 0 })).toThrow(YoutubeSettingsError);
  });

  it('rejects page counts that are negative, zero or fractional', () => {
    for (const trendingPages of [-1, 0, 1.5]) {
      expect(() => resolveYoutubeSettings({ trendingPages })).toThrow(/trendingPages/u);
    }
  });

  it('rejects a page size above the API maximum of 50', () => {
    expect(() => resolveYoutubeSettings({ pageSize: 51 })).toThrow(/pageSize/u);
  });

  it('rejects unknown keys, malformed codes and a non-object value', () => {
    expect(() => resolveYoutubeSettings({ dailyQuota: 5_000 })).toThrow(YoutubeSettingsError);
    expect(() => resolveYoutubeSettings({ regionCode: 'vn' })).toThrow(/regionCode/u);
    expect(() => resolveYoutubeSettings({ relevanceLanguage: 'Vietnamese' })).toThrow(
      /relevanceLanguage/u,
    );
    expect(() => resolveYoutubeSettings('fast')).toThrow(YoutubeSettingsError);
  });
});

describe('quota constants shared with the niche config', () => {
  it('BR-103: the seed budget check uses the same numbers as the scans', () => {
    expect(MAX_SEARCHES_PER_KEYWORD_PER_DAY).toBe(
      DEFAULT_YOUTUBE_SETTINGS.maxSearchesPerKeywordPerDay,
    );
    expect(YOUTUBE_DAILY_QUOTA_UNITS).toBe(DEFAULT_YOUTUBE_SETTINGS.dailyQuotaUnits);
    expect(DEFAULT_QUOTA_LIMITS.maxSearchesPerKeywordPerDay).toBe(2);
    expect(DEFAULT_QUOTA_LIMITS.youtubeDailyQuotaUnits).toBe(10_000);
  });
});
