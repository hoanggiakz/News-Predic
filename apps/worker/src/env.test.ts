import { EnvValidationError } from '@htr/config';
import { describe, expect, it } from 'vitest';

import { loadJobEnv, requiredEnvFor } from './env';

// Fake values, low-entropy on purpose so secret scanners leave them alone.
const YOUTUBE_KEY = 'fake-youtube-key-xxxxxxxx';
const SECRET_KEY = 'sb_secret_fake-xxxxxxxxxxxx';
const URL = 'https://fake-project.supabase.co';

function errorOf(run: () => unknown): EnvValidationError {
  try {
    run();
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error('expected an EnvValidationError');
}

describe('requiredEnvFor', () => {
  it('spec 001 R10: scan jobs need Supabase and YouTube; a dry run needs only YouTube', () => {
    expect(requiredEnvFor('scan-trending', false)).toEqual([
      'SUPABASE_URL',
      'SUPABASE_SECRET_KEY',
      'YOUTUBE_API_KEY',
    ]);
    expect(requiredEnvFor('scan-niche', true)).toEqual(['YOUTUBE_API_KEY']);
    expect(requiredEnvFor('send-digest', false)).toEqual([]);
    expect(requiredEnvFor('cleanup', false)).toEqual([]);
  });
});

describe('loadJobEnv', () => {
  it('BR-503: a missing YOUTUBE_API_KEY is named, and no value appears in the error', () => {
    const error = errorOf(() =>
      loadJobEnv('scan-trending', false, { SUPABASE_URL: URL, SUPABASE_SECRET_KEY: SECRET_KEY }),
    );

    expect(error.problems).toEqual([{ name: 'YOUTUBE_API_KEY', reason: 'missing' }]);
    expect(error.message).toContain('YOUTUBE_API_KEY');
    expect(error.message).not.toContain(SECRET_KEY);
    expect(error.message).not.toContain(URL);
  });

  it('a dry run does not ask for the Supabase variables', () => {
    expect(loadJobEnv('scan-trending', true, { YOUTUBE_API_KEY: YOUTUBE_KEY }).scan).toEqual({
      youtubeApiKey: YOUTUBE_KEY,
      supabase: null,
    });
  });

  it('a real scan gets the Supabase connection as well', () => {
    const { scan } = loadJobEnv('scan-niche', false, {
      YOUTUBE_API_KEY: YOUTUBE_KEY,
      SUPABASE_URL: URL,
      SUPABASE_SECRET_KEY: SECRET_KEY,
    });

    expect(scan).toEqual({
      youtubeApiKey: YOUTUBE_KEY,
      supabase: { url: URL, secretKey: SECRET_KEY },
    });
  });

  it('BR-503: a real scan without Supabase variables names both of them', () => {
    const error = errorOf(() => loadJobEnv('scan-niche', false, { YOUTUBE_API_KEY: YOUTUBE_KEY }));

    expect(error.problems.map((problem) => problem.name)).toEqual([
      'SUPABASE_URL',
      'SUPABASE_SECRET_KEY',
    ]);
    expect(error.message).not.toContain(YOUTUBE_KEY);
  });

  it('jobs that need nothing yet run with an empty environment', () => {
    expect(loadJobEnv('cleanup', false, {}).scan).toBeNull();
  });
});
