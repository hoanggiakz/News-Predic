import type { JobName } from './jobs';

// Spec 001 R11: one JSON line per step and one summary line per job, so a log collector can read
// each line on its own and the admin can follow a scan without a debugger.

export const LOG_STEPS = [
  'fetch_trending',
  'fetch_category',
  'search',
  // Spec 002 R9: one line per category feed, and one per Google News keyword.
  'fetch_rss',
  'fetch_google_news',
  'match',
  'persist',
  // Spec 003 R4: hot scores of the items, after persist.
  'score',
] as const;
export type LogStep = (typeof LOG_STEPS)[number];

export type StepStatus = 'succeeded' | 'failed' | 'skipped';

export type Counts = Readonly<Record<string, number>>;

/** Only these fields of an error are logged; YouTube errors are already free of the key (BR-503). */
export type LoggedError = { name: string; reason?: string; message: string };

export type StepLog = {
  job: JobName;
  scanId: string | null;
  step: LogStep;
  status: StepStatus;
  durationMs: number;
  counts: Counts;
  unitsUsed: number;
  /** Why a step was skipped, e.g. quota or keyword_limit (spec 001 R6). */
  reason?: string;
  /** What the step worked on, e.g. a categoryId or keyword. */
  detail?: Readonly<Record<string, string>>;
  error?: LoggedError;
};

export type SummaryLog = {
  job: JobName;
  scanId: string | null;
  step: 'summary';
  status: string;
  dryRun: boolean;
  durationMs: number;
  counts: Counts;
  unitsUsed: number;
};

export type StepInput = {
  step: LogStep;
  status: StepStatus;
  startedAt: Date;
  counts?: Counts;
  unitsUsed?: number;
  reason?: string;
  detail?: Readonly<Record<string, string>>;
  error?: unknown;
};

/** Keeps name, a string `reason` when the error has one, and the message; nothing else. */
export function describeError(error: unknown): LoggedError {
  if (!(error instanceof Error)) return { name: 'Error', message: String(error) };
  const reason: unknown = 'reason' in error ? error.reason : undefined;
  return typeof reason === 'string'
    ? { name: error.name, reason, message: error.message }
    : { name: error.name, message: error.message };
}

export type JobLoggerOptions = {
  job: JobName;
  dryRun: boolean;
  write: (line: string) => void;
  /** Injected so tests control durations. */
  now: () => Date;
};

export function createJobLogger({ job, dryRun, write, now }: JobLoggerOptions) {
  let scanId: string | null = null;
  const emit = (entry: object): void => write(`${JSON.stringify(entry)}\n`);
  const since = (startedAt: Date): number => now().getTime() - startedAt.getTime();

  return {
    setScanId(id: string): void {
      scanId = id;
    },

    step(input: StepInput): StepLog {
      const entry: StepLog = {
        job,
        scanId,
        step: input.step,
        status: input.status,
        durationMs: since(input.startedAt),
        counts: input.counts ?? {},
        unitsUsed: input.unitsUsed ?? 0,
        ...(input.reason === undefined ? {} : { reason: input.reason }),
        ...(input.detail === undefined ? {} : { detail: input.detail }),
        ...(input.error === undefined ? {} : { error: describeError(input.error) }),
      };
      emit(entry);
      return entry;
    },

    summary(input: {
      status: string;
      startedAt: Date;
      counts: Counts;
      unitsUsed: number;
    }): SummaryLog {
      const entry: SummaryLog = {
        job,
        scanId,
        step: 'summary',
        status: input.status,
        dryRun,
        durationMs: since(input.startedAt),
        counts: input.counts,
        unitsUsed: input.unitsUsed,
      };
      emit(entry);
      return entry;
    },

    /** Spec 001 R8, BR-105: sending the alert to Telegram is spec 006; this spec only logs it. */
    alertSourceFailing(sourceKey: string, consecutiveFailures: number): void {
      emit({ job, scanId, alert: 'source_failing', sourceKey, consecutiveFailures });
    },

    /** One-off warnings such as an unsupported category (logged once per quota day, plan Q5). */
    warn(warning: string, detail: Readonly<Record<string, string>>): void {
      emit({ job, scanId, warning, ...detail });
    },
  };
}

export type JobLogger = ReturnType<typeof createJobLogger>;
