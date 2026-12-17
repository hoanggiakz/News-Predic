import { DEFAULT_SCORING_SETTINGS } from '@htr/config';
import { createInMemoryRepositories } from '@htr/db/testing';
import { describe, expect, it } from 'vitest';

import { niche } from '../../tests/scan-fakes';

import { ScanConfigError, loadScanConfig, nicheHotThresholds } from './scan-config';

describe('loadScanConfig', () => {
  it('BR-204, BR-205: uses the default scoring settings and 80/50 when app_settings has neither', async () => {
    const { nicheConfig } = createInMemoryRepositories({ niches: [niche('tech')] });

    const config = await loadScanConfig(nicheConfig);

    expect(config.scoring).toEqual(DEFAULT_SCORING_SETTINGS);
    expect(config.thresholds).toEqual({ instant: 80, digest: 50 });
  });

  it('reads app_settings.scoring and app_settings.thresholds', async () => {
    const { nicheConfig } = createInMemoryRepositories({
      niches: [niche('tech')],
      appSettings: {
        scoring: { minPercentileSample: 20 },
        thresholds: { instant: 90, digest: 60 },
      },
    });

    const config = await loadScanConfig(nicheConfig);

    expect(config.scoring.minPercentileSample).toBe(20);
    expect(config.thresholds).toEqual({ instant: 90, digest: 60 });
  });

  it.each([
    ['scoring', { weights: { velocity: 0.9 } }, /^Invalid app_settings\.scoring: /],
    ['thresholds', { instant: 50, digest: 50 }, /^Invalid app_settings\.thresholds: /],
  ])('rejects an invalid app_settings.%s as a config error', async (key, value, message) => {
    const { nicheConfig } = createInMemoryRepositories({
      niches: [niche('tech')],
      appSettings: { [key]: value },
    });

    const load = loadScanConfig(nicheConfig);

    await expect(load).rejects.toThrow(ScanConfigError);
    await expect(load).rejects.toThrow(message);
  });

  it('BR-205: rejects a niche whose merged thresholds put digest at or above instant', async () => {
    const { nicheConfig } = createInMemoryRepositories({
      niches: [niche('tech', { thresholdDigest: 85 })],
    });

    await expect(loadScanConfig(nicheConfig)).rejects.toThrow(
      'Invalid thresholds of niche tech: instant (80) must be greater than digest (85)',
    );
  });
});

describe('nicheHotThresholds', () => {
  it('BR-205: takes the niche side when set and the default side otherwise', () => {
    const defaults = { instant: 80, digest: 50 };
    expect(nicheHotThresholds(niche('tech', { thresholdInstant: 90 }), defaults)).toEqual({
      instant: 90,
      digest: 50,
    });
    expect(nicheHotThresholds(niche('tech'), defaults)).toEqual(defaults);
  });
});
