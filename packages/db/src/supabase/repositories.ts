import type { SourceHealth, SourceType, YoutubeOperation } from '@htr/core';

import type { DbClient } from '../client';
import type {
  ActiveNiche,
  FinishScanInput,
  Json,
  NicheConfigRepository,
  QuotaRepository,
  QuotaUsageRecord,
  Repositories,
  ScanJob,
  ScanRepository,
  SourceHealthRepository,
} from '../repositories';

import { DbError, countOf, ensureOk, rowsOf } from './errors';
import { SupabaseItemRepository } from './item-repository';
import {
  ACTIVE_NICHE_SELECT,
  SOURCE_HEALTH_SELECT,
  finishScanToRow,
  quotaUsageToRow,
  rowToActiveNiche,
  rowToSourceHealth,
  sourceHealthToRow,
} from './rows';
import { SupabaseScoringRepository } from './scoring-repository';

// PostgREST returns at most max_rows (1000, packages/db/supabase/config.jsonc) per request, so
// reads that can grow past it are paged.
const PAGE_SIZE = 1000;

// BR-103 counts keyword searches, the only calls that carry a keyword.
const SEARCH_OPERATION: YoutubeOperation = 'search.list';

export class SupabaseScanRepository implements ScanRepository {
  constructor(private readonly db: DbClient) {}

  async createScan({ job, startedAt }: { job: ScanJob; startedAt: Date }): Promise<string> {
    const [row] = rowsOf(
      'scans insert',
      await this.db
        .from('scans')
        .insert({ job, status: 'running', started_at: startedAt.toISOString() })
        .select('id'),
    );
    if (!row) throw new DbError('scans insert', { message: 'no row returned' });
    return row.id;
  }

  async finishScan(scanId: string, input: FinishScanInput): Promise<void> {
    const rows = rowsOf(
      'scans update',
      await this.db.from('scans').update(finishScanToRow(input)).eq('id', scanId).select('id'),
    );
    // Same outcome as the fake: finishing a scan that does not exist is an error, not a no-op.
    if (rows.length === 0)
      throw new DbError('scans update', { message: `scan ${scanId} not found` });
  }
}

export class SupabaseQuotaRepository implements QuotaRepository {
  constructor(private readonly db: DbClient) {}

  async recordUsage(record: QuotaUsageRecord): Promise<void> {
    ensureOk(
      'quota_usage insert',
      await this.db.from('quota_usage').insert(quotaUsageToRow(record)),
    );
  }

  async getUsageToday(sourceType: SourceType, quotaDate: string): Promise<number> {
    let total = 0;
    for (let from = 0; ; from += PAGE_SIZE) {
      const rows = rowsOf(
        'quota_usage select',
        await this.db
          .from('quota_usage')
          .select('units')
          .eq('source_type', sourceType)
          .eq('quota_date', quotaDate)
          .order('id')
          .range(from, from + PAGE_SIZE - 1),
      );
      total += rows.reduce((sum, row) => sum + row.units, 0);
      if (rows.length < PAGE_SIZE) return total;
    }
  }

  async getKeywordSearchCountToday(quotaDate: string, keyword: string): Promise<number> {
    return countOf(
      'quota_usage count',
      await this.db
        .from('quota_usage')
        .select('id', { count: 'exact', head: true })
        .eq('source_type', 'youtube')
        .eq('operation', SEARCH_OPERATION)
        .eq('quota_date', quotaDate)
        .eq('keyword', keyword),
    );
  }
}

export class SupabaseSourceHealthRepository implements SourceHealthRepository {
  constructor(private readonly db: DbClient) {}

  async get(sourceKeys: readonly string[]): Promise<Map<string, SourceHealth>> {
    if (sourceKeys.length === 0) return new Map();
    const rows = rowsOf(
      'source_health select',
      await this.db
        .from('source_health')
        .select(SOURCE_HEALTH_SELECT)
        .in('source_key', [...sourceKeys]),
    );
    return new Map(rows.map((row) => [row.source_key, rowToSourceHealth(row)]));
  }

  async save(rows: readonly SourceHealth[]): Promise<void> {
    if (rows.length === 0) return;
    ensureOk(
      'source_health upsert',
      await this.db
        .from('source_health')
        .upsert(rows.map(sourceHealthToRow), { onConflict: 'source_key' }),
    );
  }
}

export class SupabaseNicheConfigRepository implements NicheConfigRepository {
  constructor(private readonly db: DbClient) {}

  async loadActiveNiches(): Promise<ActiveNiche[]> {
    const rows = rowsOf(
      'niches select',
      // BR-603: a niche removed from the YAML is disabled, never deleted, and never scanned.
      await this.db.from('niches').select(ACTIVE_NICHE_SELECT).eq('enabled', true).order('slug'),
    );
    return rows.map(rowToActiveNiche);
  }

  async loadAppSettings(): Promise<Record<string, Json>> {
    const rows = rowsOf(
      'app_settings select',
      await this.db.from('app_settings').select('key, value'),
    );
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  }
}

/** The worker's repositories over one Supabase client (secret key, service_role). */
export function createSupabaseRepositories(db: DbClient): Repositories {
  return {
    scans: new SupabaseScanRepository(db),
    quota: new SupabaseQuotaRepository(db),
    items: new SupabaseItemRepository(db),
    sourceHealth: new SupabaseSourceHealthRepository(db),
    nicheConfig: new SupabaseNicheConfigRepository(db),
    scoring: new SupabaseScoringRepository(db),
  };
}
