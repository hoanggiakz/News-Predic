import { fileURLToPath } from 'node:url';

import { loadNicheConfig } from '@htr/config/node';
import { describe, expect, it, vi } from 'vitest';

import { rowToSeedNiche } from '../supabase/seed-repository';
import { createInMemoryRepositories } from '../testing/in-memory-repositories';

import { runNicheSeed } from './run-seed';

const SEED_FILE = fileURLToPath(new URL('../../../../config/seed/niches.yaml', import.meta.url));

describe('runNicheSeed', () => {
  it('BR-601: the first run creates the niches and a second run changes nothing', async () => {
    const config = await loadNicheConfig(SEED_FILE);
    const { nicheSeed } = createInMemoryRepositories();

    const first = await runNicheSeed(nicheSeed, config);
    const apply = vi.spyOn(nicheSeed, 'applySeed');
    const second = await runNicheSeed(nicheSeed, config);

    expect(first).toEqual({
      created: config.niches.length,
      updated: 0,
      disabled: 0,
      appSettings: 3,
      applied: true,
    });
    expect(second).toEqual({ created: 0, updated: 0, disabled: 0, appSettings: 0, applied: false });
    // Nothing to do means no call to the database at all.
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('rowToSeedNiche', () => {
  it('maps a niche row with its keywords and feeds', () => {
    expect(
      rowToSeedNiche({
        slug: 'auto',
        name: 'Xe',
        enabled: false,
        youtube_category_ids: ['2'],
        threshold_instant: 85,
        threshold_digest: null,
        niche_keywords: [{ term: 'xe điện', kind: 'include', priority: 'high' }],
        niche_rss_feeds: [{ name: 'Feed', url: 'https://example.com/a.rss', enabled: true }],
      }),
    ).toEqual({
      slug: 'auto',
      name: 'Xe',
      enabled: false,
      youtubeCategoryIds: ['2'],
      thresholdInstant: 85,
      thresholdDigest: null,
      keywords: [{ term: 'xe điện', kind: 'include', priority: 'high' }],
      rssFeeds: [{ name: 'Feed', url: 'https://example.com/a.rss', enabled: true }],
    });
  });

  it('rejects a priority the configuration does not know', () => {
    expect(() =>
      rowToSeedNiche({
        slug: 'auto',
        name: 'Xe',
        enabled: true,
        youtube_category_ids: [],
        threshold_instant: null,
        threshold_digest: null,
        niche_keywords: [{ term: 'x', kind: 'include', priority: 'urgent' }],
        niche_rss_feeds: [],
      }),
    ).toThrow();
  });
});
