import type { Item } from '@htr/core';
import type { Json } from '@htr/db';
import { describe, expect, it, vi } from 'vitest';

import {
  article,
  articles,
  fakeNicheYoutube,
  fakeRss,
  fakeTrendingYoutube,
  niche,
  scanHarness,
  video,
  videos,
  type ChartReplies,
  type LogLine,
} from '../../tests/scan-fakes';

import { runScanNiche } from './scan-niche';
import { runScanTrending } from './scan-trending';

// SCAN_TIME is 2026-12-15T03:00Z and video() is published 15 hours earlier with 1,000 views. Fewer
// than 30 comparable items, so velocity goes on the absolute scale (spec 003 question 4):
//   ordinary: 100 * (0.5 * (1000 / 15) / 50000 + 0.3 / 3 + 0.2 * (1 - 15 / 72)) = 25.9 -> 26
//   hot (3,000,000 views, velocity score capped at 1):  100 * (0.5 + 0.1 + 0.158) -> 76
const ORDINARY_SCORE = 26;
const HOT_SCORE = 76;
const THRESHOLDS = { instant: 70, digest: 20 };
const TECH_FEED = 'https://vnexpress.net/rss/so-hoa.rss';

const hot = (sourceId: string): Item => ({
  ...video(sourceId),
  metrics: { views: 3_000_000, likes: null, comments: 5 },
});
const publishedHoursBefore = (item: Item, hours: number): Item => ({
  ...item,
  publishedAt: new Date(Date.UTC(2026, 11, 15, 3) - hours * 3_600_000),
});

const NICHES = [
  niche('trending'),
  niche('tech', {
    youtubeCategoryIds: ['28'],
    rssFeeds: [{ name: 'Số hóa', url: TECH_FEED, enabled: true }],
  }),
];

function trendingSetup(
  replies: ChartReplies,
  appSettings: Record<string, Json> = { thresholds: THRESHOLDS },
  niches = NICHES,
) {
  const rss = fakeRss({ [TECH_FEED]: articles([article('https://vnexpress.net/a1.html')]) });
  const harness = scanHarness(
    'scan-trending',
    fakeTrendingYoutube(replies),
    {
      niches,
      appSettings,
    },
    rss,
  );
  return { ...harness, run: () => runScanTrending(harness.deps) };
}

const scoreLines = (lines: LogLine[]): LogLine[] => lines.filter((line) => line.step === 'score');

/** Stored scores as `sourceId>nicheSlug:hotScore:hotLevel`, sorted. */
function storedScores(repos: ReturnType<typeof trendingSetup>['repos']): string[] {
  const { store } = repos;
  const sourceIdOf = new Map([...store.items.values()].map((row) => [row.id, row.item.sourceId]));
  return [...store.itemScores.values()]
    .map((row) => {
      const slug = store.niches.get(row.nicheId)?.slug ?? row.nicheId;
      return `${sourceIdOf.get(row.itemId) ?? row.itemId}>${slug}:${row.hotScore}:${row.hotLevel}`;
    })
    .sort();
}

