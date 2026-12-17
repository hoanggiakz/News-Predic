import {
  getQuotaDate,
  resolveScanStatus,
  type FinalScanStatus,
  type ItemScore,
  type YoutubeOperation,
} from '@htr/core';
import type {
  ActiveNiche,
  ItemToPersist,
  NicheCandidate,
  PersistBatchResult,
  Repositories,
  ScanJob,
} from '@htr/db';
import {
  QuotaExceededError,
  RssError,
  UnsupportedCategoryError,
  YoutubeError,
  type InvalidItem,
} from '@htr/sources';

import { describeError, type Counts, type JobLogger } from '../logger';

import type { ScanCollector } from './collector';

/** What a scan job is given, so tests can pass fakes (plan §3.8). */
export type ScanDeps<Youtube> = {
  youtube: Youtube;
  repos: Repositories;
  logger: JobLogger;
  now: () => Date;
};

export type ScanJobResult = {
  scanId: string;
  status: FinalScanStatus;
  counts: Counts;
  unitsUsed: number;
  /** What the scan collected, for the dry-run summary (spec 001 R9). */
  itemsBySource: Record<string, number>;
  items: ItemToPersist[];
  candidates: NicheCandidate[];
  /** Spec 003 R4: the scores the score step computed, for the dry-run summary. */
  scores: ItemScore[];
};

/** How one YouTube call ended; `quota` and `unsupported` are not source failures (R6, R8). */
export type CallOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; kind: 'quota' | 'unsupported' | 'failure'; error: YoutubeError };

/** How one feed request ended (spec 002 R6 step 7): a feed that cannot be read is a failed call. */
export type RssCallOutcome<T> = { ok: true; value: T } | { ok: false; error: RssError };

const NO_PERSIST: PersistBatchResult = { items: 0, newItems: 0, snapshots: 0, newCandidates: 0 };

/** Bookkeeping shared by both scan jobs: quota rows, failed calls and the scans row. */
export class ScanRun {
  failedCalls = 0;
  unitsUsed = 0;
  /** YouTube said the daily quota is spent: no further call is made in this job (spec 001 R6). */
  quotaExhausted = false;
  private readonly errors: string[] = [];

  constructor(
    readonly job: ScanJob,
    readonly scanId: string,
    readonly startedAt: Date,
    private readonly deps: ScanDeps<unknown>,
  ) {}

  /** Spec 001 R7: one quota_usage row per call that cost units, written before its result is used. */
  private async recordUnits(
    operation: YoutubeOperation,
    units: number,
    keyword: string | null,
  ): Promise<void> {
    if (units <= 0) return;
    this.unitsUsed += units;
    await this.deps.repos.quota.recordUsage({
      sourceType: 'youtube',
      quotaDate: getQuotaDate(this.deps.now()),
      operation,
      units,
      keyword,
      scanId: this.scanId,
    });
  }

  /**
   * Runs one YouTube call, records its units whether it succeeds or not, and classifies a YouTube
   * failure. Any other error is a bug and propagates (BR-105 covers source failures only).
   */
  async call<T extends { unitsUsed: number }>(
    operation: YoutubeOperation,
    keyword: string | null,
    run: () => Promise<T>,
  ): Promise<CallOutcome<T>> {
    let value: T;
    try {
      value = await run();
    } catch (error) {
      if (!(error instanceof YoutubeError)) throw error;
      await this.recordUnits(error.operation, error.unitsUsed, keyword);
      if (error instanceof QuotaExceededError) {
        this.quotaExhausted = true;
        return { ok: false, kind: 'quota', error };
      }
      if (error instanceof UnsupportedCategoryError)
        return { ok: false, kind: 'unsupported', error };
      this.failedCalls += 1;
      this.errors.push(`${error.name}: ${error.message}`);
      return { ok: false, kind: 'failure', error };
    }
    await this.recordUnits(operation, value.unitsUsed, keyword);
    return { ok: true, value };
  }

