import { describe, expect, it } from 'vitest';

import type { QuotaUsageRecord } from '../repositories';

import { createInMemoryRepositories } from './in-memory-repositories';

const NOW = new Date('2026-12-15T01:00:00Z');

describe('InMemoryScanRepository', () => {
  it('opens a scan as running and records how it finished', async () => {
    const { scans, store } = createInMemoryRepositories();
    const scanId = await scans.createScan({ job: 'scan-niche', startedAt: NOW });
    expect(store.scans.get(scanId)?.status).toBe('running');

    await scans.finishScan(scanId, {
      status: 'partial',
      finishedAt: NOW,
      stats: { videos: 3 },
      errorSummary: 'quota exceeded',
    });

    expect(store.scans.get(scanId)).toMatchObject({
      job: 'scan-niche',
      status: 'partial',
      stats: { videos: 3 },
      errorSummary: 'quota exceeded',
    });
  });

  it('refuses to finish a scan that does not exist', async () => {
    const { scans } = createInMemoryRepositories();
    const finish = { status: 'failed', finishedAt: NOW, stats: {}, errorSummary: null } as const;

    await expect(scans.finishScan('no-such-scan', finish)).rejects.toThrow(/foreign key|not found/);
  });
});

describe('InMemoryQuotaRepository', () => {
  const usage = (overrides: Partial<QuotaUsageRecord>): QuotaUsageRecord => ({
    sourceType: 'youtube',
    quotaDate: '2026-12-14',
    operation: 'videos.list',
    units: 1,
    keyword: null,
    scanId: null,
    ...overrides,
  });

  it('BR-102: sums the units of one source on one quota date', async () => {
    const { quota } = createInMemoryRepositories();
    await quota.recordUsage(usage({ units: 1 }));
    await quota.recordUsage(usage({ operation: 'search.list', units: 100, keyword: 'xe' }));
    await quota.recordUsage(usage({ quotaDate: '2026-12-13', units: 50 }));
    await quota.recordUsage(usage({ sourceType: 'threads', operation: 'search', units: 7 }));

    expect(await quota.getUsageToday('youtube', '2026-12-14')).toBe(101);
    expect(await quota.getUsageToday('threads', '2026-12-14')).toBe(7);
  });

  it('BR-103: counts the YouTube searches of one keyword on one quota date', async () => {
    const { quota } = createInMemoryRepositories();
    await quota.recordUsage(usage({ operation: 'search.list', units: 100, keyword: 'xe' }));
    await quota.recordUsage(usage({ operation: 'search.list', units: 100, keyword: 'xe' }));
    await quota.recordUsage(usage({ operation: 'search.list', units: 100, keyword: 'pin' }));
    await quota.recordUsage(
      usage({ operation: 'search.list', units: 100, keyword: 'xe', quotaDate: '2026-12-13' }),
    );
    // The follow-up videos.list carries no keyword and is not a search.
    await quota.recordUsage(usage({ units: 1 }));

    expect(await quota.getKeywordSearchCountToday('2026-12-14', 'xe')).toBe(2);
    expect(await quota.getKeywordSearchCountToday('2026-12-14', 'unknown')).toBe(0);
  });

  it('keeps the database checks on scan and units', async () => {
    const { quota } = createInMemoryRepositories();

    await expect(quota.recordUsage(usage({ scanId: 'no-such-scan' }))).rejects.toThrow(
      /foreign key/,
    );
    await expect(quota.recordUsage(usage({ units: -1 }))).rejects.toThrow(/check/);
  });
});

describe('InMemorySourceHealthRepository', () => {
  it('BR-105: returns saved health by key and leaves unseen keys out', async () => {
    const { sourceHealth } = createInMemoryRepositories();
    const health = {
      sourceKey: 'youtube:mostPopular',
      consecutiveFailures: 2,
      lastSuccessAt: null,
      lastFailureAt: NOW,
      lastError: 'backendError',
    };
    await sourceHealth.save([health]);

    const found = await sourceHealth.get(['youtube:mostPopular', 'youtube:search']);

    expect([...found.keys()]).toEqual(['youtube:mostPopular']);
    expect(found.get('youtube:mostPopular')).toEqual(health);
  });
});

describe('InMemoryNicheConfigRepository', () => {
  const niche = (id: string, slug: string, enabled: boolean) => ({
    id,
    slug,
    name: slug,
    enabled,
    thresholdInstant: null,
    thresholdDigest: null,
    rssFeeds: [],
    youtubeCategoryIds: ['2'],
    includeKeywords: [{ term: 'xe điện', priority: 'high' as const }],
    excludeKeywords: ['quảng cáo'],
  });

  it('BR-603: loads only enabled niches', async () => {
    const { nicheConfig } = createInMemoryRepositories({
      niches: [niche('n1', 'cars', true), niche('n2', 'old-niche', false)],
    });

    const active = await nicheConfig.loadActiveNiches();

    expect(active).toEqual([
      {
        id: 'n1',
        slug: 'cars',
        youtubeCategoryIds: ['2'],
        includeKeywords: [{ term: 'xe điện', priority: 'high' }],
        excludeKeywords: ['quảng cáo'],
        rssFeeds: [],
        thresholds: { instant: null, digest: null },
      },
    ]);
  });

  it('BR-205: loads each niche its own thresholds, null where it sets none', async () => {
    const { nicheConfig } = createInMemoryRepositories({
      niches: [{ ...niche('n1', 'cars', true), thresholdInstant: 85 }],
    });

    const [active] = await nicheConfig.loadActiveNiches();

    expect(active?.thresholds).toEqual({ instant: 85, digest: null });
  });

  it('loads only the feeds that are switched on (spec 002 R5)', async () => {
    const { nicheConfig } = createInMemoryRepositories({
      niches: [
        {
          ...niche('n1', 'cars', true),
          rssFeeds: [
            { name: 'Xe', url: 'https://vnexpress.net/rss/oto-xe-may.rss', enabled: true },
            { name: 'Cũ', url: 'https://example.com/old.rss', enabled: false },
          ],
        },
      ],
    });

    const [active] = await nicheConfig.loadActiveNiches();

    expect(active?.rssFeeds).toEqual([
      { name: 'Xe', url: 'https://vnexpress.net/rss/oto-xe-may.rss' },
    ]);
  });

  it('BR-603: refuses two niches with the same slug', () => {
    expect(() =>
      createInMemoryRepositories({
        niches: [niche('n1', 'cars', true), niche('n2', 'cars', true)],
      }),
    ).toThrow(/unique/);
  });

  it('returns app settings as stored, for the caller to validate', async () => {
    const { nicheConfig } = createInMemoryRepositories({
      appSettings: { excludeKeywords: ['spam'], relevanceMin: 0.7 },
    });

    expect(await nicheConfig.loadAppSettings()).toEqual({
      excludeKeywords: ['spam'],
      relevanceMin: 0.7,
    });
  });
});