describe('score step', () => {
  it('BR-204: scan-trending scores every fresh video for each candidate niche and logs it', async () => {
    const { repos, lines, run } = trendingSetup({
      general: videos([hot('v1'), publishedHoursBefore(video('old'), 73)]),
      '28': videos([video('v2')]),
    });

    const result = await run();

    // BR-201: the 73-hour-old video is stored but not scored.
    expect(storedScores(repos)).toEqual([
      `v1>trending:${HOT_SCORE}:instant`,
      `v2>tech:${ORDINARY_SCORE}:digest`,
    ]);
    expect(scoreLines(lines)).toEqual([
      expect.objectContaining({
        status: 'succeeded',
        counts: { items: 2, scores: 2, absolute: 2, instant: 1, digest: 1, ignore: 0 },
      }),
    ]);
    expect(result.scores).toHaveLength(2);
    expect(repos.store.scans.get(result.scanId)?.stats).toMatchObject({
      scores: 2,
      instant: 1,
      digest: 1,
    });
  });

  it('BR-204: scan-niche scores the videos its searches found', async () => {
    const youtube = fakeNicheYoutube({ 'xe điện': ['v1'] });
    const harness = scanHarness('scan-niche', youtube, {
      niches: [
        niche('trending'),
        niche('tech', { includeKeywords: [{ term: 'xe điện', priority: 'high' }] }),
      ],
      appSettings: { thresholds: THRESHOLDS },
    });

    const result = await runScanNiche(harness.deps);

    expect(storedScores(harness.repos)).toEqual([`v1>tech:${ORDINARY_SCORE}:digest`]);
    expect(scoreLines(harness.lines)).toEqual([expect.objectContaining({ status: 'succeeded' })]);
    expect(result.counts).toMatchObject({ scores: 1, instant: 0, digest: 1 });
  });

  it('BR-206: never scores an article or a video without a view count', async () => {
    const hidden: Item = {
      ...video('hidden'),
      metrics: { views: null, likes: null, comments: null },
    };
    const { repos, run } = trendingSetup({ general: videos([hidden]), '28': videos([]) });

    await run();

    // The article is a tech candidate through its feed and the video a trending one.
    expect(repos.store.items.size).toBe(2);
    expect(repos.store.candidates.size).toBe(2);
    expect(storedScores(repos)).toEqual([]);
  });

  it('BR-205: uses the niche thresholds, taking a side it leaves unset from app_settings', async () => {
    const niches = [
      niche('trending'),
      niche('tech', {
        youtubeCategoryIds: ['28'],
        thresholdInstant: 30,
        rssFeeds: NICHES[1]?.rssFeeds ?? [],
      }),
    ];
    const { repos, run } = trendingSetup(
      { general: videos([]), '28': videos([video('v2')]) },
      { thresholds: { instant: 90, digest: 10 } },
      niches,
    );

    await run();

    const [row] = repos.store.itemScores.values();
    expect(row?.breakdown.thresholds).toEqual({ instant: 30, digest: 10 });
    expect(row).toMatchObject({ hotScore: ORDINARY_SCORE, hotLevel: 'digest' });
  });

  it('logs the step as skipped with no_items and writes nothing when no pair can be scored', async () => {
    const { repos, lines, run } = trendingSetup({ general: videos([]), '28': videos([]) });
    const save = vi.spyOn(repos.scoring, 'saveItemScores');

    const result = await run();

    expect(scoreLines(lines)).toEqual([
      expect.objectContaining({ status: 'skipped', reason: 'no_items' }),
    ]);
    expect(save).not.toHaveBeenCalled();
    expect(result.counts).toMatchObject({ scores: 0, instant: 0, digest: 0 });
  });

  it('closes the scan as failed when writing the scores fails, keeping the persisted items', async () => {
    const { repos, run } = trendingSetup({ general: videos([video('v1')]), '28': videos([]) });
    vi.spyOn(repos.scoring, 'saveItemScores').mockRejectedValue(new Error('database unavailable'));

    await expect(run()).rejects.toThrow('database unavailable');

    const [scan] = repos.store.scans.values();
    expect(scan).toMatchObject({ status: 'failed', errorSummary: 'Error: database unavailable' });
    expect([...repos.store.items.values()].map((row) => row.item.sourceId).sort()).toEqual([
      'https://vnexpress.net/a1.html',
      'v1',
    ]);
  });

  it('compares a new video with the niche items stored by earlier scans', async () => {
    const replies: ChartReplies = {
      general: videos(Array.from({ length: 29 }, (_, index) => video(`v${index}`))),
      '28': videos([]),
    };
    const { repos, clock, run } = trendingSetup(replies);
    await run();
    replies.general = videos([video('new')]);
    clock.now = new Date('2026-12-15T04:00:00Z');

    await run();

    const newId = [...repos.store.items.values()].find((row) => row.item.sourceId === 'new')?.id;
    const [score] = [...repos.store.itemScores.values()].filter((row) => row.itemId === newId);
    // 29 trending videos from the first scan and this one: enough for the percentile (minimum 30).
    expect(score?.breakdown).toMatchObject({ velocityMethod: 'percentile', sampleSize: 30 });
  });
});
