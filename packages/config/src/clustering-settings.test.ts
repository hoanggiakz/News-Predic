import { describe, expect, it } from 'vitest';

import {
  ClusteringSettingsError,
  DEFAULT_CLUSTERING_SETTINGS,
  resolveClusteringSettings,
} from './clustering-settings';

describe('resolveClusteringSettings', () => {
  it('returns the spec 004 R3 defaults when there is no override', () => {
    const settings = resolveClusteringSettings(undefined);
    expect(settings).toEqual(DEFAULT_CLUSTERING_SETTINGS);
    expect(settings).toEqual({
      windowHours: 48,
      similarityThreshold: 0.4,
      idfWindowDays: 7,
      mentionWindowHours: 2,
      mentionFullScore: 3,
    });
    expect(resolveClusteringSettings(null)).toEqual(DEFAULT_CLUSTERING_SETTINGS);
  });

  it('BR-207: groups items up to 48 hours apart by default', () => {
    expect(resolveClusteringSettings(undefined).windowHours).toBe(48);
  });

  it('BR-206: counts mentions over the last 2 hours by default', () => {
    expect(resolveClusteringSettings(undefined).mentionWindowHours).toBe(2);
  });

  it('merges a partial override onto the defaults', () => {
    const settings = resolveClusteringSettings({ similarityThreshold: 0.55, mentionFullScore: 5 });
    expect(settings.similarityThreshold).toBe(0.55);
    expect(settings.mentionFullScore).toBe(5);
    expect(settings.windowHours).toBe(48);
  });

  it('does not let an explicit undefined erase a default', () => {
    expect(resolveClusteringSettings({ idfWindowDays: undefined }).idfWindowDays).toBe(7);
  });

  it('accepts the ends of the similarity range', () => {
    expect(resolveClusteringSettings({ similarityThreshold: 0 }).similarityThreshold).toBe(0);
    expect(resolveClusteringSettings({ similarityThreshold: 1 }).similarityThreshold).toBe(1);
  });

  it('rejects a similarity threshold outside 0-1', () => {
    expect(() => resolveClusteringSettings({ similarityThreshold: 1.2 })).toThrow(
      ClusteringSettingsError,
    );
    expect(() => resolveClusteringSettings({ similarityThreshold: -0.1 })).toThrow(
      /similarityThreshold/u,
    );
  });

  it('rejects zero or negative windows and scales', () => {
    for (const override of [
      { windowHours: 0 },
      { idfWindowDays: -1 },
      { mentionWindowHours: 0 },
      { mentionFullScore: -3 },
    ]) {
      expect(() => resolveClusteringSettings(override)).toThrow(ClusteringSettingsError);
    }
  });

  it('rejects fractional hours and days where whole ones are expected', () => {
    expect(() => resolveClusteringSettings({ windowHours: 1.5 })).toThrow(/windowHours/u);
    expect(() => resolveClusteringSettings({ idfWindowDays: 0.5 })).toThrow(/idfWindowDays/u);
  });

  it('rejects unknown keys and values that are not objects', () => {
    expect(() => resolveClusteringSettings({ threshold: 0.4 })).toThrow(/threshold/u);
    expect(() => resolveClusteringSettings('0.4')).toThrow(/Invalid app_settings.clustering/u);
  });
});
