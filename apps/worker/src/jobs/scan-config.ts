import {
  RssSettingsError,
  YoutubeSettingsError,
  resolveRssSettings,
  resolveYoutubeSettings,
  type RssSettings,
  type YoutubeSettings,
} from '@htr/config';
import type { ActiveNiche, NicheConfigRepository } from '@htr/db';
import { z } from 'zod';

// app_settings keys a scan reads. excludeKeywords is written by `pnpm db:seed`; youtube and rss are
// optional and only ever written by an admin (spec 007), so their absence means the defaults
// (spec 001 plan §3.4, spec 002 plan §3.3).
const EXCLUDE_KEYWORDS_KEY = 'excludeKeywords';
const YOUTUBE_SETTINGS_KEY = 'youtube';
const RSS_SETTINGS_KEY = 'rss';

const globalExcludeSchema = z.array(z.string()).optional();

export type ScanConfig = {
  /** Enabled niches only (BR-603). */
  niches: ActiveNiche[];
  settings: YoutubeSettings;
  /** Spec 002 R5: request limits, the age cut-off and the Google News switch. */
  rss: RssSettings;
  /** Exclude terms that apply to every niche (spec 001 R3). */
  globalExclude: string[];
};

export class ScanConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ScanConfigError';
  }
}

/**
 * A bad youtube or rss value stops the scan before it opens, like a bad exclude list, and is
 * reported as the same error whichever key it is in (spec 001 plan §3.4, spec 002 R5).
 */
function readSettings<T>(resolve: () => T): T {
  try {
    return resolve();
  } catch (error) {
    if (!(error instanceof YoutubeSettingsError || error instanceof RssSettingsError)) throw error;
    throw new ScanConfigError(error.message, { cause: error });
  }
}

/**
 * Reads what one scan needs from the niche config, validating app_settings before use. A bad value
 * throws a ScanConfigError before the scan is opened.
 */
export async function loadScanConfig(repo: NicheConfigRepository): Promise<ScanConfig> {
  const [niches, appSettings] = await Promise.all([
    repo.loadActiveNiches(),
    repo.loadAppSettings(),
  ]);
  const exclude = globalExcludeSchema.safeParse(appSettings[EXCLUDE_KEYWORDS_KEY]);
  if (!exclude.success) {
    const details = z.prettifyError(exclude.error);
    throw new ScanConfigError(`Invalid app_settings.${EXCLUDE_KEYWORDS_KEY}: ${details}`);
  }
  return {
    niches,
    settings: readSettings(() => resolveYoutubeSettings(appSettings[YOUTUBE_SETTINGS_KEY])),
    rss: readSettings(() => resolveRssSettings(appSettings[RSS_SETTINGS_KEY])),
    globalExclude: exclude.data ?? [],
  };
}
