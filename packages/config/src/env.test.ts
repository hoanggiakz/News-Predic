import { describe, expect, it } from 'vitest';

import { DEFAULT_APP_TIMEZONE, EnvValidationError, loadEnv } from './env';

function captureError(run: () => unknown): EnvValidationError {
  try {
    run();
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error('expected loadEnv to throw');
}

describe('loadEnv', () => {
  it('accepts an empty environment while every variable is optional (spec 000)', () => {
    expect(loadEnv('worker', {})).toEqual({ APP_TIMEZONE: DEFAULT_APP_TIMEZONE });
    expect(loadEnv('web', {})).toEqual({ APP_TIMEZONE: DEFAULT_APP_TIMEZONE });
  });

  it('reads only the variables of the requested app', () => {
    const source = {
      TELEGRAM_WEBHOOK_SECRET: 'web-only',
      YOUTUBE_API_KEY: 'worker-only',
      UNRELATED: 'ignored',
    };

    expect(loadEnv('worker', source)).toEqual({
      YOUTUBE_API_KEY: 'worker-only',
      APP_TIMEZONE: DEFAULT_APP_TIMEZONE,
    });
    expect(loadEnv('web', source)).toEqual({
      TELEGRAM_WEBHOOK_SECRET: 'web-only',
      APP_TIMEZONE: DEFAULT_APP_TIMEZONE,
    });
  });

  it('reads the Supabase publishable and secret keys, and ignores the legacy names', () => {
    const source = {
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fake',
      SUPABASE_SECRET_KEY: 'sb_secret_fake',
      SUPABASE_ANON_KEY: 'legacy-anon',
      SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role',
    };

    expect(loadEnv('web', source)).toEqual({
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fake',
      SUPABASE_SECRET_KEY: 'sb_secret_fake',
      APP_TIMEZONE: DEFAULT_APP_TIMEZONE,
    });
    // The worker never needs the browser-safe key.
    expect(loadEnv('worker', source)).toEqual({
      SUPABASE_SECRET_KEY: 'sb_secret_fake',
      APP_TIMEZONE: DEFAULT_APP_TIMEZONE,
    });
  });

  it('treats an empty string as not set', () => {
    expect(loadEnv('worker', { YOUTUBE_API_KEY: '' })).toEqual({
      APP_TIMEZONE: DEFAULT_APP_TIMEZONE,
    });
  });

  it('BR-504: defaults APP_TIMEZONE to Asia/Ho_Chi_Minh and accepts another IANA zone', () => {
    expect(loadEnv('worker', {}).APP_TIMEZONE).toBe('Asia/Ho_Chi_Minh');
    expect(loadEnv('worker', { APP_TIMEZONE: 'UTC' }).APP_TIMEZONE).toBe('UTC');
  });

  it('rejects an unknown time zone', () => {
    const error = captureError(() => loadEnv('web', { APP_TIMEZONE: 'Mars/Olympus' }));
    expect(error.problems).toEqual([{ name: 'APP_TIMEZONE', reason: 'invalid' }]);
  });

  it('rejects a malformed Telegram admin chat id', () => {
    const error = captureError(() => loadEnv('worker', { TELEGRAM_ADMIN_CHAT_ID: 'abc' }));
    expect(error.problems).toEqual([{ name: 'TELEGRAM_ADMIN_CHAT_ID', reason: 'invalid' }]);
  });

  it('BR-503: a missing required variable is reported by name without any value', () => {
    const source = {
      SUPABASE_SECRET_KEY: 'sb_secret_fake-123',
      LLM_API_KEY: 'llm-secret-456',
    };

    const error = captureError(() => loadEnv('worker', source, { require: ['YOUTUBE_API_KEY'] }));

    expect(error.problems).toEqual([{ name: 'YOUTUBE_API_KEY', reason: 'missing' }]);
    expect(error.message).toContain('YOUTUBE_API_KEY');
    for (const value of Object.values(source)) {
      expect(error.message).not.toContain(value);
      expect(JSON.stringify(error)).not.toContain(value);
    }
  });

  it('BR-503: an invalid variable is reported by name without its value', () => {
    const leaked = 'not-a-url-but-a-secret-789';

    const error = captureError(() => loadEnv('worker', { SUPABASE_URL: leaked }));

    expect(error.problems).toEqual([{ name: 'SUPABASE_URL', reason: 'invalid' }]);
    expect(error.message).toContain('SUPABASE_URL');
    expect(error.message).not.toContain(leaked);
  });
});
