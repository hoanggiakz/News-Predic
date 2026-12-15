import { describe, expect, it } from 'vitest';

import { createJobLogger, describeError } from './logger';

const START = new Date('2026-12-15T01:00:00.000Z');

function setup(dryRun = false) {
  const lines: string[] = [];
  const logger = createJobLogger({
    job: 'scan-trending',
    dryRun,
    write: (line) => lines.push(line),
    now: () => new Date('2026-12-15T01:00:01.250Z'),
  });
  const parsed = (): unknown[] => lines.map((line): unknown => JSON.parse(line));
  return { logger, lines, parsed };
}

describe('createJobLogger', () => {
  it('spec 001 R11: writes each step as one JSON line with job, scanId, step, status, durationMs, counts, unitsUsed', () => {
    const { logger, lines, parsed } = setup();
    logger.setScanId('scan-1');

    logger.step({
      step: 'fetch_trending',
      status: 'succeeded',
      startedAt: START,
      counts: { videos: 100, invalid: 1 },
      unitsUsed: 2,
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]?.endsWith('\n')).toBe(true);
    expect(lines[0]?.trimEnd()).not.toContain('\n');
    expect(parsed()).toEqual([
      {
        job: 'scan-trending',
        scanId: 'scan-1',
        step: 'fetch_trending',
        status: 'succeeded',
        durationMs: 1250,
        counts: { videos: 100, invalid: 1 },
        unitsUsed: 2,
      },
    ]);
  });

  it('spec 001 R6: logs why a step was skipped and what it worked on', () => {
    const { logger, parsed } = setup();

    logger.step({
      step: 'search',
      status: 'skipped',
      startedAt: START,
      reason: 'keyword_limit',
      detail: { keyword: 'xe điện' },
    });

    expect(parsed()[0]).toMatchObject({
      scanId: null,
      step: 'search',
      status: 'skipped',
      reason: 'keyword_limit',
      detail: { keyword: 'xe điện' },
      counts: {},
      unitsUsed: 0,
    });
  });

  it('ends a job with one summary line', () => {
    const { logger, parsed } = setup(true);
    logger.setScanId('scan-1');

    logger.summary({ status: 'partial', startedAt: START, counts: { items: 40 }, unitsUsed: 105 });

    expect(parsed()).toEqual([
      {
        job: 'scan-trending',
        scanId: 'scan-1',
        step: 'summary',
        status: 'partial',
        dryRun: true,
        durationMs: 1250,
        counts: { items: 40 },
        unitsUsed: 105,
      },
    ]);
  });

  it('BR-105: logs a source_failing alert with the source key', () => {
    const { logger, parsed } = setup();

    logger.alertSourceFailing('youtube:mostPopular', 3);

    expect(parsed()[0]).toMatchObject({
      alert: 'source_failing',
      sourceKey: 'youtube:mostPopular',
      consecutiveFailures: 3,
    });
  });
});

describe('describeError', () => {
  it('BR-503: keeps only the name, reason and message of an error', () => {
    const error = Object.assign(
      new Error('YouTube videos.list failed with HTTP 400 (keyInvalid)'),
      {
        name: 'YoutubeApiError',
        reason: 'keyInvalid',
        url: 'https://www.googleapis.com/youtube/v3/videos?key=should-not-appear',
      },
    );

    expect(describeError(error)).toEqual({
      name: 'YoutubeApiError',
      reason: 'keyInvalid',
      message: 'YouTube videos.list failed with HTTP 400 (keyInvalid)',
    });
  });

  it('handles errors without a reason and values that are not errors', () => {
    expect(describeError(new TypeError('boom'))).toEqual({ name: 'TypeError', message: 'boom' });
    expect(describeError('plain')).toEqual({ name: 'Error', message: 'plain' });
  });
});
