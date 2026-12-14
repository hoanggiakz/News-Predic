import { z } from 'zod';

// Glossary: the three source types. Order is not meaningful.
export const SOURCE_TYPES = ['youtube', 'threads', 'rss'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

// data-model.md items.description: stored descriptions are capped so items stay small.
export const MAX_ITEM_DESCRIPTION_LENGTH = 500;

/** Cuts by code point so an emoji or other astral character is never split in half. */
function truncateDescription(value: string | null): string | null {
  if (value === null) return null;
  const chars = Array.from(value);
  return chars.length > MAX_ITEM_DESCRIPTION_LENGTH
    ? chars.slice(0, MAX_ITEM_DESCRIPTION_LENGTH).join('')
    : value;
}

const httpUrl = z.url({ protocol: /^https?$/ });
const count = z.int().nonnegative().nullable();

/**
 * BR-106: every source normalises its raw items into this shape and validates them here
 * before anything else may use them.
 */
export const itemSchema = z
  .strictObject({
    sourceType: z.enum(SOURCE_TYPES),
    sourceId: z.string().min(1),
    url: httpUrl,
    title: z.string().min(1),
    description: z.string().nullable().transform(truncateDescription),
    authorName: z.string().nullable(),
    authorId: z.string().nullable(),
    // BR-504: a Date is an absolute instant; persistence stores it as UTC.
    publishedAt: z.date(),
    youtubeCategoryId: z.string().nullable(),
    durationSeconds: z.int().nonnegative().nullable(),
    thumbnailUrl: httpUrl.nullable(),
    // A hidden like count stays null; it is never replaced by 0 (spec 001 R4).
    metrics: z.strictObject({ views: count, likes: count, comments: count }),
    metricsAvailable: z.boolean(),
  })
  .refine((item) => item.metricsAvailable === (item.metrics.views !== null), {
    // BR-206: metricsAvailable flags whether engagement numbers exist; it must agree with views.
    path: ['metricsAvailable'],
    message: 'metricsAvailable must be true exactly when metrics.views is present',
  });

export type ItemInput = z.input<typeof itemSchema>;
export type Item = z.output<typeof itemSchema>;
