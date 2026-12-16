import { createRssHttp, type RssHttpOptions, type RssRequestLimits } from './http';
import { mapRssItems, type MappedRssItems, type RssFeedContext } from './map-item';
import { parseRssItems } from './parse';

/**
 * One feed to read. `settings` are the request limits of app_settings.rss; the client reads no
 * environment or config itself (spec 002 R3).
 */
export type FetchFeedInput = { url: string; settings: RssRequestLimits } & (
  { kind: 'feed'; feedName: string } | { kind: 'google_news' }
);

function contextOf(input: FetchFeedInput): RssFeedContext {
  return input.kind === 'feed'
    ? { kind: 'feed', feedUrl: input.url, feedName: input.feedName }
    : { kind: 'google_news', feedUrl: input.url };
}

/**
 * Spec 002 R3: reads one RSS 2.0 feed and returns its validated items. A feed that cannot be read
 * throws an RssError; single bad items are returned in `invalid` (BR-106). One client keeps one
 * rate limit per host across every feed it reads (BR-505), so a scan uses a single client.
 */
export function createRssClient(options: RssHttpOptions = {}) {
  const http = createRssHttp(options);

  async function fetchFeed(input: FetchFeedInput): Promise<MappedRssItems> {
    const xml = await http.get(input.url, input.settings);
    return mapRssItems(parseRssItems(xml), contextOf(input));
  }

  return { fetchFeed };
}

export type RssClient = ReturnType<typeof createRssClient>;
