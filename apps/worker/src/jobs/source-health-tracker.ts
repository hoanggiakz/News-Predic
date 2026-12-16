import {
  nextSourceHealth,
  shouldAlertSourceFailing,
  shouldWarnUnsupportedCategory,
  type SourceCallOutcome,
  type SourceHealth,
} from '@htr/core';
import type { SourceHealthRepository } from '@htr/db';

import type { JobLogger } from '../logger';

// Spec 001 R8 and spec 002 R7: one health row per call target. Google News is one source as a
// whole, like youtube:search; each category feed is its own, keyed by its normalized URL.
export const SOURCE_KEYS = {
  mostPopular: 'youtube:mostPopular',
  search: 'youtube:search',
  category: (categoryId: string): string => `youtube:mostPopular:${categoryId}`,
  rssFeed: (normalizedUrl: string): string => `rss:${normalizedUrl}`,
  googleNews: 'rss:google-news',
} as const;

/** Tracks the health of each source a scan calls and saves it once the calls are done (BR-105). */
export class SourceHealthTracker {
  private readonly changed = new Map<string, SourceHealth>();

  private constructor(
    private readonly stored: Map<string, SourceHealth>,
    private readonly repo: SourceHealthRepository,
    private readonly logger: JobLogger,
    private readonly now: () => Date,
  ) {}

  static async load(
    repo: SourceHealthRepository,
    sourceKeys: readonly string[],
    logger: JobLogger,
    now: () => Date,
  ): Promise<SourceHealthTracker> {
    return new SourceHealthTracker(await repo.get(sourceKeys), repo, logger, now);
  }

  record(sourceKey: string, outcome: SourceCallOutcome): void {
    const previous = this.changed.get(sourceKey) ?? this.stored.get(sourceKey) ?? null;
    const at = this.now();
    // Plan Q5: an unsupported category is not a failure; warn about it once per quota day.
    if (outcome.kind === 'unsupported_category' && shouldWarnUnsupportedCategory(previous, at)) {
      this.logger.warn('unsupported_category', { sourceKey });
    }
    const next = nextSourceHealth(previous, sourceKey, outcome, at);
    this.changed.set(sourceKey, next);
    // BR-105: spec 006 sends this to Telegram; this spec only logs it.
    if (outcome.kind === 'failure' && shouldAlertSourceFailing(next)) {
      this.logger.alertSourceFailing(sourceKey, next.consecutiveFailures);
    }
  }

  async save(): Promise<void> {
    if (this.changed.size > 0) await this.repo.save([...this.changed.values()]);
  }
}
