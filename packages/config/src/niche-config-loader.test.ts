import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { NicheConfigError, loadNicheConfig } from './niche-config-loader';

const seedPath = fileURLToPath(new URL('../../../config/seed/niches.yaml', import.meta.url));
const fixture = (name: string) =>
  fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));

async function loadError(path: string): Promise<NicheConfigError> {
  try {
    await loadNicheConfig(path);
  } catch (error) {
    if (error instanceof NicheConfigError) return error;
    throw error;
  }
  throw new Error('expected loadNicheConfig to throw');
}

describe('loadNicheConfig', () => {
  it('BR-601: the committed seed config/seed/niches.yaml is valid', async () => {
    const config = await loadNicheConfig(seedPath);

    expect(config.niches.map((niche) => niche.slug)).toEqual([
      'trending',
      'auto',
      'beauty',
      'real-estate',
      'tech',
      'entertainment',
    ]);
    expect(config.defaults.thresholds).toEqual({ instant: 80, digest: 50 });
  });

  it('reports YAML syntax errors with a line number', async () => {
    const error = await loadError(fixture('invalid-syntax.yaml'));

    expect(error.problems.length).toBeGreaterThan(0);
    expect(error.problems[0]?.line).toBeTypeOf('number');
  });

  it('BR-603: reports the failing field and its line', async () => {
    const error = await loadError(fixture('invalid-slug.yaml'));

    expect(error.problems).toEqual([
      { path: 'niches[1].slug', line: 14, message: 'slug must be lowercase kebab-case' },
    ]);
    expect(error.message).toContain('niches[1].slug (line 14)');
  });

  it('points a missing field at the line of its parent', async () => {
    const error = await loadError(fixture('missing-name.yaml'));

    expect(error.problems).toHaveLength(1);
    expect(error.problems[0]).toMatchObject({ path: 'niches[0].name', line: 7 });
  });

  it('fails clearly when the file does not exist', async () => {
    await expect(loadNicheConfig(fixture('does-not-exist.yaml'))).rejects.toThrow(/ENOENT/);
  });
});
