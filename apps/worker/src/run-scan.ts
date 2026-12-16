import type { NicheConfig } from '@htr/config';
import {
  createDbClient,
  createSupabaseRepositories,
  type Repositories,
  type ScanJob,
} from '@htr/db';
import { createRssClient, createYoutubeClient } from '@htr/sources';

import type { ScanEnv } from './env';
import { activeNichesFromConfig, createDryRunRepositories, summarizeDryRun } from './jobs/dry-run';
import type { ScanJobResult } from './jobs/scan-run';
import { runScanNiche } from './jobs/scan-niche';
import { runScanTrending } from './jobs/scan-trending';
import { createJobLogger, type JobLogger } from './logger';

export type RunScanOptions = {
  job: ScanJob;
  dryRun: boolean;
  scan: ScanEnv;
  /** The seed file, read by a dry run instead of the database (spec 001 R9). */
  nicheConfig: NicheConfig;
  write: (line: string) => void;
  now: () => Date;
};

function repositoriesFor({ dryRun, scan, nicheConfig }: RunScanOptions): Repositories {
  if (dryRun) return createDryRunRepositories(nicheConfig);
  // loadJobEnv requires both Supabase variables outside a dry run (spec 001 R10).
  if (scan.supabase === null) throw new Error('Supabase settings are required outside a dry run');
  return createSupabaseRepositories(createDbClient(scan.supabase));
}

function runJob(
  job: ScanJob,
  youtube: ReturnType<typeof createYoutubeClient>,
  repos: Repositories,
  logger: JobLogger,
  now: () => Date,
): Promise<ScanJobResult> {
  const deps = { youtube, repos, logger, now };
  // Spec 002 R6: only scan-trending reads RSS feeds.
  return job === 'scan-trending'
    ? runScanTrending({ ...deps, rss: createRssClient() })
    : runScanNiche(deps);
}

/**
 * Wires a scan job to the real YouTube and RSS clients and to Supabase, or to the seed file in a
 * dry run.
 * The API key and the secret key go to their clients only and are never logged (BR-503).
 */
export async function runScan(options: RunScanOptions): Promise<ScanJobResult> {
  const { job, dryRun, scan, nicheConfig, write, now } = options;
  const logger = createJobLogger({ job, dryRun, write, now });
  if (dryRun) {
    // Spec 001 R9: nothing is written, but every YouTube call still spends the real quota.
    logger.warn('dry_run_spends_real_quota', {
      message: 'Dry run writes nothing to the database but spends real YouTube API quota',
    });
  }

  const youtube = createYoutubeClient({ apiKey: scan.youtubeApiKey });
  const result = await runJob(job, youtube, repositoriesFor(options), logger, now);

  if (dryRun) {
    const summary = summarizeDryRun(result, activeNichesFromConfig(nicheConfig));
    write(`${JSON.stringify({ job, step: 'dry_run_summary', ...summary })}\n`);
  }
  return result;
}
