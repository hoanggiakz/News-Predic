import { readFileSync } from 'node:fs';

import type { RssFetch } from '../src/rss/http';
import type { Sleep } from '../src/youtube/http';

export function rssFixture(name: string): string {
  return readFileSync(new URL(`./fixtures/rss/${name}`, import.meta.url), 'utf8');
}

/** What the fake fetch answers for one URL: a body with status 200, or a bare status. */
export type RssReply = string | { status: number };

/**
 * A fetch that answers by URL and records every URL it was asked for. A URL without a reply is a
 * test bug, so it rejects loudly.
 */
export function fakeRssFetch(replies: Record<string, RssReply>): {
  fetch: RssFetch;
  requested: string[];
} {
  const requested: string[] = [];
  const fetch: RssFetch = (url) => {
    requested.push(url);
    const reply = replies[url];
    if (reply === undefined) return Promise.reject(new Error(`unexpected request to ${url}`));
    return Promise.resolve(
      typeof reply === 'string'
        ? new Response(reply, { status: 200 })
        : new Response('error page', { status: reply.status }),
    );
  };
  return { fetch, requested };
}

/** Sleeps that return at once, so retries and rate limits cost no real time in tests. */
export const noSleep: Sleep = () => Promise.resolve();
