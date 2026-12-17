import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SCORING_SETTINGS,
  ScoringSettingsError,
  resolveScoringSettings,
} from './scoring-settings';

describe('resolveScoringSettings', () => {
  it('BR-204: returns the spec 003 R2 defaults when there is no override', () => {
    const settings = resolveScoringSettings(undefined);
    expect(settings).toEqual(DEFAULT_SCORING_SETTINGS);
    expect(settings).toEqual({
      weights: { velocity: 0.5, coverage: 0.3, recency: 0.2 },
      maxItemAgeHours: 72,
      percentileWindowDays: 7,
      minPercentileSample: 30,
      coverageCap: 3,
      minAgeHours: 1,
      velocityFullScore: { youtube: 50_000 },
    });
    expect(resolveScoringSettings(null)).toEqual(DEFAULT_SCORING_SETTINGS);
  });

  it('BR-201: does not score items older than 72 hours by default', () => {
    expect(resolveScoringSettings(undefined).maxItemAgeHours).toBe(72);
  });

  it('merges a partial override onto the defaults', () => {
    const settings = resolveScoringSettings({ minPercentileSample: 20, minAgeHours: 0.5 });
    expect(settings.minPercentileSample).toBe(20);
    expect(settings.minAgeHours).toBe(0.5);
    expect(settings.percentileWindowDays).toBe(7);
  });

  it('merges inside weights and velocityFullScore key by key', () => {
    const settings = resolveScoringSettings({
      weights: { velocity: 0.6, coverage: 0.2 },
      velocityFullScore: { threads: 2_000 },
    });
    expect(settings.weights).toEqual({ velocity: 0.6, coverage: 0.2, recency: 0.2 });
    expect(settings.velocityFullScore).toEqual({ youtube: 50_000, threads: 2_000 });
  });

  it('does not let an explicit undefined erase a default', () => {
    const settings = resolveScoringSettings({
      coverageCap: undefined,
      weights: { velocity: undefined },
    });
    expect(settings.coverageCap).toBe(3);
    expect(settings.weights.velocity).toBe(0.5);
  });

  it('BR-204: rejects weights that do not add up to 1, after merging', () => {
    expect(() => resolveScoringSettings({ weights: { velocity: 0.6 } })).toThrow(
      /weights must add up to 1/u,
    );
    expect(() =>
      resolveScoringSettings({ weights: { velocity: 0.1, coverage: 0.2, recency: 0.7 } }),
    ).not.toThrow();
  });

  it('rejects unknown keys and out-of-range values', () => {
    for (const override of [
      { maxAgeHours: 48 },
      { weights: { speed: 0.5 } },
      { velocityFullScore: { tiktok: 10 } },
      { minPercentileSample: 0 },
      { coverageCap: 2.5 },
      { minAgeHours: -1 },
      { velocityFullScore: { youtube: 0 } },
      { weights: { velocity: 1.5, coverage: -0.3, recency: -0.2 } },
      'fast',
    ]) {
      expect(() => resolveScoringSettings(override), JSON.stringify(override)).toThrow(
        ScoringSettingsError,
      );
    }
  });

  it('names the app_settings key in its message', () => {
    expect(() => resolveScoringSettings({ coverageCap: 0 })).toThrow(
      /^Invalid app_settings\.scoring: /u,
    );
  });
});
