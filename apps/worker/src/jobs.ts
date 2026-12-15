import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';

// ADR-002: one CLI command per scheduled job.
export const JOB_NAMES = ['scan-trending', 'scan-niche', 'send-digest', 'cleanup'] as const;
export type JobName = (typeof JOB_NAMES)[number];

// Spec 000 jobs do nothing yet; later specs add their real outcomes.
export type JobStatus = 'noop';

// Spec 001 R9: only the scan jobs call YouTube, so only they have a dry run.
export const DRY_RUN_JOBS = ['scan-trending', 'scan-niche'] as const satisfies readonly JobName[];

const CLI_OPTIONS = {
  'dry-run': { type: 'boolean', default: false },
} as const satisfies ParseArgsOptionsConfig;

function parseRaw(argv: readonly string[]) {
  return parseArgs({ args: [...argv], options: CLI_OPTIONS, allowPositionals: true, strict: true });
}

export type CliArgs = {
  job: JobName;
  /** Spec 001 R9: call YouTube for real but write nothing to the database. */
  dryRun: boolean;
};

export class CliUsageError extends Error {
  constructor(message: string) {
    super(`${message}. Valid jobs: ${JOB_NAMES.join(', ')}`);
    this.name = 'CliUsageError';
  }
}

function isJobName(value: string): value is JobName {
  return (JOB_NAMES as readonly string[]).includes(value);
}

export function parseCliArgs(argv: readonly string[]): CliArgs {
  let parsed: ReturnType<typeof parseRaw>;
  try {
    parsed = parseRaw(argv);
  } catch (error) {
    // parseArgs throws on unknown flags; surface it as a usage error with the job list.
    throw new CliUsageError(error instanceof Error ? error.message : String(error));
  }

  const [job, ...extra] = parsed.positionals;
  if (job === undefined) throw new CliUsageError('Missing job name');
  if (!isJobName(job)) throw new CliUsageError(`Unknown job "${job}"`);
  if (extra.length > 0) throw new CliUsageError(`Unexpected arguments: ${extra.join(' ')}`);

  const dryRun = parsed.values['dry-run'];
  if (dryRun && !(DRY_RUN_JOBS as readonly string[]).includes(job)) {
    throw new CliUsageError(`--dry-run is only valid for ${DRY_RUN_JOBS.join(', ')}, not "${job}"`);
  }
  return { job, dryRun };
}

export type JobLog = {
  job: JobName;
  status: JobStatus;
  startedAt: string;
  durationMs: number;
};

/** One structured log line per job run; times come in as parameters so this stays testable. */
export function buildJobLog(
  job: JobName,
  status: JobStatus,
  startedAt: Date,
  finishedAt: Date,
): JobLog {
  return {
    job,
    status,
    // BR-504: timestamps are logged in UTC ISO 8601.
    startedAt: startedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
  };
}
