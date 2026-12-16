import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { z } from 'zod';

import { RssFormatError } from './errors';

// Spec 002 R3: a DOCTYPE is refused before parsing, so no entity a document declares itself is
// ever expanded (billion laughs, external entities). Real feeds (VnExpress, Google News) have none.
// An HTML page announces itself with one, and is reported as not RSS rather than as a DOCTYPE.
const DOCTYPE = /<!DOCTYPE\b/iu;
const HTML_DOCTYPE = /<!DOCTYPE\s+html\b/iu;

const parser = new XMLParser({
  // enclosure, source and media:* carry their data in attributes.
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // Every value stays a string; numbers in titles or ids must not be turned into numbers.
  parseTagValue: false,
  parseAttributeValue: false,
  ignoreDeclaration: true,
  ignorePiTags: true,
  // A feed with a single item still yields an array. `item` only appears under rss > channel.
  isArray: (tagName) => tagName === 'item',
});

// BR-106: the envelope is checked as a whole; each item stays unknown until mapped on its own.
// Objects are not strict because feeds carry many fields this client does not read.
const envelopeSchema = z.object({
  rss: z.object({
    // An empty <channel/> parses as an empty string: a feed with nothing in it, not an error.
    channel: z.union([
      z.literal('').transform(() => ({ item: [] as unknown[] })),
      z.object({ item: z.array(z.unknown()).optional() }),
    ]),
  }),
});

/**
 * Reads an RSS 2.0 document and returns its raw <item> elements. Throws RssFormatError when the
 * text has a DOCTYPE, is not well-formed XML, or is not RSS 2.0 (an HTML page, an Atom feed).
 */
export function parseRssItems(xml: string): unknown[] {
  if (HTML_DOCTYPE.test(xml)) throw new RssFormatError('not_rss', 'an HTML page');
  if (DOCTYPE.test(xml)) throw new RssFormatError('doctype');

  const valid = XMLValidator.validate(xml);
  if (valid !== true) {
    throw new RssFormatError('invalid_xml', `line ${valid.err.line}: ${valid.err.msg}`);
  }

  const envelope = envelopeSchema.safeParse(parser.parse(xml));
  if (!envelope.success) throw new RssFormatError('not_rss', 'no rss > channel element');
  return envelope.data.rss.channel.item ?? [];
}
