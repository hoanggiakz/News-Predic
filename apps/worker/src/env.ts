import { loadEnv, type Env, type EnvVarName } from '@htr/config';

import type { JobName } from './jobs';

type WorkerVar = EnvVarName<'worker'>;

const SCAN_VARS: readonly WorkerVar[] = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'YOUTUBE_API_KEY'];
// A dry run writes nothing, so it needs no database credentials (spec 001 R9).
const DRY_RUN_VARS: readonly WorkerVar[] = ['YOUTUBE_API_KEY'];

/** Spec 001 R10, plan Q7: each job requires only what it uses; the schema itself stays optional. */
export function requiredEnvFor(job: JobName, dryRun: boolean): readonly WorkerVar[] {
  if (job === 'scan-trending' || job === 'scan-niche') return dryRun ? DRY_RUN_VARS : SCAN_VARS;
  // send-digest and cleanup have nothing to do yet (specs 006 and later).
  return [];
}

export type ScanEnv = {
  youtubeApiKey: string;
  /** Null in a dry run, which never connects to the database. */
  supabase: { url: string; secretKey: string } | null;
};

export type JobEnv = { env: Env<'worker'>; scan: ScanEnv | null };

/**
 * Validates the worker's variables and requires the ones this job needs. Throws EnvValidationError,
 * which names missing or invalid variables and never their values (BR-503).
 */
export function loadJobEnv(
  job: JobName,
  dryRun: boolean,
  source: Readonly<Record<string, string | undefined>> = process.env,
): JobEnv {
  const env = loadEnv('worker', source, { require: requiredEnvFor(job, dryRun) });
  if (job !== 'scan-trending' && job !== 'scan-niche') return { env, scan: null };

  const { YOUTUBE_API_KEY, SUPABASE_URL, SUPABASE_SECRET_KEY } = env;
  // loadEnv has already thrown if a required variable is missing; this only narrows the types.
  if (YOUTUBE_API_KEY === undefined) throw new Error('unreachable: YOUTUBE_API_KEY is required');
  if (dryRun) return { env, scan: { youtubeApiKey: YOUTUBE_API_KEY, supabase: null } };
  if (SUPABASE_URL === undefined || SUPABASE_SECRET_KEY === undefined) {
    throw new Error('unreachable: Supabase variables are required');
  }
  return {
    env,
    scan: {
      youtubeApiKey: YOUTUBE_API_KEY,
      supabase: { url: SUPABASE_URL, secretKey: SUPABASE_SECRET_KEY },
    },
  };
}
