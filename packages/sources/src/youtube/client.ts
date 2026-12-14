import { YoutubeApiError, YoutubeError } from './errors';
import { createYoutubeHttp, type YoutubeHttpOptions, type YoutubeRequest } from './http';
import { mapVideos, type InvalidItem, type MappedVideos } from './map-item';
import { listResponseSchema, searchResultSchema, type ListResponse } from './schemas';

// Title and channel, view/like/comment counts, and duration: everything an Item needs.
const VIDEO_PARTS = 'snippet,statistics,contentDetails';
// videos.list accepts at most 50 ids per call.
export const MAX_VIDEO_IDS_PER_CALL = 50;

export type VideosResult = MappedVideos & { unitsUsed: number };

export type SearchResult = { videoIds: string[]; unitsUsed: number; invalid: InvalidItem[] };

export type FetchMostPopularParams = {
  regionCode: string;
  categoryId?: string;
  /** Page size, at most 50. */
  maxResults: number;
  /** Most pages to read; paging also stops when YouTube returns no next page. */
  pages: number;
};

export type SearchVideosParams = {
  q: string;
  publishedAfter: Date;
  regionCode: string;
  relevanceLanguage: string;
  maxResults: number;
};

type NextRequest = (previous: ListResponse | undefined) => YoutubeRequest | undefined;

/** Adds the units of earlier successful calls to a later call's failure, so none go unrecorded. */
function chargeEarlierCalls(error: unknown, spent: number): unknown {
  if (error instanceof YoutubeError) error.unitsUsed += spent;
  return error;
}

/**
 * Spec 001 R4: the three YouTube calls the scans make. BR-101: official API only, through the http
 * layer that owns retries, error mapping and the API key (BR-503).
 */
export function createYoutubeClient(options: YoutubeHttpOptions) {
  const http = createYoutubeHttp(options);

  /** One call whose 2xx body must be a list envelope; a broken envelope still costs its units. */
  async function requestList(
    request: YoutubeRequest,
  ): Promise<ListResponse & { unitsUsed: number }> {
    const { body, unitsUsed } = await http.request(request);
    const parsed = listResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new YoutubeApiError(`YouTube ${request.operation} returned an unexpected body`, {
        operation: request.operation,
        unitsUsed,
        status: null,
        reason: 'invalid_response',
      });
    }
    return { ...parsed.data, unitsUsed };
  }

  /** Runs videos.list calls in order and merges them; a failure carries the units spent so far. */
  async function listVideos(next: NextRequest): Promise<VideosResult> {
    const result: VideosResult = { items: [], rawBySourceId: new Map(), invalid: [], unitsUsed: 0 };
    let previous: ListResponse | undefined;
    try {
      for (let request = next(previous); request; request = next(previous)) {
        const page = await requestList(request);
        previous = page;
        result.unitsUsed += page.unitsUsed;
        const mapped = mapVideos(page.items);
        result.items.push(...mapped.items);
        result.invalid.push(...mapped.invalid);
        for (const [id, raw] of mapped.rawBySourceId) result.rawBySourceId.set(id, raw);
      }
    } catch (error) {
      throw chargeEarlierCalls(error, result.unitsUsed);
    }
    return result;
  }

  function fetchMostPopular(params: FetchMostPopularParams): Promise<VideosResult> {
    const base: Record<string, string> = {
      part: VIDEO_PARTS,
      chart: 'mostPopular',
      regionCode: params.regionCode,
      maxResults: String(params.maxResults),
      ...(params.categoryId === undefined ? {} : { videoCategoryId: params.categoryId }),
    };
    let pagesRead = 0;
    return listVideos((previous) => {
      if (pagesRead >= params.pages) return undefined;
      if (previous !== undefined && previous.nextPageToken === undefined) return undefined;
      pagesRead += 1;
      const pageToken = previous?.nextPageToken;
      return {
        operation: 'videos.list',
        params: pageToken === undefined ? base : { ...base, pageToken },
      };
    });
  }

  function fetchVideosByIds(ids: readonly string[]): Promise<VideosResult> {
    const unique = [...new Set(ids)];
    let start = 0;
    return listVideos(() => {
      if (start >= unique.length) return undefined;
      const batch = unique.slice(start, start + MAX_VIDEO_IDS_PER_CALL);
      start += MAX_VIDEO_IDS_PER_CALL;
      return { operation: 'videos.list', params: { part: VIDEO_PARTS, id: batch.join(',') } };
    });
  }

  async function searchVideos(params: SearchVideosParams): Promise<SearchResult> {
    const { items, unitsUsed } = await requestList({
      operation: 'search.list',
      params: {
        // Ids are all a scan needs here; statistics come from fetchVideosByIds afterwards.
        part: 'id',
        q: params.q,
        type: 'video',
        order: 'viewCount',
        publishedAfter: params.publishedAfter.toISOString(),
        regionCode: params.regionCode,
        relevanceLanguage: params.relevanceLanguage,
        maxResults: String(params.maxResults),
      },
    });

    const videoIds = new Set<string>();
    const invalid: InvalidItem[] = [];
    // BR-106: a result that is not a video is logged and dropped; the rest carry on.
    for (const raw of items) {
      const parsed = searchResultSchema.safeParse(raw);
      if (parsed.success) videoIds.add(parsed.data.id.videoId);
      else invalid.push({ reason: `search result without a video id: ${parsed.error.message}` });
    }
    return { videoIds: [...videoIds], unitsUsed, invalid };
  }

  return { fetchMostPopular, searchVideos, fetchVideosByIds };
}

export type YoutubeClient = ReturnType<typeof createYoutubeClient>;
