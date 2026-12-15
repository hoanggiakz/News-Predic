import { resolveYoutubeSettings, type YoutubeSettings } from '@htr/config';
import type { ActiveNiche, NicheConfigRepository } from '@htr/db';
import { z } from 'zod';

// app_settings keys a scan reads. excludeKeywords is written by `pnpm db:seed`; youtube is optional
// and only ever written by the dashboard (spec 007), so its absence means the defaults (plan §3.4).
const EXCLUDE_KEYWORDS_KEY = 'excludeKeywords';
const YOUTUBE_SETTINGS_KEY = 'youtube';

const globalExcludeSchema = z.array(z.string()).optional();

export type ScanConfig = {
  /** Enabled niches only (BR-603). */
  niches: ActiveNiche[];
  settings: YoutubeSettings;
  /** Exclude terms that apply to every niche (spec 001 R3). */
  globalExclude: string[];
};

export class ScanConfigError extends Error {
  constructor(details: string) {
    super(`Invalid app_settings.${EXCLUDE_KEYWORDS_KEY}: ${details}`);
    this.name = 'ScanConfigError';
  }
}

/** Reads what one scan needs from the niche config, validating app_settings before use. */
export async function loadScanConfig(repo: NicheConfigRepository): Promise<ScanConfig> {
  const [niches, appSettings] = await Promise.all([
    repo.loadActiveNiches(),
    repo.loadAppSettings(),
  ]);
  const exclude = globalExcludeSchema.safeParse(appSettings[EXCLUDE_KEYWORDS_KEY]);
  if (!exclude.success) throw new ScanConfigError(z.prettifyError(exclude.error));
  return {
    niches,
    settings: resolveYoutubeSettings(appSettings[YOUTUBE_SETTINGS_KEY]),
    globalExclude: exclude.data ?? [],
  };
}
