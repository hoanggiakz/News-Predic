import { z } from 'zod';

// BR-106: YouTube responses are external data. The envelope is checked as a whole; each video is
// checked on its own so one bad video cannot sink a page. Objects are not strict because the API
// adds fields over time; only the fields we read are declared.

/** videos.list and search.list both page with nextPageToken. Items stay unknown until checked. */
export const listResponseSchema = z.object({
  items: z.array(z.unknown()),
  nextPageToken: z.string().min(1).optional(),
});

export type ListResponse = z.output<typeof listResponseSchema>;

// Counts arrive as decimal strings; a missing count (hidden likes, disabled comments) stays undefined.
const countString = z
  .string()
  .regex(/^\d+$/u)
  .transform((value) => Number(value));

const thumbnailSchema = z.object({ url: z.url({ protocol: /^https?$/u }) });

export const youtubeVideoSchema = z.object({
  id: z.string().min(1),
  snippet: z.object({
    publishedAt: z.iso.datetime({ offset: true }),
    channelId: z.string().optional(),
    title: z.string().min(1),
    description: z.string().optional(),
    channelTitle: z.string().optional(),
    categoryId: z.string().optional(),
    defaultAudioLanguage: z.string().optional(),
    liveBroadcastContent: z.string().optional(),
    thumbnails: z
      .object({
        default: thumbnailSchema.optional(),
        medium: thumbnailSchema.optional(),
        high: thumbnailSchema.optional(),
      })
      .optional(),
  }),
  contentDetails: z.object({ duration: z.string().optional() }).optional(),
  statistics: z
    .object({
      viewCount: countString.optional(),
      likeCount: countString.optional(),
      commentCount: countString.optional(),
    })
    .optional(),
});

export type YoutubeVideo = z.output<typeof youtubeVideoSchema>;

/** search.list with type=video returns only video results; the id is all a scan needs. */
export const searchResultSchema = z.object({
  id: z.object({
    kind: z.literal('youtube#video'),
    videoId: z.string().min(1),
  }),
});
