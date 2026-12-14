import { describe, expect, it } from 'vitest';

import {
  SOURCE_FAILING_ALERT_THRESHOLD,
  UNSUPPORTED_CATEGORY_ERROR,
  nextSourceHealth,
  shouldAlertSourceFailing,
  shouldWarnUnsupportedCategory,
  type SourceHealth,
} from './source-health';

const KEY = 'youtube:mostPopular';
const NOW = new Date('2026-12-14T10:00:00Z');

function health(overrides: Partial<SourceHealth> = {}): SourceHealth {
  return {
    sourceKey: KEY,
    consecutiveFailures: 0,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
    ...overrides,
  };
}

describe('nextSourceHealth', () => {
  it('BR-105: a success resets the failure count and records the time', () => {
    const next = nextSourceHealth(
      health({ consecutiveFailures: 2 }),
      KEY,
      { kind: 'success' },
      NOW,
    );
    expect(next.consecutiveFailures).toBe(0);
    expect(next.lastSuccessAt).toEqual(NOW);
  });

  it('BR-105: a failure increments the count and records the error', () => {
    const next = nextSourceHealth(
      health({ consecutiveFailures: 1 }),
      KEY,
      { kind: 'failure', error: 'YoutubeApiError: backendError' },
      NOW,
    );
    expect(next).toMatchObject({
      consecutiveFailures: 2,
      lastFailureAt: NOW,
      lastError: 'YoutubeApiError: backendError',
    });
  });

  it('BR-105: starts from an empty record for a source seen for the first time', () => {
    const next = nextSourceHealth(null, KEY, { kind: 'failure', error: 'timeout' }, NOW);
    expect(next).toEqual(
      health({ consecutiveFailures: 1, lastFailureAt: NOW, lastError: 'timeout' }),
    );
  });

  it('BR-105: an unsupported category is not counted as a failure', () => {
    const key = 'youtube:mostPopular:26';
    const next = nextSourceHealth(
      health({ sourceKey: key, consecutiveFailures: 0 }),
      key,
      { kind: 'unsupported_category' },
      NOW,
    );
    expect(next.consecutiveFailures).toBe(0);
    expect(next.lastError).toBe(UNSUPPORTED_CATEGORY_ERROR);
    expect(next.lastFailureAt).toEqual(NOW);
  });
});

describe('shouldAlertSourceFailing', () => {
  it('BR-105: alerts from the third failure in a row, not before', () => {
    let state: SourceHealth | null = null;
    const alerts: boolean[] = [];
    for (let run = 0; run < 4; run += 1) {
      state = nextSourceHealth(state, KEY, { kind: 'failure', error: 'x' }, NOW);
      alerts.push(shouldAlertSourceFailing(state));
    }
    expect(SOURCE_FAILING_ALERT_THRESHOLD).toBe(3);
    expect(alerts).toEqual([false, false, true, true]);
  });

  it('BR-105: a success between failures restarts the count', () => {
    let state = nextSourceHealth(null, KEY, { kind: 'failure', error: 'x' }, NOW);
    state = nextSourceHealth(state, KEY, { kind: 'failure', error: 'x' }, NOW);
    state = nextSourceHealth(state, KEY, { kind: 'success' }, NOW);
    state = nextSourceHealth(state, KEY, { kind: 'failure', error: 'x' }, NOW);
    expect(shouldAlertSourceFailing(state)).toBe(false);
  });
});

describe('shouldWarnUnsupportedCategory', () => {
  const marked = (lastFailureAt: Date) =>
    health({ lastError: UNSUPPORTED_CATEGORY_ERROR, lastFailureAt });

  it('warns the first time a category is found unsupported', () => {
    expect(shouldWarnUnsupportedCategory(null, NOW)).toBe(true);
    expect(shouldWarnUnsupportedCategory(health(), NOW)).toBe(true);
  });

  it('does not warn again on the same quota day', () => {
    expect(shouldWarnUnsupportedCategory(marked(new Date('2026-12-14T09:00:00Z')), NOW)).toBe(
      false,
    );
  });

  it('BR-102: warns again once the quota day (Los Angeles) has changed', () => {
    // 07:30 UTC is still 2026-12-13 in Los Angeles; 10:00 UTC is 2026-12-14.
    expect(shouldWarnUnsupportedCategory(marked(new Date('2026-12-14T07:30:00Z')), NOW)).toBe(true);
  });

  it('warns when the last error was a real failure rather than the unsupported marker', () => {
    const failed = health({
      lastError: 'timeout',
      lastFailureAt: new Date('2026-12-14T09:00:00Z'),
    });
    expect(shouldWarnUnsupportedCategory(failed, NOW)).toBe(true);
  });
});
