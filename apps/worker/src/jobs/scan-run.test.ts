import { RssFormatError, RssHttpError } from '@htr/sources';
import { describe, expect, it } from 'vitest';

import { article, articles, fakeRss, niche, scanHarness } from '../../tests/scan-fakes';

import { ScanCollector } from './collector';
import { withScan, type ScanJobResult } from './scan-run';

const FEED_OK = 'https://bao-thu.vn/rss/tin-moi.rss';
const FEED_GONE = 'https://bao-thu.vn/rss/da-xoa.rss';
const SETTINGS = { requestTimeoutMs: 10_000, minRequestIntervalMs: 0, maxResponseBytes: 1_000 };

function setup(replies: Parameters<typeof fakeRss>[0]) {
  const rss = fakeRss(replies);
  const harness = scanHarness('scan-trending', null, { niches: [niche('cong-nghe')] });
  const fetchFeed = (url: string) => () =>
    rss.fetchFeed({ url, settings: SETTINGS, kind: 'feed', feedName: 'Báo thử' });
  return { ...harness, rss, fetchFeed };
}

describe('ScanRun.callRss', () => {
  it('BR-105: counts a feed that cannot be read as a failed call and lets the others carry on', async () => {
    const { repos, deps, fetchFeed } = setup({
      [FEED_GONE]: new RssHttpError(404, 'not_found'),
      [FEED_OK]: articles([article('https://bao-thu.vn/a1')]),
    });
    const collector = new ScanCollector([]);

    const result: ScanJobResult = await withScan('scan-trending', deps, async (run) => {
      const gone = await run.callRss(fetchFeed(FEED_GONE));
      const ok = await run.callRss(fetchFeed(FEED_OK));
      expect(gone).toMatchObject({ ok: false, error: { name: 'RssHttpError', status: 404 } });
      if (ok.ok) collector.addItems(ok.value, `rss:${FEED_OK}`);
      return run.finish(collector, {}, []);
    });

    expect(result).toMatchObject({ status: 'partial', unitsUsed: 0 });
    expect(result.counts.failedCalls).toBe(1);
    expect(repos.store.scans.get(result.scanId)?.errorSummary).toBe(
      'RssHttpError: RSS request failed with HTTP 404 (not_found)',
    );
  });

  it('BR-105: writes no quota_usage row for a feed, whether it is read or not', async () => {
    const { repos, deps, fetchFeed } = setup({
      [FEED_GONE]: new RssFormatError('not_rss'),
      [FEED_OK]: articles([article('https://bao-thu.vn/a1')]),
    });

    await withScan('scan-trending', deps, async (run) => {
      await run.callRss(fetchFeed(FEED_GONE));
      await run.callRss(fetchFeed(FEED_OK));
      expect(run.failedCalls).toBe(1);
      expect(run.unitsUsed).toBe(0);
      return run.finish(new ScanCollector([]), {}, []);
    });

    expect(repos.store.quotaUsage).toEqual([]);
  });

  it('rethrows an error that is not a feed failure and closes the scan as failed', async () => {
    const { repos, deps } = setup({});

    const scan = withScan('scan-trending', deps, async (run) => {
      await run.callRss(() => Promise.reject(new TypeError('bug in the caller')));
      return run.finish(new ScanCollector([]), {}, []);
    });

    await expect(scan).rejects.toThrow('bug in the caller');
    const [row] = [...repos.store.scans.values()];
    expect(row).toMatchObject({ status: 'failed', errorSummary: 'TypeError: bug in the caller' });
  });
});
