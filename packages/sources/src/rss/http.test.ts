import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { RssFormatError, RssHttpError } from './errors';
import { createRssHttp, RSS_USER_AGENT, type RssFetch, type RssRequestLimits } from './http';

const FEED_URL = 'https://vnexpress.net/rss/oto-xe-may.rss';
const LIMITS: RssRequestLimits = {
  requestTimeoutMs: 10_000,
  minRequestIntervalMs: 0,
  maxResponseBytes: 1_000,
};
const RSS = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel/></rss>';

type Step = Response | Error;
type Call = { url: string; at: number; headers: Record<string, string> };

/** A fake clock that only moves when the code under test sleeps, and a fetch that plays steps. */
function harness(steps: Step[]) {
  let now = 1_000_000;
  const sleeps: number[] = [];
  const calls: Call[] = [];
  const fetch: RssFetch = (url, init) => {
    calls.push({ url, at: now, headers: init.headers });
    const step = steps.shift();
    if (step === undefined) return Promise.reject(new Error('unexpected request'));
    return step instanceof Error ? Promise.reject(step) : Promise.resolve(step);
  };
  const http = createRssHttp({
    fetch,
    clock: () => now,
    sleep: (ms) => {
      sleeps.push(ms);
      now += ms;
      return Promise.resolve();
    },
  });
  return { http, sleeps, calls };
}

// The lib has no DOM, so the body type comes from the Response constructor itself.
type Body = ConstructorParameters<typeof Response>[0];

const ok = (body: Body = RSS, headers: Record<string, string> = {}): Response =>
  new Response(body, { status: 200, headers });
const status = (code: number): Response => new Response('error page', { status: code });
const timeout = (): Error => Object.assign(new Error('timed out'), { name: 'TimeoutError' });

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

describe('createRssHttp: retries', () => {
  it('retries a 503 after 1s and returns the next answer', async () => {
    const { http, sleeps, calls } = harness([status(503), ok()]);
    await expect(http.get(FEED_URL, LIMITS)).resolves.toBe(RSS);
    expect(calls).toHaveLength(2);
    expect(sleeps).toEqual([1_000]);
  });

  it('retries a timeout and a 429', async () => {
    const { http, sleeps } = harness([timeout(), status(429), ok()]);
    await expect(http.get(FEED_URL, LIMITS)).resolves.toBe(RSS);
    expect(sleeps).toEqual([1_000, 4_000]);
  });

  it('gives up after two retries with an RssHttpError', async () => {
    const { http, calls } = harness([new TypeError('fetch failed'), timeout(), timeout()]);
    const error = await rejection(http.get(FEED_URL, LIMITS));
    expect(error).toBeInstanceOf(RssHttpError);
    expect(error).toMatchObject({ status: null, reason: 'timeout' });
    expect(calls).toHaveLength(3);
  });

  it('does not retry a 404', async () => {
    const { http, calls, sleeps } = harness([status(404)]);
    const error = await rejection(http.get(FEED_URL, LIMITS));
    expect(error).toBeInstanceOf(RssHttpError);
    expect(error).toMatchObject({ status: 404, reason: 'http_404' });
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it('reports the last status when 5xx persists', async () => {
    const { http } = harness([status(502), status(503), status(500)]);
    await expect(http.get(FEED_URL, LIMITS)).rejects.toMatchObject({
      status: 500,
      reason: 'http_500',
    });
  });
});

describe('createRssHttp: response checks', () => {
  async function formatReason(response: Response): Promise<string> {
    const error = await rejection(harness([response]).http.get(FEED_URL, LIMITS));
    if (!(error instanceof RssFormatError)) throw new Error('expected an RssFormatError');
    return error.reason;
  }

  it('refuses a response whose Content-Length is over the limit, without retrying', async () => {
    const { http, calls } = harness([ok('x', { 'content-length': '5000' })]);
    await expect(http.get(FEED_URL, LIMITS)).rejects.toMatchObject({ reason: 'too_large' });
    expect(calls).toHaveLength(1);
  });

  it('refuses a body that grows past the limit without a Content-Length', async () => {
    const big = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let index = 0; index < 5; index += 1) controller.enqueue(new Uint8Array(400));
        controller.close();
      },
    });
    expect(await formatReason(ok(big))).toBe('too_large');
  });

  it('refuses bytes that are not UTF-8', async () => {
    expect(await formatReason(ok(new Uint8Array([0x3c, 0x72, 0xe1, 0x3e])))).toBe('not_utf8');
  });

  it('refuses a feed that declares another encoding, in the document or the header', async () => {
    const latin =
      '<?xml version="1.0" encoding="windows-1252"?><rss version="2.0"><channel/></rss>';
    expect(await formatReason(ok(latin))).toBe('not_utf8');
    expect(
      await formatReason(ok(RSS, { 'content-type': 'application/xml; charset=ISO-8859-1' })),
    ).toBe('not_utf8');
  });

  it('accepts UTF-8 however it is spelled, and strips a byte order mark', async () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(RSS)]);
    const { http } = harness([
      ok(withBom, { 'content-type': 'application/rss+xml; charset=utf8' }),
    ]);
    await expect(http.get(FEED_URL, LIMITS)).resolves.toBe(RSS);
  });
});

describe('createRssHttp: rate limit and identity', () => {
  it('BR-505: spaces two requests to the same host by minRequestIntervalMs', async () => {
    const { http, calls, sleeps } = harness([ok(), ok()]);
    const limits = { ...LIMITS, minRequestIntervalMs: 1_000 };
    await http.get(FEED_URL, limits);
    await http.get('https://vnexpress.net/rss/giai-tri.rss', limits);
    expect(sleeps).toEqual([1_000]);
    expect((calls[1]?.at ?? 0) - (calls[0]?.at ?? 0)).toBeGreaterThanOrEqual(1_000);
  });

  it('BR-505: does not wait between requests to different hosts', async () => {
    const { http, sleeps } = harness([ok(), ok()]);
    const limits = { ...LIMITS, minRequestIntervalMs: 1_000 };
    await http.get(FEED_URL, limits);
    await http.get('https://news.google.com/rss/search?q=x', limits);
    expect(sleeps).toEqual([]);
  });

  it('BR-505: a retry that already waited longer than the interval adds no extra wait', async () => {
    const { http, sleeps } = harness([status(503), ok()]);
    await http.get(FEED_URL, { ...LIMITS, minRequestIntervalMs: 1_000 });
    expect(sleeps).toEqual([1_000]);
  });

  it('sends a generic User-Agent with no personal detail, in step with the package version', async () => {
    const { http, calls } = harness([ok()]);
    await http.get(FEED_URL, LIMITS);
    const userAgent = calls[0]?.headers['User-Agent'] ?? '';
    expect(userAgent).toBe(RSS_USER_AGENT);
    expect(userAgent).not.toContain('@');
    const pkg = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    expect(userAgent).toBe(`HotTopicRadar/${pkg.version}`);
  });

  it('BR-101: requests exactly the URL it was given', async () => {
    const { http, calls } = harness([ok()]);
    await http.get(FEED_URL, LIMITS);
    expect(calls.map((call) => call.url)).toEqual([FEED_URL]);
  });
});
