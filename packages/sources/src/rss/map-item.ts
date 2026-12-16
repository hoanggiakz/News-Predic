import { itemSchema, normalizeUrl, type Item, type ItemInput } from '@htr/core';
import { z } from 'zod';

import type { InvalidItem } from '../youtube/map-item';

import { stripPublisherSuffix } from './google-news';
import { toPlainText } from './text';

/** Where a batch of items came from: a niche's category feed, or a Google News search. */
export type RssFeedContext =
  { kind: 'feed'; feedUrl: string; feedName: string } | { kind: 'google_news'; feedUrl: string };

/**
 * BR-501, BR-505: the subset of an item kept in items.raw for debugging. The HTML description and
 * content:encoded are never kept, so no article body is stored.
 */
export type RssRawItem = {
  feedUrl: string;
  title: string;
  link: string;
  guid: string | null;
  pubDate: string;
  source: { name: string | null; url: string | null } | null;
};

export type MappedRssItems = {
  items: Item[];
  /** Trimmed raw item per item, keyed by sourceId (the normalized link). */
  rawBySourceId: Map<string, RssRawItem>;
  invalid: InvalidItem[];
};

// fast-xml-parser gives a plain string for a bare element, an object with #text and @_ attributes
// when the element has attributes, and an array when the element repeats. Feeds add fields over
// time, so the item object is not strict: only the fields read here are declared.
const nodeSchema = z.union([z.string(), z.record(z.string(), z.unknown())]);
const fieldSchema = z.union([nodeSchema, z.array(nodeSchema)]).optional();
const rssItemSchema = z.union([
  // An empty <item/> parses as an empty string.
  z.literal('').transform((): Record<string, unknown> => ({})),
  z.record(z.string(), z.unknown()),
]);

type Node = z.output<typeof nodeSchema>;

function first(value: unknown): Node | undefined {
  const parsed = fieldSchema.safeParse(value);
  if (!parsed.success || parsed.data === undefined) return undefined;
  return Array.isArray(parsed.data) ? parsed.data[0] : parsed.data;
}

