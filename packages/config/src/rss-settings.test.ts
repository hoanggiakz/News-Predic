import { describe, expect, it } from 'vitest';

import { DEFAULT_RSS_SETTINGS, RssSettingsError, resolveRssSettings } from './rss-settings';

describe('resolveRssSettings', () => {
  it('returns the spec defaults, with Google News off, when there is no override', () => {
    const settings = resolveRssSettings(undefined);
    expect(settings).toEqual(DEFAULT_RSS_SETTINGS);
    expect(settings).toEqual({
      googleNewsEnabled: false,
      googleNewsLanguage: 'vi',
      googleNewsRegion: 'VN',
      requestTimeoutMs: 10_000,
      minRequestIntervalMs: 1_000,
      maxResponseBytes: 5_000_000,
      maxItemAgeHours: 72,
    });
    expect(resolveRssSettings(null)).toEqual(DEFAULT_RSS_SETTINGS);
  });

  it('BR-201: keeps items for the 72-hour freshness window by default', () => {
    expect(resolveRssSettings(undefined).maxItemAgeHours).toBe(72);
  });

  it('BR-505: spaces requests to one host by a second by default', () => {
    expect(resolveRssSettings(undefined).minRequestIntervalMs).toBe(1_000);
  });

  it('merges a partial override onto the defaults', () => {
    const settings = resolveRssSettings({ googleNewsEnabled: true, minRequestIntervalMs: 0 });
    expect(settings.googleNewsEnabled).toBe(true);
    expect(settings.minRequestIntervalMs).toBe(0);
    expect(settings.requestTimeoutMs).toBe(DEFAULT_RSS_SETTINGS.requestTimeoutMs);
  });

  it('does not let an explicit undefined erase a default', () => {
    expect(resolveRssSettings({ maxItemAgeHours: undefined }).maxItemAgeHours).toBe(72);
  });

  it('accepts a language with a region subtag', () => {
    expect(resolveRssSettings({ googleNewsLanguage: 'en-US' }).googleNewsLanguage).toBe('en-US');
  });

  it('rejects unknown fields and out-of-range or malformed values', () => {
    for (const override of [
      { unknownKey: 1 },
      { googleNewsEnabled: 'yes' },
      { googleNewsLanguage: 'Vietnamese' },
      { googleNewsRegion: 'vn' },
      { requestTimeoutMs: 0 },
      { minRequestIntervalMs: -1 },
      { maxResponseBytes: 1.5 },
      { maxItemAgeHours: -72 },
      'not an object',
    ]) {
      expect(() => resolveRssSettings(override), JSON.stringify(override)).toThrow(
        RssSettingsError,
      );
    }
  });
});
