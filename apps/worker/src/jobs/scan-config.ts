import {
  HotThresholdsError,
  RssSettingsError,
  ScoringSettingsError,
  YoutubeSettingsError,
  effectiveThresholds,
  resolveHotThresholds,
  resolveRssSettings,
  resolveScoringSettings,
  resolveYoutubeSettings,
  type RssSettings,
  type ScoringSettings,
  type YoutubeSettings,
} from '@htr/config';
import type { HotThresholds } from '@htr/core';
import type { ActiveNiche, NicheConfigRepository } from '@htr/db';
import { z } from 'zod';

// app_settings keys a scan reads. excludeKeywords and thresholds are written by `pnpm db:seed`;
// youtube, rss and scoring are optional and only ever written by an admin (spec 007), so their
// absence means the defaults (spec 001 plan §3.4, spec 002 plan §3.3, spec 003 plan P1).
const EXCLUDE_KEYWORDS_KEY = 'excludeKeywords';
const YOUTUBE_SETTINGS_KEY = 'youtube';
const RSS_SETTINGS_KEY = 'rss';
const SCORING_SETTINGS_KEY = 'scoring';
const THRESHOLDS_KEY = 'thresholds';

const SETTINGS_ERRORS = [
  YoutubeSettingsError,
  RssSettingsError,
  ScoringSettingsError,
  HotThresholdsError,
] as const;

const isSettingsError = (error: unknown): error is Error =>
  SETTINGS_ERRORS.some((type) => error instanceof type);

const globalExcludeSchema = z.array(z.string()).optional();

export type ScanConfig = {
  /** Enabled niches only (BR-603). */
  niches: ActiveNiche[];
  settings: YoutubeSettings;
  /** Spec 002 R5: request limits, the age cut-off and the Google News switch. */
  rss: RssSettings;
  /** Exclude terms that apply to every niche (spec 001 R3). */
  globalExclude: string[];
  /** Spec 003 R2: weights and limits of the hot score formula (BR-204). */
  scoring: ScoringSettings;
  /** BR-205: the default thresholds; a niche may override either side. */
  thresholds: HotThresholds;
};

export class ScanConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ScanConfigError';
  }
}

/**
 * A bad settings value stops the scan before it opens, like a bad exclude list, and is reported as
 * the same error whichever key it is in (spec 001 plan §3.4, spec 002 R5, spec 003 plan §3.4).
 */
function readSettings<T>(resolve: () => T): T {
  try {
    return resolve();
  } catch (error) {
    if (!isSettingsError(error)) throw error;
    throw new ScanConfigError(error.message, { cause: error });
  }
}

/** BR-205: each side the niche leaves unset falls back to the default thresholds (plan P1). */
export function nicheHotThresholds(niche: ActiveNiche, defaults: HotThresholds): HotThresholds {
  return effectiveThresholds(defaults, niche.thresholds);
}

/**
 * BR-205: the merged pair must keep instant above digest. The seed checks the YAML, so this only
 * trips on a niche edited by hand in the database (plan P1).
 */
function checkNicheThresholds(niches: readonly ActiveNiche[], defaults: HotThresholds): void {
  for (const niche of niches) {
    const { instant, digest } = nicheHotThresholds(niche, defaults);
    if (instant <= digest) {
      throw new ScanConfigError(
        `Invalid thresholds of niche ${niche.slug}: instant (${instant}) must be greater than digest (${digest})`,
      );
    }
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
  const thresholds = readSettings(() => resolveHotThresholds(appSettings[THRESHOLDS_KEY]));
  checkNicheThresholds(niches, thresholds);
  return {
    niches,
    settings: readSettings(() => resolveYoutubeSettings(appSettings[YOUTUBE_SETTINGS_KEY])),
    rss: readSettings(() => resolveRssSettings(appSettings[RSS_SETTINGS_KEY])),
    globalExclude: exclude.data ?? [],
    scoring: readSettings(() => resolveScoringSettings(appSettings[SCORING_SETTINGS_KEY])),
    thresholds,
  };
}
