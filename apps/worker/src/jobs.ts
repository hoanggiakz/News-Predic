import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';

// ADR-002: one CLI command per scheduled job.
export const JOB_NAMES = ['scan-trending', 'scan-niche', 'send-digest', 'cleanup'] as const;
export type JobName = (typeof JOB_NAMES)[number];

// Spec 000 jobs do nothing yet; later specs add their real outcomes.
export type JobStatus = 'noop';

// Empty in spec 000; spec 001 adds --dry-run here.
const CLI_OPTIONS = {} as const satisfies ParseArgsOptionsConfig;

function parseRaw(argv: readonly string[]) {
  return parseArgs({ args: [...argv], options: CLI_OPTIONS, allowPositionals: true, strict: true });
}

export type CliArgs = {
  job: JobName;
  flags: ReturnType<typeof parseRaw>['values'];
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
  return { job, flags: parsed.values };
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
