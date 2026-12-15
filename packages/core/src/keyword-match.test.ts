import { describe, expect, it } from 'vitest';

import { hasExcludedKeyword, matchKeywords, normalizeText } from './keyword-match';

describe('normalizeText', () => {
  it('composes to NFC, lower-cases and collapses whitespace', () => {
    const decomposed = 'Xe  ĐIỆN\n\tmới'.normalize('NFD');
    expect(normalizeText(decomposed)).toBe('xe điện mới'.normalize('NFC'));
  });
});

describe('matchKeywords', () => {
  it('BR-203: matches a whole phrase', () => {
    expect(matchKeywords('Đánh giá xe điện VinFast VF3', ['xe điện'], [])).toEqual(['xe điện']);
  });

  it('BR-203: does not match part of a word ("xe" inside "xem")', () => {
    expect(matchKeywords('Mời cả nhà cùng xem phim', ['xe'], [])).toEqual([]);
  });

  it('BR-203: keeps accents significant ("xe" differs from "xé")', () => {
    expect(matchKeywords('Thử thách xé giấy', ['xe'], [])).toEqual([]);
    expect(matchKeywords('Lái xe đường dài', ['xé'], [])).toEqual([]);
  });

  it('BR-203: ignores case', () => {
    expect(matchKeywords('VINFAST ra mắt mẫu mới', ['VinFast'], [])).toEqual(['VinFast']);
  });

  it('BR-203: an exclude term blocks every include match', () => {
    expect(
      matchKeywords('Review xe đồ chơi điều khiển, xe điện mini', ['xe điện'], ['xe đồ chơi']),
    ).toEqual([]);
  });

  it('BR-203: an exclude term must also match as a whole phrase', () => {
    expect(matchKeywords('Giá xe điện tháng 12', ['xe điện'], ['xe đồ'])).toEqual(['xe điện']);
  });

  it('BR-203: matches text written in NFD against a term written in NFC, and the reverse', () => {
    expect(matchKeywords('Giá chung cư Hà Nội'.normalize('NFD'), ['giá chung cư'], [])).toEqual([
      'giá chung cư',
    ]);
    expect(
      matchKeywords('Giá chung cư Hà Nội', ['giá chung cư'.normalize('NFD')], []),
    ).toHaveLength(1);
  });

  it('BR-203: matches at the edges of the text and next to punctuation', () => {
    expect(matchKeywords('skincare', ['skincare'], [])).toEqual(['skincare']);
    expect(matchKeywords('Top 5 bước skincare, buổi tối!', ['skincare'], [])).toEqual(['skincare']);
    expect(matchKeywords('(skincare)', ['skincare'], [])).toEqual(['skincare']);
  });

  it('BR-203: does not match a term followed by a digit', () => {
    expect(matchKeywords('Mẫu VF3 mới', ['vf'], [])).toEqual([]);
  });

  it('treats regex characters in a term literally', () => {
    expect(matchKeywords('Nội dung 18+ không phù hợp', [], ['18+'])).toEqual([]);
    expect(matchKeywords('Lập trình C++ cơ bản', ['c++'], [])).toEqual(['c++']);
    expect(matchKeywords('Lập trình C cơ bản', ['c++'], [])).toEqual([]);
  });

  it('collapses whitespace in both text and term', () => {
    expect(matchKeywords('Giá   xe\nmới', ['giá xe'], [])).toEqual(['giá xe']);
    expect(matchKeywords('Giá xe mới', ['giá  xe'], [])).toEqual(['giá  xe']);
  });

  it('returns terms as configured, in config order, without duplicates', () => {
    const text = 'Trí tuệ nhân tạo và điện thoại mới';
    expect(
      matchKeywords(text, ['điện thoại mới', 'Trí tuệ nhân tạo', 'trí tuệ nhân tạo'], []),
    ).toEqual(['điện thoại mới', 'Trí tuệ nhân tạo']);
  });

  it('ignores blank terms and returns nothing when there are no include terms', () => {
    expect(matchKeywords('bất kỳ', ['  '], [' '])).toEqual([]);
    expect(matchKeywords('bất kỳ', [], [])).toEqual([]);
  });
});

describe('hasExcludedKeyword', () => {
  it('BR-203: finds an exclude term as a whole phrase, ignoring case and Unicode form', () => {
    const text = 'XỔ SỐ miền Bắc hôm nay'.normalize('NFD');
    expect(hasExcludedKeyword(text, ['xổ số'])).toBe(true);
  });

  it('BR-203: ignores part-of-word matches, blank terms and an empty list', () => {
    expect(hasExcludedKeyword('Mời cả nhà cùng xem phim', ['xe'])).toBe(false);
    expect(hasExcludedKeyword('bất kỳ', ['  '])).toBe(false);
    expect(hasExcludedKeyword('bất kỳ', [])).toBe(false);
  });
});
