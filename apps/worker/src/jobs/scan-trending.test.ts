import type { SourceHealth } from '@htr/core';
import {
  QuotaExceededError,
  UnsupportedCategoryError,
  YoutubeApiError,
  type VideosResult,
} from '@htr/sources';
import { describe, expect, it, vi } from 'vitest';

import {
  fakeTrendingYoutube,
  niche,
  scanHarness,
  storedCandidates,
  video,
  videos,
  type ChartReplies,
  type LogLine,
} from '../../tests/scan-fakes';

import { ScanConfigError } from './scan-config';
import { runScanTrending } from './scan-trending';

const NICHES = [
  niche('trending'),
  niche('tech', {
    youtubeCategoryIds: ['28'],
    includeKeywords: [{ term: 'xe điện', priority: 'high' }],
    excludeKeywords: ['xe đồ chơi'],
  }),
  niche('music', {
    youtubeCategoryIds: ['10'],
    includeKeywords: [{ term: 'nhạc', priority: 'normal' }],
  }),
];
const APP_SETTINGS = { excludeKeywords: ['xổ số'] };

function setup(replies: ChartReplies, niches = NICHES) {
  const youtube = fakeTrendingYoutube(replies);
  const harness = scanHarness('scan-trending', youtube, { niches, appSettings: APP_SETTINGS });
  return { ...harness, youtube, run: () => runScanTrending(harness.deps) };
}

function serverError(): YoutubeApiError {
  return new YoutubeApiError('YouTube videos.list failed with HTTP 500', {
    operation: 'videos.list',
    unitsUsed: 0,
    status: 500,
    reason: 'backendError',
  });
}

const stepLines = (lines: LogLine[], step: string): LogLine[] =>
  lines.filter((line) => line.step === step);

const okReplies = (): ChartReplies => ({
  general: videos([video('v1', 'Tin nóng hôm nay'), video('v2', 'Đánh giá xe điện VF3')]),
  '28': videos([video('v3')]),
  '10': videos([video('v4', 'Nhạc mới')]),
});

