import { describe, expect, it } from 'vitest';

import { rssFixture } from '../../tests/rss-fakes';

import { RssFormatError } from './errors';
import { parseRssItems } from './parse';

function formatReason(xml: string): string {
  try {
    parseRssItems(xml);
  } catch (error) {
    if (error instanceof RssFormatError) return error.reason;
    throw error;
  }
  throw new Error('expected an RssFormatError');
}

const feed = (items: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>T</title>${items}</channel></rss>`;

describe('parseRssItems', () => {
  it('reads every item of a real VnExpress category feed', () => {
    const items = parseRssItems(rssFixture('vnexpress-category.xml'));
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      title: 'Cuộc phân hóa giá ôtô cỡ C tại Việt Nam',
      link: 'https://vnexpress.net/cuoc-phan-hoa-gia-oto-co-c-tai-viet-nam-5156416.html',
      pubDate: 'Wed, 16 Dec 2026 05:45:00 +0700',
      enclosure: { '@_type': 'image/jpeg' },
    });
  });

  it('keeps CDATA as raw text and decodes entities in attributes', () => {
    const [first] = parseRssItems(rssFixture('vnexpress-category.xml')) as {
      description: string;
      enclosure: { '@_url': string };
    }[];
    expect(first?.description.startsWith('<a href="https://vnexpress.net/')).toBe(true);
    expect(first?.enclosure['@_url']).toContain('?w=1200&h=0&q=100');
  });

  it('reads every item of a real Google News search, with its source element', () => {
    const items = parseRssItems(rssFixture('google-news-search.xml'));
    expect(items).toHaveLength(3);
    expect(items[2]).toMatchObject({
      title: 'Hyundai và Kia tăng ưu đãi xe điện trước sức ép từ Tesla và BYD - VnExpress',
      source: { '#text': 'VnExpress', '@_url': 'https://vnexpress.net' },
    });
  });

  it('returns an array for a feed with a single item', () => {
    const items = parseRssItems(feed('<item><title>Một tin</title></item>'));
    expect(items).toEqual([{ title: 'Một tin' }]);
  });

  it('keeps numeric-looking values as strings', () => {
    const [item] = parseRssItems(feed('<item><title>2026</title><guid>0012</guid></item>'));
    expect(item).toEqual({ title: '2026', guid: '0012' });
  });

  it('returns no items for a channel without any', () => {
    expect(parseRssItems(feed(''))).toEqual([]);
    expect(parseRssItems('<rss version="2.0"><channel></channel></rss>')).toEqual([]);
  });

  it('BR-106: refuses an HTML page and an Atom feed as not RSS', () => {
    expect(formatReason(rssFixture('not-rss.html'))).toBe('not_rss');
    expect(formatReason(rssFixture('atom.xml'))).toBe('not_rss');
  });

  it('BR-106: refuses a document that is not well-formed XML', () => {
    expect(formatReason('<rss><channel><item><title>x</item></channel></rss>')).toBe('invalid_xml');
    expect(formatReason('Service Unavailable')).toBe('invalid_xml');
  });

  it('refuses a DOCTYPE before parsing, so no declared entity is expanded', () => {
    const bomb = [
      '<?xml version="1.0"?>',
      '<!DOCTYPE rss [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>',
      '<rss version="2.0"><channel><item><title>&b;</title></item></channel></rss>',
    ].join('');
    expect(formatReason(bomb)).toBe('doctype');
    expect(formatReason('<!DOCTYPE rss SYSTEM "file:///etc/passwd"><rss><channel/></rss>')).toBe(
      'doctype',
    );
  });
});
