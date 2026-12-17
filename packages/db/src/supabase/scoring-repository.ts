import { SOURCE_TYPES, type ItemScore, type ScoringInput } from '@htr/core';
import { z } from 'zod';

import type { DbClient } from '../client';
import type { TablesInsert } from '../database.types';
import type { ScoringRepository } from '../repositories';

import { ensureOk, rowsOf } from './errors';

// PostgREST returns at most max_rows (1000) per request, so the read is paged (plan P3).
const PAGE_SIZE = 1000;
// Rows per upsert request, so one scan's scores never make a body large enough to hit proxy limits.
const SCORES_PER_UPSERT = 500;

// Plan P3: the latest snapshot comes from the embedded item_metrics, sorted newest first and cut
// to one row by the order and limit on that embedded table.
export const SCORING_INPUT_SELECT =
  'id, source_type, published_at, item_metrics(views, captured_at), item_niche_candidates(niche_id)';

const timestamp = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const scoringInputRowSchema = z.object({
  id: z.string(),
  source_type: z.enum(SOURCE_TYPES),
  published_at: timestamp,
  item_metrics: z.array(
    z.object({ views: z.number().int().nonnegative().nullable(), captured_at: timestamp }),
  ),
  item_niche_candidates: z.array(z.object({ niche_id: z.string() })),
});

/** One embedded row of the items read; null when the item has no snapshot (nothing to compare). */
export function rowToScoringInput(row: unknown): ScoringInput | null {
  const result = scoringInputRowSchema.safeParse(row);
  if (!result.success) {
    throw new Error(
      `items scoring select returned an invalid row: ${z.prettifyError(result.error)}`,
    );
  }
  const parsed = result.data;
  const [latest] = parsed.item_metrics;
  if (!latest) return null;
  return {
    itemId: parsed.id,
    sourceType: parsed.source_type,
    publishedAt: parsed.published_at,
    views: latest.views,
    capturedAt: latest.captured_at,
    nicheIds: parsed.item_niche_candidates.map((candidate) => candidate.niche_id),
  };
}

export function itemScoreToRow(
  scanId: string,
  score: ItemScore,
  computedAt: Date,
): TablesInsert<'item_scores'> {
  return {
    item_id: score.itemId,
    niche_id: score.nicheId,
    scan_id: scanId,
    computed_at: computedAt.toISOString(),
    hot_score: score.hotScore,
    hot_level: score.hotLevel,
    score_breakdown: score.breakdown,
  };
}

/** Spec 003 R3 over Supabase; checked against the real project in acceptance (plan P3). */
export class SupabaseScoringRepository implements ScoringRepository {
  constructor(private readonly db: DbClient) {}

  async loadScoringInputs(since: Date): Promise<ScoringInput[]> {
    const inputs: ScoringInput[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const rows = rowsOf(
        'items scoring select',
        await this.db
          .from('items')
          .select(SCORING_INPUT_SELECT)
          // BR-206: items without engagement numbers are never scored.
          .eq('metrics_available', true)
          .gte('published_at', since.toISOString())
          .order('captured_at', { referencedTable: 'item_metrics', ascending: false })
          .limit(1, { referencedTable: 'item_metrics' })
          .order('id')
          .range(from, from + PAGE_SIZE - 1),
      );
      for (const row of rows) {
        const input = rowToScoringInput(row);
        if (input) inputs.push(input);
      }
      if (rows.length < PAGE_SIZE) return inputs;
    }
  }

  async saveItemScores(
    scanId: string,
    scores: readonly ItemScore[],
    computedAt: Date,
  ): Promise<void> {
    // Spec 003 Q5: the upsert on the primary key keeps only the latest score of each pair.
    for (let start = 0; start < scores.length; start += SCORES_PER_UPSERT) {
      const rows = scores
        .slice(start, start + SCORES_PER_UPSERT)
        .map((score) => itemScoreToRow(scanId, score, computedAt));
      ensureOk(
        'item_scores upsert',
        await this.db.from('item_scores').upsert(rows, { onConflict: 'item_id,niche_id' }),
      );
    }
  }
}
