import { describe, expect, it } from 'vitest';

import { CliUsageError, DRY_RUN_JOBS, JOB_NAMES, buildJobLog, parseCliArgs } from './jobs';

describe('parseCliArgs', () => {
  it.each(JOB_NAMES)('accepts the job "%s"', (job) => {
    expect(parseCliArgs([job])).toEqual({ job, dryRun: false });
  });

  it.each(DRY_RUN_JOBS)('accepts --dry-run with "%s"', (job) => {
    expect(parseCliArgs([job, '--dry-run'])).toEqual({ job, dryRun: true });
  });

  it.each(['send-digest', 'cleanup'])(
    'rejects --dry-run with "%s", which has no dry run',
    (job) => {
      expect(() => parseCliArgs([job, '--dry-run'])).toThrow(
        /--dry-run is only valid for scan-trending, scan-niche/,
      );
    },
  );

  it('rejects an unknown job and lists the valid ones', () => {
    expect(() => parseCliArgs(['scan-all'])).toThrow(CliUsageError);
    expect(() => parseCliArgs(['scan-all'])).toThrow(
      'Unknown job "scan-all". Valid jobs: scan-trending, scan-niche, send-digest, cleanup',
    );
  });

  it('rejects a missing job name', () => {
    expect(() => parseCliArgs([])).toThrow(/Missing job name. Valid jobs:/);
  });

  it('rejects an unknown flag', () => {
    expect(() => parseCliArgs(['scan-trending', '--force'])).toThrow(CliUsageError);
  });

  it('rejects extra positional arguments', () => {
    expect(() => parseCliArgs(['scan-trending', 'scan-niche'])).toThrow(/Unexpected arguments/);
  });
});

describe('buildJobLog', () => {
  it('BR-504: logs job, status, UTC start time and duration', () => {
    const startedAt = new Date('2026-12-13T01:07:00.000Z');
    const finishedAt = new Date('2026-12-13T01:07:00.250Z');

    expect(buildJobLog('send-digest', 'noop', startedAt, finishedAt)).toEqual({
      job: 'send-digest',
      status: 'noop',
      startedAt: '2026-12-13T01:07:00.000Z',
      durationMs: 250,
    });
  });
});
