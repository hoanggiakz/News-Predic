import { describe, expect, it } from 'vitest';

import { googleNewsSearchUrl, stripPublisherSuffix } from './google-news';

describe('googleNewsSearchUrl', () => {
  it('BR-101: searches the official Google News RSS endpoint for the quoted term', () => {
    const url = googleNewsSearchUrl('xe điện', { language: 'vi', region: 'VN' });
    expect(url).toBe(
      'https://news.google.com/rss/search?q=%22xe%20%C4%91i%E1%BB%87n%22&hl=vi&gl=VN&ceid=VN:vi',
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.get('q')).toBe('"xe điện"');
    expect(parsed.searchParams.get('ceid')).toBe('VN:vi');
  });

  it('escapes characters that would break the query', () => {
    const url = googleNewsSearchUrl('giá & thuế #1', { language: 'en-US', region: 'US' });
    const parsed = new URL(url);
    expect(parsed.searchParams.get('q')).toBe('"giá & thuế #1"');
    expect(parsed.searchParams.get('hl')).toBe('en-US');
    expect(parsed.hash).toBe('');
  });
});

describe('stripPublisherSuffix', () => {
  it('drops " - <publisher>" when it matches the source name', () => {
    expect(stripPublisherSuffix('Giá xe giảm - Báo Dân trí', 'Báo Dân trí')).toBe('Giá xe giảm');
  });

  it('keeps a title whose dash is not the publisher suffix', () => {
    expect(stripPublisherSuffix('Xe điện - xu hướng mới', 'VnExpress')).toBe(
      'Xe điện - xu hướng mới',
    );
    expect(stripPublisherSuffix('Giá xe giảm - VnExpress', null)).toBe('Giá xe giảm - VnExpress');
  });

  it('keeps the title when nothing would be left', () => {
    expect(stripPublisherSuffix(' - VnExpress', 'VnExpress')).toBe(' - VnExpress');
  });
});
