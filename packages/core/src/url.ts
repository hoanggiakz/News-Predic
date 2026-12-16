// BR-202: query parameters that only record where a reader came from. They never change the page, so
// two links that differ only in them are the same item.
export const TRACKING_PARAM_PREFIX = 'utm_';
export const TRACKING_PARAMS: readonly string[] = ['fbclid', 'gclid', 'zarsrc'];

const WEB_PROTOCOLS = new Set(['http:', 'https:']);

function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith(TRACKING_PARAM_PREFIX) || TRACKING_PARAMS.includes(lower);
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    // Not a URL at all; the caller treats it like any other unusable link.
    return null;
  }
}

/**
 * BR-202: the identity of an RSS item. Drops the fragment and tracking parameters; URL parsing
 * already lowercases the scheme and host and drops a default port. The query is rewritten only when
 * a parameter is removed, so a clean link comes back exactly as it went in. Returns null for
 * anything that is not an http(s) URL.
 */
export function normalizeUrl(value: string): string | null {
  const url = parseUrl(value);
  if (url === null || !WEB_PROTOCOLS.has(url.protocol)) return null;

  url.hash = '';
  const params = [...url.searchParams];
  const kept = params.filter(([name]) => !isTrackingParam(name));
  if (kept.length === 0) {
    url.search = '';
  } else if (kept.length !== params.length) {
    url.search = new URLSearchParams(kept).toString();
  }
  return url.toString();
}
