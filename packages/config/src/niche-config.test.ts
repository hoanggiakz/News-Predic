import { describe, expect, it } from 'vitest';

import {
  DEFAULT_QUOTA_LIMITS,
  createNicheConfigSchema,
  estimateSearchQuotaUnits,
  nicheConfigSchema,
  nicheSchema,
} from './niche-config';

type Priority = 'high' | 'normal';

function niche(slug: string, priorities: Priority[] = [], overrides: Record<string, unknown> = {}) {
  return {
    slug,
    name: slug,
    enabled: true,
    youtube: { categoryIds: [] },
    keywords: priorities.map((priority, index) => ({ term: `${slug} ${index}`, priority })),
    excludeKeywords: [],
    rss: [],
    ...overrides,
  };
}

function config(niches: unknown[], defaults: Record<string, unknown> = {}) {
  return {
    version: 1,
    defaults: {
      thresholds: { instant: 80, digest: 50 },
      relevanceMin: 0.7,
      excludeKeywords: [],
      ...defaults,
    },
    niches,
  };
}

function validConfig() {
  return config([niche('trending'), niche('auto', ['high', 'high', 'normal'])]);
}

function issueMessages(input: unknown, schema = nicheConfigSchema): string[] {
  const result = schema.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
}

describe('nicheConfigSchema', () => {
  it('accepts a valid config', () => {
    expect(issueMessages(validConfig())).toEqual([]);
  });

  it('rejects unknown fields so typos in the seed file do not pass silently', () => {
    const input = config([niche('trending', [], { keyword: [] })]);
    expect(issueMessages(input).join('\n')).toMatch(/keyword/);
  });

  it('BR-603: rejects a duplicate slug', () => {
    const input = config([niche('trending'), niche('auto'), niche('auto')]);
    expect(issueMessages(input)).toEqual(['niches.2.slug: duplicate slug "auto"']);
  });

  it.each(['Auto', 'real_estate', 'real estate', '-auto', 'auto-', 'xe-điện'])(
    'BR-603: rejects slug "%s" that is not kebab-case',
    (slug) => {
      const input = config([niche('trending'), niche(slug)]);
      expect(issueMessages(input)).toEqual(['niches.1.slug: slug must be lowercase kebab-case']);
    },
  );

  it('requires a trending niche', () => {
    expect(issueMessages(config([niche('auto')]))).toEqual([
      'niches: exactly one niche must have slug "trending", found 0',
    ]);
  });

  it('rejects a second trending niche', () => {
    const messages = issueMessages(config([niche('trending'), niche('trending')]));
    expect(messages).toContain('niches: exactly one niche must have slug "trending", found 2');
  });

  it('BR-103: rejects 4 high-priority keywords in one niche', () => {
    const input = config([niche('trending'), niche('auto', ['high', 'high', 'high', 'high'])]);
    expect(issueMessages(input)).toEqual([
      'niches.1.keywords: at most 3 high-priority keywords per niche, found 4',
    ]);
  });

  it('BR-103: rejects a config whose planned search quota exceeds 50% of the daily quota', () => {
    // 9 niches x 3 high keywords x 2 searches/day x 100 units = 5,400 > 5,000.
    const niches = Array.from({ length: 9 }, (_, i) =>
      niche(`niche-${i}`, ['high', 'high', 'high']),
    );
    const input = config([niche('trending'), ...niches]);
    expect(issueMessages(input)).toEqual([
      'niches: planned search.list quota 5400 units/day exceeds budget 5000',
    ]);
  });

  it('BR-103: does not count disabled niches toward the quota budget', () => {
    const niches = Array.from({ length: 9 }, (_, i) =>
      niche(`niche-${i}`, ['high', 'high', 'high'], { enabled: i !== 0 }),
    );
    expect(issueMessages(config([niche('trending'), ...niches]))).toEqual([]);
  });

  it('BR-103: takes quota limits as parameters', () => {
    const schema = createNicheConfigSchema({
      ...DEFAULT_QUOTA_LIMITS,
      youtubeDailyQuotaUnits: 1_000,
    });
    // 3 high keywords x 2 x 100 = 600 > 1,000 x 50%.
    const input = config([niche('trending'), niche('auto', ['high', 'high', 'high'])]);
    expect(issueMessages(input, schema)).toEqual([
      'niches: planned search.list quota 600 units/day exceeds budget 500',
    ]);
  });

  it('rejects an RSS feed that is not https', () => {
    const rss = [{ name: 'Feed', url: 'http://example.com/feed.rss' }];
    const input = config([niche('trending', [], { rss })]);
    expect(issueMessages(input)).toEqual(['niches.0.rss.0.url: Invalid URL']);
  });

  it.each([
    [80, 80],
    [50, 80],
  ])('BR-205: rejects default thresholds instant=%i, digest=%i', (instant, digest) => {
    const input = config([niche('trending')], { thresholds: { instant, digest } });
    expect(issueMessages(input)).toEqual([
      `defaults.thresholds: thresholds.instant (${instant}) must be greater than thresholds.digest (${digest})`,
    ]);
  });

  it('BR-205: rejects a niche override that puts instant at or below the default digest', () => {
    const input = config([niche('trending'), niche('auto', [], { thresholds: { instant: 50 } })]);
    expect(issueMessages(input)).toEqual([
      'niches.1.thresholds: thresholds.instant (50) must be greater than thresholds.digest (50)',
    ]);
  });

  it('BR-205: rejects a niche override with both sides out of order', () => {
    const thresholds = { instant: 60, digest: 70 };
    const input = config([niche('trending'), niche('auto', [], { thresholds })]);
    expect(issueMessages(input)).toEqual([
      'niches.1.thresholds: thresholds.instant (60) must be greater than thresholds.digest (70)',
    ]);
  });
});

describe('nicheSchema', () => {
  it('validates a single niche on its own (dashboard form, screens.md S5)', () => {
    expect(nicheSchema.safeParse(niche('auto', ['high'])).success).toBe(true);
    expect(nicheSchema.safeParse(niche('Auto')).success).toBe(false);
  });
});

describe('estimateSearchQuotaUnits', () => {
  it('BR-103: counts high keywords x searches per day x search.list cost for enabled niches', () => {
    const niches = [
      niche('auto', ['high', 'high', 'normal']),
      niche('tech', ['high'], { enabled: false }),
    ];
    expect(estimateSearchQuotaUnits(niches)).toBe(400);
  });
});
