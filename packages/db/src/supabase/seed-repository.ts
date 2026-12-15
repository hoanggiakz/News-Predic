import { KEYWORD_PRIORITIES } from '@htr/config';
import { z } from 'zod';

import type { DbClient } from '../client';
import type { NicheSeedRepository } from '../repositories';
import type { NicheSeedPlan, SeedNiche, SeedState } from '../seed/types';

import { ensureOk, rowsOf } from './errors';

export const SEED_NICHE_SELECT =
  'slug, name, enabled, youtube_category_ids, threshold_instant, threshold_digest, ' +
  'niche_keywords(term, kind, priority), niche_rss_feeds(name, url, enabled)';

// kind and priority come back as plain text; the migration's checks hold them to these values.
const seedNicheRowSchema = z.object({
  slug: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  youtube_category_ids: z.array(z.string()),
  threshold_instant: z.number().nullable(),
  threshold_digest: z.number().nullable(),
  niche_keywords: z.array(
    z.object({
      term: z.string(),
      kind: z.enum(['include', 'exclude']),
      priority: z.enum(KEYWORD_PRIORITIES),
    }),
  ),
  niche_rss_feeds: z.array(z.object({ name: z.string(), url: z.string(), enabled: z.boolean() })),
});

export function rowToSeedNiche(row: unknown): SeedNiche {
  const niche = seedNicheRowSchema.parse(row);
  return {
    slug: niche.slug,
    name: niche.name,
    enabled: niche.enabled,
    youtubeCategoryIds: niche.youtube_category_ids,
    thresholdInstant: niche.threshold_instant,
    thresholdDigest: niche.threshold_digest,
    keywords: niche.niche_keywords,
    rssFeeds: niche.niche_rss_feeds,
  };
}

/** Spec 001 R2: reads every niche, enabled or not, and applies a plan through apply_niche_seed. */
export class SupabaseNicheSeedRepository implements NicheSeedRepository {
  constructor(private readonly db: DbClient) {}

  async loadSeedState(): Promise<SeedState> {
    const niches = rowsOf(
      'niches select',
      await this.db.from('niches').select(SEED_NICHE_SELECT).order('slug'),
    );
    const settings = rowsOf(
      'app_settings select',
      await this.db.from('app_settings').select('key, value'),
    );
    return {
      niches: niches.map(rowToSeedNiche),
      appSettings: Object.fromEntries(settings.map((row) => [row.key, row.value])),
    };
  }

  async applySeed(plan: NicheSeedPlan): Promise<void> {
    // One RPC call is one transaction: an error anywhere in the function writes nothing.
    ensureOk('apply_niche_seed', await this.db.rpc('apply_niche_seed', { plan }));
  }
}
