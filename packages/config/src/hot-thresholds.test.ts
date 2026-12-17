import { describe, expect, it } from 'vitest';

import {
  DEFAULT_HOT_THRESHOLDS,
  HotThresholdsError,
  effectiveThresholds,
  resolveHotThresholds,
} from './hot-thresholds';

describe('resolveHotThresholds', () => {
  it('BR-205: falls back to 80/50 when app_settings.thresholds is missing', () => {
    expect(DEFAULT_HOT_THRESHOLDS).toEqual({ instant: 80, digest: 50 });
    expect(resolveHotThresholds(undefined)).toEqual({ instant: 80, digest: 50 });
    expect(resolveHotThresholds(null)).toEqual({ instant: 80, digest: 50 });
  });

  it('BR-205: uses a valid stored value', () => {
    expect(resolveHotThresholds({ instant: 90, digest: 60 })).toEqual({ instant: 90, digest: 60 });
  });

  it('BR-205: fills a missing side from the defaults', () => {
    expect(resolveHotThresholds({ digest: 40 })).toEqual({ instant: 80, digest: 40 });
    expect(resolveHotThresholds({ instant: 95 })).toEqual({ instant: 95, digest: 50 });
  });

  it.each([
    [50, 50],
    [40, 60],
  ])('BR-205: rejects instant=%i, digest=%i', (instant, digest) => {
    expect(() => resolveHotThresholds({ instant, digest })).toThrow(HotThresholdsError);
    expect(() => resolveHotThresholds({ instant, digest })).toThrow(
      `thresholds.instant (${instant}) must be greater than thresholds.digest (${digest})`,
    );
  });

  it('BR-205: rejects a merged pair that breaks the order', () => {
    expect(() => resolveHotThresholds({ digest: 85 })).toThrow(HotThresholdsError);
  });

  it.each([{ instant: 101, digest: 50 }, { instant: 80, digest: -1 }, { instant: 80.5 }])(
    'BR-205: rejects scores outside 0–100 or not whole: %o',
    (value) => {
      expect(() => resolveHotThresholds(value)).toThrow(/^Invalid app_settings\.thresholds: /);
    },
  );

  it('rejects unknown keys and non-objects', () => {
    expect(() => resolveHotThresholds({ instant: 80, digest: 50, alert: 90 })).toThrow(
      HotThresholdsError,
    );
    expect(() => resolveHotThresholds(80)).toThrow(HotThresholdsError);
  });
});

describe('effectiveThresholds', () => {
  it('BR-205: each side falls back on its own, null meaning unset', () => {
    const defaults = { instant: 80, digest: 50 };
    expect(effectiveThresholds(defaults, { instant: 70, digest: null })).toEqual({
      instant: 70,
      digest: 50,
    });
    expect(effectiveThresholds(defaults, null)).toEqual(defaults);
  });
});
