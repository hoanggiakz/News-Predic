import { describe, expect, it } from 'vitest';

import { parseIsoDuration } from './iso-duration';

describe('parseIsoDuration', () => {
  it('reads hours, minutes and seconds', () => {
    expect(parseIsoDuration('PT1H2M3S')).toBe(3_723);
  });

  it('reads any subset of the time parts', () => {
    expect(parseIsoDuration('PT45S')).toBe(45);
    expect(parseIsoDuration('PT15M')).toBe(900);
    expect(parseIsoDuration('PT2H')).toBe(7_200);
    expect(parseIsoDuration('PT1H30S')).toBe(3_630);
  });

  it('reads days and weeks, which long live streams can reach', () => {
    expect(parseIsoDuration('P1DT2H3M4S')).toBe(93_784);
    expect(parseIsoDuration('P1W')).toBe(604_800);
  });

  it('reads zero durations', () => {
    expect(parseIsoDuration('PT0S')).toBe(0);
    expect(parseIsoDuration('P0D')).toBe(0);
  });

  it('returns null for anything that is not an exact duration', () => {
    for (const value of [
      '',
      'P',
      'PT',
      'P1Y',
      'P1M',
      'PT1.5S',
      '1H2M',
      'pt1h',
      'PT1S2M',
      ' PT1S',
      'PT-1S',
    ]) {
      expect(parseIsoDuration(value), value).toBeNull();
    }
  });
});
