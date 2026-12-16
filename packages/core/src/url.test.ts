import { describe, expect, it } from 'vitest';

import { normalizeUrl } from './url';

const ARTICLE = 'https://vnexpress.net/gia-xe-dien-giam-5156673.html';

describe('normalizeUrl', () => {
  it('BR-202: drops every utm_ parameter', () => {
    expect(
      normalizeUrl(`${ARTICLE}?utm_source=rss&utm_medium=feed&utm_campaign=xe&UTM_Term=a`),
    ).toBe(ARTICLE);
  });

  it('BR-202: drops the fixed tracking parameters fbclid, gclid and zarsrc', () => {
    expect(normalizeUrl(`${ARTICLE}?fbclid=abc`)).toBe(ARTICLE);
    expect(normalizeUrl(`${ARTICLE}?gclid=abc`)).toBe(ARTICLE);
    expect(normalizeUrl(`${ARTICLE}?zarsrc=30&utm_source=zalo`)).toBe(ARTICLE);
  });

  it('BR-202: drops the fragment', () => {
    expect(normalizeUrl(`${ARTICLE}#box_comment`)).toBe(ARTICLE);
    expect(normalizeUrl(`${ARTICLE}#`)).toBe(ARTICLE);
  });

  it('BR-202: keeps other parameters with their values and order', () => {
    expect(normalizeUrl('https://example.com/a?z=1&utm_source=x&b=2&a=3#top')).toBe(
      'https://example.com/a?z=1&b=2&a=3',
    );
  });

  it('BR-202: drops the question mark once no parameter is left', () => {
    expect(normalizeUrl(`${ARTICLE}?`)).toBe(ARTICLE);
    expect(normalizeUrl(`${ARTICLE}?utm_source=rss`)).toBe(ARTICLE);
  });

  it('BR-202: lowercases the scheme and host and drops a default port', () => {
    expect(normalizeUrl('HTTPS://VnExpress.NET:443/Gia-Xe.html')).toBe(
      'https://vnexpress.net/Gia-Xe.html',
    );
    expect(normalizeUrl('http://example.com:80/a')).toBe('http://example.com/a');
    expect(normalizeUrl('http://example.com:8080/a')).toBe('http://example.com:8080/a');
  });

  it('BR-202: keeps the case and trailing slash of the path', () => {
    expect(normalizeUrl('https://example.com/News/Item/')).toBe('https://example.com/News/Item/');
    expect(normalizeUrl('https://example.com/News/Item')).toBe('https://example.com/News/Item');
  });

  it('BR-202: returns a clean link exactly as given', () => {
    for (const link of [
      ARTICLE,
      'https://news.google.com/rss/articles/CBMiwAFBVV95cUxO?oc=5',
      'https://example.com/search?q=xe%20%C4%91i%E1%BB%87n&page=2',
    ]) {
      expect(normalizeUrl(link), link).toBe(link);
    }
  });

  it('BR-202: returns null for anything that is not an http(s) URL', () => {
    for (const value of [
      '',
      'not a url',
      '/relative/path',
      'ftp://example.com/a',
      'javascript:alert(1)',
      'mailto:a@example.com',
    ]) {
      expect(normalizeUrl(value), value).toBeNull();
    }
  });
});
