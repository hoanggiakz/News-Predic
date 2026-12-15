import { fileURLToPath } from 'node:url';

import { loadNicheConfig } from '@htr/config/node';
import { describe, expect, it } from 'vitest';

import { createInMemoryRepositories } from '../testing/in-memory-repositories';

import {
  isEmptySeedPlan,
  planNicheSeed,
  seedStateFromConfig,
  summarizeSeedPlan,
} from './plan-niche-seed';
import type { SeedNiche, SeedState } from './types';

const SEED_FILE = fileURLToPath(new URL('../../../../config/seed/niches.yaml', import.meta.url));

const niche = (slug: string, overrides: Partial<SeedNiche> = {}): SeedNiche => ({
  slug,
  name: slug,
  enabled: true,
  youtubeCategoryIds: [],
  thresholdInstant: null,
  thresholdDigest: null,
  keywords: [],
  rssFeeds: [],
  ...overrides,
});

const settings = {
  thresholds: { instant: 80, digest: 50 },
  relevanceMin: 0.7,
  excludeKeywords: ['casino'],
};

const state = (
  niches: SeedNiche[],
  appSettings: SeedState['appSettings'] = settings,
): SeedState => ({
  niches,
  appSettings,
});

/** Applies `desired` to the fake database and returns the plan that was applied. */
async function seed(repos: ReturnType<typeof createInMemoryRepositories>, desired: SeedState) {
  const plan = planNicheSeed(await repos.nicheSeed.loadSeedState(), desired);
  await repos.nicheSeed.applySeed(plan);
  return plan;
}

async function replan(repos: ReturnType<typeof createInMemoryRepositories>, desired: SeedState) {
  return planNicheSeed(await repos.nicheSeed.loadSeedState(), desired);
}

