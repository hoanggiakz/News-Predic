import { scoreItems, type ItemScore, type ScoringCounts } from '@htr/core';
import type { Repositories } from '@htr/db';

import type { JobLogger } from '../logger';

import { nicheHotThresholds, type ScanConfig } from './scan-config';
import type { ScanRun } from './scan-run';

const MS_PER_DAY = 86_400_000;

export type ScoreStepContext = {
  deps: { repos: Repositories; logger: JobLogger; now: () => Date };
  config: ScanConfig;
  run: ScanRun;
};

export type ScoreStepResult = { scores: ItemScore[]; counts: ScoringCounts };

/** The counts a scan job adds to scans.stats (spec 003 R4). */
export function scoreCounts({ counts }: ScoreStepResult): {
  scores: number;
  instant: number;
  digest: number;
} {
  return { scores: counts.scores, instant: counts.instant, digest: counts.digest };
}

/**
 * Spec 003 R4 (BR-204, BR-205): scores every fresh item with metrics for each of its candidate
 * niches, comparing it with the niche's items of the last percentileWindowDays, and keeps the
 * latest score of each pair. Recency is measured from the scan's start, so every item of one scan
 * shares the same clock. A failed write propagates and the scan ends as failed (withScan).
 */
export async function scoreScan({ deps, config, run }: ScoreStepContext): Promise<ScoreStepResult> {
  const startedAt = deps.now();
  const now = run.startedAt;
  const since = new Date(now.getTime() - config.scoring.percentileWindowDays * MS_PER_DAY);
  const items = await deps.repos.scoring.loadScoringInputs(since);
  const result = scoreItems({
    items,
    niches: config.niches.map((niche) => ({
      id: niche.id,
      thresholds: nicheHotThresholds(niche, config.thresholds),
    })),
    settings: config.scoring,
    now,
  });

  if (result.scores.length === 0) {
    deps.logger.step({ step: 'score', status: 'skipped', startedAt, reason: 'no_items' });
    return result;
  }
  await deps.repos.scoring.saveItemScores(run.scanId, result.scores, now);
  deps.logger.step({ step: 'score', status: 'succeeded', startedAt, counts: result.counts });
  return result;
}
