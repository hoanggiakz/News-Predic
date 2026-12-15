import { YOUTUBE_OPERATION_COSTS, type YoutubeOperation } from '@htr/core';
import { z } from 'zod';

import {
  QuotaExceededError,
  UnsupportedCategoryError,
  YoutubeApiError,
  type YoutubeError,
} from './errors';

// BR-101: the official YouTube Data API v3 endpoint, nothing else.
export const YOUTUBE_API_BASE_URL = 'https://www.googleapis.com/youtube/v3';

// Spec 001 R4: retry 429 and 5xx at most twice, waiting 1s then 4s.
export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [1_000, 4_000];
// A hung connection must not hold the job past the ADR-002 target of a few minutes.
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

const ENDPOINTS: Record<YoutubeOperation, string> = {
  'videos.list': 'videos',
  'search.list': 'search',
};

// Reasons YouTube uses when the daily quota is gone (BR-102).
const QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded']);
// Spec 001 R4: how a category without a chart answers. Most say 400 videoChartNotFound; in VN,
// assignable categories 19 and 27 say 404 notFound instead (T7.2, plan §3.6). Both only count on
// a category chart call, so a bad key (400 badRequest or keyInvalid) is never mistaken for one.
const UNSUPPORTED_CHART_ANSWERS: readonly { status: number; reason: string }[] = [
  { status: 400, reason: 'videoChartNotFound' },
  { status: 404, reason: 'notFound' },
];

const errorBodySchema = z.object({
  error: z.object({
    message: z.string().optional(),
    errors: z.array(z.object({ reason: z.string().optional() })).optional(),
  }),
});

export type FetchLike = (url: string, init: { signal: AbortSignal }) => Promise<Response>;
export type Sleep = (ms: number) => Promise<void>;

export type YoutubeHttpOptions = {
  apiKey: string;
  fetch?: FetchLike;
  sleep?: Sleep;
  retryDelaysMs?: readonly number[];
  requestTimeoutMs?: number;
};

export type YoutubeRequest = {
  operation: YoutubeOperation;
  /** Query parameters without the key; the key is added only when the URL is built. */
  params: Record<string, string>;
};

export type YoutubeResponse = { body: unknown; unitsUsed: number };

const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

type Attempt =
  | { kind: 'response'; status: number; text: string }
  | { kind: 'transport'; reason: 'network_error' | 'timeout' };

function isRetryable(attempt: Attempt): boolean {
  return attempt.kind === 'transport' || attempt.status === 429 || attempt.status >= 500;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // A body that is not JSON is reported by the caller as a malformed response.
    return undefined;
  }
}

/** Turns the final failed attempt into the matching YoutubeError. `redact` scrubs Google's text. */
function toYoutubeError(
  request: YoutubeRequest,
  attempt: Attempt,
  redact: (text: string) => string,
): YoutubeError {
  const { operation } = request;
  if (attempt.kind === 'transport') {
    return new YoutubeApiError(`YouTube ${operation} failed: ${attempt.reason}`, {
      operation,
      unitsUsed: 0,
      status: null,
      reason: attempt.reason,
    });
  }

  const parsed = errorBodySchema.safeParse(parseJson(attempt.text));
  const reason = parsed.data?.error.errors?.[0]?.reason ?? 'unknown';
  if (attempt.status === 403 && QUOTA_REASONS.has(reason)) return new QuotaExceededError(operation);

  // Plan Q8: Google charges a call that got a 4xx answer; 429 and 5xx are treated as free.
  const unitsUsed = isRetryable(attempt) ? 0 : YOUTUBE_OPERATION_COSTS[operation];
  const categoryId = request.params.videoCategoryId;
  const unsupported = UNSUPPORTED_CHART_ANSWERS.some(
    (answer) => answer.status === attempt.status && answer.reason === reason,
  );
  if (unsupported && categoryId !== undefined) {
    return new UnsupportedCategoryError(categoryId, unitsUsed);
  }

  const googleMessage = redact(parsed.data?.error.message ?? '');
  const detail = googleMessage === '' ? reason : `${reason}: ${googleMessage}`;
  return new YoutubeApiError(
    `YouTube ${operation} failed with HTTP ${attempt.status} (${detail})`,
    {
      operation,
      unitsUsed,
      status: attempt.status,
      reason,
    },
  );
}

/** A 2xx answer: the call is charged even when the body turns out not to be JSON. */
function readSuccess(request: YoutubeRequest, status: number, text: string): YoutubeResponse {
  const unitsUsed = YOUTUBE_OPERATION_COSTS[request.operation];
  const body = parseJson(text);
  if (body === undefined) {
    throw new YoutubeApiError(`YouTube ${request.operation} returned a body that is not JSON`, {
      operation: request.operation,
      unitsUsed,
      status,
      reason: 'invalid_json',
    });
  }
  return { body, unitsUsed };
}

export function createYoutubeHttp(options: YoutubeHttpOptions) {
  const {
    apiKey,
    fetch: fetchImpl = globalThis.fetch,
    sleep = defaultSleep,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  } = options;

  // BR-503: anything that came from outside (Google's messages) is scrubbed of the key before use.
  const redact = (text: string): string =>
    apiKey === '' ? text : text.replaceAll(apiKey, '[redacted]');

  async function attemptOnce(url: string): Promise<Attempt> {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(requestTimeoutMs) });
      return { kind: 'response', status: response.status, text: await response.text() };
    } catch (error) {
      // The transport error is dropped on purpose: its message or cause may quote the URL and key.
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      return { kind: 'transport', reason: timedOut ? 'timeout' : 'network_error' };
    }
  }

  /** One API call with retries. Resolves with the JSON body or throws a YoutubeError. */
  async function request(req: YoutubeRequest): Promise<YoutubeResponse> {
    // The key joins the URL only here, and the URL never leaves this function.
    const query = new URLSearchParams({ ...req.params, key: apiKey });
    const url = `${YOUTUBE_API_BASE_URL}/${ENDPOINTS[req.operation]}?${query.toString()}`;

    let attempt = await attemptOnce(url);
    for (const delay of retryDelaysMs) {
      if (!isRetryable(attempt)) break;
      await sleep(delay);
      attempt = await attemptOnce(url);
    }

    if (attempt.kind === 'response' && attempt.status >= 200 && attempt.status < 300) {
      return readSuccess(req, attempt.status, attempt.text);
    }
    throw toYoutubeError(req, attempt, redact);
  }

  return { request };
}

export type YoutubeHttp = ReturnType<typeof createYoutubeHttp>;