describe('runScanTrending', () => {
  it('succeeds when every call works, attaching trending_chart, category and keyword candidates', async () => {
    const { repos, lines, run } = setup(okReplies());
    const result = await run();

    expect(result.status).toBe('succeeded');
    expect(repos.store.scans.get(result.scanId)?.status).toBe('succeeded');
    // v4 also matches "nhạc", but its category candidate came first: one row per (item, niche).
    expect(storedCandidates(repos)).toEqual([
      'v1>trending:trending_chart',
      'v2>tech:keyword(xe điện)',
      'v2>trending:trending_chart',
      'v3>tech:category',
      'v4>music:category',
    ]);
    expect(stepLines(lines, 'fetch_trending')[0]).toMatchObject({
      scanId: result.scanId,
      status: 'succeeded',
      counts: { items: 2, invalid: 0 },
      unitsUsed: 1,
    });
    expect(stepLines(lines, 'summary')[0]).toMatchObject({ status: 'succeeded', unitsUsed: 3 });
  });

  it('records one quota row per call on the Los Angeles quota day (BR-102)', async () => {
    const { repos, run } = setup(okReplies());
    const { scanId } = await run();

    expect(repos.store.quotaUsage).toEqual(
      Array.from({ length: 3 }, () => ({
        sourceType: 'youtube',
        quotaDate: '2026-12-14',
        operation: 'videos.list',
        units: 1,
        keyword: null,
        scanId,
      })),
    );
  });

  it('BR-202: one video met twice in a scan, and the same scan run again, give one item', async () => {
    const replies = {
      general: videos([video('v1')]),
      '28': videos([video('v1')]),
      '10': videos([]),
    };
    const { repos, run } = setup(replies);

    const first = await run();
    const second = await run();

    expect(repos.store.items.size).toBe(1);
    expect(repos.store.itemMetrics.size).toBe(2);
    expect(storedCandidates(repos)).toEqual(['v1>tech:category', 'v1>trending:trending_chart']);
    expect(first.counts).toMatchObject({ items: 1, newItems: 1 });
    expect(second.counts).toMatchObject({ items: 1, newItems: 0, newCandidates: 0 });
  });

  it('only feeds the trending niche while it is enabled (plan §3.10)', async () => {
    const niches = [niche('trending', { enabled: false }), ...NICHES.slice(1)];
    const { repos, run } = setup(okReplies(), niches);
    await run();

    expect(storedCandidates(repos).filter((entry) => entry.includes('trending'))).toEqual([]);
  });

  it('BR-203: global and niche exclude terms block keyword candidates', async () => {
    const replies = {
      general: videos([
        video('v1', 'Kết quả xổ số và giá xe điện'),
        video('v2', 'Review xe đồ chơi, xe điện mini'),
        video('v3', 'Giá xe điện tháng 12'),
      ]),
      '28': videos([]),
    };
    const { repos, run } = setup(replies, [NICHES[1] ?? niche('tech')]);
    await run();

    expect(storedCandidates(repos)).toEqual(['v3>tech:keyword(xe điện)']);
  });

  it('BR-203: exclude terms also block trending_chart and category candidates', async () => {
    const replies = {
      general: videos([video('v1', 'Kết quả xổ số hôm nay'), video('v2', 'Tin nóng')]),
      '28': videos([video('v3', 'Mở hộp xe đồ chơi')]),
      '10': videos([]),
    };
    const { repos, run } = setup(replies);
    const result = await run();

    expect(storedCandidates(repos)).toEqual(['v2>trending:trending_chart']);
    expect(result.counts).toMatchObject({ items: 3, excluded: 2 });
  });

  it('BR-105: a failing category does not stop the others and the scan ends partial', async () => {
    const replies = { ...okReplies(), '28': serverError() };
    const { repos, lines, run } = setup(replies);
    const result = await run();

    expect(result.status).toBe('partial');
    expect(storedCandidates(repos)).toContain('v4>music:category');
    expect(repos.store.sourceHealth.get('youtube:mostPopular:28')).toMatchObject({
      consecutiveFailures: 1,
      lastError: 'YouTube videos.list failed with HTTP 500',
    });
    expect(stepLines(lines, 'fetch_category')[0]).toMatchObject({
      status: 'failed',
      detail: { categoryId: '28' },
      error: { name: 'YoutubeApiError', reason: 'backendError' },
    });
    expect(repos.store.scans.get(result.scanId)?.errorSummary).toContain('YoutubeApiError');
  });

  it('fails when no call brings anything in, and skips the write', async () => {
    const replies = { general: serverError(), '28': serverError(), '10': serverError() };
    const { repos, lines, run } = setup(replies);
    const result = await run();

    expect(result.status).toBe('failed');
    expect(repos.store.scans.get(result.scanId)?.status).toBe('failed');
    expect(repos.store.items.size).toBe(0);
    expect(stepLines(lines, 'persist')[0]).toMatchObject({ status: 'skipped', reason: 'no_items' });
  });

  it('BR-105: alerts when a source fails for the third scan in a row', async () => {
    const replies = { ...okReplies(), general: serverError() };
    const { repos, lines, run } = setup(replies);
    const previous: SourceHealth = {
      sourceKey: 'youtube:mostPopular',
      consecutiveFailures: 2,
      lastSuccessAt: null,
      lastFailureAt: new Date('2026-12-14T00:00:00Z'),
      lastError: 'earlier failure',
    };
    repos.store.sourceHealth.set(previous.sourceKey, previous);
    await run();

    expect(lines.filter((line) => line.alert === 'source_failing')).toEqual([
      expect.objectContaining({ sourceKey: 'youtube:mostPopular', consecutiveFailures: 3 }),
    ]);
  });

  it('an unsupported category is not a failure and is warned about once per quota day', async () => {
    const replies = { ...okReplies(), '28': new UnsupportedCategoryError('28', 1) };
    const { repos, lines, clock, run } = setup(replies);
    const key = 'youtube:mostPopular:28';
    repos.store.sourceHealth.set(key, {
      sourceKey: key,
      consecutiveFailures: 2,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: 'earlier failure',
    });
    const warnings = () => lines.filter((line) => line.warning === 'unsupported_category');

    const first = await run();
    expect(first.status).toBe('succeeded');
    expect(repos.store.sourceHealth.get(key)).toMatchObject({
      consecutiveFailures: 2,
      lastError: 'unsupported_category',
    });
    expect(first.unitsUsed).toBe(3);
    expect(warnings()).toHaveLength(1);

    await run();
    expect(warnings()).toHaveLength(1);

    clock.now = new Date('2026-12-16T09:00:00Z');
    await run();
    expect(warnings()).toHaveLength(2);
  });

  it('BR-102: a spent quota stops the remaining calls and the scan ends partial', async () => {
    const replies = { ...okReplies(), '28': new QuotaExceededError('videos.list') };
    const { repos, lines, youtube, run } = setup(replies);
    const result = await run();

    expect(result.status).toBe('partial');
    expect(youtube.calls.map((call) => call.categoryId)).toEqual([undefined, '28']);
    expect(stepLines(lines, 'fetch_category')[1]).toMatchObject({
      status: 'skipped',
      reason: 'quota',
      detail: { categoryId: '10' },
    });
    expect(repos.store.sourceHealth.has('youtube:mostPopular:28')).toBe(false);
  });

  it('BR-106: logs invalid videos with their reason and keeps the valid ones', async () => {
    const general: VideosResult = {
      ...videos([video('v1')]),
      invalid: [{ sourceId: 'bad', reason: 'snippet.publishedAt: required' }],
    };
    const { lines, run } = setup({ ...okReplies(), general });
    const result = await run();

    expect(result.counts).toMatchObject({ items: 3 });
    expect(lines).toContainEqual(
      expect.objectContaining({ warning: 'invalid_item', sourceId: 'bad' }),
    );
  });

  it('reads overrides from app_settings.youtube (plan §3.4)', async () => {
    const youtube = fakeTrendingYoutube(okReplies());
    const harness = scanHarness('scan-trending', youtube, {
      niches: NICHES,
      appSettings: { ...APP_SETTINGS, youtube: { trendingPages: 3, regionCode: 'US' } },
    });
    await runScanTrending(harness.deps);

    expect(youtube.calls[0]).toEqual({ regionCode: 'US', maxResults: 50, pages: 3 });
    expect(youtube.calls[1]).toMatchObject({ categoryId: '28', pages: 1 });
  });

  it('rejects an invalid exclude list before opening a scan', async () => {
    const youtube = fakeTrendingYoutube(okReplies());
    const harness = scanHarness('scan-trending', youtube, {
      niches: NICHES,
      appSettings: { excludeKeywords: 'xổ số' },
    });

    await expect(runScanTrending(harness.deps)).rejects.toThrow(ScanConfigError);
    expect(harness.repos.store.scans.size).toBe(0);
  });

  it('rejects invalid rss settings before opening a scan (spec 002 R5)', async () => {
    const youtube = fakeTrendingYoutube(okReplies());
    const harness = scanHarness('scan-trending', youtube, {
      niches: NICHES,
      appSettings: { ...APP_SETTINGS, rss: { googleNewsEnabled: 'yes' } },
    });

    const scan = runScanTrending(harness.deps);

    await expect(scan).rejects.toThrow(ScanConfigError);
    await expect(scan).rejects.toThrow(/^Invalid app_settings\.rss: /);
    expect(youtube.calls).toEqual([]);
    expect(harness.repos.store.scans.size).toBe(0);
  });

  it('closes the scan as failed when the write throws', async () => {
    const { repos, lines, run } = setup(okReplies());
    vi.spyOn(repos.items, 'persistBatch').mockRejectedValue(new Error('database unavailable'));

    await expect(run()).rejects.toThrow('database unavailable');
    const [scan] = repos.store.scans.values();
    expect(scan).toMatchObject({ status: 'failed', errorSummary: 'Error: database unavailable' });
    expect(stepLines(lines, 'summary')[0]).toMatchObject({ status: 'failed' });
  });
});
