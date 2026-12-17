import { DEFAULT_YOUTUBE_SETTINGS } from '@htr/config';
import { QuotaExceededError, YoutubeApiError } from '@htr/sources';
import { describe, expect, it } from 'vitest';

import {
  fakeNicheYoutube,
  niche,
  scanHarness,
  storedCandidates,
  type LogLine,
  type NicheYoutubeOptions,
  type SearchReplies,
} from '../../tests/scan-fakes';

import { ScanConfigError } from './scan-config';
import { runScanNiche, searchCost, searchTargets } from './scan-niche';

const NICHES = [
  niche('trending'),
  niche('tech', {
    includeKeywords: [
      { term: 'xe điện', priority: 'high' },
      { term: 'pin xe', priority: 'high' },
      { term: 'ô tô', priority: 'normal' },
    ],
    excludeKeywords: ['xe đồ chơi'],
  }),
  niche('gaming', { includeKeywords: [{ term: 'Xe  Điện', priority: 'high' }] }),
  niche('auto', { includeKeywords: [{ term: 'ô tô', priority: 'normal' }] }),
];
const APP_SETTINGS = { excludeKeywords: ['xổ số'] };
// 2026-12-15T03:00Z is still 14 December in Los Angeles (BR-102).
const QUOTA_DATE = '2026-12-14';

function setup(searches: SearchReplies, options: NicheYoutubeOptions = {}, niches = NICHES) {
  const youtube = fakeNicheYoutube(searches, options);
  const harness = scanHarness('scan-niche', youtube, { niches, appSettings: APP_SETTINGS });
  return { ...harness, youtube, run: () => runScanNiche(harness.deps) };
}

function serverError(operation: 'search.list' | 'videos.list'): YoutubeApiError {
  return new YoutubeApiError(`YouTube ${operation} failed with HTTP 500`, {
    operation,
    unitsUsed: 0,
    status: 500,
    reason: 'backendError',
  });
}

const searchLines = (lines: LogLine[]): LogLine[] => lines.filter((line) => line.step === 'search');
const okSearches = (): SearchReplies => ({ 'xe điện': ['v1', 'v2'], 'pin xe': ['v3'] });

describe('searchTargets', () => {
  it('BR-103: keeps high keywords only and searches a shared term once for all its niches', () => {
    const targets = searchTargets(NICHES);
    expect(targets.map(({ term, niches }) => [term, niches.map((n) => n.slug)])).toEqual([
      ['xe điện', ['tech', 'gaming']],
      ['pin xe', ['tech']],
    ]);
  });
});

