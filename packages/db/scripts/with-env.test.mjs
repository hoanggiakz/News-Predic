import { describe, expect, it } from 'vitest';

import { CLI_ENV_NAMES, buildCliEnv, missingCliEnvNames, parseArgs } from './with-env.mjs';

const cliFileEnv = {
  SUPABASE_PROJECT_REF: 'fakeref',
  SUPABASE_ACCESS_TOKEN: 'fake-token',
  SUPABASE_DB_PASSWORD: 'fake-password',
};

describe('buildCliEnv', () => {
  it('BR-503: passes only the CLI variables from the env file, not the app secrets', () => {
    const env = buildCliEnv(
      { PATH: '/bin' },
      { ...cliFileEnv, SUPABASE_SECRET_KEY: 'fake-secret', YOUTUBE_API_KEY: 'fake-key' },
    );

    expect(env).toEqual({ PATH: '/bin', ...cliFileEnv });
  });

  it('keeps a variable already set in the environment over the file', () => {
    const env = buildCliEnv({ SUPABASE_PROJECT_REF: 'from-ci' }, cliFileEnv);

    expect(env.SUPABASE_PROJECT_REF).toBe('from-ci');
  });

  it('fills a variable that is set but empty in the environment', () => {
    const env = buildCliEnv({ SUPABASE_DB_PASSWORD: '' }, cliFileEnv);

    expect(env.SUPABASE_DB_PASSWORD).toBe('fake-password');
  });
});

describe('missingCliEnvNames', () => {
  it('BR-503: reports the names of empty or absent variables, never values', () => {
    expect(
      missingCliEnvNames({ SUPABASE_PROJECT_REF: 'fakeref', SUPABASE_DB_PASSWORD: '' }),
    ).toEqual(['SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_PASSWORD']);
  });

  it('reports nothing when all three are set', () => {
    expect(missingCliEnvNames(cliFileEnv)).toEqual([]);
    expect(CLI_ENV_NAMES).toHaveLength(3);
  });
});

describe('parseArgs', () => {
  it('reads a leading --out and passes the rest to the CLI', () => {
    expect(parseArgs(['--out=src/database.types.ts', 'gen', 'types', '--linked'])).toEqual({
      out: 'src/database.types.ts',
      cliArgs: ['gen', 'types', '--linked'],
    });
  });

  it('passes every argument through when there is no --out', () => {
    expect(parseArgs(['db', 'push'])).toEqual({ out: undefined, cliArgs: ['db', 'push'] });
  });
});
