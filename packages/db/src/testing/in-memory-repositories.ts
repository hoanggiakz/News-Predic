import type { SourceHealth, SourceType, YoutubeOperation } from '@htr/core';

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

import { InMemoryItemRepository } from './in-memory-items';
import { InMemoryScoringRepository } from './in-memory-scoring';
import { InMemoryNicheSeedRepository } from './in-memory-seed';
import { InMemoryStore, settle, type NicheRow } from './in-memory-store';

// BR-103 counts keyword searches, the only calls that carry a keyword.
const SEARCH_OPERATION: YoutubeOperation = 'search.list';

export class InMemoryScanRepository implements ScanRepository {
  constructor(private readonly store: InMemoryStore) {}

  createScan({ job, startedAt }: { job: ScanJob; startedAt: Date }): Promise<string> {
    const id = this.store.newId();
    this.store.scans.set(id, {
      id,
      job,
      status: 'running',
      startedAt,
      finishedAt: null,
      stats: {},
      errorSummary: null,
    });
    return Promise.resolve(id);
  }

  finishScan(scanId: string, input: FinishScanInput): Promise<void> {
    return settle(() => {
      this.store.requireScan(scanId);
      const scan = this.store.scans.get(scanId);
      if (scan) this.store.scans.set(scanId, { ...scan, ...input });
    });
  }
}

export class InMemoryQuotaRepository implements QuotaRepository {
  constructor(private readonly store: InMemoryStore) {}

  recordUsage(record: QuotaUsageRecord): Promise<void> {
    return settle(() => {
      if (record.scanId !== null) this.store.requireScan(record.scanId);
      // check (units >= 0) in the migration.
      if (record.units < 0) throw new Error('check violation: units must not be negative');
      this.store.quotaUsage.push({ ...record });
    });
  }

  getUsageToday(sourceType: SourceType, quotaDate: string): Promise<number> {
    const units = this.store.quotaUsage
      .filter((row) => row.sourceType === sourceType && row.quotaDate === quotaDate)
      .reduce((sum, row) => sum + row.units, 0);
    return Promise.resolve(units);
  }

  getKeywordSearchCountToday(quotaDate: string, keyword: string): Promise<number> {
    const count = this.store.quotaUsage.filter(
      (row) =>
        row.sourceType === 'youtube' &&
        row.operation === SEARCH_OPERATION &&
        row.quotaDate === quotaDate &&
        row.keyword === keyword,
    ).length;
    return Promise.resolve(count);
  }
}

export class InMemorySourceHealthRepository implements SourceHealthRepository {
  constructor(private readonly store: InMemoryStore) {}

  get(sourceKeys: readonly string[]): Promise<Map<string, SourceHealth>> {
    const found = new Map<string, SourceHealth>();
    for (const key of sourceKeys) {
      const row = this.store.sourceHealth.get(key);
      if (row) found.set(key, { ...row });
    }
    return Promise.resolve(found);
  }

  save(rows: readonly SourceHealth[]): Promise<void> {
    for (const row of rows) this.store.sourceHealth.set(row.sourceKey, { ...row });
    return Promise.resolve();
  }
}

export class InMemoryNicheConfigRepository implements NicheConfigRepository {
  constructor(private readonly store: InMemoryStore) {}

  loadActiveNiches(): Promise<ActiveNiche[]> {
    const active = [...this.store.niches.values()]
      .filter((niche) => niche.enabled)
      .map((niche) =>
        structuredClone({
          id: niche.id,
          slug: niche.slug,
          youtubeCategoryIds: niche.youtubeCategoryIds,
          includeKeywords: niche.includeKeywords,
          excludeKeywords: niche.excludeKeywords,
          rssFeeds: niche.rssFeeds
            .filter((feed) => feed.enabled)
            .map(({ name, url }) => ({ name, url })),
          thresholds: { instant: niche.thresholdInstant, digest: niche.thresholdDigest },
        }),
      );
    return Promise.resolve(active);
  }

  loadAppSettings(): Promise<Record<string, Json>> {
    return Promise.resolve(structuredClone(Object.fromEntries(this.store.appSettings)));
  }
}

export type InMemoryRepositories = Repositories & {
  store: InMemoryStore;
  scans: InMemoryScanRepository;
  quota: InMemoryQuotaRepository;
  items: InMemoryItemRepository;
  sourceHealth: InMemorySourceHealthRepository;
  nicheConfig: InMemoryNicheConfigRepository;
  nicheSeed: InMemoryNicheSeedRepository;
  // Joins Repositories once the score step uses it (spec 003 T4.2).
  scoring: InMemoryScoringRepository;
};

/** All fakes over one shared store, so foreign keys between them hold as in the database. */
export function createInMemoryRepositories(
  seed: { niches?: readonly NicheRow[]; appSettings?: Record<string, Json> } = {},
): InMemoryRepositories {
  const store = new InMemoryStore();
  for (const niche of seed.niches ?? []) {
    if ([...store.niches.values()].some((other) => other.slug === niche.slug)) {
      throw new Error(`unique violation: niche slug ${niche.slug}`);
    }
    store.niches.set(niche.id, structuredClone(niche));
  }
  for (const [key, value] of Object.entries(seed.appSettings ?? {})) {
    store.appSettings.set(key, value);
  }
  return {
    store,
    scans: new InMemoryScanRepository(store),
    quota: new InMemoryQuotaRepository(store),
    items: new InMemoryItemRepository(store),
    sourceHealth: new InMemorySourceHealthRepository(store),
    nicheConfig: new InMemoryNicheConfigRepository(store),
    nicheSeed: new InMemoryNicheSeedRepository(store),
    scoring: new InMemoryScoringRepository(store),
  };
}
