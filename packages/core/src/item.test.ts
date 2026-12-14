import { describe, expect, it } from 'vitest';

import { MAX_ITEM_DESCRIPTION_LENGTH, itemSchema, type ItemInput } from './item';

function validItem(overrides: Partial<ItemInput> = {}): ItemInput {
  return {
    sourceType: 'youtube',
    sourceId: 'dQw4w9WgXcQ',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    title: 'Xe điện mới ra mắt',
    description: 'Mô tả ngắn',
    authorName: 'Kênh Xe',
    authorId: 'UC123',
    publishedAt: new Date('2026-12-13T01:00:00Z'),
    youtubeCategoryId: '2',
    durationSeconds: 245,
    thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    metrics: { views: 1200, likes: null, comments: 15 },
    metricsAvailable: true,
    ...overrides,
  };
}

describe('itemSchema', () => {
  it('accepts a complete item and keeps a hidden like count as null', () => {
    const item = itemSchema.parse(validItem());
    expect(item.sourceId).toBe('dQw4w9WgXcQ');
    expect(item.metrics.likes).toBeNull();
  });

  it('BR-106: rejects an item that misses a required field', () => {
    const withoutDate: Record<string, unknown> = { ...validItem() };
    delete withoutDate.publishedAt;
    expect(itemSchema.safeParse(withoutDate).success).toBe(false);
  });

  it('BR-106: rejects an unknown source type, an invalid date and a non-http url', () => {
    expect(itemSchema.safeParse({ ...validItem(), sourceType: 'tiktok' }).success).toBe(false);
    expect(itemSchema.safeParse(validItem({ publishedAt: new Date('not a date') })).success).toBe(
      false,
    );
    expect(itemSchema.safeParse(validItem({ url: 'ftp://example.com/video' })).success).toBe(false);
  });

  it('BR-106: rejects negative or fractional metrics', () => {
    const negative = validItem({ metrics: { views: -1, likes: null, comments: null } });
    const fractional = validItem({ metrics: { views: 1.5, likes: null, comments: null } });
    expect(itemSchema.safeParse(negative).success).toBe(false);
    expect(itemSchema.safeParse(fractional).success).toBe(false);
  });

  it(`cuts the description to ${MAX_ITEM_DESCRIPTION_LENGTH} characters`, () => {
    const item = itemSchema.parse(validItem({ description: 'a'.repeat(800) }));
    expect(item.description).toHaveLength(MAX_ITEM_DESCRIPTION_LENGTH);
  });

  it('cuts by character so an emoji at the limit is not split', () => {
    const description = `${'a'.repeat(MAX_ITEM_DESCRIPTION_LENGTH - 1)}🔥🔥`;
    const item = itemSchema.parse(validItem({ description }));
    expect(Array.from(item.description ?? '')).toHaveLength(MAX_ITEM_DESCRIPTION_LENGTH);
    expect(item.description?.endsWith('🔥')).toBe(true);
  });

  it('keeps a short or missing description as is', () => {
    expect(itemSchema.parse(validItem()).description).toBe('Mô tả ngắn');
    expect(itemSchema.parse(validItem({ description: null })).description).toBeNull();
  });

  it('BR-206: metricsAvailable must be false when views are missing', () => {
    const noMetrics = { views: null, likes: null, comments: null };
    expect(
      itemSchema.safeParse(validItem({ metrics: noMetrics, metricsAvailable: false })).success,
    ).toBe(true);
    expect(
      itemSchema.safeParse(validItem({ metrics: noMetrics, metricsAvailable: true })).success,
    ).toBe(false);
    expect(itemSchema.safeParse(validItem({ metricsAvailable: false })).success).toBe(false);
  });
});
