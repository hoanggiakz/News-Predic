import { z } from 'zod';

// Run-time knobs for the RSS step of scan-trending (spec 002 R5, plan §3.3). The seed never writes
// app_settings.rss; an admin adds it to override any of these (spec 007 edits it in the dashboard).
export const DEFAULT_RSS_SETTINGS = {
  // Spec 002 Q-GN: Google News's feed terms allow personal, non-commercial use only, so the owner
  // turns it on deliberately (BR-505).
  googleNewsEnabled: false,
  googleNewsLanguage: 'vi',
  googleNewsRegion: 'VN',
  requestTimeoutMs: 10_000,
  // BR-505: the least time between two requests to the same host.
  minRequestIntervalMs: 1_000,
  maxResponseBytes: 5_000_000,
  // The BR-201 freshness window: older items are not stored, as scoring would drop them anyway.
  maxItemAgeHours: 72,
} as const;

const positiveInt = z.int().positive();

export const rssSettingsSchema = z.strictObject({
  googleNewsEnabled: z.boolean(),
  // ISO 639-1 code, optionally with a region or script subtag (Google News `hl`).
  googleNewsLanguage: z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/u),
  // ISO 3166-1 alpha-2 (Google News `gl`).
  googleNewsRegion: z.string().regex(/^[A-Z]{2}$/u),
  requestTimeoutMs: positiveInt,
  minRequestIntervalMs: z.int().nonnegative(),
  maxResponseBytes: positiveInt,
  maxItemAgeHours: positiveInt,
});

export type RssSettings = z.output<typeof rssSettingsSchema>;

export class RssSettingsError extends Error {
  constructor(details: string) {
    super(`Invalid app_settings.rss: ${details}`);
    this.name = 'RssSettingsError';
  }
}

/**
 * Merges an optional override (the raw value of app_settings.rss) onto the defaults.
 * Missing fields keep their default; unknown or out-of-range fields are rejected.
 */
export function resolveRssSettings(override: unknown): RssSettings {
  if (override === undefined || override === null) return { ...DEFAULT_RSS_SETTINGS };

  const result = rssSettingsSchema.partial().safeParse(override);
  if (!result.success) throw new RssSettingsError(z.prettifyError(result.error));

  // exactOptionalPropertyTypes: drop keys an override sets to undefined so they cannot erase defaults.
  const provided = Object.fromEntries(
    Object.entries(result.data).filter(([, value]) => value !== undefined),
  );
  return rssSettingsSchema.parse({ ...DEFAULT_RSS_SETTINGS, ...provided });
}
