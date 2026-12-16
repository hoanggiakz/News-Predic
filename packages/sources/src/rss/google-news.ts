// BR-101: Google News publishes its search results as a public RSS feed; this is that endpoint.
// Spec 002 Q-GN: it is only called when app_settings.rss.googleNewsEnabled is on.
export const GOOGLE_NEWS_SEARCH_URL = 'https://news.google.com/rss/search';

export type GoogleNewsLocale = {
  /** ISO 639-1 language, Google's `hl` (validated by @htr/config). */
  language: string;
  /** ISO 3166-1 alpha-2 region, Google's `gl` (validated by @htr/config). */
  region: string;
};

/**
 * Spec 002 R4: one search per keyword. The term is quoted so Google matches the exact phrase, as
 * keyword matching does. Language and region are config-validated codes, so they need no escaping
 * and `ceid` keeps the `VN:vi` form Google itself writes.
 */
export function googleNewsSearchUrl(term: string, locale: GoogleNewsLocale): string {
  const query = encodeURIComponent(`"${term}"`);
  const { language, region } = locale;
  return `${GOOGLE_NEWS_SEARCH_URL}?q=${query}&hl=${language}&gl=${region}&ceid=${region}:${language}`;
}

/**
 * Spec 002 R2: Google News appends " - <publisher>" to every title. The suffix is dropped only when
 * it is exactly the item's <source> name, so a title that merely contains a dash is left whole.
 */
export function stripPublisherSuffix(title: string, publisher: string | null): string {
  if (publisher === null) return title;
  const suffix = ` - ${publisher}`;
  if (!title.endsWith(suffix)) return title;
  const stripped = title.slice(0, -suffix.length).trim();
  return stripped === '' ? title : stripped;
}
