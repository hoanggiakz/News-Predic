import { readFileSync } from 'node:fs';

import { YoutubeError } from '../src/youtube/errors';
import type { FetchLike } from '../src/youtube/http';

// Low-entropy on purpose so secret scanners do not mistake the fixture for a real key.
export const API_KEY = 'fakekey-xxxxxxxxxxxxxxxx';

export function fixtureText(name: string): string {
  return readFileSync(new URL(`./fixtures/youtube/${name}`, import.meta.url), 'utf8');
}

export type Step = { status: number; body: string } | { throws: Error };

export const ok = (body: unknown = { items: [] }): Step => ({
  status: 200,
  body: JSON.stringify(body),
});

export const fixture = (name: string, code = 200): Step => ({
  status: code,
  body: fixtureText(name),
});

/** A fetch that plays the given steps in order and records every URL it was called with. */
export function scriptedFetch(steps: Step[]) {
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

export async function captureError(run: () => Promise<unknown>): Promise<YoutubeError> {
  try {
    await run();
  } catch (error) {
    if (error instanceof YoutubeError) return error;
    throw error;
  }
  throw new Error('expected the request to fail');
}