  /**
   * Runs one feed request. RSS has no quota, so nothing goes to quota_usage. A feed that cannot be
   * read counts as a failed call of the scan (BR-105: the others carry on); any other error is a
   * bug and propagates.
   */
  async callRss<T>(run: () => Promise<T>): Promise<RssCallOutcome<T>> {
    try {
      return { ok: true, value: await run() };
    } catch (error) {
      if (!(error instanceof RssError)) throw error;
      this.failedCalls += 1;
      this.errors.push(`${error.name}: ${error.message}`);
      return { ok: false, error };
    }
  }

  /** BR-106: invalid videos are dropped with their reason logged; the rest carry on. */
  logInvalid(sourceKey: string, invalid: readonly InvalidItem[]): void {
    for (const entry of invalid) this.deps.logger.warn('invalid_item', { sourceKey, ...entry });
  }

  /** Spec 001 R5 step 4 and R6 step 3: keyword candidates for every collected video. */
  matchKeywords(collector: ScanCollector, niches: readonly ActiveNiche[]): number {
    const startedAt = this.deps.now();
    const added = collector.matchKeywords(niches);
    const counts = { items: collector.itemCount, candidates: added };
    this.deps.logger.step({ step: 'match', status: 'succeeded', startedAt, counts });
    return added;
  }

  /** Spec 001 R7: one batch for the whole scan; nothing to write when nothing came in. */
  async persist(collector: ScanCollector): Promise<PersistBatchResult> {
    const startedAt = this.deps.now();
    const { items, candidates } = collector.batch();
    if (items.length === 0) {
      this.deps.logger.step({ step: 'persist', status: 'skipped', startedAt, reason: 'no_items' });
      return NO_PERSIST;
    }
    const result = await this.deps.repos.items.persistBatch(
      this.scanId,
      items,
      candidates,
      startedAt,
    );
    this.deps.logger.step({ step: 'persist', status: 'succeeded', startedAt, counts: result });
    return result;
  }

  /** Spec 001 R5 step 6: closes the scan with the status its calls earned and logs the summary. */
  async finish(
    collector: ScanCollector,
    counts: Counts,
    scores: ItemScore[],
  ): Promise<ScanJobResult> {
    const status = resolveScanStatus({
      failedCalls: this.failedCalls,
      itemCount: collector.itemCount,
      quotaExhausted: this.quotaExhausted,
    });
    const summaryCounts = { ...counts, failedCalls: this.failedCalls };
    await this.close(status, summaryCounts, this.errors.length > 0 ? this.errors.join('; ') : null);
    return {
      scanId: this.scanId,
      status,
      counts: summaryCounts,
      unitsUsed: this.unitsUsed,
      itemsBySource: collector.itemsBySource(),
      ...collector.batch(),
      scores,
    };
  }

  /** An unexpected error ends the scan as failed rather than leaving it running. */
  async abort(error: unknown): Promise<void> {
    const { name, message } = describeError(error);
    await this.close('failed', { failedCalls: this.failedCalls }, `${name}: ${message}`);
  }

  private async close(
    status: FinalScanStatus,
    counts: Counts,
    errorSummary: string | null,
  ): Promise<void> {
    await this.deps.repos.scans.finishScan(this.scanId, {
      status,
      finishedAt: this.deps.now(),
      stats: { ...counts, unitsUsed: this.unitsUsed },
      errorSummary,
    });
    this.deps.logger.summary({
      status,
      startedAt: this.startedAt,
      counts,
      unitsUsed: this.unitsUsed,
    });
  }
}

/** Opens the scans row, runs `body`, and closes the scan as failed if `body` throws. */
export async function withScan(
  job: ScanJob,
  deps: ScanDeps<unknown>,
  body: (run: ScanRun) => Promise<ScanJobResult>,
): Promise<ScanJobResult> {
  const startedAt = deps.now();
  const scanId = await deps.repos.scans.createScan({ job, startedAt });
  deps.logger.setScanId(scanId);
  const run = new ScanRun(job, scanId, startedAt, deps);
  try {
    return await body(run);
  } catch (error) {
    await run.abort(error);
    throw error;
  }
}