describe('runScanNiche', () => {
  it('searches high keywords, attaches search candidates, then matches keywords', async () => {
    const { repos, youtube, run } = setup(okSearches(), { titles: { v2: 'Giá ô tô điện' } });
    const result = await run();

    expect(result.status).toBe('succeeded');
    expect(youtube.searchCalls.map((call) => call.q)).toEqual(['xe điện', 'pin xe']);
    expect(youtube.searchCalls[0]).toMatchObject({
      regionCode: 'VN',
      relevanceLanguage: 'vi',
      maxResults: 25,
      publishedAfter: new Date('2026-12-12T03:00:00Z'),
    });
    expect(storedCandidates(repos)).toEqual([
      'v1>gaming:search(xe điện)',
      'v1>tech:search(xe điện)',
      'v2>auto:keyword(ô tô)',
      'v2>gaming:search(xe điện)',
      'v2>tech:search(xe điện)',
      'v3>tech:search(pin xe)',
    ]);
  });

  it('records one quota row per call, the keyword on search rows only (BR-103)', async () => {
    const { repos, run } = setup(okSearches());
    const { scanId } = await run();

    const row = (operation: string, units: number, keyword: string | null) => ({
      sourceType: 'youtube',
      quotaDate: QUOTA_DATE,
      operation,
      units,
      keyword,
      scanId,
    });
    expect(repos.store.quotaUsage).toEqual([
      row('search.list', 100, 'xe điện'),
      row('videos.list', 1, null),
      row('search.list', 100, 'pin xe'),
      row('videos.list', 1, null),
    ]);
  });

  it('BR-103: skips a keyword with reason keyword_limit on its third search of the day', async () => {
    const { youtube, lines, run } = setup(okSearches());
    await run();
    await run();
    lines.length = 0;
    await run();

    expect(youtube.searchCalls).toHaveLength(4);
    expect(searchLines(lines)).toEqual([
      expect.objectContaining({
        status: 'skipped',
        reason: 'keyword_limit',
        detail: { keyword: 'xe điện' },
      }),
      expect.objectContaining({
        status: 'skipped',
        reason: 'keyword_limit',
        detail: { keyword: 'pin xe' },
      }),
    ]);
  });

  it('BR-102: skips with reason quota once a search would pass 90% of the daily quota', async () => {
    const { repos, youtube, lines, run } = setup(okSearches());
    const cost = searchCost(DEFAULT_YOUTUBE_SETTINGS);
    // 9000 units is 90%: the first search still fits exactly, the second does not.
    await repos.quota.recordUsage({
      sourceType: 'youtube',
      quotaDate: QUOTA_DATE,
      operation: 'videos.list',
      units: 9000 - cost,
      keyword: null,
      scanId: null,
    });
    await run();

    expect(youtube.searchCalls.map((call) => call.q)).toEqual(['xe điện']);
    expect(searchLines(lines)[1]).toMatchObject({
      status: 'skipped',
      reason: 'quota',
      detail: { keyword: 'pin xe' },
    });
  });

  it('BR-102: QuotaExceededError stops the remaining calls, keeps what came in, ends partial', async () => {
    const searches = { ...okSearches(), 'sạc nhanh': ['v9'] };
    const niches = [
      niche('tech', {
        includeKeywords: ['xe điện', 'pin xe', 'sạc nhanh'].map((term) => ({
          term,
          priority: 'high' as const,
        })),
      }),
    ];
    const options = { detailsError: { v3: new QuotaExceededError('videos.list') } };
    const { repos, youtube, lines, run } = setup(searches, options, niches);
    const result = await run();

    expect(result.status).toBe('partial');
    expect(youtube.searchCalls.map((call) => call.q)).toEqual(['xe điện', 'pin xe']);
    expect(searchLines(lines)[2]).toMatchObject({ status: 'skipped', reason: 'quota' });
    expect(repos.store.items.size).toBe(2);
    expect(repos.store.sourceHealth.get('youtube:search')).toMatchObject({
      consecutiveFailures: 0,
    });
  });

  it('BR-105: a failed search does not stop the others; youtube:search fails once per scan', async () => {
    const searches = { 'xe điện': serverError('search.list'), 'pin xe': ['v3'] };
    const { repos, lines, run } = setup(searches, {
      detailsError: { v3: serverError('videos.list') },
    });
    const first = await run();

    expect(first.status).toBe('failed');
    expect(searchLines(lines).map((line) => line.status)).toEqual(['failed', 'failed']);
    expect(repos.store.sourceHealth.get('youtube:search')?.consecutiveFailures).toBe(1);

    const { repos: repos2, run: run2 } = setup({ ...searches, 'pin xe': ['v4'] });
    const second = await run2();
    expect(second.status).toBe('partial');
    expect(repos2.store.items.size).toBe(1);
  });

  it('does not call videos.list when a search finds nothing', async () => {
    const { youtube, lines, run } = setup({ 'xe điện': [], 'pin xe': [] });
    const result = await run();

    expect(result.status).toBe('succeeded');
    expect(youtube.detailCalls).toEqual([]);
    expect(lines.find((line) => line.step === 'persist')).toMatchObject({ status: 'skipped' });
  });

  it('BR-203: exclude terms block search candidates', async () => {
    const titles = { v1: 'Review xe đồ chơi, xe điện mini', v2: 'Xổ số và xe điện' };
    const { repos, run } = setup(okSearches(), { titles });
    const result = await run();

    expect(storedCandidates(repos)).toEqual([
      'v1>gaming:search(xe điện)',
      'v3>tech:search(pin xe)',
    ]);
    expect(result.counts).toMatchObject({ excluded: 3 });
  });

  it('rejects invalid youtube settings as a config error before opening a scan', async () => {
    const youtube = fakeNicheYoutube(okSearches());
    const harness = scanHarness('scan-niche', youtube, {
      niches: NICHES,
      appSettings: { ...APP_SETTINGS, youtube: { searchStopThreshold: 0 } },
    });

    const scan = runScanNiche(harness.deps);

    await expect(scan).rejects.toThrow(ScanConfigError);
    await expect(scan).rejects.toThrow(/^Invalid app_settings\.youtube: /);
    expect(youtube.searchCalls).toEqual([]);
    expect(harness.repos.store.scans.size).toBe(0);
  });

  it.each([
    ['scoring', { coverageCap: 0 }],
    ['thresholds', { instant: 101 }],
  ])('stops on an invalid app_settings.%s before opening a scan (spec 003)', async (key, value) => {
    const youtube = fakeNicheYoutube(okSearches());
    const harness = scanHarness('scan-niche', youtube, {
      niches: NICHES,
      appSettings: { ...APP_SETTINGS, [key]: value },
    });

    await expect(runScanNiche(harness.deps)).rejects.toThrow(ScanConfigError);
    expect(youtube.searchCalls).toEqual([]);
    expect(harness.repos.store.scans.size).toBe(0);
  });
});
