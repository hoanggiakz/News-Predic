import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDbClient } from './client';

// Low-entropy on purpose so secret scanners do not mistake it for a real key.
const SECRET_KEY = 'sb_secret_fakekey-xxxxxxxxxxxx';
const URL_BASE = 'https://fake-project.supabase.co';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Captures the request supabase-js would send, without any network. */
function stubFetch() {
  const requests: Request[] = [];
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    requests.push(new Request(input, init));
    return Promise.resolve(Response.json([]));
  });
  return requests;
}

describe('createDbClient', () => {
  it('sends queries to the given project with the given secret key', async () => {
    const requests = stubFetch();
    const db = createDbClient({ url: URL_BASE, secretKey: SECRET_KEY });

    const { error } = await db.from('scans').select('id');

    expect(error).toBeNull();
    const [request] = requests;
    expect(request?.url).toBe(`${URL_BASE}/rest/v1/scans?select=id`);
    expect(request?.headers.get('apikey')).toBe(SECRET_KEY);
  });

  it('BR-503: uses only the values passed in, not the environment', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://from-env.supabase.co');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_from-env-xxxxxxxx');
    const requests = stubFetch();
    const db = createDbClient({ url: URL_BASE, secretKey: SECRET_KEY });

    await db.from('items').select('id');

    expect(requests[0]?.url.startsWith(URL_BASE)).toBe(true);
    expect(requests[0]?.headers.get('apikey')).toBe(SECRET_KEY);
  });

  it('rejects a URL that is not a URL', () => {
    expect(() => createDbClient({ url: 'not a url', secretKey: SECRET_KEY })).toThrow();
  });
});
