import type { Sleep } from '../youtube/http';

import { RssFormatError, RssHttpError } from './errors';

// Spec 002 R3: retry 429, 5xx, network errors and timeouts at most twice, waiting 1s then 4s.
export const RSS_RETRY_DELAYS_MS: readonly number[] = [1_000, 4_000];
// Spec 002 R3: a generic client name and the @htr/sources version (a test keeps them in step).
// Never a person's name or contact address.
export const RSS_USER_AGENT = 'HotTopicRadar/0.0.0';
const ACCEPT = 'application/rss+xml, application/xml;q=0.9, */*;q=0.1';

export type RssFetch = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<Response>;
/** Milliseconds since the epoch; injected so tests control the rate limit. */
export type Clock = () => number;

export type RssHttpOptions = {
  fetch?: RssFetch;
  sleep?: Sleep;
  clock?: Clock;
  retryDelaysMs?: readonly number[];
};

/** Per-request limits, from app_settings.rss (spec 002 R5). */
export type RssRequestLimits = {
  requestTimeoutMs: number;
  minRequestIntervalMs: number;
  maxResponseBytes: number;
};

const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

type Attempt =
  | { kind: 'response'; status: number; text: string | null }
  | { kind: 'transport'; reason: 'network_error' | 'timeout' };

function isRetryable(attempt: Attempt): boolean {
  return attempt.kind === 'transport' || attempt.status === 429 || attempt.status >= 500;
}

function transportReason(error: unknown): 'network_error' | 'timeout' {
  return error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network_error';
}

const XML_DECLARED_ENCODING = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([^"']+)["']/iu;
const CHARSET = /;\s*charset\s*=\s*"?([^";\s]+)/iu;

function isUtf8(label: string): boolean {
  return /^utf-?8$/iu.test(label);
}

type ReadResult = { done: true; value?: undefined } | { done: false; value: Uint8Array };

/** Reads the body, refusing it as soon as it grows past `maxBytes`. */
async function readLimited(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw new RssFormatError('too_large', `Content-Length ${declared}`);
  }
  const reader = response.body?.getReader();
  if (reader === undefined) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    // Node types a fetch body's chunks as `any`; a byte stream yields Uint8Array chunks.
    const { done, value } = (await reader.read()) as ReadResult;
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new RssFormatError('too_large', `more than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Spec 002 R3: only UTF-8 is read; a document or header that says otherwise is refused. */
function decodeUtf8(bytes: Uint8Array, contentType: string | null): string {
  const charset = contentType === null ? undefined : CHARSET.exec(contentType)?.[1];
  if (charset !== undefined && !isUtf8(charset)) {
    throw new RssFormatError('not_utf8', `charset ${charset}`);
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // The decoder's own message adds nothing; the reason says what went wrong.
    throw new RssFormatError('not_utf8', 'bytes are not valid UTF-8');
  }
  const declared = XML_DECLARED_ENCODING.exec(text)?.[1];
  if (declared !== undefined && !isUtf8(declared)) {
    throw new RssFormatError('not_utf8', `declared encoding ${declared}`);
  }
  return text;
}

export function createRssHttp(options: RssHttpOptions = {}) {
  const {
    fetch: fetchImpl = globalThis.fetch,
    sleep = defaultSleep,
    clock = Date.now,
    retryDelaysMs = RSS_RETRY_DELAYS_MS,
  } = options;
  const lastRequestAt = new Map<string, number>();

  /** BR-505: two requests to one host are at least `intervalMs` apart, retries included. */
  async function waitForHost(host: string, intervalMs: number): Promise<void> {
    const last = lastRequestAt.get(host);
    if (last !== undefined) {
      const wait = last + intervalMs - clock();
      if (wait > 0) await sleep(wait);
    }
    lastRequestAt.set(host, clock());
  }

  async function attemptOnce(url: string, limits: RssRequestLimits): Promise<Attempt> {
    await waitForHost(new URL(url).host, limits.minRequestIntervalMs);
    try {
      const response = await fetchImpl(url, {
        signal: AbortSignal.timeout(limits.requestTimeoutMs),
        headers: { 'User-Agent': RSS_USER_AGENT, Accept: ACCEPT },
      });
      if (response.status < 200 || response.status >= 300) {
        await response.body?.cancel();
        return { kind: 'response', status: response.status, text: null };
      }
      const bytes = await readLimited(response, limits.maxResponseBytes);
      const text = decodeUtf8(bytes, response.headers.get('content-type'));
      return { kind: 'response', status: response.status, text };
    } catch (error) {
      // A format problem is the feed's answer, not a transport failure: it is not retried.
      if (error instanceof RssFormatError) throw error;
      return { kind: 'transport', reason: transportReason(error) };
    }
  }

  /** One feed request with retries. Resolves with the UTF-8 body or throws an RssError. */
  async function get(url: string, limits: RssRequestLimits): Promise<string> {
    let attempt = await attemptOnce(url, limits);
    for (const delay of retryDelaysMs) {
      if (!isRetryable(attempt)) break;
      await sleep(delay);
      attempt = await attemptOnce(url, limits);
    }
    if (attempt.kind === 'transport') throw new RssHttpError(null, attempt.reason);
    if (attempt.text === null) throw new RssHttpError(attempt.status, `http_${attempt.status}`);
    return attempt.text;
  }

  return { get };
}

export type RssHttp = ReturnType<typeof createRssHttp>;
