import { describe, expect, it } from 'vitest';

import {
  YOUTUBE_OPERATION_COSTS,
  canSearchKeyword,
  canSpend,
  getQuotaDate,
  type CanSpendInput,
} from './quota';

// BR-102 and BR-103 defaults; the real values come from config at run time.
const DAILY_LIMIT = 10_000;
const STOP_THRESHOLD = 0.9;
const MAX_SEARCHES_PER_KEYWORD = 2;

describe('getQuotaDate', () => {
  it('BR-102: winter (PST): the quota day changes at 08:00 UTC', () => {
    expect(getQuotaDate(new Date('2026-12-14T07:59:00Z'))).toBe('2026-12-13');
    expect(getQuotaDate(new Date('2026-12-14T08:00:00Z'))).toBe('2026-12-14');
  });

  it('BR-102: summer (PDT): 07:59 and 08:00 UTC fall on the same quota day', () => {
    expect(getQuotaDate(new Date('2026-07-14T07:59:00Z'))).toBe('2026-07-14');
    expect(getQuotaDate(new Date('2026-07-14T08:00:00Z'))).toBe('2026-07-14');
  });

  it('BR-102: summer (PDT): the quota day changes at 07:00 UTC', () => {
    expect(getQuotaDate(new Date('2026-07-14T06:59:59Z'))).toBe('2026-07-13');
    expect(getQuotaDate(new Date('2026-07-14T07:00:00Z'))).toBe('2026-07-14');
  });

  it('BR-102: is a day behind Vietnam in the Vietnamese morning', () => {
    // 2026-12-14 09:00 in Ho Chi Minh City is still 2026-12-13 in Los Angeles.
    expect(getQuotaDate(new Date('2026-12-14T02:00:00Z'))).toBe('2026-12-13');
  });
});

describe('canSpend', () => {
  function input(overrides: Partial<CanSpendInput>): CanSpendInput {
    return {
      usedToday: 0,
      cost: YOUTUBE_OPERATION_COSTS['search.list'],
      dailyLimit: DAILY_LIMIT,
      operation: 'search.list',
      stopThreshold: STOP_THRESHOLD,
      ...overrides,
    };
  }

  it('uses the API unit costs', () => {
    expect(YOUTUBE_OPERATION_COSTS).toEqual({ 'videos.list': 1, 'search.list': 100 });
  });

  it('BR-102: search.list is allowed up to exactly 90% of the daily quota', () => {
    expect(canSpend(input({ usedToday: 8_900 }))).toBe(true);
  });

  it('BR-102: search.list is blocked once it would pass 90% of the daily quota', () => {
    expect(canSpend(input({ usedToday: 8_901 }))).toBe(false);
    expect(canSpend(input({ usedToday: 9_000 }))).toBe(false);
  });

  it('BR-102: videos.list keeps running past 90% until the full daily quota', () => {
    const videos = {
      operation: 'videos.list',
      cost: YOUTUBE_OPERATION_COSTS['videos.list'],
    } as const;
    expect(canSpend(input({ ...videos, usedToday: 9_500 }))).toBe(true);
    expect(canSpend(input({ ...videos, usedToday: 9_999 }))).toBe(true);
    expect(canSpend(input({ ...videos, usedToday: 10_000 }))).toBe(false);
  });

  it('BR-102: a threshold whose float product falls just below an integer still reaches it', () => {
    // 100 × 0.29 is 28.999… in floating point; the intended ceiling is 29 units.
    expect(canSpend(input({ dailyLimit: 100, stopThreshold: 0.29, usedToday: 28, cost: 1 }))).toBe(
      true,
    );
    expect(canSpend(input({ dailyLimit: 100, stopThreshold: 0.29, usedToday: 29, cost: 1 }))).toBe(
      false,
    );
  });

  it('BR-102: follows the configured limit and threshold', () => {
    expect(canSpend(input({ dailyLimit: 1_000, stopThreshold: 0.5, usedToday: 400 }))).toBe(true);
    expect(canSpend(input({ dailyLimit: 1_000, stopThreshold: 0.5, usedToday: 401 }))).toBe(false);
  });
});

describe('canSearchKeyword', () => {
  it('BR-103: allows the first and second search of a keyword in a day', () => {
    expect(canSearchKeyword({ searchesToday: 0, maxPerDay: MAX_SEARCHES_PER_KEYWORD })).toBe(true);
    expect(canSearchKeyword({ searchesToday: 1, maxPerDay: MAX_SEARCHES_PER_KEYWORD })).toBe(true);
  });

  it('BR-103: blocks the third search of a keyword in a day', () => {
    expect(canSearchKeyword({ searchesToday: 2, maxPerDay: MAX_SEARCHES_PER_KEYWORD })).toBe(false);
  });
});
