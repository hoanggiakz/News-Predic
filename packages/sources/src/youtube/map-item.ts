import { itemSchema, parseIsoDuration, type Item, type ItemInput } from '@htr/core';
import { z } from 'zod';

import { youtubeVideoSchema, type YoutubeVideo } from './schemas';

export type InvalidItem = { sourceId?: string; reason: string };

/**
 * BR-501: the subset of a video kept in items.raw for debugging. Built from the parsed video, so
 * only these fields can ever be stored: no tags, localized text or extra thumbnail sizes.
 */
export type YoutubeRawVideo = {
  id: string;
  snippet: {
    publishedAt: string;
    channelId: string | null;
    channelTitle: string | null;
    title: string;
    description: string | null;
    categoryId: string | null;
    defaultAudioLanguage: string | null;
    liveBroadcastContent: string | null;
    thumbnailUrl: string | null;
  };
  statistics: { viewCount: number | null; likeCount: number | null; commentCount: number | null };
  contentDetails: { duration: string | null };
};

export type MappedVideos = {
  items: Item[];
  /** Trimmed raw video per item, keyed by sourceId (the video id). */
  rawBySourceId: Map<string, YoutubeRawVideo>;
  invalid: InvalidItem[];
};

const WATCH_URL = 'https://www.youtube.com/watch?v=';

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : '(root)'}: ${issue.message}`)
    .join('; ');
}

// The id is read separately so an invalid video can still be named in the log.
const idOnlySchema = z.object({ id: z.string().min(1) });

function bestThumbnail(video: YoutubeVideo): string | null {
  const thumbnails = video.snippet.thumbnails;
  return thumbnails?.high?.url ?? thumbnails?.medium?.url ?? thumbnails?.default?.url ?? null;
}

function toItemInput(video: YoutubeVideo): ItemInput {
  const { snippet, statistics, contentDetails } = video;
  const views = statistics?.viewCount ?? null;
  const duration = contentDetails?.duration;
  return {
    sourceType: 'youtube',
    sourceId: video.id,
    url: `${WATCH_URL}${encodeURIComponent(video.id)}`,
    title: snippet.title,
    // An empty description means the creator wrote none.
    description:
      snippet.description === undefined || snippet.description === '' ? null : snippet.description,
    authorName: snippet.channelTitle ?? null,
    authorId: snippet.channelId ?? null,
    publishedAt: new Date(snippet.publishedAt),
    youtubeCategoryId: snippet.categoryId ?? null,
    durationSeconds: duration === undefined ? null : parseIsoDuration(duration),
    thumbnailUrl: bestThumbnail(video),
    // A hidden like count stays null, never 0 (spec 001 R4).
    metrics: {
      views,
      likes: statistics?.likeCount ?? null,
      comments: statistics?.commentCount ?? null,
    },
    metricsAvailable: views !== null,
  };
}

function toRaw(video: YoutubeVideo, item: Item): YoutubeRawVideo {
  const { snippet } = video;
  return {
    id: video.id,
    snippet: {
      publishedAt: snippet.publishedAt,
      channelId: snippet.channelId ?? null,
      channelTitle: snippet.channelTitle ?? null,
      title: snippet.title,
      // Same 500-character cut as the item.
      description: item.description,
      categoryId: snippet.categoryId ?? null,
      defaultAudioLanguage: snippet.defaultAudioLanguage ?? null,
      liveBroadcastContent: snippet.liveBroadcastContent ?? null,
      thumbnailUrl: item.thumbnailUrl,
    },
    statistics: {
      viewCount: item.metrics.views,
      likeCount: item.metrics.likes,
      commentCount: item.metrics.comments,
    },
    contentDetails: { duration: video.contentDetails?.duration ?? null },
  };
}

/**
 * BR-106: turns raw videos.list items into validated Items. A video that fails validation goes to
 * `invalid` with its reason and the rest of the batch carries on.
 */
export function mapVideos(rawVideos: readonly unknown[]): MappedVideos {
  const result: MappedVideos = { items: [], rawBySourceId: new Map(), invalid: [] };

  for (const raw of rawVideos) {
    const sourceId = idOnlySchema.safeParse(raw).data?.id;
    const invalid = (reason: string): InvalidItem =>
      sourceId === undefined ? { reason } : { sourceId, reason };

    const video = youtubeVideoSchema.safeParse(raw);
    if (!video.success) {
      result.invalid.push(invalid(describeIssues(video.error)));
      continue;
    }

    const item = itemSchema.safeParse(toItemInput(video.data));
    if (!item.success) {
      result.invalid.push(invalid(describeIssues(item.error)));
      continue;
    }

    result.items.push(item.data);
    result.rawBySourceId.set(item.data.sourceId, toRaw(video.data, item.data));
  }
  return result;
}
