/** Why a feed could not be read as RSS 2.0 (spec 002 R3). */
export type RssFormatReason = 'too_large' | 'not_utf8' | 'doctype' | 'not_rss' | 'invalid_xml';

/**
 * Base for every failure of one feed request. A feed that throws counts as one failed call of the
 * scan and one failure of that feed's source health (BR-105); single bad items do not throw.
 */
export class RssError extends Error {
  readonly reason: string;

  constructor(message: string, reason: string) {
    super(message);
    this.name = 'RssError';
    this.reason = reason;
  }
}

/** The request failed: a non-retryable HTTP status, or retries ran out. */
export class RssHttpError extends RssError {
  /** HTTP status, or null when no response arrived (network error, timeout). */
  readonly status: number | null;

  constructor(status: number | null, reason: string) {
    super(
      status === null
        ? `RSS request failed: ${reason}`
        : `RSS request failed with HTTP ${status} (${reason})`,
      reason,
    );
    this.name = 'RssHttpError';
    this.status = status;
  }
}

/** A response arrived but is not an RSS 2.0 document this client reads. */
export class RssFormatError extends RssError {
  declare readonly reason: RssFormatReason;

  constructor(reason: RssFormatReason, detail?: string) {
    super(
      `RSS response is not usable (${reason}${detail === undefined ? '' : `: ${detail}`})`,
      reason,
    );
    this.name = 'RssFormatError';
  }
}
