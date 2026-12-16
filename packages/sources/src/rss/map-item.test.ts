import { describe, expect, it } from 'vitest';

import { rssFixture } from '../../tests/rss-fakes';

import { mapRssItems, type RssFeedContext } from './map-item';
import { parseRssItems } from './parse';

const FEED: RssFeedContext = {
  kind: 'feed',
  feedUrl: 'https://vnexpress.net/rss/oto-xe-may.rss',
  feedName: 'VnExpress - Xe',
};
const GOOGLE: RssFeedContext = {
  kind: 'google_news',
  feedUrl:
    'https://news.google.com/rss/search?q=%22xe%20%C4%91i%E1%BB%87n%22&hl=vi&gl=VN&ceid=VN:vi',
};

function mapXml(xml: string, context: RssFeedContext = FEED) {
  return mapRssItems(parseRssItems(xml), context);
}

/** One RSS 2.0 document around the given <item> bodies. */
function feedXml(...items: string[]): string {
  const body = items.map((item) => `<item>${item}</item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>T</title>${body}</channel></rss>`;
}

const VALID = [
  '<title>Giá xe điện giảm</title>',
  '<link>https://vnexpress.net/gia-xe-dien-giam-5100004.html</link>',
  '<pubDate>Wed, 16 Dec 2026 09:30:00 +0700</pubDate>',
].join('');

describe('mapRssItems: category feed', () => {
  it('maps a real VnExpress item field by field', () => {
    const { items, invalid } = mapXml(rssFixture('vnexpress-category.xml'));
    expect(invalid).toEqual([]);
    expect(items).toHaveLength(3);
    expect(items[0]).toEqual({
      sourceType: 'rss',
      sourceId: 'https://vnexpress.net/cuoc-phan-hoa-gia-oto-co-c-tai-viet-nam-5156416.html',
      url: 'https://vnexpress.net/cuoc-phan-hoa-gia-oto-co-c-tai-viet-nam-5156416.html',
      title: 'Cuộc phân hóa giá ôtô cỡ C tại Việt Nam',
      description:
        'Toàn bộ xe Việt, Trung Quốc, Mỹ đều có giá dưới một tỷ đồng, trong khi xe Hàn, Nhật, Đức nhập khẩu hoặc động cơ điện hóa thì ngược lại.',
      authorName: 'VnExpress - Xe',
      authorId: 'vnexpress.net',
      publishedAt: new Date('2026-12-15T22:45:00Z'),
      youtubeCategoryId: null,
      durationSeconds: null,
      thumbnailUrl:
        'https://vcdn1-vnexpress.vnecdn.net/2026/12/15/CUVCvnexpress-1797325565-3496-1797326115.png?w=1200&h=0&q=100&dpr=1&fit=crop&s=GGu3hib1WjyfvBjv9KhFxQ',
      metrics: { views: null, likes: null, comments: null },
      metricsAvailable: false,
    });
  });

  it('BR-206: never invents engagement numbers for a feed item', () => {
    const { items } = mapXml(rssFixture('vnexpress-category.xml'));
    for (const item of items) {
      expect(item.metrics).toEqual({ views: null, likes: null, comments: null });
      expect(item.metricsAvailable).toBe(false);
    }
  });

  it('BR-504: converts a +0700 pubDate to the same instant in UTC', () => {
    const { items } = mapXml(rssFixture('vnexpress-category.xml'));
    expect(items[1]?.publishedAt.toISOString()).toBe('2026-12-16T08:08:08.000Z');
  });

  it('turns an HTML description into plain text cut at 500 characters', () => {
    const long = 'Giá xe '.repeat(100);
    const { items } = mapXml(
      feedXml(`${VALID}<description><![CDATA[<p>Mở đầu &amp; <b>${long}</b></p>]]></description>`),
    );
    const description = items[0]?.description ?? '';
    expect(description.startsWith('Mở đầu & Giá xe')).toBe(true);
    expect(Array.from(description)).toHaveLength(500);
  });

  it('takes the thumbnail from enclosure, then media:content, then media:thumbnail', () => {
    const { items } = mapXml(
      feedXml(
        `${VALID}<enclosure type="audio/mpeg" url="https://x.vn/a.mp3"/><media:content medium="image" url="https://x.vn/b.jpg"/>`,
        VALID.replace('5100004', '5100005') + '<media:thumbnail url="https://x.vn/c.jpg"/>',
        VALID.replace('5100004', '5100006') +
          '<enclosure type="image/png" url="ftp://x.vn/d.png"/>',
      ),
    );
    expect(items.map((item) => item.thumbnailUrl)).toEqual([
      'https://x.vn/b.jpg',
      'https://x.vn/c.jpg',
      null,
    ]);
  });

  it('BR-202: identifies an item by its normalized link', () => {
    const { items } = mapXml(
      feedXml(
        VALID.replace(
          '5100004.html',
          '5100004.html?utm_source=rss&amp;utm_campaign=xe#box_comment',
        ),
      ),
    );
    expect(items[0]?.sourceId).toBe('https://vnexpress.net/gia-xe-dien-giam-5100004.html');
    expect(items[0]?.url).toBe(items[0]?.sourceId);
  });

  it('BR-202: keeps the first item when a feed repeats a link', () => {
    const { items, invalid } = mapXml(feedXml(VALID, VALID.replace('Giá xe điện giảm', 'Bản lặp')));
    expect(items.map((item) => item.title)).toEqual(['Giá xe điện giảm']);
    expect(invalid).toEqual([]);
  });
});

describe('mapRssItems: invalid items', () => {
  it('BR-106: puts each broken item in invalid with its reason and keeps the rest', () => {
    const { items, invalid } = mapXml(rssFixture('malformed.xml'));
    expect(items.map((item) => item.title)).toEqual(['Giá xe điện giảm mạnh cuối năm']);
    expect(invalid).toEqual([
      {
        sourceId: 'https://vnexpress.net/tin-thieu-ngay-dang-5100001.html',
        reason: 'missing_pub_date',
      },
      {
        sourceId: 'https://vnexpress.net/tin-co-ngay-dang-sai-5100002.html',
        reason: 'invalid_pub_date',
      },
      { reason: 'missing_link' },
    ]);
  });

  it('BR-106: reports a missing title and a link that is not http(s)', () => {
    const { invalid } = mapXml(
      feedXml(
        VALID.replace('<title>Giá xe điện giảm</title>', '<title><![CDATA[<b></b>]]></title>'),
        VALID.replace('https://vnexpress.net/', 'javascript:alert(1)//'),
        '',
      ),
    );
    expect(invalid.map((entry) => entry.reason)).toEqual([
      'missing_title',
      'invalid_link',
      'missing_title',
    ]);
  });

  it('BR-504: refuses a pubDate without a time zone, since its instant is unknown', () => {
    const { invalid } = mapXml(
      feedXml(VALID.replace('09:30:00 +0700', '09:30:00'), VALID.replace('+0700', 'GMT')),
    );
    expect(invalid).toEqual([
      {
        sourceId: 'https://vnexpress.net/gia-xe-dien-giam-5100004.html',
        reason: 'invalid_pub_date',
      },
    ]);
  });
});

describe('mapRssItems: raw', () => {
  it('BR-501, BR-505: keeps only title, link, guid, pubDate, source and the feed url', () => {
    const xml = rssFixture('vnexpress-category.xml').replace(
      '</item>',
      '<content:encoded><![CDATA[<p>Toàn văn bài báo</p>]]></content:encoded></item>',
    );
    const { items, rawBySourceId } = mapXml(xml);
    const raw = rawBySourceId.get(items[0]?.sourceId ?? '');
    expect(raw).toEqual({
      feedUrl: FEED.feedUrl,
      title: 'Cuộc phân hóa giá ôtô cỡ C tại Việt Nam',
      link: 'https://vnexpress.net/cuoc-phan-hoa-gia-oto-co-c-tai-viet-nam-5156416.html',
      guid: 'https://vnexpress.net/cuoc-phan-hoa-gia-oto-co-c-tai-viet-nam-5156416.html',
      pubDate: 'Wed, 16 Dec 2026 05:45:00 +0700',
      source: null,
    });
    expect(JSON.stringify(raw)).not.toContain('Toàn văn');
    expect(JSON.stringify(raw)).not.toContain('<a href');
  });
});

describe('mapRssItems: Google News', () => {
  it('drops the publisher suffix and takes the author from <source>', () => {
    const { items, invalid } = mapXml(rssFixture('google-news-search.xml'), GOOGLE);
    expect(invalid).toEqual([]);
    expect(items.map((item) => [item.title, item.authorName, item.authorId])).toEqual([
      [
        'Áp chuẩn sạc xe điện từ 15/12: Chung cư TPHCM mỗi nơi xoay xở mỗi kiểu',
        'Báo Dân trí',
        'dantri.com.vn',
      ],
      [
        'Mẫu xe điện giá rẻ của VinFast lần đầu bán chạy nhất Việt Nam',
        'Znews',
        'tech.zingnews.vn',
      ],
      [
        'Hyundai và Kia tăng ưu đãi xe điện trước sức ép từ Tesla và BYD',
        'VnExpress',
        'vnexpress.net',
      ],
    ]);
  });

  it('keeps the news.google.com link and has no description', () => {
    const { items } = mapXml(rssFixture('google-news-search.xml'), GOOGLE);
    for (const item of items) {
      expect(item.sourceId.startsWith('https://news.google.com/rss/articles/')).toBe(true);
      expect(item.description).toBeNull();
      expect(item.metricsAvailable).toBe(false);
    }
    expect(items[0]?.publishedAt.toISOString()).toBe('2026-12-15T11:03:28.000Z');
  });

  it('keeps the source in raw', () => {
    const { items, rawBySourceId } = mapXml(rssFixture('google-news-search.xml'), GOOGLE);
    expect(rawBySourceId.get(items[2]?.sourceId ?? '')?.source).toEqual({
      name: 'VnExpress',
      url: 'https://vnexpress.net',
    });
  });
});