function text(value: unknown): string | null {
  const node = first(value);
  const raw = typeof node === 'string' ? node : node?.['#text'];
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

function attribute(node: Node | undefined, name: string): string | null {
  if (node === undefined || typeof node === 'string') return null;
  const value = node[`@_${name}`];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function webUrl(value: string | null): URL | null {
  if (value === null) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    // Not a URL; the field is treated as absent.
    return null;
  }
}

/** A bare host name for authorId: lowercase, without a leading "www.". */
function hostOf(value: string | null): string | null {
  const host = webUrl(value)?.hostname;
  return host === undefined ? null : host.replace(/^www\./u, '');
}

// BR-504: an instant is only known when the date names its zone. RFC 822 allows GMT, UT, the US
// zone names and numeric offsets; ISO-like dates may end in Z or ±hh:mm. Without one, Date.parse
// would read the date in the machine's own zone.
const EXPLICIT_ZONE = /(?:\bGMT|\bUTC?|\b[ECMP][SD]T|Z|[+-]\d{2}:?\d{2})$/u;

function readPubDate(value: string): Date | null {
  const time = Date.parse(value);
  return EXPLICIT_ZONE.test(value) && !Number.isNaN(time) ? new Date(time) : null;
}

const IMAGE_TYPE = /^image\//iu;

/** enclosure (image/*), then media:content that is an image, then media:thumbnail. */
function thumbnailOf(item: Record<string, unknown>): string | null {
  const candidates: (string | null)[] = [];
  const enclosure = first(item.enclosure);
  if (IMAGE_TYPE.test(attribute(enclosure, 'type') ?? '')) {
    candidates.push(attribute(enclosure, 'url'));
  }
  const media = first(item['media:content']);
  if (attribute(media, 'medium') === 'image' || IMAGE_TYPE.test(attribute(media, 'type') ?? '')) {
    candidates.push(attribute(media, 'url'));
  }
  candidates.push(attribute(first(item['media:thumbnail']), 'url'));
  return candidates.map(webUrl).find((url) => url !== null)?.href ?? null;
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : '(root)'}: ${issue.message}`)
    .join('; ');
}

/** The fields every item must have, read and checked in the order the reasons are reported. */
type RequiredFields = {
  sourceId: string;
  link: string;
  rawTitle: string;
  title: string;
  rawPubDate: string;
  publishedAt: Date;
};

type Checked<T> = { ok: true; value: T } | { ok: false; invalid: InvalidItem };

function readRequired(item: Record<string, unknown>): Checked<RequiredFields> {
  const link = text(item.link);
  const sourceId = link === null ? null : normalizeUrl(link);
  const fail = (reason: string): Checked<RequiredFields> => ({
    ok: false,
    invalid: sourceId === null ? { reason } : { sourceId, reason },
  });

  const rawTitle = text(item.title);
  const title = rawTitle === null ? null : toPlainText(rawTitle);
  if (rawTitle === null || title === null) return fail('missing_title');
  if (link === null) return fail('missing_link');
  if (sourceId === null) return fail('invalid_link');
  const rawPubDate = text(item.pubDate);
  if (rawPubDate === null) return fail('missing_pub_date');
  const publishedAt = readPubDate(rawPubDate);
  if (publishedAt === null) return fail('invalid_pub_date');
  return { ok: true, value: { sourceId, link, rawTitle, title, rawPubDate, publishedAt } };
}

type Publisher = { name: string | null; url: string | null } | null;

/** Google News names the publisher in <source url="…">name</source>; category feeds have none. */
function readPublisher(item: Record<string, unknown>): Publisher {
  const node = first(item.source);
  if (node === undefined) return null;
  const name = text(item.source);
  return { name: name === null ? null : toPlainText(name), url: attribute(node, 'url') };
}

function toItemInput(
  item: Record<string, unknown>,
  required: RequiredFields,
  publisher: Publisher,
  context: RssFeedContext,
): ItemInput {
  const { sourceId, title, publishedAt } = required;
  const google = context.kind === 'google_news';
  return {
    sourceType: 'rss',
    sourceId,
    url: sourceId,
    title: google ? stripPublisherSuffix(title, publisher?.name ?? null) : title,
    // Spec 002 R2: a Google News description only repeats the title as a link.
    description: google ? null : toPlainText(text(item.description) ?? ''),
    authorName: google ? (publisher?.name ?? null) : context.feedName,
    authorId: google ? hostOf(publisher?.url ?? null) : hostOf(sourceId),
    publishedAt,
    youtubeCategoryId: null,
    durationSeconds: null,
    thumbnailUrl: thumbnailOf(item),
    // BR-206: feeds carry no engagement numbers, and none are guessed.
    metrics: { views: null, likes: null, comments: null },
    metricsAvailable: false,
  };
}

function mapOne(
  item: Record<string, unknown>,
  context: RssFeedContext,
): Checked<{ item: Item; raw: RssRawItem }> {
  const required = readRequired(item);
  if (!required.ok) return required;
  const { sourceId, link, rawTitle, rawPubDate } = required.value;
  const publisher = readPublisher(item);

  const parsed = itemSchema.safeParse(toItemInput(item, required.value, publisher, context));
  if (!parsed.success) {
    return { ok: false, invalid: { sourceId, reason: describeIssues(parsed.error) } };
  }
  const raw: RssRawItem = {
    feedUrl: context.feedUrl,
    title: rawTitle,
    link,
    guid: text(item.guid),
    pubDate: rawPubDate,
    source: publisher,
  };
  return { ok: true, value: { item: parsed.data, raw } };
}

/**
 * BR-106: turns the raw <item> elements of one feed into validated Items. An item that fails goes
 * to `invalid` with its reason and the rest carry on. Within one feed, the first item for a
 * sourceId wins (BR-202).
 */
export function mapRssItems(rawItems: readonly unknown[], context: RssFeedContext): MappedRssItems {
  const result: MappedRssItems = { items: [], rawBySourceId: new Map(), invalid: [] };
  for (const rawItem of rawItems) {
    const shape = rssItemSchema.safeParse(rawItem);
    if (!shape.success) {
      result.invalid.push({ reason: 'not_an_item' });
      continue;
    }
    const mapped = mapOne(shape.data, context);
    if (!mapped.ok) {
      result.invalid.push(mapped.invalid);
      continue;
    }
    const { item, raw } = mapped.value;
    if (result.rawBySourceId.has(item.sourceId)) continue;
    result.items.push(item);
    result.rawBySourceId.set(item.sourceId, raw);
  }
  return result;
}