describe('planNicheSeed', () => {
  it('BR-601: on an empty database creates every niche, keyword, feed and setting of the YAML', async () => {
    const config = await loadNicheConfig(SEED_FILE);
    const desired = seedStateFromConfig(config);

    const plan = planNicheSeed(state([], {}), desired);

    expect(plan.createNiches.map((n) => n.slug)).toEqual(config.niches.map((n) => n.slug).sort());
    const keywordCount = config.niches.reduce(
      (sum, n) => sum + n.keywords.length + n.excludeKeywords.length,
      0,
    );
    expect(plan.addKeywords).toHaveLength(keywordCount);
    expect(plan.addRssFeeds).toHaveLength(config.niches.reduce((sum, n) => sum + n.rss.length, 0));
    expect(plan.upsertAppSettings.map((s) => s.key)).toEqual([
      'excludeKeywords',
      'relevanceMin',
      'thresholds',
    ]);
    expect(summarizeSeedPlan(plan)).toEqual({
      created: config.niches.length,
      updated: 0,
      disabled: 0,
      appSettings: 3,
    });
  });

  it('BR-601: applying the plan and planning again gives no change (idempotent)', async () => {
    const repos = createInMemoryRepositories();
    const desired = seedStateFromConfig(await loadNicheConfig(SEED_FILE));

    await seed(repos, desired);
    const second = await replan(repos, desired);

    expect(isEmptySeedPlan(second)).toBe(true);
    expect(summarizeSeedPlan(second)).toEqual({
      created: 0,
      updated: 0,
      disabled: 0,
      appSettings: 0,
    });
  });

  it('BR-603: a niche gone from the YAML is disabled, keeps its keywords and is not deleted', async () => {
    const repos = createInMemoryRepositories();
    const beauty = niche('beauty', {
      keywords: [{ term: 'son môi', kind: 'include', priority: 'high' }],
    });
    await seed(repos, state([niche('trending'), beauty]));

    const plan = await seed(repos, state([niche('trending')]));

    expect(plan.disableNiches).toEqual(['beauty']);
    expect(plan.removeKeywords).toEqual([]);
    const stored = (await repos.nicheSeed.loadSeedState()).niches.find((n) => n.slug === 'beauty');
    expect(stored).toMatchObject({ enabled: false, keywords: beauty.keywords });
    expect(isEmptySeedPlan(await replan(repos, state([niche('trending')])))).toBe(true);
  });

  it('BR-603: a disabled niche that returns to the YAML is enabled again', async () => {
    const repos = createInMemoryRepositories();
    await seed(repos, state([niche('beauty')]));
    await seed(repos, state([]));

    const plan = await seed(repos, state([niche('beauty')]));

    expect(plan.createNiches).toEqual([]);
    expect(plan.updateNiches.map((n) => [n.slug, n.enabled])).toEqual([['beauty', true]]);
  });

  it('syncs keywords and feeds with the YAML: add, remove and change priority or name', async () => {
    const repos = createInMemoryRepositories();
    await seed(
      repos,
      state([
        niche('auto', {
          keywords: [
            { term: 'xe điện', kind: 'include', priority: 'normal' },
            { term: 'giá xe', kind: 'include', priority: 'high' },
            { term: 'xe đồ chơi', kind: 'exclude', priority: 'normal' },
          ],
          rssFeeds: [
            { name: 'Old name', url: 'https://example.com/a.rss', enabled: true },
            { name: 'Gone', url: 'https://example.com/b.rss', enabled: true },
          ],
        }),
      ]),
    );
    const desired = state([
      niche('auto', {
        keywords: [
          { term: 'xe điện', kind: 'include', priority: 'high' },
          { term: 'VinFast', kind: 'include', priority: 'normal' },
          { term: 'xe đồ chơi', kind: 'exclude', priority: 'normal' },
        ],
        rssFeeds: [
          { name: 'New name', url: 'https://example.com/a.rss', enabled: true },
          { name: 'Added', url: 'https://example.com/c.rss', enabled: true },
        ],
      }),
    ]);

    const plan = await seed(repos, desired);

    expect(plan.updateKeywords).toEqual([
      { slug: 'auto', term: 'xe điện', kind: 'include', priority: 'high' },
    ]);
    expect(plan.addKeywords.map((k) => k.term)).toEqual(['VinFast']);
    expect(plan.removeKeywords).toEqual([{ slug: 'auto', term: 'giá xe', kind: 'include' }]);
    expect(plan.updateRssFeeds.map((f) => f.name)).toEqual(['New name']);
    expect(plan.addRssFeeds.map((f) => f.url)).toEqual(['https://example.com/c.rss']);
    expect(plan.removeRssFeeds).toEqual([{ slug: 'auto', url: 'https://example.com/b.rss' }]);
    expect(summarizeSeedPlan(plan)).toMatchObject({ created: 0, updated: 1 });
    expect(isEmptySeedPlan(await replan(repos, desired))).toBe(true);
  });

  it('updates the fields of an existing niche: name, categories and thresholds', async () => {
    const repos = createInMemoryRepositories();
    await seed(repos, state([niche('auto')]));

    const plan = await seed(
      repos,
      state([niche('auto', { name: 'Xe', youtubeCategoryIds: ['2'], thresholdInstant: 85 })]),
    );

    expect(plan.updateNiches).toEqual([
      {
        slug: 'auto',
        name: 'Xe',
        enabled: true,
        youtubeCategoryIds: ['2'],
        thresholdInstant: 85,
        thresholdDigest: null,
      },
    ]);
  });

  it('writes only the app settings that changed and never touches other keys', async () => {
    const repos = createInMemoryRepositories({
      appSettings: { ...settings, youtube: { trendingPages: 3 } },
    });

    const plan = await seed(repos, state([], { ...settings, relevanceMin: 0.75 }));

    expect(plan.upsertAppSettings).toEqual([{ key: 'relevanceMin', value: 0.75 }]);
    expect((await repos.nicheSeed.loadSeedState()).appSettings).toMatchObject({
      youtube: { trendingPages: 3 },
    });
  });

  it('treats settings with the same content as equal whatever their key order', () => {
    const current = state([], { thresholds: { digest: 50, instant: 80 } });

    expect(
      planNicheSeed(current, state([], { thresholds: { instant: 80, digest: 50 } }))
        .upsertAppSettings,
    ).toEqual([]);
  });
});

describe('seedStateFromConfig', () => {
  it('BR-601: refuses a keyword repeated in one niche, which the database would reject', async () => {
    const config = await loadNicheConfig(SEED_FILE);
    const [first] = config.niches;
    if (!first) throw new Error('seed file has no niches');
    const repeated = { ...config, niches: [{ ...first, excludeKeywords: ['spam', 'spam'] }] };

    expect(() => seedStateFromConfig(repeated)).toThrow(/spam.*repeats/);
  });
});

describe('InMemoryNicheSeedRepository.applySeed', () => {
  it('applies all of a plan or nothing, like the one transaction of apply_niche_seed', async () => {
    const repos = createInMemoryRepositories();
    await seed(repos, state([niche('auto')]));
    const before = await repos.nicheSeed.loadSeedState();

    const broken = planNicheSeed(
      before,
      state([niche('auto', { name: 'Changed' }), niche('beauty')]),
    );
    broken.addKeywords.push({
      slug: 'no-such-niche',
      term: 'x',
      kind: 'include',
      priority: 'normal',
    });

    await expect(repos.nicheSeed.applySeed(broken)).rejects.toThrow(/no-such-niche/);
    expect(await repos.nicheSeed.loadSeedState()).toEqual(before);
  });
});
