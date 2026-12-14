import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  QuotaExceededError,
  UnsupportedCategoryError,
  YoutubeApiError,
  YoutubeError,
} from './errors';
import { YOUTUBE_API_BASE_URL, createYoutubeHttp, type FetchLike } from './http';

// Low-entropy on purpose so secret scanners do not mistake the fixture for a real key.
const API_KEY = 'fakekey-xxxxxxxxxxxxxxxx';

function fixtureText(name: string): string {
  return readFileSync(new URL(`../../tests/fixtures/youtube/${name}`, import.meta.url), 'utf8');
}

type Step = { status: number; body: string } | { throws: Error };

/** A fetch that plays the given steps in order and records every URL it was called with. */
function scriptedFetch(steps: Step[]) {
  const urls: string[] = [];
  const fetch: FetchLike = (url) => {
    urls.push(url);
    const step = steps.shift();
    if (step === undefined) throw new Error('unexpected extra request');
    if ('throws' in step) return Promise.reject(step.throws);
    return Promise.resolve(new Response(step.body, { status: step.status }));
  };
  return { fetch, urls };
}

function setup(steps: Step[]) {
  const { fetch, urls } = scriptedFetch(steps);
  const delays: number[] = [];
  const http = createYoutubeHttp({
    apiKey: API_KEY,
    fetch,
    sleep: (ms) => {
      delays.push(ms);
      return Promise.resolve();
    },
  });
  return { http, urls, delays };
}

async function captureError(run: () => Promise<unknown>): Promise<YoutubeError> {
  try {
    await run();
  } catch (error) {
    if (error instanceof YoutubeError) return error;
    throw error;
  }
  throw new Error('expected the request to fail');
}

const ok = (body: unknown = { items: [] }): Step => ({ status: 200, body: JSON.stringify(body) });
const status = (code: number): Step => ({
  status: code,
  body: '{"error":{"errors":[{"reason":"backendError"}]}}',
});
const trending = {
  operation: 'videos.list',
  params: { chart: 'mostPopular', regionCode: 'VN' },
} as const;
const search = { operation: 'search.list', params: { q: 'xe điện', type: 'video' } } as const;

describe('createYoutubeHttp', () => {
  it('BR-101: calls the official YouTube Data API endpoint with the key as a parameter', async () => {
    const { http, urls } = setup([ok()]);
    await http.request(trending);

    const url = new URL(urls[0] ?? '');
    expect(`${url.origin}${url.pathname}`).toBe(`${YOUTUBE_API_BASE_URL}/videos`);
    expect(url.searchParams.get('chart')).toBe('mostPopular');
    expect(url.searchParams.get('key')).toBe(API_KEY);
  });

  it('returns the JSON body and the unit cost of the operation', async () => {
    const { http } = setup([ok({ items: [1] }), ok()]);
    expect(await http.request(trending)).toEqual({ body: { items: [1] }, unitsUsed: 1 });
    expect((await http.request(search)).unitsUsed).toBe(100);
  });

  it('retries a 5xx after 1s and succeeds', async () => {
    const { http, urls, delays } = setup([status(503), ok()]);
    const result = await http.request(trending);
    expect(result.unitsUsed).toBe(1);
    expect(urls).toHaveLength(2);
    expect(delays).toEqual([1_000]);
  });

  it('retries a 429 and a network error', async () => {
    const { http, urls } = setup([status(429), { throws: new TypeError('fetch failed') }, ok()]);
    await http.request(trending);
    expect(urls).toHaveLength(3);
  });

  it('gives up after two retries, waiting 1s then 4s, and charges nothing', async () => {
    const { http, urls, delays } = setup([status(500), status(502), status(503)]);
    const error = await captureError(() => http.request(trending));

    expect(error).toBeInstanceOf(YoutubeApiError);
    expect(error).toMatchObject({ status: 503, reason: 'backendError', unitsUsed: 0 });
    expect(urls).toHaveLength(3);
    expect(delays).toEqual([1_000, 4_000]);
  });

  it('reports a timeout as a retryable transport failure', async () => {
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const { http } = setup([{ throws: timeout }, { throws: timeout }, { throws: timeout }]);
    const error = await captureError(() => http.request(trending));
    expect(error).toMatchObject({ status: null, reason: 'timeout', unitsUsed: 0 });
  });

  it('BR-102: throws QuotaExceededError on quotaExceeded without retrying', async () => {
    const { http, urls, delays } = setup([
      { status: 403, body: fixtureText('error-quota-exceeded.json') },
    ]);
    const error = await captureError(() => http.request(search));

    expect(error).toBeInstanceOf(QuotaExceededError);
    expect(error.unitsUsed).toBe(0);
    expect(urls).toHaveLength(1);
    expect(delays).toEqual([]);
  });

  it('throws UnsupportedCategoryError for videoChartNotFound on a category chart', async () => {
    const { http, urls } = setup([
      { status: 400, body: fixtureText('error-unsupported-category.json') },
    ]);
    const request = {
      operation: 'videos.list',
      params: { chart: 'mostPopular', videoCategoryId: '26' },
    } as const;
    const error = await captureError(() => http.request(request));

    expect(error).toBeInstanceOf(UnsupportedCategoryError);
    expect(error).toMatchObject({ categoryId: '26', unitsUsed: 1 });
    expect(urls).toHaveLength(1);
  });

  it('keeps keyInvalid a plain API error, not an unsupported category, and charges it', async () => {
    const body = JSON.stringify({
      error: {
        code: 400,
        message: 'API key not valid. Please pass a valid API key.',
        errors: [{ reason: 'keyInvalid' }],
      },
    });
    const { http, urls } = setup([{ status: 400, body }]);
    const request = {
      operation: 'videos.list',
      params: { chart: 'mostPopular', videoCategoryId: '2' },
    } as const;
    const error = await captureError(() => http.request(request));

    expect(error).toBeInstanceOf(YoutubeApiError);
    expect(error).not.toBeInstanceOf(UnsupportedCategoryError);
    expect(error).toMatchObject({ status: 400, reason: 'keyInvalid', unitsUsed: 1 });
    expect(urls).toHaveLength(1);
  });

  it('reports a 2xx body that is not JSON', async () => {
    const { http } = setup([{ status: 200, body: '<html>oops</html>' }]);
    const error = await captureError(() => http.request(trending));
    expect(error).toMatchObject({ reason: 'invalid_json', unitsUsed: 1 });
  });

  it('BR-503: errors never contain the API key, even when the transport or Google quotes it', async () => {
    const leakyTransport = new TypeError(
      `request to ${YOUTUBE_API_BASE_URL}/videos?key=${API_KEY} failed`,
    );
    const leakyGoogle = JSON.stringify({
      error: { message: `Key ${API_KEY} is blocked`, errors: [{ reason: 'forbidden' }] },
    });
    const { http } = setup([
      { throws: leakyTransport },
      { throws: leakyTransport },
      { throws: leakyTransport },
      { status: 403, body: leakyGoogle },
      status(500),
      status(500),
      status(500),
    ]);

    const errors = [
      await captureError(() => http.request(trending)),
      await captureError(() => http.request(trending)),
      await captureError(() => http.request(search)),
    ];

    expect(errors[1]?.message).toContain('[redacted]');
    for (const error of errors) {
      expect(error.message).not.toContain(API_KEY);
      expect(error.stack ?? '').not.toContain(API_KEY);
      expect(JSON.stringify(error)).not.toContain(API_KEY);
      expect(JSON.stringify(Object.entries(error))).not.toContain(API_KEY);
    }
  });
});
